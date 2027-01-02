/**
 * /footer - custom status footer (opencode-style, minimal)
 *
 * Replaces pi's built-in footer with a cleaner two-line layout:
 *   line 1:  π  ~/Projects/pi  main ↑1 *1 ?2 +1  󰖟    (workspace, git and browser status)
 *   line 2:  ↑26 ↓44 CH95.0% $0.000 38,234/1.0M 12.4 tok/s   ...   deepseek-v4-flash • max
 *
 * vs the built-in footer this drops the R (cache read), W (cache write),
 * and (auto) compaction segments. When space permits, `compact×2 ~1.8k tok`
 * shows the active branch's compaction count and latest compaction summary's
 * estimated size. The tok/s readout starts at 0.0, updates while streaming,
 * and freezes at the last value once idle. The live value is a
 * rolling average over the last ~15s of streaming, excluding downtime
 * pauses, so it reads steady instead of jumping chunk to chunk.
 * Model + reasoning level stay right-aligned.
 *
 * Context is shown as absolute tokens over the window (38,234/1.0M) instead
 * of a percent; it is colored on the absolute token count (yellow past
 * ~100k, red past ~200k, with a fraction-of-window fallback for small
 * windows) rather than the percentage of the window that is full, since
 * quality degrades with raw token count (context rot), not window fill.
 * ctx.getContextUsage() already handles compaction correctly
 * (tokens: null right after /compact until the next LLM response, shown as
 * ?/1.0M, then anchored on the first post-compaction response's verified
 * usage). A session_compact listener re-renders so the ?/1.0M state appears
 * immediately instead of lingering stale until the next stream.
 *
 * Everything comes from the extension API
 * (ctx.sessionManager / ctx.getContextUsage / ctx.model) plus
 * footerData (git branch, extension statuses). Nerd Font icons used:
 * fae-pi U+E22C, md-folder_open U+F0770, fa-code-fork U+F126, and md-web
 * U+F059F (all present in FiraCode Nerd Font). Enabled by default;
 * /footer toggles the terminal footer and remote browser strip.
 */

import type { ExtensionAPI, ExtensionContext, SessionEntry, Theme } from "@earendil-works/pi-coding-agent";
import { truncateToWidth, visibleWidth } from "@earendil-works/pi-tui";
import type { TUI } from "@earendil-works/pi-tui";
import { execFile } from "node:child_process";
import { isAbsolute, relative, resolve, sep } from "node:path";
import { hasActiveBrowsers } from "./lib/browser-status";
import { FOOTER_STATE_REQUEST, type FooterState } from "./lib/footer-state";

// Nerd Font glyphs (verified against FiraCode Nerd Font)
const ICONS = {
	pi: "\u{e22c}", // fae-pi
	folder: "\u{f0770}", // nf-md-folder_open
	git: "\u{F126}", // nf-fa-code_fork
	browser: "\u{F059F}", // nf-md-web
};

// Context-window coloring. Quality degrades with the raw number of tokens in
// context ("context rot"), not with the percentage of the window that is full,
// so color on absolute tokens: yellow once degradation is noticeable, red once
// it is substantial. Research basis: NoLiMa (ICML 2025) finds most models are
// at half their short-context performance by 32K tokens; Anthropic describes a
// continuous performance gradient (not a cliff) as context grows; practitioner
// reports see heavy recall loss in agentic sessions past ~100K and serious
// degradation around ~200K+. The fraction-of-window values are only a fallback
// so small windows don't stay green until their hard limit.
const WARN_CTX_TOKENS = 100_000; // degradation noticeably begins
const ERROR_CTX_TOKENS = 200_000; // substantial degradation, time to compact / start fresh
const WARN_CTX_FRACTION = 0.6;
const ERROR_CTX_FRACTION = 0.9;

// How often to re-run `git status --porcelain` so the changed-file counters
// stay fresh while the footer is showing (~10-40ms per spawn on a normal repo).
const GIT_STATUS_POLL_MS = 3000;
// Detect active agent-browser daemons across namespaces without starting a browser.
// Poll less often than git while keeping forgotten browsers visible.
const BROWSER_STATUS_POLL_MS = 10000;

// Rough chars-per-token for the tok/s and compaction summary estimates
const CHARS_PER_TOKEN = 4;
// Tok/s smoothing: rolling average over SAMPLE_WINDOW_MS of history, counting
// only active streaming time (inter-sample gaps > MAX_GAP_MS are downtime and
// are excluded from the average)
const SAMPLE_WINDOW_MS = 15000;
const MAX_GAP_MS = 2000;
const MIN_ACTIVE_MS = 2000;

interface FooterData {
	getGitBranch(): string | null;
	getExtensionStatuses(): ReadonlyMap<string, string>;
	getAvailableProviderCount(): number;
	onBranchChange(callback: () => void): () => void;
}

interface StreamState {
	messageTimestamp: number;
	startMs: number;
	chars: number;
	samples: { t: number; chars: number }[];
}

interface GitStatus {
	ahead: number; // commits ahead of the upstream branch (↑N)
	behind: number; // commits behind the upstream branch (↓N)
	changed: number; // files with unstaged working-tree changes (*N)
	untracked: number; // untracked files (?N)
	staged: number; // files staged for commit (+N)
}

let gitStatus: GitStatus | null = null; // null = not in a repo / unknown
let gitStatusTimer: ReturnType<typeof setInterval> | null = null;
let gitStatusInFlight = false;
let browserActive = false;
let browserStatusTimer: ReturnType<typeof setInterval> | null = null;
let browserStatusInFlight = false;

// Keep only the user's toggle across runtime replacements, never an SDK context
const enabledKey = Symbol.for("jonah.pi.footer.enabled");
const preferences = globalThis as typeof globalThis & { [enabledKey]?: boolean };
let readState: (() => FooterState) | undefined;
let disposeFooter: (() => void) | undefined;
let footerTui: TUI | null = null;
let stream: StreamState | null = null;
let streaming = false;
let lastTokPerSec = "0.0"; // always shown; "0.0" until the first measurement
let streamFrozen = false; // a tok/s value was frozen during the current stream
let totalsCache;
let compactionCache: { leaf: SessionEntry; count: number; latestTokens: number | undefined; label: string } | undefined;

// =============================================================================
// Formatting helpers
// =============================================================================

function formatTokens(count: number): string {
	if (count < 1000) return `${count}`;
	if (count < 10000) return `${(count / 1000).toFixed(1)}k`;
	if (count < 1000000) return `${Math.round(count / 1000)}k`;
	if (count < 10000000) return `${(count / 1000000).toFixed(1)}M`;
	return `${Math.round(count / 1000000)}M`;
}

function formatCwd(cwd: string, home: string): string {
	if (!home) return cwd;
	const resolvedCwd = resolve(cwd);
	const resolvedHome = resolve(home);
	const rel = relative(resolvedHome, resolvedCwd);
	const insideHome =
		rel === "" || (rel !== ".." && !rel.startsWith(`..${sep}`) && !isAbsolute(rel));
	if (!insideHome) return cwd;
	return rel === "" ? "~" : `~${sep}${rel}`;
}

function sanitizeStatusText(text: string): string {
	return text.replace(/[\r\n\t]/g, " ").replace(/ +/g, " ").trim();
}

function refreshGitStatus(ctx: ExtensionContext, signal: AbortSignal): void {
	if (gitStatusInFlight) return;
	gitStatusInFlight = true;
	execFile(
		"git",
		["--no-optional-locks", "status", "--porcelain", "-b"],
		{ cwd: ctx.sessionManager.getCwd(), encoding: "utf8", timeout: GIT_STATUS_POLL_MS - 1000, signal },
		(error, stdout) => {
			if (signal.aborted) return;
			gitStatusInFlight = false;
			if (error) {
				// Not a repo, git missing, or cwd gone: nothing to show
				gitStatus = null;
			} else {
				let ahead = 0;
				let behind = 0;
				let changed = 0;
				let untracked = 0;
				let staged = 0;
				for (const line of stdout.split("\n")) {
					if (line.startsWith("##")) {
						ahead = Number(line.match(/\bahead (\d+)/)?.[1] ?? 0);
						behind = Number(line.match(/\bbehind (\d+)/)?.[1] ?? 0);
						continue;
					}
					if (line.length < 2) continue;
					const [x, y] = [line[0]!, line[1]!];
					if (x === "?") untracked++;
					else {
						if (x !== " ") staged++;
						if (y !== " " && y !== "?") changed++;
					}
				}
				gitStatus = { ahead, behind, changed, untracked, staged };
			}
			if (footerTui) footerTui.requestRender();
		},
	);
}

async function refreshBrowserStatus(signal: AbortSignal): Promise<void> {
	if (browserStatusInFlight) return;
	browserStatusInFlight = true;
	try {
		const active = await hasActiveBrowsers();
		if (!signal.aborted) browserActive = active;
	} catch {
		// Hide the icon when browser status is unknown.
		if (!signal.aborted) browserActive = false;
	} finally {
		if (!signal.aborted) {
			browserStatusInFlight = false;
			if (footerTui) footerTui.requestRender();
		}
	}
}

// Starship-style upstream status followed by the omp-style worktree status:
// " ↑1 ↓2 *1 ?2 +3", empty when the branch is synchronized and clean
function gitStatusSuffix(status: GitStatus): string {
	const parts: string[] = [];
	if (status.ahead > 0) parts.push(`↑${status.ahead}`);
	if (status.behind > 0) parts.push(`↓${status.behind}`);
	if (status.changed > 0) parts.push(`*${status.changed}`);
	if (status.untracked > 0) parts.push(`?${status.untracked}`);
	if (status.staged > 0) parts.push(`+${status.staged}`);
	return parts.length > 0 ? " " + parts.join(" ") : "";
}

function addEntryUsage(totals, entry): void {
	let usage;
	if (entry.type === "message") {
		if (entry.message.role === "assistant") usage = entry.message.usage;
		else if (entry.message.role === "toolResult") usage = entry.message.usage;
	} else if (entry.type === "branch_summary" || entry.type === "compaction" || entry.type === "usage") {
		usage = entry.usage;
	}
	if (!usage) return;
	totals.input += usage.input;
	totals.output += usage.output;
	totals.cost += usage.cost.total;
	totals.cacheRead += usage.cacheRead;
	totals.cacheWrite += usage.cacheWrite;
	if (entry.type === "message" && entry.message.role === "assistant") {
		const promptTokens = usage.input + usage.cacheRead + usage.cacheWrite;
		totals.latestCacheHitRate = promptTokens > 0 ? usage.cacheRead / promptTokens * 100 : undefined;
	}
}

function sessionTotals(ctx: ExtensionContext) {
	const manager = ctx.sessionManager;
	const entries = manager.getEntries();
	let totals = { input: 0, output: 0, cost: 0, cacheRead: 0, cacheWrite: 0, latestCacheHitRate: undefined as number | undefined };
	let start = 0;
	if (
		totalsCache?.manager === manager &&
		totalsCache.entryCount <= entries.length &&
		(totalsCache.entryCount === 0 || entries[totalsCache.entryCount - 1] === totalsCache.lastEntry)
	) {
		totals = { ...totalsCache.totals };
		start = totalsCache.entryCount;
	}
	for (let index = start; index < entries.length; index++) addEntryUsage(totals, entries[index]);
	totalsCache = {
		manager,
		entryCount: entries.length,
		lastEntry: entries[entries.length - 1],
		totals,
	};
	return totals;
}

// =============================================================================
// tok/s (always visible, resets to 0.0 per session; live while streaming,
// frozen at the last value when idle)
//
// The reading is a rolling average over the last ~15s of streaming, so a
// single burst or hiccup doesn't move it much. Only active streaming time
// counts toward the average: inter-sample gaps longer than MAX_GAP_MS are
// treated as downtime (pauses between tool calls, network stalls) and
// excluded, so a pause doesn't drag the reading toward 0.
// =============================================================================

function freezeTokPerSec(perSec: number): void {
	if (perSec < 0.1) return;
	lastTokPerSec = perSec >= 100 ? `${Math.round(perSec)}` : perSec.toFixed(1);
	streamFrozen = true;
}

function activeRatePerSec(samples: { t: number; chars: number }[]): number | null {
	// Average token rate over the active streaming time in the sample window.
	// Inter-sample gaps longer than MAX_GAP_MS are downtime and don't count
	// toward the denominator; returns null until MIN_ACTIVE_MS accumulates.
	let activeMs = 0;
	let chars = 0;
	for (let i = 1; i < samples.length; i++) {
		const gap = samples[i]!.t - samples[i - 1]!.t;
		if (gap <= MAX_GAP_MS) {
			activeMs += gap;
			chars += samples[i]!.chars - samples[i - 1]!.chars;
		}
	}
	if (activeMs < MIN_ACTIVE_MS || chars <= 0) return null;
	return (chars / CHARS_PER_TOKEN) / (activeMs / 1000);
}

function currentTokPerSec(): string {
	if (stream && streaming) {
		const perSec = activeRatePerSec(stream.samples);
		if (perSec !== null) freezeTokPerSec(perSec);
	}
	return lastTokPerSec;
}

// =============================================================================
// Rendering
// =============================================================================

function compactionIndicator(ctx: ExtensionContext): string {
	const manager = ctx.sessionManager;
	const leaf = manager.getLeafEntry();
	if (!leaf) return "";
	if (leaf === compactionCache?.leaf) return compactionCache.label;

	let count = 0;
	let latestTokens: number | undefined;
	// Walk only new entries when the branch extends, or rebuild on a branch switch.
	let entry: SessionEntry | undefined = leaf;
	while (entry) {
		if (entry === compactionCache?.leaf) {
			count += compactionCache.count;
			latestTokens ??= compactionCache.latestTokens;
			break;
		}
		if (entry.type === "compaction") {
			count++;
			latestTokens ??= Math.ceil(entry.summary.length / CHARS_PER_TOKEN);
		}
		entry = entry.parentId ? manager.getEntry(entry.parentId) : undefined;
	}
	const label = latestTokens === undefined ? "" : `compact×${count} ~${formatTokens(latestTokens)} tok`;
	compactionCache = { leaf, count, latestTokens, label };
	return label;
}

function justify(left: string, right: string, width: number, extra: string): string {
	let leftWidth = visibleWidth(left);
	const rightWidth = visibleWidth(right);
	const minPad = 2;
	if (extra) {
		const extraWidth = minPad + visibleWidth(extra);
		if (leftWidth + extraWidth + minPad + rightWidth <= width) {
			left += " ".repeat(minPad) + extra;
			leftWidth += extraWidth;
		}
	}
	if (leftWidth + minPad + rightWidth <= width) {
		return left + " ".repeat(width - leftWidth - rightWidth) + right;
	}
	const available = width - leftWidth - minPad;
	if (available > 0) {
		const truncatedRight = truncateToWidth(right, available, "");
		return left + " ".repeat(Math.max(0, width - leftWidth - visibleWidth(truncatedRight))) + truncatedRight;
	}
	return truncateToWidth(left, width, "...");
}

function footerState(ctx: ExtensionContext, footerData: FooterData): FooterState {
	const contextUsage = ctx.getContextUsage();
	const contextWindow = contextUsage?.contextWindow ?? ctx.model?.contextWindow ?? 0;
	const contextTokens = contextUsage?.tokens ?? null;
	const model = ctx.model;
	const level = ctx.thinkingLevel || "off";
	return {
		model: model?.id || "no-model",
		modelProvider: model && footerData.getAvailableProviderCount() > 1 ? `(${model.provider})` : "",
		reasoning: model?.reasoning ? (level === "off" ? "thinking off" : level) : "",
		cwd: formatCwd(ctx.sessionManager.getCwd(), process.env.HOME || process.env.USERPROFILE || ""),
		branch: footerData.getGitBranch(),
		gitStatus: gitStatus ? gitStatusSuffix(gitStatus).trim() : "",
		context: contextTokens === null
			? `?/${formatTokens(contextWindow)}`
			: `${contextTokens.toLocaleString("en-US")}/${formatTokens(contextWindow)}`,
		contextColor: contextTokens === null
			? "dim"
			: contextTokens >= ERROR_CTX_TOKENS || (contextWindow > 0 && contextTokens >= ERROR_CTX_FRACTION * contextWindow)
				? "error"
				: contextTokens >= WARN_CTX_TOKENS || (contextWindow > 0 && contextTokens >= WARN_CTX_FRACTION * contextWindow)
					? "warning"
					: "dim",
	};
}

function renderFooter(ctx: ExtensionContext, theme: Theme, footerData: FooterData, width: number): string[] {
	const lines: string[] = [];
	const state = footerState(ctx, footerData);

	// Line 1: workspace — π  folder ~/path  git branch + status  • session
	// Segments separated by exactly two spaces (no glyph delimiter).
	const segments: string[] = [];
	// fae-pi (π) renders double-width in the terminal, so pad it with one extra
	// space to keep the visible gap to the folder glyph at the two columns the
	// other segments get
	segments.push(theme.fg("accent", ICONS.pi) + " ");
	segments.push(theme.fg("dim", `${ICONS.folder} ${state.cwd}`));
	if (state.branch) {
		segments.push(theme.fg("success", `${ICONS.git} ${state.branch}${state.gitStatus ? ` ${state.gitStatus}` : ""}`));
	}
	if (browserActive) segments.push(theme.fg("warning", ICONS.browser));
	const sessionName = ctx.sessionManager.getSessionName();
	if (sessionName) segments.push(theme.fg("dim", `• ${sessionName}`));
	lines.push(truncateToWidth(segments.join("  "), width, theme.fg("dim", "...")));

	// Line 2 left: token/cost/context stats
	const { input, output, cost, cacheRead, cacheWrite, latestCacheHitRate } = sessionTotals(ctx);

	const parts: string[] = [];
	parts.push(theme.fg("dim", `↑${formatTokens(input)} ↓${formatTokens(output)}`));
	if ((cacheRead > 0 || cacheWrite > 0) && latestCacheHitRate !== undefined) {
		parts.push(theme.fg("dim", `CH${latestCacheHitRate.toFixed(1)}%`));
	}
	parts.push(theme.fg("dim", `$${cost.toFixed(3)}`));
	parts.push(theme.fg(state.contextColor, state.context));
	// Keep tok/s after the other core stats so it does not shift them
	parts.push(theme.fg("dim", `${currentTokPerSec()} tok/s`));
	const left = parts.join("  ");

	// Line 2 right: model + reasoning level
	let right = "";
	if (state.modelProvider) right += theme.fg("dim", `${state.modelProvider} `);
	right += theme.fg("accent", state.model);
	if (state.reasoning) right += theme.fg("dim", ` • ${state.reasoning}`);
	const compaction = compactionIndicator(ctx);
	lines.push(justify(left, right, width, compaction ? theme.fg("dim", compaction) : ""));

	// Line 3: extension statuses (only when set), same as built-in footer
	const statuses = footerData.getExtensionStatuses();
	if (statuses.size > 0) {
		const sorted = Array.from(statuses.entries())
			.sort(([a], [b]) => a.localeCompare(b))
			.map(([, text]) => sanitizeStatusText(text));
		lines.push(truncateToWidth(theme.fg("dim", sorted.join(" ")), width, theme.fg("dim", "...")));
	}

	return lines;
}

function enableFooter(ctx: ExtensionContext): void {
	disposeFooter?.();
	gitStatus = null; // clear any stale status from a previous session/cwd
	gitStatusInFlight = false;
	browserStatusInFlight = false;
	// Browser status is global, so keep the last result across session changes.
	ctx.ui.setFooter((tui, theme, footerData) => {
		footerTui = tui;
		const controller = new AbortController();
		const { signal } = controller;
		readState = () => footerState(ctx, footerData);
		const unsubscribe = footerData.onBranchChange(() => {
			refreshGitStatus(ctx, signal); // a branch switch usually means a fresh status too
			tui.requestRender();
		});
		refreshGitStatus(ctx, signal); // paint the git status as soon as it resolves
		refreshBrowserStatus(signal);
		gitStatusTimer = setInterval(() => refreshGitStatus(ctx, signal), GIT_STATUS_POLL_MS);
		browserStatusTimer = setInterval(() => refreshBrowserStatus(signal), BROWSER_STATUS_POLL_MS);
		disposeFooter = () => {
			if (signal.aborted) return;
			controller.abort();
			readState = undefined;
			footerTui = null;
			if (gitStatusTimer) {
				clearInterval(gitStatusTimer);
				gitStatusTimer = null;
			}
			if (browserStatusTimer) {
				clearInterval(browserStatusTimer);
				browserStatusTimer = null;
			}
			unsubscribe();
		};
		return {
			dispose: disposeFooter,
			invalidate: () => {},
			render: (width: number) => renderFooter(ctx, theme, footerData, width),
		};
	});
}

// =============================================================================
// Extension entry point
// =============================================================================

export default function (pi: ExtensionAPI) {
	preferences[enabledKey] ??= true;
	let unsubscribeState: (() => void) | undefined;
	pi.on("session_shutdown", () => {
		unsubscribeState?.();
		disposeFooter?.();
		disposeFooter = undefined;
	});

	pi.on("message_update", (event) => {
		const ev = event.assistantMessageEvent;
		if (ev.type !== "text_delta" && ev.type !== "thinking_delta") return;
		if (!stream || stream.messageTimestamp !== event.message.timestamp) {
			stream = { messageTimestamp: event.message.timestamp, startMs: Date.now(), chars: 0, samples: [] };
			streaming = true;
			streamFrozen = false;
		}
		stream.chars += ev.delta.length;
		const now = Date.now();
		stream.samples.push({ t: now, chars: stream.chars });
		while (stream.samples.length > 2 && now - stream.samples[0]!.t > SAMPLE_WINDOW_MS) stream.samples.shift();
		if (footerTui) footerTui.requestRender();
	});

	pi.on("message_end", () => {
		if (!streaming) return;
		streaming = false;
		// Freeze the final value: keep the last live reading, or fall back to the
		// stream's overall average when it was too short for a windowed one.
		// The fallback includes any brief downtime, but for such short streams
		// that's negligible.
		if (!streamFrozen && stream && stream.chars > 0) {
			const perSec = activeRatePerSec(stream.samples);
			if (perSec !== null) freezeTokPerSec(perSec);
			else {
				const elapsedMs = Date.now() - stream.startMs;
				if (elapsedMs > 0) freezeTokPerSec((stream.chars / CHARS_PER_TOKEN) / (elapsedMs / 1000));
			}
		}
		if (footerTui) footerTui.requestRender();
	});

	const rerender = () => {
		if (footerTui) footerTui.requestRender();
	};
	pi.on("model_select", rerender);
	pi.on("thinking_level_select", rerender);
	pi.on("session_info_changed", rerender);
	pi.on("session_tree", rerender);
	// Re-render right after /compact: getContextUsage() flips to tokens: null
	// (displayed ?/1.0M) and session_info_changed does not fire for compaction
	pi.on("session_compact", rerender);

	pi.on("session_start", (_event, ctx) => {
		lastTokPerSec = "0.0"; // fresh session starts at 0.0, not a stale frozen value
		totalsCache = undefined;
		compactionCache = undefined;
		unsubscribeState = pi.events.on(FOOTER_STATE_REQUEST, (reply: (state: FooterState | null) => void) => {
			reply(readState?.() ?? null);
		});
		if (preferences[enabledKey] && ctx.mode === "tui") enableFooter(ctx);
	});

	function toggleFooter(ctx: ExtensionContext) {
		preferences[enabledKey] = !preferences[enabledKey];
		if (preferences[enabledKey]) enableFooter(ctx);
		else ctx.ui.setFooter(undefined);
		return preferences[enabledKey] ? "Custom footer enabled" : "Default footer restored";
	}
	pi.registerCommand("footer", {
		description: "Toggle the custom footer and remote browser status",
		handler: async (_args, ctx) => {
			if (ctx.mode !== "tui") return;
			ctx.ui.notify(toggleFooter(ctx), "info");
		},
	});
}
