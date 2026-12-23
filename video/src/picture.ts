// Where the picture sits inside the code, and which bytes it lands on.
import { buildBlueprint } from "../../typescript/src/extras/blueprint.ts";
import {
  ByteEncoder,
  iterateMostlyDataModules,
  Module,
  type Version,
} from "../../typescript/src/furious-qr.ts";

const PAD_X = 2; // columns left free on each side of the picture

export function geometry(version: number) {
  const qr = version * 4 + 17;
  const w = qr - 2 * PAD_X;
  const h = ((w * 3) / 4) | 1; // force odd
  return { qr, w, h, padT: (qr - h) / 2 - 1 };
}

export const VERSION = 13;
export const { qr: QR, w: IMG_W, h: IMG_H, padT: PAD_T } = geometry(VERSION); // 69, 65, 49, 9

export const details = { version: VERSION, ecl: 0, mask: 0 } as const;
export const layout = buildBlueprint(VERSION, 0, 0);
export const BLOCKS = layout.blocks; // 4
export const K = layout.messagePerG1; // 107 message and padding bytes per block
export const R = layout.ecPerBlock; // 26 ec bytes per block
export const N = K + R;

export const mask0 = (x: number, y: number) => (x + y) % 2 === 0;

// The picture is stored rotated 90 degrees ccw, so image (x, y) lands here.
export const imgToQr = (x: number, y: number, g = geometry(VERSION)) =>
  [y + g.padT, g.qr - 1 - (x + PAD_X)] as [number, number];

export type Style = "solid" | "pattern";

export function pictureBit(dark: boolean, x: number, y: number, style: Style, w = IMG_W): boolean {
  if (style === "solid") return dark;
  return dark
    ? (x + y) % 6 !== 0 || (w - 1 - x + y) % 6 !== 0
    : x % 6 === y % 6 || x % 6 === (w - 1 - y) % 6;
}

// gray is one w * h frame. Values are (weight << 1) | bit, as PixelArt expects.
export function stencilFor(gray: Uint8Array, style: Style, version = VERSION): Uint8Array {
  const g = geometry(version);
  const out = new Uint8Array(g.qr * g.qr);
  for (let y = 0; y < g.h; y++) {
    for (let x = 0; x < g.w; x++) {
      const [qx, qy] = imgToQr(x, y, g);
      out[qy * g.qr + qx] = (127 << 1) | +pictureBit(gray[y * g.w + x] < 127, x, y, style, g.w);
    }
  }
  return out;
}

export const inPicture = (() => {
  const st = stencilFor(new Uint8Array(IMG_W * IMG_H), "solid");
  return (i: number) => st[i] !== 0;
})();

// Block of every data module, -1 for the rest
export const blockAt = Int32Array.from(layout.matrix, (v) =>
  (v & 0xff) === Module.DATA && v >>> 8 ? ((v >>> 8) - 1) >> 8 : -1,
);

// Module position of every (block, bit), msb first.
export const bitPos: Int32Array[] = Array.from({ length: BLOCKS }, () =>
  new Int32Array(N * 8).fill(-1),
);
{
  const seen = new Uint32Array(BLOCKS * 256);
  iterateMostlyDataModules(QR, (x, y) => {
    const pos = y * QR + x;
    if (blockAt[pos] < 0) return;
    const key = (layout.matrix[pos] >>> 8) - 1;
    bitPos[key >> 8][(key & 0xff) * 8 + seen[key]++] = pos;
  });
}

// Bytes of each block with at least one square under the picture
export const covered: number[][] = bitPos.map((bits) =>
  Array.from({ length: N }, (_, i) => i).filter((i) =>
    bits.subarray(i * 8, i * 8 + 8).some(inPicture),
  ),
);

// How the bytes split at each error correction level, lowest to highest
export const LEVELS = ([0, 1, 2, 3] as const).map((ecl) => {
  const b = buildBlueprint(VERSION as Version, ecl, 0);
  return { name: "LMQH"[ecl], room: b.numMessageBytes, ec: b.numEcBytes };
});

// Mode, length, text, and terminator
export function contentBytes(text: string): number {
  let bits = 4; // terminator
  new ByteEncoder(text).encode(VERSION, (_, n) => (bits += n));
  return Math.ceil(bits / 8);
}
