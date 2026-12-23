// Checks the TypeScript port in legacy.ts against the published fuqr 1.0.0 crate.
//
// cargo build --release --manifest-path tools/fuqr-1.0.0/Cargo.toml
// node src/verify.ts tools/fuqr-1.0.0/target/release/fuqr-reference
import { spawnSync } from "node:child_process";
import { QR, solve2024, stencilFor, type Style } from "./legacy.ts";
import { IMG_H, IMG_W } from "./legacy.ts";
import { messageAt, sourceFrames } from "./source.ts";

const gray = sourceFrames(0.5, IMG_W, IMG_H);
const cases = gray.flatMap((g, i) =>
  (["plain", "pattern"] as Style[]).map((s) => ({ text: messageAt(i * 2), st: stencilFor(g, s) })),
);
const input = Buffer.concat(
  cases.flatMap(({ text, st }) => {
    const t = Buffer.from(text);
    const len = Buffer.alloc(2);
    len.writeUInt16LE(t.length);
    return [len, t, Buffer.from(st)];
  }),
);
const res = spawnSync(process.argv[2], { input, maxBuffer: 2 ** 30 });
if (res.status !== 0) throw new Error(String(res.stderr));
let same = 0;
cases.forEach(({ text, st }, i) => {
  const want = res.stdout.subarray(i * QR * QR, (i + 1) * QR * QR);
  if (Buffer.compare(Buffer.from(solve2024(text, st).matrix), want) === 0) same++;
});
console.log(`${same}/${cases.length} matrices identical to fuqr 1.0.0`);
if (same !== cases.length) process.exit(1);
