import { Module } from "../../../typescript/src/furious-qr.ts";
import { FAINT, GRAY, INK, lerp, pixel, ROLE, sans, type Scene, text, WRONG } from "../engine.ts";
import {
  BLOCKS,
  bitPos,
  contentBytes,
  K,
  layout,
  paintPatterns,
  QR,
  solve2024,
} from "../legacy.ts";
import { frame, grid, HERO, messages, MSG } from "../qr.ts";
import { heroStencil } from "./space.ts";

const short = solve2024(MSG, heroStencil).matrix;
const shortPainted = paintPatterns(short, heroStencil);
const long = frame("2024_plain", HERO);
const longText = messages()[HERO];
const inPicture = (i: number) => heroStencil[i] >> 1 !== 0;
const isWrong = (m: Uint8Array, i: number) => inPicture(i) && (heroStencil[i] & 1) !== m[i];
const covered = new Set(
  [...layout.matrix.keys()].filter(
    (i) => layout.matrix[i] & 0xff & (Module.TIMING | Module.ALIGNMENT) && inPicture(i),
  ),
);
const needed = bitPos.map((bits) => bits.filter(inPicture).length);
const switchesFor = (msg: string) =>
  needed.map((_, b) => K * 8 - (b === 0 ? contentBytes(msg).length * 8 : 0));
const few = switchesFor(longText);
const many = switchesFor(MSG);
if (many.some((n, b) => n < needed[b])) throw new Error("MSG is too long for this scene");
const wrongCount = [...heroStencil.keys()].filter((i) => isWrong(long, i)).length;

const CX = 540;
const BX = 1090;
const BW = 640;
const MAX = K * 8;

export const budget: Scene = {
  id: "budget",
  card: "The budget",
  lines: [
    { text: "Every lock uses up a switch, and each block only has so many.", hold: 1 },
    { text: "With a short {m:message}, every block has enough.", hold: 0.8 },
    {
      text: `The picture also covers ${covered.size} of the fixed squares.\nThose just get painted over.`,
      hold: 1.4,
    },
    {
      text: "But the {m:message} all goes in the first block.\nMake it longer, and that block runs out.",
      hold: 1,
    },
    { text: "Then some of the picture comes out wrong.", hold: 1.6 },
  ],
  draw(c, k) {
    const paint = k.p(2, 2.4, 0.4);
    const mark = k.p(2, 0.4, 0.3) * (1 - k.p(2, 4, 0.4));
    const isLong = k.since(3, 2.4) >= 0;
    const red = k.p(4, 0.2, 0.3);
    const m = isLong ? long : paint >= 0.5 ? shortPainted : short;
    grid(c, QR, CX, 454, 12, 1, (i) =>
      isLong && red > 0 && isWrong(m, i) ? WRONG : m[i] ? INK : null,
    );
    if (mark > 0) {
      c.save();
      c.globalAlpha = mark;
      grid(c, QR, CX, 454, 12, 1, (i) => (covered.has(i) ? (m[i] ? "#ff5a00" : "#ffd3bd") : null));
      c.restore();
    }

    const shrink = k.p(3, 2.4, 0.9);
    const need = k.p(1, 0.2, 0.4);
    for (let b = 0; b < BLOCKS; b++) {
      const a = k.p(0, 0.3 + b * 0.15, 0.4);
      if (a <= 0) continue;
      const y = 150 + b * 150;
      const n = Math.round(lerp(many[b], few[b], shrink));
      const out = n < needed[b];
      c.save();
      c.globalAlpha = a;
      text(c, `block ${b + 1}`, BX, y, { font: pixel(48) });
      text(c, `${n} switches`, BX + BW, y, {
        font: pixel(48),
        align: "right",
        color: out ? WRONG : INK,
      });
      c.fillStyle = FAINT;
      c.fillRect(BX, y + 18, BW, 40);
      c.fillStyle = ROLE.p.solid;
      c.fillRect(BX, y + 18, (BW * n * a) / MAX, 40);
      if (out) {
        c.fillStyle = WRONG;
        c.fillRect(BX + (BW * n) / MAX, y + 18, (BW * (needed[b] - n)) / MAX, 40);
      }
      c.globalAlpha = a * need;
      c.fillStyle = INK;
      c.fillRect(BX + (BW * needed[b]) / MAX - 3, y + 8, 6, 60);
      c.restore();
    }
    const lab = need * (1 - k.p(4, 0, 0.3));
    const nx = BX + (BW * needed[BLOCKS - 1]) / MAX;
    text(c, "needed for the picture", nx, 710, {
      font: sans(32),
      color: GRAY,
      align: "right",
      alpha: lab,
    });
    if (red > 0) {
      text(c, String(wrongCount), BX, 830, { font: pixel(140), color: WRONG, alpha: red });
      c.font = pixel(140);
      const w = c.measureText(String(wrongCount)).width;
      text(c, "wrong squares in this frame", BX + w + 24, 830, {
        font: sans(34),
        color: GRAY,
        alpha: red,
      });
    }
  },
};
