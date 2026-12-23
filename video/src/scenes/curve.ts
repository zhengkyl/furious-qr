import {
  clamp,
  type Ctx,
  easeInOut,
  easeOut,
  GRAY,
  INK,
  lerp,
  pixel,
  ROLE,
  type Scene,
  text,
} from "../engine.ts";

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

export const curve: Scene = {
  id: "curve",
  card: "Running it backwards",
  lines: [
    { text: "Error correction works a lot like points on a curve.", hold: 0.6 },
    {
      text: "Four points are enough to pin this curve down.\nThe code stores two {e:extra points} from it.",
      hold: 0.8,
    },
    { text: "Lose any two, and the four that survive still give you the whole curve.", hold: 1.8 },
    { text: "Now go backwards. Decide where the {e:extra points} should land.", hold: 1 },
    { text: "Then solve for the {p:padding} that puts them there.", hold: 2 },
    { text: "Any four points will do. You choose four, and the other two follow.", hold: 1 },
    {
      text: "Our code is split into blocks of 133 bytes.\nWe choose 107, and the other 26 follow.",
      hold: 1.6,
    },
  ],
  draw(c, k) {
    const graph = 1 - k.p(6, 0, 0.4);
    if (graph > 0) {
      c.save();
      c.globalAlpha = graph;
      // points 0 and 1 belong to the picture and stay put, 2 and 3 are free
      const solve = k.p(4, 0.4, 2.6);
      const ec = startEc.map((v, i) => lerp(v, wantedEc[i], solve));
      const ys = [
        start[0],
        start[1],
        ...[2, 3].map((x) => through([0, 1, 4, 5], [start[0], start[1], ...ec], x)),
        ...ec,
      ];
      const y = (x: number) => through([0, 1, 4, 5], [ys[0], ys[1], ys[4], ys[5]], x);

      const drawn = lerp(-0.45, 5.45, k.p(0, 0.9, 1.4));
      const goneA = k.p(2, 0.9, 0.3) * (1 - k.p(2, 5.8, 0.4));
      if (drawn > -0.45) {
        c.strokeStyle = INK;
        c.lineWidth = 6;
        c.lineJoin = "round";
        c.beginPath();
        for (let x = -0.45; x <= drawn; x += 0.02) c.lineTo(sx(x), sy(y(x)));
        c.stroke();
      }
      const pads = [0, 1, 2, 3];
      for (const i of pads) {
        const pop = easeOut(clamp(k.since(0, 0.2 + i * 0.12) / 0.3));
        const size = P * pop * (i === 1 ? 1 - goneA : 1);
        const held = i < 2 && k.since(4) >= 0;
        square(c, i, ys[i], held ? INK : ROLE.p.solid, size);
        const chosen = k.p(5, 0.4, 0.3);
        if (chosen > 0) ringFor(c, k.since(5, 0.4), i, ys[i], chosen);
      }
      for (const i of [4, 5]) {
        const pop = easeOut(clamp(k.since(1, 2.2 + (i - 4) * 0.3) / 0.3));
        square(c, i, ys[i], ROLE.e.solid, P * pop * (i === 5 ? 1 - goneA : 1));
        const target = k.p(3, 1.2 + (i - 4) * 0.35, 0.35, easeOut);
        const met = k.p(4, 3, 0.3);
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
      text(c, "picture", (sx(0) + sx(1)) / 2, 850, {
        font: pixel(48),
        align: "center",
        alpha: lab,
      });
      text(c, "free padding", (sx(2) + sx(3)) / 2, 850, {
        font: pixel(48),
        align: "center",
        alpha: lab,
      });
      text(c, "picture", (sx(4) + sx(5)) / 2, 850, {
        font: pixel(48),
        align: "center",
        alpha: lab,
      });
      c.restore();
    }

    // 133 bytes of one block, 107 of them chosen
    const bar = k.p(6, 0.3, 0.5);
    if (bar > 0) {
      const cols = 19;
      const cell = 66;
      const x0 = 960 - (cols * cell) / 2;
      const y0 = 330;
      const slide = k.p(6, 3, 1.2, easeInOut);
      for (let i = 0; i < 133; i++) {
        const a = clamp(k.since(6, 0.3 + i * 0.006) / 0.25);
        const x = x0 + (i % cols) * cell;
        const y = y0 + Math.floor(i / cols) * cell - 40;
        c.save();
        c.globalAlpha = a;
        const r = i < 107 ? ROLE.p : ROLE.e;
        // the 26 that follow move from the ec bytes into the padding
        const wasChosen = i < 107 ? 1 : 0;
        const nowChosen = i >= 30 && i < 56 ? 0 : 1;
        const chosen = lerp(wasChosen, nowChosen, clamp(slide * 1.6 - (i / 133) * 0.6));
        c.fillStyle = r.light;
        c.fillRect(x + 3, y + 3, cell - 6, cell - 6);
        c.fillStyle = r.solid;
        const s = (cell - 6) * chosen;
        c.fillRect(x + cell / 2 - s / 2, y + cell / 2 - s / 2, s, s);
        c.restore();
      }
      text(c, "filled = chosen", 960, 210, {
        font: pixel(56),
        align: "center",
        color: INK,
        alpha: bar,
      });
      text(c, "pale = follows from the rest", 960, 850, {
        font: pixel(48),
        align: "center",
        color: GRAY,
        alpha: bar,
      });
    }
  },
};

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
