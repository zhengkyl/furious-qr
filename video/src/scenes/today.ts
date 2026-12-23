import { PixelArt } from "../../../typescript/src/extras/PixelArt.ts";
import { ByteEncoder } from "../../../typescript/src/furious-qr.ts";
import {
  clamp,
  type Ctx,
  FAINT,
  GRAY,
  INK,
  pixel,
  ROLE,
  sans,
  type Scene,
  text,
  WRONG,
} from "../engine.ts";
import { details, QR } from "../legacy.ts";
import { frame, grid, HERO, layout13, measured, messages, mix, MSG } from "../qr.ts";
import { heroStencil, painted, pictureFrame, spec } from "./space.ts";

const L = layout13(MSG);
const solve = (msg: string) => {
  const art = new PixelArt(heroStencil);
  const m = art.build(new ByteEncoder(msg), { ...details }).matrix.map((v) => v & 1);
  return { m, breaks: art.breaks };
};
const solved = solve(MSG).m;
const longer = solve(messages()[HERO]);
const broken = new Set(longer.breaks.flatMap((b) => L.order.slice(b.index * 8, b.index * 8 + 8)));
const old = frame("2024_plain", HERO);
const wrongIn = (m: Uint8Array, i: number) =>
  heroStencil[i] >> 1 !== 0 && (heroStencil[i] & 1) !== m[i];

const RESERVES = [13, 9, 6, 3, 0];
const pts = RESERVES.map((r) => ({
  r,
  wrong: measured.wrong[`reserve_${r}`],
  scans: measured.camera[`reserve_${r}`],
}));
const oldWrong = Math.round(measured.wrong["2024_pattern"]);
const newWrong = Math.round(measured.wrong.reserve_3);

function chart(c: Ctx, grow: number, focus: number) {
  const x0 = 420;
  const x1 = 1560;
  const y0 = 760;
  const y1 = 130;
  const px = (w: number) => x0 + ((52 - w) / 44) * (x1 - x0);
  const py = (s: number) => y0 - s * (y0 - y1);
  for (const v of [0, 0.5, 1]) {
    c.fillStyle = v === 0 ? "#9a9a9a" : FAINT;
    c.fillRect(x0, py(v) - 1, x1 - x0, 2);
    text(c, `${v * 100}%`, x0 - 22, py(v) + 14, { font: sans(34), align: "right", color: GRAY });
  }
  text(c, "photos that scan", x0 - 22, y1 - 44, { font: sans(32), color: GRAY, align: "right" });
  text(c, "simulated blurry phone photos,", x0 + 60, y0 - 110, { font: sans(32), color: GRAY });
  text(c, "read with ZXing", x0 + 60, y0 - 66, { font: sans(32), color: GRAY });
  text(c, "cleaner picture", x1 - 110, y0 + 104, { font: sans(32), color: GRAY, align: "right" });
  c.fillStyle = GRAY;
  c.fillRect(x1 - 92, y0 + 92, 72, 4);
  c.beginPath();
  c.moveTo(x1, y0 + 94);
  c.lineTo(x1 - 22, y0 + 82);
  c.lineTo(x1 - 22, y0 + 106);
  c.fill();
  const shown = grow * (pts.length - 1);
  c.strokeStyle = INK;
  c.lineWidth = 6;
  c.lineJoin = "round";
  c.beginPath();
  pts.forEach((p, i) => {
    if (i === 0) c.moveTo(px(p.wrong), py(p.scans));
    else if (shown > i - 1) {
      const q = pts[i - 1];
      const t = clamp(shown - (i - 1));
      c.lineTo(px(q.wrong + (p.wrong - q.wrong) * t), py(q.scans + (p.scans - q.scans) * t));
    }
  });
  c.stroke();
  pts.forEach((p, i) => {
    const a = clamp((shown - i + 0.15) * 6);
    if (a <= 0) return;
    const x = px(p.wrong);
    const y = py(p.scans);
    const on = p.r === 3 ? focus : 0;
    const s = 30 + on * 14;
    c.fillStyle = mix(INK, ROLE.e.solid, on);
    c.fillRect(x - s / 2, y - s / 2, s, s);
    text(c, `${Math.round(p.scans * 100)}%`, x + (i > 2 ? 34 : 0), y + (i > 2 ? 0 : -34), {
      font: pixel(56),
      align: i > 2 ? "left" : "center",
      alpha: a,
    });
    text(c, `${Math.round(p.wrong)}`, x, y0 + 48, {
      font: sans(34),
      align: "center",
      color: GRAY,
      alpha: a,
    });
  });
  text(c, "wrong squares", x0 - 22, y0 + 48, { font: sans(32), color: GRAY, align: "right" });
}

export const today: Scene = {
  id: "today",
  card: "Two years later",
  lines: [
    { text: "The solver in furious-qr today works on whole bytes.", hold: 0.4 },
    { text: "{p:Padding} under the picture is written directly.", hold: 0.8 },
    { text: "Then the {e:error correction} is solved in one go.", hold: 1.2 },
    {
      text: "If a square is out of reach, it writes a wrong byte on purpose,\nand lets the scanner's error correction repair it.",
      hold: 1.6,
    },
    { text: `That cuts the wrong squares from ${oldWrong} per frame to ${newWrong}.`, hold: 1.8 },
    {
      text: "But a blurry photo needs that error correction too.\nThe cleaner the picture, the fewer photos scan.",
      hold: 2.4,
    },
    {
      text: "So by default, of the 13 bytes each block can repair,\nit keeps 3 back for the camera.",
      hold: 1.2,
    },
  ],
  draw(c, k) {
    const one = 1 - k.p(4, 0, 0.35);
    if (one > 0) {
      c.save();
      c.globalAlpha = one;
      const write = k.since(1, 0.7) >= 0;
      const fix = k.since(2, 0.9) >= 0;
      const long = k.since(3, 0.3) >= 0;
      const mark = k.p(3, 1.4, 0.4);
      const tint = long ? 0 : 1 - k.p(2, 1.5, 0.5);
      const m = long ? longer.m : fix ? solved : write ? painted : spec;
      grid(c, QR, 960, 454, 12, 1, (i) => {
        const r = L.role[i];
        const ink = m[i] ? INK : "#ffffff";
        if (mark > 0 && broken.has(i)) return mix(ink, m[i] ? "#d44a00" : "#ffc9ad", mark);
        if (r === "f") return m[i] ? INK : null;
        const col = m[i] ? ROLE[r].solid : ROLE[r].light;
        const settled =
          r === "p" ? write && heroStencil[i] >> 1 : r === "e" ? fix && heroStencil[i] >> 1 : false;
        return mix(ink, col, settled ? 0 : tint);
      });
      pictureFrame(c, 960, 454, 12, one * (1 - k.p(3, 0, 0.3)));
      if (mark > 0) {
        text(c, String(longer.breaks.length), 1440, 440, {
          font: pixel(150),
          color: "#d44a00",
          alpha: mark,
        });
        text(c, "bytes broken on purpose", 1440, 500, { font: sans(34), color: GRAY, alpha: mark });
      }
      c.restore();
    }

    const two = k.p(4, 0.3, 0.4) * (1 - k.p(5, 0, 0.3));
    if (two > 0) {
      c.save();
      c.globalAlpha = two;
      [
        { m: old, cx: 530, n: oldWrong, label: "2024" },
        { m: longer.m, cx: 1390, n: newWrong, label: "today" },
      ].forEach(({ m, cx, label }) => {
        grid(c, QR, cx, 480, 10, 1, (i) => (wrongIn(m, i) ? WRONG : m[i] ? INK : null));
        text(c, label, cx - 345, 108, { font: pixel(64) });
      });
      c.restore();
    }

    const three = k.p(5, 0.3, 0.4);
    if (three > 0) {
      c.save();
      c.globalAlpha = three;
      chart(c, k.p(5, 1, 3), k.p(6, 0.4, 0.4));
      c.restore();
    }
  },
};
