// Solves every 5 fps frame once. Scenes and tools/scan_test.py read the results.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PixelArt } from "../../typescript/src/extras/PixelArt.ts";
import { ByteEncoder, type Version } from "../../typescript/src/furious-qr.ts";
import { geometry, type Style, stencilFor, VERSION } from "./picture.ts";
import { CACHE, messageAt, SOURCE } from "./source.ts";

const RESERVES = [0, 3, 6, 9, 13];
const VERSIONS = [6, VERSION, 20]; // compared when picking a size
const SIZE_STEP = 4; // size_* only has every 4th frame

mkdirSync(CACHE, { recursive: true });
// Decoding is the slow part, so scale to every version in one pass.
const scales = VERSIONS.map((v, i) => {
  const { w, h } = geometry(v);
  return `[s${i}]scale=${w}:${h}:flags=bilinear[o${i}]`;
});
execFileSync("ffmpeg", [
  ...["-v", "error", "-y", "-i", SOURCE, "-an", "-filter_complex"],
  `fps=5,split=${VERSIONS.length}${VERSIONS.map((_, i) => `[s${i}]`).join("")};${scales.join(";")}`,
  ...VERSIONS.flatMap((v, i) =>
    ["-map", `[o${i}]`, "-pix_fmt", "gray", "-f", "rawvideo"].concat(join(CACHE, `gray_${v}.bin`)),
  ),
]);
const grayOf = (version: number) => {
  const { w, h } = geometry(version);
  const raw = readFileSync(join(CACHE, `gray_${version}.bin`));
  return Array.from({ length: raw.length / (w * h) }, (_, f) =>
    raw.subarray(f * w * h, (f + 1) * w * h),
  );
};
const total = grayOf(VERSION).length;
const texts = Array.from({ length: total }, (_, f) => messageAt(f / 5));

const wrong: Record<string, number> = {};
function solve(name: string, style: Style, reserve: number, version = VERSION, step = 1) {
  const gray = grayOf(version);
  const frames: Uint8Array[] = [];
  let art: PixelArt | null = null;
  let n = 0;
  for (let f = 0; f < total; f += step) {
    const st = stencilFor(gray[f], style, version);
    art ??= new PixelArt(st, reserve);
    art.weightedStencil = st;
    const m = art
      .build(new ByteEncoder(texts[f]), { version: version as Version, ecl: 0, mask: 0 })
      .matrix.map((v) => v & 1);
    for (let i = 0; i < m.length; i++) if (st[i] >> 1 && (st[i] & 1) !== m[i]) n++;
    frames.push(m);
  }
  wrong[name] = n / frames.length;
  writeFileSync(join(CACHE, `${name}.bin`), Buffer.concat(frames));
}

solve("solid", "solid", 3);
for (const r of RESERVES) solve(`reserve_${r}`, "pattern", r);
for (const v of VERSIONS) if (v !== VERSION) solve(`size_${v}`, "pattern", 3, v, SIZE_STEP);
writeFileSync(join(CACHE, "texts.json"), JSON.stringify(texts));
writeFileSync(join(CACHE, "wrong.json"), JSON.stringify(wrong));
console.log(`${total} frames, wrong picture squares per frame:`, wrong);
