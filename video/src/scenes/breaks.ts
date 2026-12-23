import {
  easeOut,
  FAINT,
  GRAY,
  INK,
  lerp,
  pixel,
  ROLE,
  sans,
  type Scene,
  text,
  WRONG,
} from "../engine.ts";
import { blockAt, contentBytes, covered, IMG_H, IMG_W, inPicture, K, QR, R } from "../picture.ts";
import { grid, HERO, layout13, measured, messages, mix, MSG } from "../qr.ts";
import { solveHero } from "./solve.ts";
import { heroStencil } from "./space.ts";

const L = layout13(MSG);
const LONG = messages()[HERO];
const NEED = covered[0].length;
export const REPAIRS = R / 2;
export const KEPT = 3; // PixelArt's default
export const BROKEN = "#d44a00";
const BROKEN_LIGHT = "#ffc9ad";

const without = solveHero(MSG, REPAIRS).m;
const fixed = solveHero(MSG, KEPT);
const long = solveHero(LONG, KEPT);
const squaresOf = (breaks: { index: number }[]) =>
  new Set(breaks.flatMap((b) => L.order.slice(b.index * 8, b.index * 8 + 8)));
const broken = squaresOf(fixed.breaks);
const brokenLong = squaresOf(long.breaks);
const isWrong = (m: Uint8Array, i: number) => inPicture(i) && (heroStencil[i] & 1) !== m[i];
const count = (m: Uint8Array) => [...m.keys()].filter((i) => isWrong(m, i)).length;

const used = contentBytes(MSG);
const short = NEED - (K - used);
if (fixed.breaks.length !== short || count(fixed.m) > 0)
  throw new Error("MSG no longer fits the numbers in this scene");

const X = 1010;
const W = 800;
const px = (bytes: number) => (bytes / K) * W;

export const breaks: Scene = {
  id: "breaks",
  card: "Out of room",
  lines: [
    {
      text: `The first block has a problem. It also holds the {m:message}.\nThat takes ${used} bytes, so the picture comes up ${short} short.`,
      hold: 1,
    },
    {
      text: `So write those ${short} bytes wrong on purpose.\nTo a scanner, they just look damaged, and it repairs them.`,
      hold: 0.6,
    },
    {
      text: `Repairing a wrong byte takes two bytes of {e:error correction}.\nWith ${R}, a block can repair ${REPAIRS}.`,
      hold: 0.6,
    },
    {
      text: "A longer message takes up even more space.\nOnce the repairs run out, some squares come out wrong.",
      hold: 0.6,
    },
    {
      text: `On average, that's ${Math.round(measured.wrong.reserve_3)} squares per frame, out of ${(IMG_W * IMG_H).toLocaleString("en-US")}.`,
      hold: 0.7,
    },
  ],
  draw(c, k) {
    const isLong = k.since(3, 0.9) >= 0;
    const patched = k.since(1, 0.9) >= 0;
    const mark = isLong ? k.p(3, 1.4, 0.4) : k.p(1, 0.9, 0.3);
    const red = isLong ? k.p(3, 3.2, 0.4) : k.p(0, 2.6, 0.4);
    const m = isLong ? long.m : patched ? fixed.m : without;
    const hot = isLong ? brokenLong : broken;
    const tint = 1 - k.p(1, 0, 0.4);
    grid(c, QR, 500, 454, 12, 1, (i) => {
      const on = m[i];
      const r = L.role[i];
      if ((isLong || !patched) && red > 0 && isWrong(m, i))
        return mix(on ? INK : "#fff", WRONG, red);
      if ((isLong || patched) && mark > 0 && hot.has(i))
        return mix(on ? INK : "#ffffff", on ? BROKEN : BROKEN_LIGHT, mark);
      if (r === "m" && tint > 0) {
        return mix(on ? INK : "#ffffff", on ? ROLE.m.solid : ROLE.m.light, tint * k.p(0, 0.2, 0.4));
      }
      if (blockAt[i] < 0) return on ? INK : null;
      return on ? INK : null;
    });

    // what the first block has to work with
    const grow = k.p(3, 0.9, 0.8);
    const taken = lerp(used, contentBytes(LONG), grow);
    const out = NEED - (K - taken);
    text(c, "block 1", X, 120, { font: pixel(64), alpha: k.p(0, 0.2, 0.3) });
    text(c, grow > 0.5 ? "a longer message" : MSG, X + W, 120, {
      font: pixel(56),
      color: ROLE.m.solid,
      align: "right",
      alpha: k.p(0, 0.4, 0.3),
    });
    const bar = k.p(0, 0.5, 0.6, easeOut);
    if (bar > 0) {
      const y = 150;
      c.fillStyle = ROLE.p.solid;
      c.fillRect(X, y, W * bar, 78);
      c.fillStyle = ROLE.m.solid;
      c.fillRect(X, y, px(taken) * bar, 78);
      text(c, `${Math.round(K - taken)} bytes to choose`, X + W - 20, y + 55, {
        font: pixel(48),
        align: "right",
        alpha: bar,
      });
      const need = k.p(0, 2, 0.6);
      c.save();
      c.globalAlpha = need;
      c.fillStyle = INK;
      c.fillRect(X + W - px(NEED), y + 90, px(NEED), 78);
      c.fillStyle = k.since(1, 0.9) >= 0 ? BROKEN : WRONG;
      c.fillRect(X + W - px(NEED), y + 90, px(out), 78);
      text(c, `${NEED} under the picture`, X + W - 20, y + 145, {
        font: pixel(48),
        align: "right",
        color: "#fff",
      });
      text(c, `${Math.round(out)} short`, X, y + 226, {
        font: pixel(56),
        color: k.since(1, 0.9) >= 0 ? BROKEN : WRONG,
      });
      c.restore();
    }

    const pips = k.p(2, 0.2, 0.4);
    if (pips > 0) {
      const cell = W / REPAIRS;
      const spent = isLong ? lerp(short, long.breaks.length, k.p(3, 1.4, 0.6)) : short;
      const keep = k.p(3, 2.2, 0.4);
      c.save();
      c.globalAlpha = pips;
      text(c, "repairs", X, 500, { font: pixel(56) });
      for (let i = 0; i < REPAIRS; i++) {
        const x = X + i * cell;
        c.fillStyle = i < spent ? BROKEN : FAINT;
        c.fillRect(x + 3, 522, cell - 6, cell - 6);
      }
      const from = X + (REPAIRS - KEPT) * cell;
      c.globalAlpha *= keep;
      c.strokeStyle = GRAY;
      c.lineWidth = 4;
      c.setLineDash([9, 7]);
      c.strokeRect(from + 5, 524, KEPT * cell - 10, cell - 10);
      text(c, "saved for the camera", X + W, 522 + cell + 34, {
        font: sans(32),
        color: GRAY,
        align: "right",
      });
      c.restore();
    }

    const n = count(long.m);
    const total = isLong ? k.p(3, 3.2, 0.4) : 0;
    if (total > 0) {
      text(c, String(n), X, 810, { font: pixel(140), color: WRONG, alpha: total });
      c.font = pixel(140);
      const w = c.measureText(String(n)).width;
      text(c, "wrong squares in this frame", X + w + 24, 810, {
        font: sans(34),
        color: GRAY,
        alpha: total,
      });
    }
  },
};
