import { join } from "node:path";
import { readFileSync } from "node:fs";
import { buildBlueprint } from "../../typescript/src/extras/blueprint.ts";
import { iterateMostlyDataModules, Module } from "../../typescript/src/furious-qr.ts";
import { type Ctx, INK, type Role } from "./engine.ts";
import { contentBytes, QR } from "./legacy.ts";
import { readCache, ROOT } from "./source.ts";

const loaded = new Map<string, Buffer>();
// One solved 5 fps frame, dark = 1
export function frame(name: string, f: number): Uint8Array {
  if (!loaded.has(name)) loaded.set(name, readCache(`${name}.bin`));
  const buf = loaded.get(name)!;
  const total = buf.length / (QR * QR);
  const i = Math.min(total - 1, Math.max(0, Math.floor(f)));
  return buf.subarray(i * QR * QR, (i + 1) * QR * QR);
}
export const messages = (): string[] => JSON.parse(readCache("texts.json").toString());

export const measured = JSON.parse(readFileSync(join(ROOT, "data/measured.json"), "utf8")) as {
  frames: number;
  wrong: Record<string, number>;
  camera: Record<string, number>;
  opencv_2024_plain: { found: number; read: number; perFrame: string };
  opencv_2024_pattern: { found: number; read: number; perFrame: string };
};

export type Layout = {
  n: number;
  role: (Role | "f")[]; // f = function pattern
  flags: Uint8Array; // Module flags
  order: number[]; // data module positions in placement order
  rank: Int32Array; // inverse of order, -1 for function patterns
  byteCount: number;
};

export function layoutOf(version: number, ecl: 0 | 1 | 2 | 3, messageLen: number): Layout {
  const bp = buildBlueprint(version, ecl, 0);
  const n = bp.width;
  const role: (Role | "f")[] = Array(n * n).fill("f");
  const flags = new Uint8Array(n * n);
  const rank = new Int32Array(n * n).fill(-1);
  const order: number[] = [];
  for (let i = 0; i < n * n; i++) flags[i] = bp.matrix[i] & 0xff;
  iterateMostlyDataModules(n, (x, y) => {
    const pos = y * n + x;
    if (flags[pos] !== Module.DATA) return;
    const key = (bp.matrix[pos] >>> 8) - 1;
    const block = key >> 8;
    const byte = key & 0xff;
    const k = bp.messagePerG1 + (block < bp.g1Blocks ? 0 : 1);
    // the message is assumed to fit in the first block
    role[pos] = byte >= k ? "e" : block === 0 && byte < messageLen ? "m" : "p";
    rank[pos] = order.length;
    order.push(pos);
  });
  return { n, role, flags, order, rank, byteCount: bp.numBytes };
}
export const layout13 = (msg: string) => layoutOf(13, 0, contentBytes(msg).length);

const snap = (v: number) => Math.round(v);

export type Fill = string | null | undefined;

// Draws an n * n grid. (cx, cy) is its center, s the module size, turn is in
// quarter turns clockwise. fill returns the color of a module, or null for none.
export function grid(
  c: Ctx,
  n: number,
  cx: number,
  cy: number,
  s: number,
  turn: number,
  fill: (i: number, x: number, y: number) => Fill,
  scaleOf?: (i: number) => number,
) {
  c.save();
  // whole pixels, or hairline seams show between squares
  c.translate(snap(cx), snap(cy));
  const settled = Math.abs(turn - Math.round(turn)) < 1e-6;
  const q = ((Math.round(turn) % 4) + 4) % 4;
  if (!settled) c.rotate((turn * Math.PI) / 2);
  const bleed = settled ? 0 : 0.35;
  const o = (-n * s) / 2;
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const i = y * n + x;
      const col = fill(i, x, y);
      if (!col) continue;
      let gx = x;
      let gy = y;
      if (settled) {
        if (q === 1) [gx, gy] = [n - 1 - y, x];
        else if (q === 2) [gx, gy] = [n - 1 - x, n - 1 - y];
        else if (q === 3) [gx, gy] = [y, n - 1 - x];
      }
      c.fillStyle = col;
      const k = scaleOf ? scaleOf(i) : 1;
      if (k === 1) c.fillRect(o + gx * s, o + gy * s, s + bleed, s + bleed);
      else if (k > 0) {
        const m = ((1 - k) * s) / 2;
        c.fillRect(o + gx * s + m, o + gy * s + m, s * k, s * k);
      }
    }
  }
  c.restore();
}

export const bw = (m: Uint8Array) => (i: number) => (m[i] ? INK : null);

export function mix(a: string, b: string, t: number): string {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const h = (s: string) => {
    const v = s.length === 4 ? s.replace(/[0-9a-f]/gi, "$&$&") : s;
    return [1, 3, 5].map((i) => parseInt(v.slice(i, i + 2), 16));
  };
  const [p, q] = [h(a), h(b)];
  return `rgb(${p.map((v, i) => Math.round(v + (q[i] - v) * t)).join(",")})`;
}

export const HERO = 280; // the frame the teaching scenes are built around
// Short enough that the first block can still reach every square of the picture.
export const MSG = "apple";
