import {
  buildMatrix,
  ByteEncoder,
  encodeMessage,
  interleave,
} from "../../../typescript/src/furious-qr.ts";
import {
  clamp,
  type Ctx,
  hash,
  INK,
  pixel,
  ROLE,
  sans,
  type Scene,
  GRAY,
  text,
} from "../engine.ts";
import { bitPos, details, IMG_H, IMG_W, K, mask0, PAD_T, QR, stencilFor } from "../picture.ts";
import { grid, HERO, layout13, mix, MSG } from "../qr.ts";
import { readCache } from "../source.ts";

// Encodes MSG with chosen padding bytes. Error correction is always recomputed.
export function encodeWithPadding(pad: (block: number, byte: number, old: number) => number) {
  const m = encodeMessage(new ByteEncoder(MSG), { ...details });
  for (let i = m.paddingStart; i < m.bytes.length; i++)
    m.bytes[i] = pad(Math.floor(i / K), i % K, m.bytes[i]);
  return buildMatrix(interleave(m)).matrix.map((v) => v & 1);
}

export const heroGray = () =>
  readCache("gray_13.bin").subarray(HERO * IMG_W * IMG_H, (HERO + 1) * IMG_W * IMG_H);
export const heroStencil = stencilFor(heroGray(), "solid");

export const spec = encodeWithPadding((_b, _i, old) => old);
const noisy = Array.from({ length: 24 }, (_, v) =>
  encodeWithPadding((b, i) => Math.floor(hash(v * 7919 + b, i) * 256)),
);
export const painted = encodeWithPadding((b, i, old) => {
  let byte = old;
  for (let j = 0; j < 8; j++) {
    const pos = bitPos[b][i * 8 + j];
    if (!(heroStencil[pos] >> 1)) continue;
    const bit = (heroStencil[pos] & 1) ^ +mask0(pos % QR, Math.floor(pos / QR));
    byte = (byte & ~(0x80 >> j)) | (bit * (0x80 >> j));
  }
  return byte;
});

const L = layout13(MSG);
const S = 12;
const CX = 960;
const CY = 454;

export function pictureFrame(c: Ctx, cx: number, cy: number, s: number, a: number, color = INK) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  c.strokeStyle = color;
  c.lineWidth = 5;
  const x = cx - (QR * s) / 2 + 2 * s;
  const y = cy - (QR * s) / 2 + PAD_T * s;
  c.strokeRect(x - 2.5, y - 2.5, IMG_W * s + 5, IMG_H * s + 5);
  c.restore();
}

export const space: Scene = {
  id: "space",
  card: "Free space",
  lines: [
    { text: "Here's that same short message in version 13.", hold: 0.8 },
    {
      text: "Almost all of it is {p:padding}:\nthe same two bytes, repeated to fill the space.",
      hold: 0.6,
    },
    {
      text: "Scanners stop reading where the message ends.\nNobody checks the {p:padding}.",
      hold: 1.6,
    },
    { text: "Turn the code on its side, and a 4:3 picture fits above the {m:message}.", hold: 1 },
    { text: "Then write the picture into the {p:padding}.", hold: 2 },
    {
      text: "The top comes out as noise. That's {e:error correction}.\nIt's calculated from all the other bytes, so we don't get to pick it.",
      hold: 1.2,
    },
  ],
  draw(c, k) {
    const turn = k.p(3, 0.2, 1.3);
    const shuffling = k.since(2, 0.9) >= 0 && k.since(3) < 0;
    const paint = k.since(4, 0.5) / 1.8;
    const tint = 1 - k.p(4, 0.2, 0.5);
    // full color has too little contrast to scan, and this line says it scans
    const calm = 1 - 0.7 * k.p(2, 0.3, 0.4) * (1 - k.p(3, 0, 0.4));
    const ecOn = k.p(5, 0.4, 0.4);
    grid(c, QR, CX, CY, S, turn, (i) => {
      const r = L.role[i];
      let m = spec;
      if (k.since(2, 0.9) >= 0) m = noisy[Math.floor(k.since(2, 0.9) * 5) % noisy.length];
      if (!shuffling && k.since(3) >= 0)
        m = noisy[Math.floor((k.starts[3] - k.starts[2] - 0.9) * 5) % noisy.length];
      // the picture sweeps in along the data order, and ec recomputes after it
      const done = r === "f" ? 1 : L.rank[i] / L.order.length;
      if (paint >= done) m = painted;
      const on = m[i];
      if (r === "f") return on ? INK : null;
      const colored = on ? ROLE[r].solid : ROLE[r].light;
      let t = paint >= done ? tint : calm;
      if (r === "e") t = Math.max(t, ecOn);
      return mix(on ? INK : "#ffffff", colored, t);
    });
    pictureFrame(c, CX, CY, S, k.p(3, 1.4, 0.4));

    const tag = k.p(2, 0.5, 0.3) * (1 - k.p(3, 0, 0.3));
    if (tag > 0) {
      text(c, "scans as", 1450, 420, { font: sans(32), color: GRAY, alpha: tag });
      text(c, MSG, 1450, 490, { font: pixel(84), color: ROLE.m.solid, alpha: tag });
    }
    const bytes = k.p(1, 0.6, 0.3) * (1 - k.p(2, 0, 0.3));
    if (bytes > 0) {
      ["11101100", "00010001", "11101100", "00010001"].forEach((b, i) =>
        text(c, b, 1450, 360 + i * 78, {
          font: pixel(72),
          alpha: bytes * clamp(k.since(1, 0.6 + i * 0.25) / 0.2),
        }),
      );
    }
  },
};
