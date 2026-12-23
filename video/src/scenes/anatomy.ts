import { generate } from "../../../typescript/src/furious-qr.ts";
import {
  clamp,
  type Ctx,
  easeOut,
  GRAY,
  hash,
  INK,
  pixel,
  ROLE,
  type Role,
  sans,
  type Scene,
  text,
} from "../engine.ts";
import { grid, layoutOf, mix, MSG } from "../qr.ts";

const qr = generate(MSG, { minVersion: 3, maxVersion: 3, maxEcl: 0, mask: 0 });
const N = 29;
const S = 28;
const CX = 960;
const CY = 454;
const L = layoutOf(3, 0, 2 + MSG.length);
const left = CX - (N * S) / 2;
const top = CY - (N * S) / 2;
const at = (pos: number) => [left + (pos % N) * S, top + Math.floor(pos / N) * S] as const;

function label(
  c: Ctx,
  title: string,
  sub: string,
  x: number,
  y: number,
  tx: number,
  ty: number,
  a: number,
) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha = a;
  const right = x > CX;
  c.strokeStyle = INK;
  c.lineWidth = 3;
  c.beginPath();
  c.moveTo(right ? x - 16 : x + 16, y - 14);
  c.lineTo(tx, ty);
  c.stroke();
  text(c, title, x, y, { font: pixel(56), align: right ? "left" : "right" });
  text(c, sub, x, y + 40, { font: sans(30), color: GRAY, align: right ? "left" : "right" });
  c.restore();
}

export const anatomy: Scene = {
  id: "anatomy",
  card: "Bad Apple in a QR code",
  lines: [
    { text: "A QR code is a grid of squares. Each square is one bit.", hold: 0.6 },
    {
      text: "Some squares never change.\nThey help a scanner find the code and line up its grid.",
      hold: 0.8,
    },
    {
      text: "The rest is data. It starts in the bottom right and snakes through two columns at a time.",
      hold: 1.8,
    },
    { text: "Every eight squares make a byte.", hold: 0.8 },
    { text: "First comes the {m:message}. Then {p:padding} to fill the space.", hold: 0.6 },
    { text: "Then {e:error correction}, in case some squares get misread.", hold: 1 },
  ],
  draw(c, k) {
    const digits = k.p(0, 1.2, 0.5) * (1 - k.p(1, 0, 0.3));
    const fixed = k.span(1, 2);
    const snake = k.p(2, 0.5, 5.6, (t) => t) * (L.order.length + 8);
    const bytes = k.p(3, 0, 0.4);
    const roleOn = (r: Role | "f", rank: number) => {
      if (r === "f") return 0;
      const start = r === "m" ? k.since(4, 0.2) : r === "p" ? k.since(4, 1.8) : k.since(5, 0.2);
      return clamp(start / 0.25 - (rank % 8) * 0.02 - Math.floor(rank / 8) * 0.03);
    };
    const pathOn = k.p(2, 0, 0.3);

    grid(
      c,
      N,
      CX,
      CY,
      S,
      0,
      (i) => {
        const on = qr.matrix[i] & 1;
        const r = L.role[i];
        let col = on ? INK : "#ffffff";
        if (r !== "f") {
          if (fixed > 0) col = mix(col, "#ffffff", 0.86 * fixed);
          if (pathOn > 0) {
            // unread data stays pale until the snake reaches it
            const seen = clamp((snake - L.rank[i]) / 6);
            col = mix(col, on ? "#c4c4c4" : "#ffffff", pathOn * (1 - seen));
          }
          const a = roleOn(r, L.rank[i]);
          if (a > 0) col = mix(col, on ? ROLE[r].solid : ROLE[r].light, a);
        }
        return col;
      },
      (i) => easeOut(clamp((k.t - hash(i) * 0.7) / 0.3)),
    );

    if (digits > 0) {
      c.save();
      c.globalAlpha = digits;
      c.font = pixel(26);
      c.textAlign = "center";
      for (let i = 0; i < N * N; i++) {
        const [x, y] = at(i);
        const on = qr.matrix[i] & 1;
        c.fillStyle = on ? "#fff" : "#9a9a9a";
        c.fillText(on ? "1" : "0", x + S / 2, y + S / 2 + 8);
      }
      c.restore();
    }

    if (fixed > 0) {
      const a = (d: number) => k.p(1, d, 0.35) * (1 - k.p(2, 0, 0.3));
      label(c, "corners", "find the code", left - 90, top + 90, left - 6, top + 3.5 * S, a(0.5));
      label(
        c,
        "timing",
        "count rows and columns",
        left - 90,
        top + 400,
        left + 6 * S - 6,
        top + 12.5 * S,
        a(1.3),
      );
      label(
        c,
        "alignment",
        "correct for tilt",
        left + N * S + 90,
        top + 700,
        left + 25 * S,
        top + 22.5 * S,
        a(2.1),
      );
    }

    // the snake's head and trail
    const head = Math.floor(snake);
    if (pathOn > 0 && head > 0 && k.since(3) < 0) {
      const fade = 1 - k.p(3, -0.5, 0.4);
      c.save();
      c.globalAlpha = fade;
      c.strokeStyle = "#ff5a00";
      c.lineWidth = 5;
      c.lineJoin = "round";
      c.beginPath();
      const from = Math.max(0, head - 90);
      for (let r = from; r < Math.min(head, L.order.length); r++) {
        const [x, y] = at(L.order[r]);
        if (r === from) c.moveTo(x + S / 2, y + S / 2);
        else c.lineTo(x + S / 2, y + S / 2);
      }
      c.stroke();
      c.restore();
    }

    if (bytes > 0) {
      // outline the edges where neighbouring squares belong to different bytes
      const byteAt = (x: number, y: number) =>
        x < 0 || y < 0 || x >= N || y >= N || L.rank[y * N + x] < 0 ? -1 : L.rank[y * N + x] >> 3;
      c.save();
      c.strokeStyle = "#ff5a00";
      c.lineWidth = 3;
      c.globalAlpha = 1 - k.p(4, 0, 0.4);
      c.beginPath();
      for (let y = 0; y < N; y++) {
        for (let x = 0; x < N; x++) {
          const b = byteAt(x, y);
          if (b < 0 || k.since(3) * 90 < b) continue;
          const [px, py] = at(y * N + x);
          if (byteAt(x - 1, y) !== b) c.rect(px, py, 0.01, S);
          if (byteAt(x + 1, y) !== b) c.rect(px + S, py, 0.01, S);
          if (byteAt(x, y - 1) !== b) c.rect(px, py, S, 0.01);
          if (byteAt(x, y + 1) !== b) c.rect(px, py + S, S, 0.01);
        }
      }
      c.stroke();
      c.restore();
    }
  },
};
