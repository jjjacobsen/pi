import type { ExtensionContext } from "@earendil-works/pi-coding-agent";
import { modelKey } from "./worker-model";

export async function discoverImageModels(ctx: ExtensionContext) {
  const models = await ctx.modelRegistry.getAvailableOfType("image", undefined, { signal: ctx.signal });
  if (!models.length) throw new Error("No image models available. Configure an image provider with /login");
  return [...models].sort((a, b) => modelKey(a).localeCompare(modelKey(b)));
}

export function imageFormat(bytes: Buffer) {
  if (bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return { extension: "png", mimeType: "image/png" };
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { extension: "jpg", mimeType: "image/jpeg" };
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") return { extension: "webp", mimeType: "image/webp" };
  if (["GIF87a", "GIF89a"].includes(bytes.toString("ascii", 0, 6))) return { extension: "gif", mimeType: "image/gif" };
  throw new Error("Unsupported image format (expected PNG, JPEG, WebP, or GIF)");
}
