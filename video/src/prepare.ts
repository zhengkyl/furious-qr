// Solves every 5 fps frame once. Scenes and tools/scan_test.py read the results.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PixelArt } from "../../typescript/src/extras/PixelArt.ts";
import { ByteEncoder } from "../../typescript/src/furious-qr.ts";
import { details, IMG_H, IMG_W, paintPatterns, solve2024, stencilFor } from "./legacy.ts";
import { CACHE, messageAt, sourceFrames } from "./source.ts";

const RESERVES = [0, 3, 6, 9, 13];

mkdirSync(CACHE, { recursive: true });
const gray = sourceFrames(5, IMG_W, IMG_H);
const texts = gray.map((_, f) => messageAt(f / 5));
const plain = gray.map((g) => stencilFor(g, "plain"));
const pattern = gray.map((g) => stencilFor(g, "pattern"));

const wrong: Record<string, number> = {};
function save(
  name: string,
  stencils: Uint8Array[],
  solve: (st: Uint8Array, f: number) => Uint8Array,
) {
  let n = 0;
  const frames = stencils.map((st, f) => {
    const m = solve(st, f);
    for (let i = 0; i < m.length; i++) if (st[i] >> 1 && (st[i] & 1) !== m[i]) n++;
    return m;
  });
  wrong[name] = n / frames.length;
  writeFileSync(join(CACHE, `${name}.bin`), Buffer.concat(frames));
}

const old = (st: Uint8Array, f: number) => paintPatterns(solve2024(texts[f], st).matrix, st);
save("2024_plain", plain, old);
save("2024_pattern", pattern, old);
for (const reserve of RESERVES) {
  const art = new PixelArt(pattern[0], reserve);
  save(`reserve_${reserve}`, pattern, (st, f) => {
    art.weightedStencil = st;
    return art.build(new ByteEncoder(texts[f]), { ...details }).matrix.map((v) => v & 1);
  });
}
writeFileSync(join(CACHE, "gray.bin"), Buffer.concat(gray));
writeFileSync(join(CACHE, "texts.json"), JSON.stringify(texts));
writeFileSync(join(CACHE, "wrong.json"), JSON.stringify(wrong));
console.log(`${gray.length} frames, wrong picture squares per frame:`, wrong);
