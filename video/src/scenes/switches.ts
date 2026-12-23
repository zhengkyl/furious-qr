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
  sans,
  type Scene,
  text,
} from "../engine.ts";
import {
  BLOCKS,
  bitPos,
  contentBytes,
  getBit,
  mask0,
  QR,
  solve2024,
  startBlocks,
} from "../legacy.ts";
import { grid, layout13, MSG } from "../qr.ts";
import { heroStencil, pictureFrame, spec } from "./space.ts";

// ---- a toy code with 6 padding bits and 5 error correction bits ----
const NP = 6;
const NE = 5;
const PARITY = ["10110", "01011", "11001", "00111", "10101", "11010"];
const start = PARITY.map((p, i) =>
  [...Array(NP)].map((_, j) => +(i === j)).concat([...p].map(Number)),
);
const code0 = [1, 0, 0, 1, 1, 0];
const encode = (bits: number[]) =>
  [...Array(NP + NE)].map((_, j) => bits.reduce((a, b, i) => a ^ (b & start[i][j]), 0));
// squares the picture wants, all in the error correction part
const WANT = [
  { col: 6, value: 0 },
  { col: 8, value: 1 },
  { col: 9, value: 1 },
];

type Stage = { rows: number[][]; used: number[]; code: number[]; pivot: number; hits: number[] };
const stages: Stage[] = [{ rows: start, used: [], code: encode(code0), pivot: -1, hits: [] }];
for (const { col, value } of WANT) {
  const s = stages.at(-1)!;
  const live = (i: number) => !s.used.includes(i) && s.rows[i][col];
  const pivot = s.rows.findIndex((_, i) => live(i));
  const hits = s.rows.map((_, i) => i).filter((i) => i !== pivot && live(i));
  const rows = s.rows.map((r, i) => (hits.includes(i) ? r.map((v, j) => v ^ s.rows[pivot][j]) : r));
  const code = s.code[col] === value ? s.code : s.code.map((v, j) => v ^ s.rows[pivot][j]);
  stages.push({ rows, used: [...s.used, pivot], code, pivot, hits });
}

const CELL = 74;
const GAP = 30;
const X0 = 960 - ((NP + NE) * CELL + GAP) / 2 + 40;
const CODE_Y = 96;
const ROW_Y = 256;
const colX = (j: number) => X0 + j * CELL + (j >= NP ? GAP : 0);
const rowY = (i: number) => ROW_Y + i * (CELL + 12);

function codeRow(c: Ctx, from: number[], to: number[], flip: number, a: number, locked: number[]) {
  c.save();
  c.globalAlpha *= a;
  for (let j = 0; j < NP + NE; j++) {
    const changing = from[j] !== to[j];
    const v = flip < 0.5 ? from[j] : to[j];
    const h = changing ? Math.abs(1 - 2 * flip) : 1;
    const x = colX(j);
    const role = j < NP ? ROLE.p : ROLE.e;
    c.fillStyle = v ? role.solid : role.light;
    if (locked.includes(j)) c.fillStyle = v ? INK : "#fff";
    const hh = (CELL - 8) * h;
    c.fillRect(x + 4, CODE_Y + CELL / 2 - hh / 2, CELL - 8, hh);
    if (locked.includes(j)) {
      c.strokeStyle = INK;
      c.lineWidth = 6;
      c.strokeRect(x + 4, CODE_Y + 4, CELL - 8, CELL - 8);
    }
  }
  c.restore();
}

function switchRow(
  c: Ctx,
  row: number[],
  prev: number[],
  t: number,
  y: number,
  a: number,
  on: boolean,
  pivot: boolean,
) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  // the switch itself
  const sx = X0 - 130;
  c.fillStyle = on ? INK : FAINT;
  c.fillRect(sx, y + 17, 80, 40);
  c.fillStyle = on ? "#fff" : GRAY;
  c.fillRect(sx + (on ? 46 : 6), y + 23, 28, 28);
  for (let j = 0; j < NP + NE; j++) {
    const v = lerp(prev[j], row[j], t);
    const x = colX(j) + CELL / 2;
    const cy = y + CELL / 2;
    c.fillStyle = FAINT;
    c.fillRect(x - 6, cy - 6, 12, 12);
    if (v > 0) {
      const s = lerp(12, CELL - 18, v);
      c.fillStyle = (j < NP ? ROLE.p : ROLE.e).solid;
      c.fillRect(x - s / 2, cy - s / 2, s, s);
    }
  }
  if (pivot) {
    c.strokeStyle = INK;
    c.lineWidth = 5;
    c.strokeRect(X0 - 8, y - 1, colX(NP + NE - 1) + CELL - X0 + 16, CELL + 2);
  }
  c.restore();
}

// ---- the real thing, block by block in the solver's own order ----
const content = contentBytes(MSG);
const { plans } = solve2024(MSG, heroStencil);
const L = layout13(MSG);
const inMessage = (b: number, bit: number) => b === 0 && bit < content.length * 8;
const locks = plans.map((p, b) => p.steps.filter((s) => !inMessage(b, s.bit)));
export const LOCKS = locks.reduce((a, l) => a + l.length, 0);
const LONGEST = Math.max(...locks.map((l) => l.length));

let memo = { n: 0, blocks: startBlocks(content), locked: new Uint8Array(QR * QR) };
function lockedState(n: number) {
  if (n < memo.n) memo = { n: 0, blocks: startBlocks(content), locked: new Uint8Array(QR * QR) };
  for (let i = memo.n; i < n; i++) {
    for (let b = 0; b < BLOCKS; b++) {
      const step = locks[b][i];
      if (!step) continue;
      const pos = bitPos[b][step.bit];
      const want = (heroStencil[pos] & 1) ^ +mask0(pos % QR, Math.floor(pos / QR));
      const block = memo.blocks[b];
      if (getBit(block, step.bit) !== want)
        for (let j = 0; j < block.length; j++) block[j] ^= step.vec[j];
      memo.locked[pos] = 1;
    }
  }
  memo.n = n;
  const m = spec.slice();
  let count = 0;
  for (let b = 0; b < BLOCKS; b++) {
    count += Math.min(n, locks[b].length);
    for (let i = 0; i < bitPos[b].length; i++) {
      const pos = bitPos[b][i];
      m[pos] = getBit(memo.blocks[b], i) ^ +mask0(pos % QR, Math.floor(pos / QR));
    }
  }
  return { m, locked: memo.locked, count };
}

const REPEAT = 1.9; // seconds per extra square in line 6

export const switches: Scene = {
  id: "switches",
  card: "Flipping switches",
  lines: [
    { text: "The 2024 version solves it one bit at a time." },
    {
      text: "Flip one {p:padding} bit,\nand a fixed set of {e:error correction} bits flips with it.",
      hold: 2,
    },
    { text: "So each {p:padding} bit is a switch, wired to its own set of squares.", hold: 0.8 },
    { text: "To control a square, take one switch that reaches it.", hold: 0.8 },
    { text: "XOR that switch into every other one that reaches the same square.", hold: 1.4 },
    { text: "Now nothing else can disturb it. Set the square, and lock it.", hold: 1 },
    { text: "Then do the same for the next square.", hold: 2.2 },
    {
      text: `In the real code, that's ${LOCKS.toLocaleString("en-US")} squares for every frame.`,
      hold: 6.2,
    },
  ],
  draw(c, k) {
    const toy = 1 - k.p(7, 0, 0.3);
    if (toy > 0) {
      c.save();
      c.globalAlpha = toy;
      const intro = k.p(0, 0.2, 0.5);
      // line 1: flip switches 1 and 4, then both back
      const demo = [1, 4, 4, 1];
      const demoAt = (i: number) => 1.1 + i * 1.25;
      let bits = code0.slice();
      let from = encode(bits);
      let to = from;
      let flip = 1;
      let active = -1;
      demo.forEach((d, i) => {
        const since = k.since(1, demoAt(i));
        if (since < 0) return;
        from = encode(bits);
        bits = bits.map((v, j) => (j === d ? v ^ 1 : v));
        to = encode(bits);
        flip = easeInOut(clamp(since / 0.4));
        active = d;
      });
      if (k.since(2) >= 0) active = -1;

      // which elimination step are we in, and how far
      let n = 0;
      let find = 0;
      let xor = 0;
      let set = 0;
      if (k.since(3) >= 0) {
        n = 1;
        find = k.p(3, 0.5, 0.3);
        xor = k.p(4, 0.8, 0.9 * stages[1].hits.length, (t) => t);
        set = k.p(5, 1.2, 0.4);
      }
      for (const i of [2, 3]) {
        const s = k.since(6, 0.3 + (i - 2) * REPEAT);
        if (s < 0) continue;
        n = i;
        find = easeOut(clamp(s / 0.2));
        xor = easeInOut(clamp((s - 0.45) / 0.5));
        set = easeInOut(clamp((s - 1.1) / 0.35));
      }
      const prev = stages[Math.max(0, n - 1)];
      const cur = stages[n];
      const lockedCols = WANT.slice(0, set >= 1 ? n : Math.max(0, n - 1)).map((w) => w.col);
      if (n > 0) codeRow(c, prev.code, cur.code, set, intro, lockedCols);
      else codeRow(c, from, to, flip, intro, []);
      text(c, "code", X0 - 150, CODE_Y + 56, { font: pixel(56), align: "left", alpha: intro });

      // highlighted column
      if (n > 0 && find > 0) {
        const { col } = WANT[n - 1];
        c.save();
        c.globalAlpha *= find * (k.since(6) < 0 && set >= 1 ? 1 - k.p(6, 0, 0.2) : 1);
        c.fillStyle = "rgba(0,0,0,0.07)";
        c.fillRect(colX(col) - 4, CODE_Y - 14, CELL + 8, rowY(NP - 1) + CELL + 14 - CODE_Y + 14);
        c.restore();
      }

      for (let i = 0; i < NP; i++) {
        const shown = Math.max(
          easeOut(clamp(k.since(2, 0.2 + i * 0.12) / 0.3)),
          demo.includes(i) ? easeOut(clamp(k.since(1, demoAt(demo.indexOf(i)) - 0.5) / 0.3)) : 0,
        );
        const used = prev.used.includes(i) || (cur.pivot === i && set >= 1 && n > 0);
        const isPivot = n > 0 && cur.pivot === i && find > 0;
        // the first square takes its rows one by one, later ones all at once
        const hit = cur.hits.indexOf(i);
        const slow = clamp(xor * cur.hits.length - hit);
        const t = hit < 0 ? 1 : n === 1 ? easeInOut(clamp(slow / 0.8)) : xor;
        const y = rowY(i);
        const isOn = k.since(1) >= 0 && k.since(2) < 0 && bits[i] !== code0[i];
        switchRow(
          c,
          cur.rows[i],
          n > 0 ? prev.rows[i] : cur.rows[i],
          n > 0 ? t : 1,
          y,
          shown * (used ? 0.22 : 1),
          isOn || isPivot || (active === i && flip < 1),
          isPivot && !used,
        );
        // the pivot row travelling onto each row it is XORed into
        if (hit >= 0 && t > 0 && t < 1) {
          c.save();
          c.globalAlpha *= 0.55 * Math.sin(Math.PI * t);
          const py = lerp(rowY(cur.pivot), y, easeOut(t));
          for (let j = 0; j < NP + NE; j++) {
            if (!prev.rows[cur.pivot][j]) continue;
            c.strokeStyle = INK;
            c.lineWidth = 5;
            c.strokeRect(colX(j) + 7, py + 7, CELL - 14, CELL - 14);
          }
          c.restore();
        }
      }
      c.restore();
    }

    const real = k.p(7, 0.2, 0.4);
    if (real > 0) {
      c.save();
      c.globalAlpha = real;
      const n = Math.round(clamp(k.since(7, 1) / 7) * LONGEST);
      const { m, locked, count } = lockedState(n);
      const cx = 800;
      grid(c, QR, cx, 454, 12, 1, (i) => {
        const r = L.role[i];
        if (r === "f" || locked[i]) return m[i] ? INK : r === "f" ? null : "#fff";
        return m[i] ? ROLE[r].solid : ROLE[r].light;
      });
      pictureFrame(c, cx, 454, 12, 1);
      text(c, count.toLocaleString("en-US"), 1300, 440, { font: pixel(150) });
      text(c, "squares locked", 1300, 500, { font: sans(38), color: GRAY });
      c.restore();
    }
  },
};
