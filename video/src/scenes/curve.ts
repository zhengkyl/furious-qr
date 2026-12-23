import {
  clamp,
  type Ctx,
  easeOut,
  FAINT,
  GRAY,
  hash,
  INK,
  lerp,
  pixel,
  ROLE,
  sans,
  type Scene,
  text,
  WRONG,
} from "../engine.ts";
import { Block, inverse, mul, pow2 } from "../gf.ts";
import { K, N, R } from "../picture.ts";

// Four points fix a cubic. Points 0-3 hold padding, 4-5 are error correction.
const start = [0.25, 0.62, 0.55, 0.3];
const wantedEc = [0.74, 0.5];

function through(px: number[], py: number[], x: number) {
  let sum = 0;
  for (let i = 0; i < px.length; i++) {
    let l = py[i];
    for (let j = 0; j < px.length; j++) if (j !== i) l *= (x - px[j]) / (px[i] - px[j]);
    sum += l;
  }
  return sum;
}
const startEc = [4, 5].map((x) => through([0, 1, 2, 3], start, x));

const MISREAD = 0.34;

const X0 = 330;
const DX = 252;
const Y0 = 770;
const SY = 700;
const P = 44;
const sx = (x: number) => X0 + x * DX;
const sy = (y: number) => Y0 - y * SY;

function square(c: Ctx, x: number, y: number, color: string, size = P) {
  if (size <= 0) return;
  c.fillStyle = color;
  c.fillRect(sx(x) - size / 2, sy(y) - size / 2, size, size);
}

// ---- one real block, as points on its real curve ----
// Byte i is the curve's height at X[i], times a constant that only depends on i.
const block = new Block(K, R);
const X = Array.from({ length: N }, (_, i) => pow2(N - 1 - i));
const SCALE = X.map((x, i) => inverse(X.reduce((p, y, j) => (j === i ? p : mul(p, x ^ y)), 1)));
const UNSCALE = SCALE.map(inverse);
const heights = (bytes: number[]) => bytes.map((b, i) => mul(b, UNSCALE[i]));
const all = Array.from({ length: N }, (_, i) => i);
const first = block.encode(Array.from({ length: K }, (_, i) => Math.floor(hash(i, 5) * 256)));

// Move one chosen point up or down by one. The other 26 are worked out again.
const NUDGED = [12, 40, 71, 95];
const nudges = [first];
for (const i of NUDGED) {
  const next = nudges.at(-1)!.slice();
  next[i] = mul(heights(next)[i] ^ 1, SCALE[i]);
  nudges.push(block.encode(next.slice(0, K)));
}
const nudgedHeights = nudges.map(heights);
for (const [n, h] of nudgedHeights.entries())
  if (n > 0 && all.slice(K).some((i) => h[i] === nudgedHeights[n - 1][i]))
    throw new Error("a point stayed put");

const PX0 = 230;
const PXW = 1500;
const PY0 = 790;
const PYH = 640;
const plotX = (i: number) => PX0 + ((i + 0.5) / N) * PXW;
const plotY = (v: number) => PY0 - (v / 255) * PYH;

export const NUDGE_AT = (n: number) => 1.6 + n * 1.1;

export const curve: Scene = {
  id: "curve",
  card: "Points on a curve",
  lines: [
    { text: "The bytes in a block act like points on a curve.", hold: 0.4 },
    {
      text: "Four points are enough to pin this curve down.\nThe code stores two {e:extra points} from it.",
      hold: 0.3,
    },
    {
      text: "If you know which two are missing,\nthe other four still give you the whole curve.",
      hold: 0.5,
    },
    {
      text: "If you don't know which one is wrong, you need both {e:extra points} to fix it.\nThe odd one out is the one that doesn't fit.",
      hold: 0.4,
    },
    {
      text: "Now go backwards. Decide where the {e:extra points} should land,\nthen solve for the {p:padding} that puts them there.",
      hold: 0.8,
    },
    { text: "Any four points will do. You choose four, and the other two follow.", hold: 0.5 },
    {
      text: "The real curve isn't smooth like this.\nIts math only has the numbers 0 to 255, so it looks like noise.",
      hold: 0.4,
    },
    {
      text: `Move one point by a single step,\nand all ${R} points of {e:error correction} jump somewhere new.`,
      hold: 1,
    },
    {
      text: `But the counting is the same. A block has ${N} points.\nChoose any ${K}, and the other ${R} follow.`,
      hold: 1.4,
    },
  ],
  draw(c, k) {
    const graph = 1 - k.p(6, 1.2, 0.5);
    if (graph > 0) {
      c.save();
      c.globalAlpha = graph;
      // points 0 and 1 belong to the picture and stay put, 2 and 3 are free
      const solve = k.p(4, 3.6, 2.4);
      const ec = startEc.map((v, i) => lerp(v, wantedEc[i], solve));
      const ys = [
        start[0],
        start[1],
        ...[2, 3].map((x) => through([0, 1, 4, 5], [start[0], start[1], ...ec], x)),
        ...ec,
      ];
      const y = (x: number) => through([0, 1, 4, 5], [ys[0], ys[1], ys[4], ys[5]], x);

      const drawn = lerp(-0.45, 5.45, k.p(0, 0.9, 1.4));
      const gone = k.p(2, 0.9, 0.3) * (1 - k.p(3, 0, 0.3));
      // one misread point sits off the curve, then gets pulled back
      const off = k.p(3, 0.8, 0.4) * (1 - k.p(3, 5.4, 0.5));
      if (drawn > -0.45) {
        c.strokeStyle = INK;
        c.lineWidth = 6;
        c.lineJoin = "round";
        c.beginPath();
        for (let x = -0.45; x <= drawn; x += 0.02) c.lineTo(sx(x), sy(y(x)));
        c.stroke();
      }
      if (off > 0) {
        c.save();
        c.globalAlpha *= off;
        c.strokeStyle = WRONG;
        c.lineWidth = 5;
        c.setLineDash([10, 8]);
        c.beginPath();
        c.moveTo(sx(2), sy(ys[2]));
        c.lineTo(sx(2), sy(ys[2] + MISREAD * off));
        c.stroke();
        c.restore();
      }
      for (const i of [0, 1, 2, 3]) {
        const pop = easeOut(clamp(k.since(0, 0.2 + i * 0.12) / 0.3));
        const size = P * pop * (i === 1 ? 1 - gone : 1);
        const held = i < 2 && k.since(4) >= 0;
        const bad = i === 2 && off > 0;
        const at = ys[i] + (bad ? MISREAD * off : 0);
        square(c, i, at, bad ? WRONG : held ? INK : ROLE.p.solid, size);
        const chosen = k.p(5, 0.4, 0.3);
        if (chosen > 0) ringFor(c, k.since(5, 0.4), i, ys[i], chosen);
      }
      for (const i of [4, 5]) {
        const pop = easeOut(clamp(k.since(1, 2.2 + (i - 4) * 0.3) / 0.3));
        square(c, i, ys[i], ROLE.e.solid, P * pop * (i === 5 ? 1 - gone : 1));
        const target = k.p(4, 1.4 + (i - 4) * 0.35, 0.35, easeOut);
        const met = k.p(4, 6, 0.3);
        if (target > 0 && met < 1) {
          c.save();
          c.globalAlpha *= 1 - met;
          c.strokeStyle = ROLE.e.solid;
          c.lineWidth = 5;
          c.setLineDash([10, 8]);
          const s = (P + 18) * target;
          c.strokeRect(sx(i) - s / 2, sy(wantedEc[i - 4]) - s / 2, s, s);
          c.restore();
        }
        const chosen = k.p(5, 0.4, 0.3);
        if (chosen > 0) ringFor(c, k.since(5, 0.4), i, ys[i], chosen);
      }
      // labels under the points
      const lab = k.p(4, 0.2, 0.4) * (1 - k.p(5, 0, 0.3));
      for (const [from, str] of [
        [0, "picture"],
        [2, "free padding"],
        [4, "picture"],
      ] as const)
        text(c, str, (sx(from) + sx(from + 1)) / 2, 850, {
          font: pixel(48),
          align: "center",
          alpha: lab,
        });
      c.restore();
    }

    const real = k.p(6, 1.6, 0.5);
    if (real > 0) {
      c.save();
      c.globalAlpha = real;
      for (const v of [0, 255]) {
        c.fillStyle = FAINT;
        c.fillRect(PX0, plotY(v) - 1, PXW, 2);
        text(c, String(v), PX0 - 24, plotY(v) + 14, {
          font: pixel(48),
          align: "right",
          color: GRAY,
        });
      }
      text(c, "one real block, each byte scaled by a fixed amount for its position", 960, 96, {
        font: sans(32),
        color: GRAY,
        align: "center",
      });

      let n = 0;
      while (n < NUDGED.length && k.since(7, NUDGE_AT(n)) >= 0) n++;
      const t = n > 0 ? easeOut(clamp(k.since(7, NUDGE_AT(n - 1)) / 0.35)) : 1;
      const from = nudgedHeights[Math.max(0, n - 1)];
      const to = nudgedHeights[n];

      const move = k.since(8, 3);
      const set = move < 0 ? 0 : Math.min(3, 1 + Math.floor(move / 1.3));
      const lead = n > 0 && k.since(8) < 0 ? NUDGED[n - 1] : -1;
      for (const i of all) {
        const pop = easeOut(clamp(k.since(6, 1.7 + (i / N) * 1.4) / 0.3));
        if (pop <= 0) continue;
        const r = i < K ? ROLE.p : ROLE.e;
        const cx = plotX(i);
        const cy = plotY(lerp(from[i], to[i], t));
        const s = 17 * pop;
        const follows = k.since(8) >= 0 && inSet(i, set);
        c.fillStyle = follows ? "#fff" : r.solid;
        c.fillRect(cx - s / 2, cy - s / 2, s, s);
        if (follows) {
          c.strokeStyle = r.solid;
          c.lineWidth = 4;
          c.strokeRect(cx - s / 2 + 1, cy - s / 2 + 1, s - 2, s - 2);
        }
        if (i === lead) {
          c.strokeStyle = INK;
          c.lineWidth = 5;
          c.strokeRect(cx - 20, cy - 20, 40, 40);
        }
      }
      text(c, "filled = chosen, hollow = follows", 960, 866, {
        font: pixel(48),
        align: "center",
        color: GRAY,
        alpha: k.p(8, 0.3, 0.3),
      });
      c.restore();
    }
  },
};

// Different sets of 26 that follow from the rest
const inSet = (i: number, set: number) =>
  [i >= K, i >= 30 && i < 30 + R, (i * 5) % N < R, i < R][set];

// Cycles through different sets of four, to show that any four work.
const SETS = [
  [0, 1, 2, 3],
  [0, 1, 4, 5],
  [1, 2, 3, 5],
  [0, 2, 4, 5],
];
function ringFor(c: Ctx, since: number, i: number, y: number, a: number) {
  const set = SETS[Math.min(SETS.length - 1, Math.floor(since / 1.1))];
  if (!set.includes(i)) return;
  c.save();
  c.globalAlpha *= a;
  c.strokeStyle = INK;
  c.lineWidth = 6;
  const s = P + 24;
  c.strokeRect(sx(i) - s / 2, sy(y) - s / 2, s, s);
  c.restore();
}
