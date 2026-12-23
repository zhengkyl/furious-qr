// GF(256) helpers for the scenes that show Reed-Solomon directly.
import {
  buildGeneratorMatrix,
  gf256Mul,
  gf256Solve,
} from "../../typescript/src/extras/PixelArt.ts";

export const mul = gf256Mul;
export const inverse = (a: number) => {
  for (let i = 1; i < 256; i++) if (mul(a, i) === 1) return i;
  throw new Error("0 has no inverse");
};
export const pow2 = (e: number) => {
  let v = 1;
  for (let i = 0; i < e; i++) v = mul(v, 2);
  return v;
};

// Rule r multiplies the byte at position i of n by this before the XOR.
export const weight = (n: number, r: number, i: number) => pow2(r * (n - 1 - i));
export const checkRule = (bytes: number[], r: number) =>
  bytes.reduce((a, b, i) => a ^ mul(b, weight(bytes.length, r, i)), 0);

// Changes only the bytes at `free` so that the first free.length rules hold.
export function satisfy(bytes: number[], free: number[]): number[] {
  const n = bytes.length;
  const out = bytes.map((b, i) => (free.includes(i) ? 0 : b));
  const A = free.map((_, r) => Uint8Array.from(free, (i) => weight(n, r, i)));
  const x = gf256Solve(
    A,
    Uint8Array.from(free, (_, r) => checkRule(out, r)),
  );
  free.forEach((i, j) => (out[i] = x[j]));
  return out;
}

// Given any k codeword bytes, finds the message that produces them.
export class Block {
  k: number;
  n: number;
  G: Uint8Array[];
  constructor(k: number, r: number) {
    this.k = k;
    this.n = k + r;
    this.G = buildGeneratorMatrix(k, r);
  }
  encode(message: ArrayLike<number>): number[] {
    return Array.from({ length: this.n }, (_, j) => {
      let v = 0;
      for (let i = 0; i < this.k; i++) v ^= mul(message[i], this.G[i][j]);
      return v;
    });
  }
  complete(at: number[], values: number[]): number[] {
    const A = at.map((j) => Uint8Array.from({ length: this.k }, (_, i) => this.G[i][j]));
    return this.encode(gf256Solve(A, Uint8Array.from(values)));
  }
}
