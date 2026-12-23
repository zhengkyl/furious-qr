import { PixelArt } from "../../../typescript/src/extras/PixelArt.ts";
import { ByteEncoder } from "../../../typescript/src/furious-qr.ts";
import {
  clamp,
  type Ctx,
  GRAY,
  hash,
  INK,
  pixel,
  ROLE,
  sans,
  type Scene,
  text,
} from "../engine.ts";
import { bitPos, blockAt, covered, details, inPicture, K, N, QR } from "../picture.ts";
import { grid, layout13, mix, MSG } from "../qr.ts";
import { heroStencil, painted, pictureFrame, spec } from "./space.ts";

const L = layout13(MSG);

// Solves the hero frame. reserve 13 means no bytes are broken on purpose.
export const solveHero = (msg: string, reserve: number) => {
  const art = new PixelArt(heroStencil, reserve);
  const m = art.build(new ByteEncoder(msg), { ...details }).matrix.map((v) => v & 1);
  return { m, breaks: art.breaks };
};
const solved = solveHero(MSG, 13).m;

// ---- the block this scene follows ----
const B = 1;
const pads = covered[B].filter((i) => i < K);
const ecs = covered[B].filter((i) => i >= K);
const free = Array.from({ length: K }, (_, i) => i).filter((i) => !pads.includes(i));
const unknown = free.slice(0, ecs.length); // the solver takes the first ones too
const byteOf = new Int32Array(QR * QR).fill(-1);
bitPos[B].forEach((pos, bit) => (byteOf[pos] = bit >> 3));
// Everything outside the unknown and error correction bytes must be untouched.
for (const [bit, pos] of bitPos[B].entries()) {
  const i = bit >> 3;
  if (i < K && !unknown.includes(i) && solved[pos] !== painted[pos])
    throw new Error("the solver picked other bytes than this scene shows");
}

// timing and alignment squares under the picture
const FIXED = L.role.filter((r, i) => r === "f" && inPicture(i)).length;

const COLS = 14;
const CELL = 56;
const GX = 1020;
const GY = 210;

export const solve: Scene = {
  id: "solve",
  card: "Solving for the picture",
  lines: [
    {
      text: `The picture touches ${covered[B].length} bytes in this block.\nThat's fewer than ${K}, so we can choose every one of them.`,
      hold: 0.8,
    },
    { text: `${pads.length} of them are {p:padding}. Write the picture straight in.`, hold: 0.6 },
    {
      text: `The other ${ecs.length} are {e:error correction}.\nWe can't write those directly, but we know what they need to be.`,
      hold: 0.4,
    },
    {
      text: `So take ${unknown.length} {p:padding} bytes the picture doesn't use, and leave them blank.`,
      hold: 0.6,
    },
    {
      text: `That's ${unknown.length} unknowns and ${ecs.length} equations.\nSolve them, and the {e:error correction} lands on the picture.`,
      hold: 1,
    },
    { text: "Three of the four blocks work out like this.", hold: 0.8 },
    {
      text: `The picture also covers ${FIXED} squares that never change.\nThose just get painted over.`,
      hold: 0.6,
    },
  ],
  draw(c, k) {
    const wrote = k.since(1, 0.7) / 1.4;
    const target = k.p(2, 0.6, 0.4);
    const blank = k.p(3, 0.8, 0.4);
    const landed = k.since(4, 2.6) >= 0;
    const settle = k.p(4, 3.2, 0.5);
    const others = k.p(5, 0.3, 0.6);
    const flicker = blank > 0 && !landed;
    const mark = k.p(6, 0.3, 0.3) * (1 - k.p(6, 2.8, 0.4));
    const over = k.since(6, 1.9) >= 0;

    grid(c, QR, 500, 454, 12, 1, (i) => {
      const r = L.role[i];
      const mine = blockAt[i] === B;
      if (r === "f" && inPicture(i) && k.since(6) >= 0) {
        const on = (over ? solved : spec)[i];
        return mix(on ? INK : "#ffffff", on ? "#ff5a00" : "#ffd3bd", mark);
      }
      if (!mine) {
        const joined = blockAt[i] > 0 || r === "f";
        const base = r === "f" ? spec[i] : others > 0 && joined ? solved[i] : spec[i];
        return base ? mix("#ececec", INK, joined ? others : 0) : null;
      }
      const byte = byteOf[i];
      let on = spec[i];
      if (r === "p" && inPicture(i) && wrote > pads.indexOf(byte) / pads.length) on = painted[i];
      if (r === "e" && wrote >= 1) on = painted[i];
      if (r === "e" && target > 0 && inPicture(i)) on = heroStencil[i] & 1;
      if (flicker && (unknown.includes(byte) || (r === "e" && !inPicture(i))))
        on = +(hash(i, Math.floor(k.t * 12)) < 0.5);
      if (landed) on = solved[i];
      const done =
        r === "p"
          ? inPicture(i) && wrote > pads.indexOf(byte) / pads.length
          : inPicture(i) && target > 0;
      const role = r === "e" ? ROLE.e : ROLE.p;
      const col = on ? role.solid : role.light;
      return mix(col, on ? INK : "#ffffff", done ? settle : others);
    });
    pictureFrame(c, 500, 454, 12, 1 - others);

    cells(c, k.t, {
      wrote,
      target,
      blank,
      landed: k.p(4, 2.6, 0.4),
    });
    const head = (str: string, a: number) =>
      text(c, str, GX, GY - 50, { font: pixel(64), alpha: a });
    const swap = (from: number, to: number) => k.p(from, 0.2, 0.3) * (1 - k.p(to, 0, 0.2));
    head(`${covered[B].length} of ${K}`, swap(0, 1));
    head(`${pads.length} written`, swap(1, 2));
    head(`${ecs.length} to match`, swap(2, 3));
    head(`${unknown.length} left blank`, swap(3, 4));
    head(
      landed ? "solved" : `${unknown.length} unknowns, ${ecs.length} equations`,
      k.p(4, 0.2, 0.3),
    );
    text(c, "one block, one square per byte", GX, GY + 10 * CELL + 44, {
      font: sans(32),
      color: GRAY,
      alpha: k.p(0, 0.2, 0.3),
    });
  },
};

function cells(
  c: Ctx,
  t: number,
  s: { wrote: number; target: number; blank: number; landed: number },
) {
  for (let i = 0; i < N; i++) {
    const a = clamp((t - i * 0.005) / 0.25);
    if (a <= 0) continue;
    const x = GX + (i % COLS) * CELL + 3;
    const y = GY + Math.floor(i / COLS) * CELL + 3;
    const w = CELL - 6;
    const r = i < K ? ROLE.p : ROLE.e;
    const under = covered[B].includes(i);
    const mystery = unknown.includes(i);
    c.save();
    c.globalAlpha = a;
    const full = i < K ? +(under && s.wrote > pads.indexOf(i) / pads.length) : under ? s.target : 0;
    c.fillStyle = mix(r.light, r.solid, full);
    if (mystery) c.fillStyle = mix(r.light, "#ffffff", s.blank * (1 - s.landed));
    c.fillRect(x, y, w, w);
    if (under) {
      c.strokeStyle = INK;
      c.lineWidth = 4;
      c.globalAlpha = a * clamp((t - 0.9) / 0.4);
      c.strokeRect(x + 2, y + 2, w - 4, w - 4);
    }
    if (mystery && s.blank > 0) {
      c.globalAlpha = a * s.blank;
      c.strokeStyle = r.solid;
      c.lineWidth = 4;
      if (s.landed < 1) c.setLineDash([8, 6]);
      c.strokeRect(x + 2, y + 2, w - 4, w - 4);
      c.globalAlpha *= 1 - s.landed;
      text(c, "?", x + w / 2, y + 40, { font: pixel(46), align: "center" });
    }
    c.restore();
  }
}
