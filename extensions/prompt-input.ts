import { fileURLToPath } from "node:url";
import type { ExtensionAPI } from "@earendil-works/pi-coding-agent";

export default function (pi: ExtensionAPI) {
  pi.on("input", (event) => {
    if (event.source === "extension") return;

    const match = event.text.match(/^\/(fix-stack|goal|handoff|implement|q|worktree)(?:\r\n|\s)([\s\S]*)$/);
    if (!match) return;

    const [, name, input] = match;
    const command = pi.getCommands().find((command) => command.name === name);
    const path = fileURLToPath(new URL(`../prompts/${name}.md`, import.meta.url));
    if (command?.source !== "prompt" || command.sourceInfo.path !== path) return;

    // Close the quote before trailing backslashes so they cannot escape it.
    // Pi keeps the unquoted suffix in the same argument.
    const argument = input.replaceAll("'", "\\'").replace(/(?<!\\)\\*$/, "'$&");
    return {
      action: "transform",
      text: `/${name} '${argument}`,
    };
  });
}
