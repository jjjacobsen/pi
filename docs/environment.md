# Environment dependencies

Install or configure only what you use

## API keys and authentication

- Pi provider login for chat and worker models
- `EXA_API_KEY`
- `OPENROUTER_API_KEY` or Pi OpenRouter login
- `OPENCODE_API_KEY`
- `TYPESAFE_API_KEY`
- `X_BEARER_TOKEN` and X OAuth for bookmarks
- `DISCORD_BOT_TOKEN`
- `gh auth login`

## Tools and packages

- Pi 1.8.0 or newer
- mise
- Node.js 24.22.1, pinned in `mise.toml`, and npm
- Bash and Git
- agent-browser and Chrome/Chromium
- agent-device (latest) for the device worker, plus Android SDK platform-tools (`adb`) and a prepared dedicated Android emulator
- Pi Voice (`pi install npm:@earendil-works/pi-voice`) and FFmpeg for remote voice
- lazygit
- Neovim
- PipeWire on Linux or `afplay` on macOS
- `xdg-open` on Linux or `open` on macOS
- GitHub CLI (`gh`)

### Pi on Omarchy

If `command -v pi` reports `/usr/bin/pi` and `pacman -Qo /usr/bin/pi` confirms
`pi-coding-agent` owns it, skip the README's mise Pi install step. Keep mise for
repository development tools. Update Pi through the system package manager
The package ships `CHANGELOG.md`, `README.md`, `docs/`, and `examples/` under
`/usr/lib/pi-coding-agent`

## Dedicated desktop worker

For the Raspberry Pi 5 on Debian ARM64, run `ssh -T pi5 'sudo -n bash -s' < scripts/pi5-desktop.sh` from this clone. This enables a private Xvfb/Openbox desktop at boot, with no network listener. On the worker, run `sudo -u pi-desktop pi-desktop COMMAND` to launch an app or use `xdotool` for input. Capture the desktop with `sudo -u pi-desktop pi-desktop screenshot > /tmp/worker-screen.png` and inspect the PNG. Do not target the host login display. The separate desktop account is not a sandbox for untrusted code

For browser tasks use the Pi browser tool with headless `agent-browser`. For Android tasks use a worker with a supported emulator host and a dedicated AVD. The Google Android Emulator does not ship a Linux ARM64 host build for the Pi 5

## Browser and device workers

Keep the CLIs shared through mise so workers can use them from any project
The existing browser setup uses `npm:agent-browser` in global mise settings.
Use version 0.43.0 or newer so subsequent commands can omit launch flags without
resetting them

On Hyprland 0.56, add this [window rule](https://wiki.hypr.land/configuring/core/rules/window-rules/)
after the defaults in `~/.config/hypr/hyprland.lua` before using headed mode:

```lua
hl.window_rule({
  name = "pi-agent-browser",
  match = { class = "^pi-agent-browser$" },
  no_initial_focus = true,
  focus_on_activate = false,
  no_follow_mouse = true,
})
```

Only new headed launches with `--args "--class=pi-agent-browser"` match.
The rule blocks initial focus, browser activation requests, and hover focus.
Click the window or select it with a window shortcut to focus it yourself.
Existing windows keep their original class. Personal browser windows are not affected

Install the reviewed device CLI the same way, outside this package's npm dependencies

```bash
mise use -g npm:agent-device@latest
mise x -- agent-device --version
```

This version is verified against npm's `latest` tag and Callstack's
[installation guide](https://agent-device.dev/docs/installation). It requires
Node.js 22.12 or newer. This repo's Node.js version meets that requirement
Do not install a newer mutable version without review

Before the first delegated task, prepare the dedicated emulator and run
`mise x -- agent-device doctor` yourself. This setup check is not automatic
Keep `adb` and the Android SDK available in Pi's environment, using the existing
`ANDROID_HOME` or `ANDROID_SDK_ROOT` configuration where required. Do not change
physical devices. Device calls require an explicit `emulator-NNNN` serial
The first Android snapshot can install or update the bundled helper APK on
that emulator. The worker opts out of the separate headless test keyboard
No cloud account or extra API key is needed for local emulator control

Pi inherits CLI availability when it starts. Restart Pi from a mise-enabled
shell if it cannot find a newly installed CLI. Otherwise `/reload` loads the new
extension. Select `/device-model`, then `/device-thinking`. Worker settings are
saved at `<agent_dir>/device-model.json`, normally `~/.pi/agent/device-model.json`
The package already registers all of `./extensions`, so no new resource entry
is needed. Browser and device screenshot evidence uses Pi's built-in image
resize and native tool images, with no extra package. Previews need a model
with image input and terminal image support for inline display. Saved image
paths still work without inline display. Images can contain private data and
go to both selected model providers

## Remote browser

`/remote` needs Pi 1.5.0 or newer for session replacement lifecycle events, the Tailscale
CLI in Pi's PATH, a connected local Tailscale daemon with an IPv4 address, and a
browser device on the same tailnet. Tailnet ACLs or grants must permit that
device to reach the host's selected port. Each start uses a new available port
QR display also needs the local `qrencode` command in Pi's PATH. Without it,
the text link still works. No QR data goes to a network service or file
The non-blocking QR widget needs enough terminal space for the whole code and
editor. `/remote hide` hides it without stopping access. Browser connection
also hides it
Text, images, and Changes need no extra npm package, API key, environment
variable, or system service
The read-only Changes viewer needs Git in Pi's PATH and a repository in the
current session directory. It uses the same authenticated listener and reads
only changed files in that repository. No GitHub service or credentials are
needed. Refresh after file changes. Missing repositories, binary files, deleted
source, symbolic links, and size limits show messages instead of content
Image input uses Pi's built-in resize helper. Select a model with image input
and keep `images.blockImages` false. The Image button uses the native file
picker, without forced camera capture. Image paste depends on what the browser
and OS expose in the clipboard. PNG, JPEG, and WebP are supported, with up to
five images per message from multiple selection or paste. Native browser image
and canvas APIs resize originals over 10 MiB before upload, without extra
dependencies. Each uploaded image must fit the server's 10 MiB limit. Image
prompt JSON has a 70 MiB limit, including base64 and up to 64 KiB of text
Images that the browser cannot decode or resize stay unsent with an error
Submitted images go to the model provider and normal Pi session storage

After an extension update, run `/reload` and refresh the browser page. If the
listener code changed, including when you add remote voice back, run `/remote off`,
then `/remote` and open the new link. `/reload` does not replace an active listener

<a id="remote-voice-setup"></a>

Remote voice needs browser HTTPS, microphone permission, and MediaRecorder support
for WebM/Opus or MP4, including Safari's MP4 recording. HTTP over Tailscale is
not a secure browser context and cannot use the microphone
The host needs `ffmpeg` in Pi's PATH, or `PI_VOICE_FFMPEG_PATH` set to its
executable path, as supported by Pi Voice. On macOS, Homebrew's
`/opt/homebrew/bin/ffmpeg` works through PATH. On Linux, the distribution's
`ffmpeg` works through PATH. Restart Pi after changing its environment
Install Pi Voice with `pi install npm:@earendil-works/pi-voice`
Remote voice uses its public transcribe-cpp module at
`<agent_dir>/npm/node_modules/transcribe-cpp/dist/index.js` and the matching
native runtime installed by npm. Git installs are not supported
`<agent_dir>` comes from Pi's `getAgentDir()`, normally `~/.pi/agent`, with
`PI_CODING_AGENT_DIR` as the override. It reads `<agent_dir>/pi-voice.json`
version 1 with `backend.type: transcribe-cpp`, a readable local `model.path`,
and `transcriptionLanguage`. Select and download the model through
`/voice-settings` first. Settings are read for each request
No Pi Voice source is imported or changed, and no model is downloaded by remote
Other backends fail with an error. The separate remote model adds memory use
and load time, with one remote request at a time and disposal after each request
Voice has no imposed recording duration, audio byte cap, upload deadline, FFmpeg
deadline, or processing timeout. Encoded uploads stream to disk, and FFmpeg writes
the full decoded PCM to disk before inference. Allow disk space for both files
Browser recording memory, host RAM/disk, runtime buffer limits, and model limits
still apply. PCM needs 64,000 bytes per second, about 38.4 MB for ten minutes,
plus native model compute memory. The native call borrows a full Float32Array
The current Parakeet Unified model reports no audio-length cap through the public
API, but its offline full-attention pass can exhaust memory on long recordings
Other models can have input or output limits. See the upstream
[audio input limits](https://github.com/handy-computer/transcribe.cpp/blob/main/docs/input-limits.md)
Native model loading has no abort API. Cancellation waits for load to finish,
then disposes the model before another request can start
Cancel voice during recording discards audio without upload. Leaving the page,
connection loss, or session replacement also discards recording
Stop recording uploads once, appends the transcript to current typed text, and
never sends it. Temporary host audio files are removed after processing
Audio never enters Pi history. Transcript text enters normal Pi history only
when the user presses Send

Load this extension globally to keep access working when a terminal session
switch enters another working directory. If the replacement runtime does not
load it, the listener cannot bind to that session and shows a transition status
until the extension loads again or the process exits

Private browser HTTPS works without Serve when Tailscale HTTPS certificates
are already enabled and the current OS user can run `tailscale cert` for this
node's MagicDNS name. The extension captures PEM output in memory, not files.
The Tailscale daemon can issue and cache certificates in its own state directory
It does not change MagicDNS, tailnet HTTPS settings, daemon permissions, Serve,
or Funnel configuration. On the current host, certificate output to stdout was
verified without configuring Serve

If HTTPS is not enabled, `/remote` uses HTTP bound only to the Tailscale IP and
warns that this is not browser HTTPS. Tailscale still encrypts transport between
devices. Browsers show an insecure HTTP origin. Do not publish or proxy this
listener to another network
For browser HTTPS, the tailnet owner must explicitly enable MagicDNS and HTTPS
certificates, then permit the local user to obtain the node's certificate.
Certificate issuance publishes the node's DNS name in public certificate
transparency logs. See [Tailscale HTTPS setup](https://tailscale.com/docs/how-to/set-up-https-certificates)
If certificate retrieval fails on an enabled node, startup fails with no HTTP
fallback. Long-running listeners do not renew certificates, so stop and restart
before certificate expiry

Keep the displayed link and QR code private and stop access when finished. Prompts and tool
output can contain private data. The browser has full prompt control, not a
sandbox. The extension writes no extra session data or credentials to this repo
Normal Pi session persistence is unchanged. The browser keeps its credential in
same-tab `sessionStorage` so refresh restores access, with caching disabled and
no cookies or `localStorage`. A new private link replaces the old credential
Phone sleep or a network change can pause polling. Polling retries automatically
Reconnect or refresh also works. None of these paths resend prompts or commands
Tab closure or mobile OS eviction can require the private terminal link again,
but does not stop Pi or the listener. Session replacement and reload keep the
same listener, link, and browser credential. `/remote off` and process exit close
access and invalidate the link

Type a command or use the `/` button beside the composer. Remote commands are
new, resume, reload, compact, commit, commit-and-push, and status
Commit and status need their matching extensions loaded in each runtime
They use the same Git, model, provider credentials, and terminal requirements
as their terminal commands, with no new dependencies or credentials
New, reload, and resume use Pi's supported command-context methods. Resume lists
saved sessions in the current working directory and honors the active session
storage directory. Compact accepts optional summary instructions
Commands require idle Pi. Progress and the latest expandable result come from
state polling, not a long command request. Results are kept only in process
memory, not in the model conversation or a database. Other commands are rejected
Terminal confirmation dialogs still need the terminal. Do not retry a command
after a network error until you check its result and the current session

## Pi worker sync

The [defaults and worker sync bootstrap](pi-settings.md) needs `uv` and
`/usr/bin/python3` (3.10 or later). Laptop sync also needs systemd user units,
`/usr/bin/uv`, the generated Omarchy palette at
`~/.local/state/omarchy/current/theme/pi.json`, and non-interactive SSH with
verified host keys. Workers use `/usr/bin/python3` over SSH and need no sync
script install. Both sides use the default Pi agent directory, `~/.pi/agent`,
and need their [own role file](pi-settings.md#private-backup) in
`~/.config/pi-worker-sync/`

Optional [standalone worker updates](pi-settings.md#standalone-linux-arm64-worker-updates)
need Linux ARM64, Bash, sudo, curl, GNU tar and coreutils, and direct HTTPS access
to the [official Pi releases](https://github.com/earendil-works/pi/releases).
They use `/usr/local/sbin/pi-standalone-update`, `/usr/local/bin/pi`, and the
version directories under `/usr/local/lib/pi-coding-agent/`

## Local resources

- Obsidian vault: `~/Documents/obsidian`
- Obsidian organizer: `~/Projects/obsidian-organize`
- Anki source notes: `~/Projects/memory`
- TypeSafe skill: `~/.agents/skills/typesafe-ai`
- Remote voice: Pi Voice transcription model, downloaded through `/voice-settings`
