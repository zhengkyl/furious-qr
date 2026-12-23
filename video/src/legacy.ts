// TypeScript port of the solver behind the 2024 videos (fuqr 1.0.0, src/qart.rs
// and examples/bad_apple.rs, both removed in 1c9cff6). `node src/verify.ts`
// checks its output against the published crate.
import { buildBlueprint } from "../../typescript/src/extras/blueprint.ts";
import {
  buildBlank,
  ByteEncoder,
  generatorPolynomial,
  iterateMostlyDataModules,
  Module,
  polynomialRemainder,
} from "../../typescript/src/furious-qr.ts";

export const VERSION = 13;
export const QR = VERSION * 4 + 17; // 69
export const PAD_L = 2;
export const PAD_R = 2;
export const IMG_W = QR - (PAD_L + PAD_R); // 65
export const IMG_H = ((IMG_W * 3) / 4) | 1; // 49
export const PAD_T = (QR - IMG_H) / 2 - 1; // 9

export const details = { version: VERSION, ecl: 0, mask: 0 } as const;
export const layout = buildBlueprint(VERSION, 0, 0);
export const BLOCKS = layout.blocks; // 4
export const K = layout.messagePerG1; // 107 message bytes per block
export const R = layout.ecPerBlock; // 26 ec bytes per block
const N = K + R;

export const mask0 = (x: number, y: number) => (x + y) % 2 === 0;

// The picture is stored rotated 90 degrees ccw, so image (x, y) lands here.
export const imgToQr = (x: number, y: number) =>
  [y + PAD_T, QR - 1 - (x + PAD_L)] as [number, number];

export type Style = "plain" | "pattern";

export function pictureBit(dark: boolean, x: number, y: number, style: Style): boolean {
  if (style === "plain") return dark;
  return dark
    ? (x + y) % 6 !== 0 || (IMG_W - 1 - x + y) % 6 !== 0
    : x % 6 === y % 6 || x % 6 === (IMG_W - 1 - y) % 6;
}

// gray is IMG_W * IMG_H. Values are (weight << 1) | bit, like PixelArt stencils.
export function stencilFor(gray: Uint8Array, style: Style): Uint8Array {
  const out = new Uint8Array(QR * QR);
  for (let y = 0; y < IMG_H; y++) {
    for (let x = 0; x < IMG_W; x++) {
      const [qx, qy] = imgToQr(x, y);
      const on = pictureBit(gray[y * IMG_W + x] < 127, x, y, style);
      out[qy * QR + qx] = (127 << 1) | +on;
    }
  }
  return out;
}

// Module position of every (block, bit), msb first.
export const bitPos: Int32Array[] = Array.from({ length: BLOCKS }, () =>
  new Int32Array(N * 8).fill(-1),
);
{
  const seen = new Uint32Array(BLOCKS * 256);
  iterateMostlyDataModules(QR, (x, y) => {
    const v = layout.matrix[y * QR + x];
    if ((v & 0xff) !== Module.DATA) return;
    const key = (v >> 8) - 1;
    if (key < 0) return;
    const block = key >> 8;
    const byte = key & 0xff;
    bitPos[block][byte * 8 + seen[key]++] = y * QR + x;
  });
}

export const getBit = (a: Uint8Array, i: number) => (a[i >> 3] >> (7 - (i & 7))) & 1;

export type Step = { bit: number; vec: Uint8Array };

// The elimination never looks at pixel values, only at which bits are wanted.
// So its steps are shared by every frame with the same content length.
export function eliminate(wanted: Uint8Array): { steps: Step[]; missed: number[] } {
  const divisor = generatorPolynomial(R);
  const basis: (Uint8Array | null)[] = [];
  for (let i = 0; i < K * 8; i++) {
    const v = new Uint8Array(N);
    v[i >> 3] = 0x80 >> (i & 7);
    v.set(polynomialRemainder(v.subarray(0, K), divisor), K);
    basis.push(v);
  }
  const steps: Step[] = [];
  const missed: number[] = [];
  for (let i = 0; i < wanted.length; i++) {
    if (!wanted[i]) continue;
    let found: Uint8Array | null = null;
    for (let b = 0; b < basis.length; b++) {
      const v = basis[b];
      if (!v || !getBit(v, i)) continue;
      if (found) for (let k = 0; k < N; k++) v[k] ^= found[k];
      else {
        found = v;
        basis[b] = null;
      }
    }
    if (found) steps.push({ bit: i, vec: found });
    else missed.push(i);
  }
  return { steps, missed };
}

const cache = new Map<number, ReturnType<typeof eliminate>[]>();

export type Solved = {
  matrix: Uint8Array; // 1 = dark, exactly what the solver produced
  blocks: Uint8Array[];
  contentBits: number;
  plans: ReturnType<typeof eliminate>[];
};

export function contentBytes(text: string): Uint8Array {
  const bytes: number[] = [];
  let buf = 0;
  let len = 0;
  const push = (v: number, n: number) => {
    for (let i = n - 1; i >= 0; i--) {
      buf = (buf << 1) | ((v >> i) & 1);
      if (++len === 8) {
        bytes.push(buf);
        buf = len = 0;
      }
    }
  };
  new ByteEncoder(text).encode(VERSION, push);
  push(0, 4); // terminator, which also byte aligns a 4 + 16 bit header
  return Uint8Array.from(bytes);
}

// Every block before solving, padded with one repeated byte.
export function startBlocks(content: Uint8Array): Uint8Array[] {
  if (content.length > K) throw new Error("content must fit in the first block");
  return Array.from({ length: BLOCKS }, (_, b) => {
    const msg = new Uint8Array(K).fill(0b1110_1100);
    if (b === 0) msg.set(content);
    const out = new Uint8Array(N);
    out.set(msg);
    out.set(polynomialRemainder(msg, generatorPolynomial(R)), K);
    return out;
  });
}

export function solve2024(text: string, stencil: Uint8Array): Solved {
  const content = contentBytes(text);
  const blocks = startBlocks(content);

  const locked = (b: number, i: number) => b === 0 && i < content.length * 8;
  let plans = cache.get(content.length);
  if (!plans) {
    plans = blocks.map((_, b) => {
      const wanted = new Uint8Array(N * 8);
      for (let i = 0; i < wanted.length; i++) {
        wanted[i] = +(locked(b, i) || stencil[bitPos[b][i]] >> 1 !== 0);
      }
      return eliminate(wanted);
    });
    cache.set(content.length, plans);
  }

  const matrix = buildBlank(details).matrix.map((v) => v & Module.ON);
  blocks.forEach((block, b) => {
    for (const { bit, vec } of plans[b].steps) {
      if (locked(b, bit)) continue; // already has the value it wants
      const pos = bitPos[b][bit];
      const want = (stencil[pos] & 1) ^ +mask0(pos % QR, Math.floor(pos / QR));
      if (getBit(block, bit) !== want) for (let k = 0; k < N; k++) block[k] ^= vec[k];
    }
    for (let i = 0; i < N * 8; i++) {
      const pos = bitPos[b][i];
      matrix[pos] = getBit(block, i) ^ +mask0(pos % QR, Math.floor(pos / QR));
    }
  });
  return { matrix, blocks, contentBits: content.length * 8, plans };
}

// The example then painted the picture over timing and alignment patterns.
export function paintPatterns(matrix: Uint8Array, stencil: Uint8Array): Uint8Array {
  const out = matrix.slice();
  for (let i = 0; i < out.length; i++) {
    const fn = layout.matrix[i] & 0xff;
    if (fn & (Module.TIMING | Module.ALIGNMENT) && stencil[i] >> 1) out[i] = stencil[i] & 1;
  }
  return out;
}
