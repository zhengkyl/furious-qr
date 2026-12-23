import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const ROOT = join(import.meta.dirname, "..");
export const SOURCE = join(ROOT, "assets/bad_apple.mp4");
export const CACHE = join(ROOT, "cache");
export const OUT = join(ROOT, "out");

// Gray frames of the source video, sampled at fps, scaled like the example did.
export function sourceFrames(
  fps: number,
  w: number,
  h: number,
  start = 0,
  dur?: number,
  flags = "bilinear",
): Uint8Array[] {
  const raw = execFileSync(
    "ffmpeg",
    ["-v", "error", "-ss", String(start), ...(dur ? ["-t", String(dur)] : [])].concat([
      "-i",
      SOURCE,
      "-an",
      "-vf",
      `fps=${fps},scale=${w}:${h}:flags=${flags}`,
      "-pix_fmt",
      "gray",
      "-f",
      "rawvideo",
      "-",
    ]),
    { maxBuffer: 2 ** 31 - 1 },
  );
  const frames: Uint8Array[] = [];
  for (let i = 0; i + w * h <= raw.length; i += w * h) frames.push(raw.subarray(i, i + w * h));
  return frames;
}

// The per-frame messages live in the original example, so read them from git
// history instead of keeping a second copy.
let lyrics: { from: number; to: number; text: string }[] | null = null;
export function messageAt(seconds: number): string {
  if (!lyrics) {
    const src = execFileSync("git", ["show", "1c9cff6^:examples/bad_apple.rs"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    lyrics = [...src.matchAll(/^\s+(\d+)\.\.=(\d+) => "(.*)",$/gm)].map((m) => ({
      from: +m[1],
      to: +m[2],
      text: m[3],
    }));
  }
  const ds = Math.floor(seconds * 10);
  const hit = lyrics.find((l) => ds >= l.from && ds <= l.to) ?? lyrics[0];
  return hit.text;
}

export const readCache = (name: string) => readFileSync(join(CACHE, name));
