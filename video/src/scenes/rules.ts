import {
  clamp,
  type Ctx,
  easeInOut,
  easeOut,
  FAINT,
  GRAY,
  INK,
  lerp,
  pixel,
  ROLE,
  type Role,
  sans,
  type Scene,
  text,
  WRONG,
} from "../engine.ts";
import { checkRule, mul, satisfy, weight } from "../gf.ts";
import { K, N, R } from "../picture.ts";

// ---- a tiny block of 6 bytes, with the same rules as the real one ----
const ROLES: Role[] = ["m", "p", "p", "p", "e", "e"];
const BYTES = ROLES.length;
const valid = satisfy([0b01100010, 0b11101100, 0b00010001, 0b01011010, 0, 0], [4, 5]);
const misread = valid.map((b, i) => (i === 1 ? b ^ 0b00100100 : b));
// what the picture wants, written into the error correction
const WANT = [0b00111111, 0b11111000];
const wantOne = satisfy([...valid.slice(0, 5), WANT[1]], [3]);
const wantTwo = satisfy([...valid.slice(0, 4), ...WANT], [2, 3]);

const CELL = 56;
const TOP = 156;
const PITCH = 74;
const RESULT = TOP + BYTES * PITCH + 34;
const rowY = (i: number) => TOP + i * PITCH;

type Row = { blank?: number; ring?: number; pop?: number };

function bits(c: Ctx, x: number, y: number, v: number, on: string, off: string, size = CELL) {
  for (let b = 0; b < 8; b++) {
    c.fillStyle = (v >> (7 - b)) & 1 ? on : off;
    const m = (CELL - size) / 2;
    c.fillRect(x + b * CELL + 2 + m, y + 2 + m, size - 4, size - 4);
  }
}

// One rule: every byte, and below the line what they XOR to
function panel(
  c: Ctx,
  x: number,
  title: string,
  rows: number[],
  upTo: number,
  look: (i: number) => Row,
  weights: number[] | null,
  verdict: number,
  sum = 1, // opacity of everything below the bytes
) {
  text(c, title, x, TOP - 26, { font: pixel(56) });
  let acc = 0;
  rows.forEach((v, i) => {
    const { blank = 0, ring = 0, pop = 1 } = look(i);
    const y = rowY(i);
    const role = ROLE[ROLES[i]];
    if (weights)
      text(c, `× ${weights[i]}`, x - 24, y + 45, { font: pixel(52), align: "right", alpha: pop });
    if (pop > 0) {
      c.save();
      c.globalAlpha *= pop * (1 - blank);
      bits(c, x, y, v, role.solid, role.light);
      c.restore();
    }
    if (blank > 0) {
      c.save();
      c.globalAlpha *= blank;
      c.strokeStyle = role.solid;
      c.lineWidth = 4;
      c.setLineDash([12, 9]);
      c.strokeRect(x + 4, y + 4, CELL * 8 - 8, CELL - 8);
      text(c, "?", x + CELL * 4, y + 46, { font: pixel(56), align: "center" });
      c.restore();
    }
    if (ring > 0) {
      c.save();
      c.globalAlpha *= ring;
      c.strokeStyle = INK;
      c.lineWidth = 6;
      c.strokeRect(x - 5, y - 5, CELL * 8 + 10, CELL + 10);
      c.restore();
    }
    if (i < upTo) acc ^= v;
  });
  if (sum <= 0) return;
  c.save();
  c.globalAlpha *= sum;
  c.fillStyle = INK;
  c.fillRect(x, RESULT - 18, CELL * 8, 5);
  text(c, "XOR", x - 24, RESULT + 46, { font: pixel(52), align: "right" });
  if (upTo > 0) bits(c, x, RESULT, acc, upTo >= BYTES ? WRONG : GRAY, FAINT);
  if (verdict > 0)
    text(c, acc === 0 ? "= 0" : "not 0", x + CELL * 8 + 24, RESULT + 46, {
      font: pixel(56),
      color: acc === 0 ? INK : WRONG,
      alpha: verdict,
    });
  // the row being added in
  if (upTo > 0 && upTo < BYTES) {
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.strokeRect(x - 4, rowY(upTo - 1) - 4, CELL * 8 + 8, CELL + 8);
  }
  c.restore();
}

// All 133 bytes of one block. filled(i) is 0 to 1, solid means chosen and pale
// means it follows from the rest.
function blockGrid(
  c: Ctx,
  x0: number,
  y0: number,
  cols: number,
  cell: number,
  shown: (i: number) => number,
  filled: (i: number) => number,
) {
  for (let i = 0; i < N; i++) {
    const a = shown(i);
    if (a <= 0) continue;
    const x = x0 + (i % cols) * cell;
    const y = y0 + Math.floor(i / cols) * cell;
    c.save();
    c.globalAlpha *= a;
    const r = i < K ? ROLE.p : ROLE.e;
    c.fillStyle = r.light;
    c.fillRect(x + 3, y + 3, cell - 6, cell - 6);
    const s = lerp(0, cell - 6, filled(i));
    c.fillStyle = r.solid;
    c.fillRect(x + cell / 2 - s / 2, y + cell / 2 - s / 2, s, s);
    c.restore();
  }
}

export const rules: Scene = {
  id: "rules",
  card: "The rules",
  lines: [
    { text: "A scanner checks the bytes in each block against a set of rules.", hold: 0.3 },
    { text: "Rule one: XOR all the bytes together, and you have to get zero.", hold: 1.6 },
    { text: "If a byte gets misread, it isn't zero anymore.", hold: 1.1 },
    {
      text: "But that also means you can leave any byte blank.\nThe rule tells you what it has to be.",
      hold: 0.6,
    },
    {
      text: "So choose the {e:error correction} yourself,\nand let a {p:padding} byte make up for it.",
      hold: 0.9,
    },
    {
      text: "The other rules work the same way,\nbut each byte is multiplied by its own weight first.",
      hold: 1,
    },
    {
      text: "Every rule decides one more byte.\nChoose two bytes of {e:error correction}, and two bytes of {p:padding} follow.",
      hold: 1,
    },
    {
      text: `Our blocks have ${N} bytes and ${R} rules.\nThe weights are picked so that any ${K} bytes decide the other ${R}.`,
      hold: 1,
    },
  ],
  draw(c, k) {
    const toy = 1 - k.p(7, 0, 0.35);
    if (toy > 0) {
      c.save();
      c.globalAlpha = toy;
      const on = (line: number, delay: number) => k.since(line, delay) >= 0;
      const fade = (line: number, delay: number, dur = 0.3) => k.p(line, delay, dur);

      let rows = valid;
      if (on(2, 0.8) && !on(3, 0)) rows = misread;
      if (on(4, 0.9)) rows = wantOne;
      if (on(6, 1)) rows = wantTwo;

      // which bytes are blank right now
      const pulse = (line: number, from: number, to: number) =>
        fade(line, from, 0.25) * (1 - fade(line, to, 0.25));
      const blanks = [
        0,
        0,
        pulse(6, 0.6, 3.6),
        Math.max(pulse(4, 0.6, 3), pulse(6, 0.6, 3.6)),
        0,
        pulse(3, 0.5, 3),
      ];
      const chosen = [
        0,
        0,
        0,
        0,
        fade(6, 1),
        Math.max(fade(4, 0.9) * (1 - fade(5, 0)), fade(6, 1)),
      ];
      const waiting = Math.max(...blanks) > 0.5;

      const slide = k.p(5, 0, 0.8);
      const x1 = lerp(960 - CELL * 4, 330, slide);
      const x2 = 1200;
      const running = easeInOut(clamp(k.since(1, 0.9) / 3));
      const upTo = on(2, 0) ? BYTES : on(1, 0.9) ? Math.ceil(running * BYTES) : 0;
      const verdict = on(2, 0) ? 1 : fade(1, 4.1);
      const look = (i: number): Row => ({
        blank: blanks[i],
        ring: chosen[i],
        pop: easeOut(clamp(k.since(0, 0.2 + i * 0.12) / 0.3)),
      });
      const settle = waiting ? 0 : verdict;
      c.save();
      c.globalAlpha *= fade(0, 0, 0.3);
      panel(
        c,
        x1,
        on(1, 0) ? "rule 1" : "a tiny block",
        rows,
        waiting ? 0 : upTo,
        look,
        null,
        settle,
        fade(1, 0.2),
      );
      c.restore();

      const hint = fade(1, 1) * (1 - fade(2, 0));
      text(c, "XOR to 0 means every column has an even number of dark squares", 960, RESULT + 118, {
        font: sans(32),
        color: GRAY,
        align: "center",
        alpha: hint,
      });
      const picture = Math.max(fade(4, 1.2) * (1 - fade(5, 0)), fade(6, 1.2));
      if (picture > 0) {
        const mid = on(6, 0) ? rowY(5) - (PITCH - CELL) / 2 : rowY(5) + CELL / 2;
        text(c, "part of", x1 - 28, mid - 4, { font: sans(32), align: "right", alpha: picture });
        text(c, "the picture", x1 - 28, mid + 34, {
          font: sans(32),
          align: "right",
          alpha: picture,
        });
      }

      const two = fade(5, 0.8, 0.5);
      if (two > 0) {
        c.save();
        c.globalAlpha *= two;
        const ws = rows.map((_, i) => weight(BYTES, 1, i));
        panel(
          c,
          x2,
          "rule 2",
          rows.map((b, i) => mul(b, ws[i])),
          waiting ? 0 : BYTES,
          (i) => ({ blank: blanks[i], ring: chosen[i] }),
          ws,
          waiting ? 0 : fade(5, 1.6),
        );
        c.restore();
        text(c, "this kind of multiplying always gives another byte", x2 + CELL * 4, RESULT + 118, {
          font: sans(30),
          color: GRAY,
          align: "center",
          alpha: two * (1 - fade(6, 0)),
        });
      }
      c.restore();
    }

    const real = k.p(7, 0.3, 0.4);
    if (real > 0) {
      const move = k.since(7, 3.2);
      // which 26 follow: first the error correction, then other sets
      const follows = (i: number, set: number) =>
        set === 0 ? i >= K : set === 1 ? i >= 30 && i < 30 + R : (i * 5) % N < R;
      const set = move < 0 ? 0 : move < 1.7 ? 1 : 2;
      const t = easeInOut(clamp((move - (set - 1) * 1.7) / 0.6));
      blockGrid(
        c,
        960 - (19 * 66) / 2,
        290,
        19,
        66,
        (i) => clamp(k.since(7, 0.3 + i * 0.006) / 0.25),
        (i) => (set === 0 ? +!follows(i, 0) : lerp(+!follows(i, set - 1), +!follows(i, set), t)),
      );
      text(c, "filled = chosen", 960, 200, { font: pixel(56), align: "center", alpha: real });
      text(c, "pale = follows from the rest", 960, 820, {
        font: pixel(48),
        align: "center",
        color: GRAY,
        alpha: real,
      });
    }
  },
};

if (checkRule(valid, 0) || checkRule(valid, 1) || checkRule(wantTwo, 0) || checkRule(wantTwo, 1))
  throw new Error("the example block breaks its own rules");
if (checkRule(wantOne, 0) || !checkRule(wantOne, 1))
  throw new Error("the example should pass rule 1 and fail rule 2");
