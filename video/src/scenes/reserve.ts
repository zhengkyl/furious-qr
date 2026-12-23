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
} from "../engine.ts";
import { measured, mix } from "../qr.ts";
import { KEPT, REPAIRS } from "./breaks.ts";

const RESERVES = [13, 9, 6, 3, 0];
const pts = RESERVES.map((r) => ({
  r,
  wrong: measured.wrong[`reserve_${r}`],
  scans: measured.camera[`reserve_${r}`],
}));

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
    const on = p.r === KEPT ? focus : 0;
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

export const reserve: Scene = {
  id: "reserve",
  card: "The last tradeoff",
  lines: [
    {
      text: "Breaking more bytes makes a cleaner picture.\nBut a blurry photo needs those repairs too.",
      hold: 1.2,
    },
    {
      text: `So by default, of the ${REPAIRS} bytes each block can repair,\nfurious-qr saves ${KEPT} for the camera.`,
      hold: 1,
    },
  ],
  draw(c, k) {
    c.save();
    c.globalAlpha = k.p(0, 0, 0.3);
    chart(c, k.p(0, 0.8, 3.4), k.p(1, 0.4, 0.4));
    c.restore();
  },
};
