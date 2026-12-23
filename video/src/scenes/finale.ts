import { PixelArt } from "../../../typescript/src/extras/PixelArt.ts";
import { ByteEncoder } from "../../../typescript/src/furious-qr.ts";
import {
  clamp,
  type Ctx,
  easeOut,
  GRAY,
  INK,
  pixel,
  ROLE,
  sans,
  type Scene,
  text,
} from "../engine.ts";
import { details, IMG_H, IMG_W, QR, stencilFor } from "../picture.ts";
import { bw, frame, grid, messages } from "../qr.ts";
import { readCache } from "../source.ts";

export const PLAY_FROM = 43.06; // seconds into Bad Apple, just before a beat
export const PLAY_FOR = 26.09; // 60 beats at 138 bpm
export const PLAY_LINE = 2; // the music starts with this line
const REPO = "https://github.com/zhengkyl/furious-qr";
const END_FRAME = 40;

const texts = messages();
const grayAt = (f: number) =>
  readCache("gray_13.bin").subarray(f * IMG_W * IMG_H, (f + 1) * IMG_W * IMG_H);
// More error correction in reserve than usual, since this one is a real link
const end = new PixelArt(stencilFor(grayAt(END_FRAME), "pattern"), 9)
  .build(new ByteEncoder(REPO), { ...details })
  .matrix.map((v) => v & 1);

const CX = 960;
const CY = 470;
const S = 12;

function brackets(c: Ctx, a: number, inset: number) {
  if (a <= 0) return;
  const h = (QR * S) / 2 + 30 + inset;
  c.save();
  c.globalAlpha = a;
  c.strokeStyle = ROLE.m.solid;
  c.lineWidth = 12;
  for (const [sx, sy] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    c.beginPath();
    c.moveTo(CX + sx * h, CY + sy * (h - 90));
    c.lineTo(CX + sx * h, CY + sy * h);
    c.lineTo(CX + sx * (h - 90), CY + sy * h);
    c.stroke();
  }
  c.restore();
}

export const finale: Scene = {
  id: "finale",
  lines: [
    { text: "One question left. What does it say when you scan it?", hold: 0.8 },
    { text: "", hold: 3.4 },
    { text: "", hold: PLAY_FOR },
    { text: "", hold: 7.5 },
  ],
  draw(c, k) {
    const t = Math.max(0, k.since(PLAY_LINE));
    const f = Math.floor((PLAY_FROM + Math.min(t, PLAY_FOR - 0.01)) * 5);
    const ending = k.p(3, 0, 0.5);
    if (ending < 1) {
      c.save();
      c.globalAlpha = 1 - ending;
      grid(c, QR, CX, CY, S, 1, bw(frame("reserve_3", f)));
      const lock = easeOut(clamp(k.since(1, 0.1) / 0.5));
      brackets(
        c,
        k.since(1) < 0 ? 0 : clamp(k.since(1) / 0.15) * (1 - k.p(2, 0.2, 0.5)),
        60 * (1 - lock),
      );
      const reveal = k.since(1, 1.1);
      if (reveal >= 0) {
        const str = texts[f];
        // typed out once, then it just follows the frames
        const n = k.since(2) >= 0 ? str.length : Math.floor(reveal * 22);
        text(c, str.slice(0, n), CX, 1010, {
          font: pixel(92),
          color: ROLE.m.solid,
          align: "center",
        });
      }
      c.restore();
    }
    if (ending > 0) {
      c.save();
      c.globalAlpha = ending;
      grid(c, QR, 540, 540, S, 1, bw(end));
      text(c, "furious-qr", 1080, 330, { font: pixel(130) });
      text(c, REPO.replace("https://", ""), 1080, 400, { font: sans(38) });
      const credits = [
        "Bad Apple!! by Alstroemeria Records feat. nomico",
        "Original song by ZUN, shadow art by Anira",
        "Earlier work: QArt Codes by Russ Cox",
        "research.swtch.com/qart",
      ];
      credits.forEach((s, i) =>
        text(c, s, 1080, 600 + i * 50 + (i > 1 ? 34 : 0), {
          font: sans(32),
          color: i === 3 ? INK : GRAY,
        }),
      );
      c.restore();
    }
  },
};
