import {
  clamp,
  type Ctx,
  FAINT,
  GRAY,
  hash,
  INK,
  lerp,
  pixel,
  sans,
  type Scene,
  text,
  WRONG,
} from "../engine.ts";
import { IMG_H, IMG_W, imgToQr, pictureBit, QR } from "../legacy.ts";
import { bw, frame, grid, HERO, measured } from "../qr.ts";

const plain = measured.opencv_2024_plain;
const pattern = measured.opencv_2024_pattern;
const pct = (v: number) => `${Math.round(v * 100)}%`;
const PX = 1070;
const FROM = 47; // seconds into Bad Apple

// One cell per frame of the whole video, dark when the reader got the message
const COLS = 40;
const CELL = 17;
function frames(c: Ctx, per: string, shown: number, a: number) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  for (let i = 0; i < Math.min(shown, per.length); i++) {
    c.fillStyle = per[i] === "1" ? INK : "#f6c3c8";
    c.fillRect(PX + (i % COLS) * CELL, 330 + Math.floor(i / COLS) * CELL, CELL - 2, CELL - 2);
  }
  c.restore();
}

function big(c: Ctx, value: string, label: string, a: number) {
  if (a <= 0) return;
  text(c, value, PX, 230, { font: pixel(220), alpha: a });
  text(c, label, PX, 292, { font: sans(36), color: GRAY, alpha: a });
}

// Picture square coordinates for the pattern sweep
const imgAt = new Map<number, [number, number]>();
for (let y = 0; y < IMG_H; y++)
  for (let x = 0; x < IMG_W; x++) {
    const [qx, qy] = imgToQr(x, y);
    imgAt.set(qy * QR + qx, [x, y]);
  }

// One second of video frames with 1/60 s camera shots on top. A shot that long
// straddles two frames half the time at 30 fps and 1 in 12 times at 5 fps, and
// this seed gives exactly that.
const SEED = 14;
const SHOTS = Array.from({ length: 12 }, (_, i) => (i + 0.2 + hash(i, SEED) * 0.6) / 12 - 1 / 120);
function track(c: Ctx, y: number, fps: number, a: number, grow: number) {
  if (a <= 0) return;
  c.save();
  c.globalAlpha *= a;
  const w = 720;
  text(c, `${fps} frames a second`, PX, y, { font: pixel(56) });
  for (let i = 0; i < fps; i++) {
    c.fillStyle = i % 2 ? "#d2d2d2" : FAINT;
    c.fillRect(PX + (i * w) / fps, y + 26, w / fps, 70);
  }
  let mixed = 0;
  SHOTS.forEach((s, i) => {
    const across = Math.floor(s * fps) !== Math.floor((s + 1 / 60) * fps);
    if (across) mixed++;
    const p = clamp(grow * SHOTS.length - i);
    c.fillStyle = across ? WRONG : INK;
    c.fillRect(PX + s * w, y + 26 + 35 - 50 * p, w / 60, 100 * p);
  });
  const done = clamp(grow * 4 - 3);
  text(c, `${mixed} of ${SHOTS.length} shots catch two frames`, PX, y + 160, {
    font: sans(34),
    color: GRAY,
    alpha: done,
  });
  c.restore();
}

export const scan: Scene = {
  id: "scan",
  card: "Why it didn't scan",
  lines: [
    { text: "This is how the first version looked.", hold: 1.2 },
    {
      text: "Some readers can handle it. OpenCV's mostly can't.\nHere's how it did on every frame.",
      hold: 1.2,
    },
    { text: `It could read ${pct(plain.read)} of them.`, hold: 1 },
    {
      text: `It found the corners in ${pct(plain.found)} of frames.\nIt just couldn't read what was between them.`,
      hold: 0.8,
    },
    {
      text: "The problem is large areas of solid color.\nWithout edges to follow, a reader loses its place in the grid.",
      hold: 1,
    },
    {
      text: "So break them up.\nWhite dots in the black, black diagonals in the white.",
      hold: 1.6,
    },
    {
      text: `It's the same picture and the same solver. Now ${pct(pattern.read)} of frames can be read.`,
      hold: 1.8,
    },
    {
      text: "It also plays at 5 frames a second,\nso a camera is less likely to catch two frames in one shot.",
      hold: 2.4,
    },
  ],
  draw(c, k) {
    // the video pauses on one frame while the pattern goes in
    const pause = k.since(4);
    const resume = k.since(6);
    const f = pause < 0 ? (FROM + k.t) * 5 : resume < 0 ? HERO : HERO + resume * 5;
    const sweep = k.since(5, 1.2) / 1.8;
    const a = frame("2024_plain", f);
    const b = frame("2024_pattern", f);
    const cx = lerp(960, 540, k.p(1, 0, 0.7));
    grid(c, QR, cx, 454, 12, 1, (i) => {
      if (sweep >= 1.2) return bw(b)(i);
      const at = imgAt.get(i);
      const order = at ? (at[0] + at[1]) / (IMG_W + IMG_H) : 0.5;
      return bw(sweep > order ? b : a)(i);
    });

    // close-ups of both patterns, 12 squares wide
    const zoom = k.p(5, 0.5, 0.4) * (1 - k.p(6, 0, 0.3));
    if (zoom > 0) {
      const swatch = (y: number, dark: boolean, delay: number, label: string) => {
        c.save();
        c.globalAlpha = zoom;
        const s = 25;
        const on = k.since(5, delay) >= 0 ? "pattern" : "plain";
        for (let j = 0; j < 12; j++)
          for (let i = 0; i < 24; i++) {
            c.fillStyle = pictureBit(dark, i + 1, j + 2, on) ? INK : "#fff";
            c.fillRect(PX + i * s, y + j * s, s, s);
          }
        c.strokeStyle = INK;
        c.lineWidth = 4;
        c.strokeRect(PX, y, 24 * s, 12 * s);
        text(c, label, PX, y - 22, { font: pixel(56) });
        c.restore();
      };
      swatch(150, true, 1.2, "black areas");
      swatch(540, false, 2, "white areas");
    }

    const first = 1 - k.p(5, 0, 0.35);
    frames(c, plain.perFrame, Math.floor(k.p(1, 1.8, 3, (t) => t) * plain.perFrame.length), first);
    big(c, pct(plain.read), "of frames read", k.p(2, 0, 0.3) * first);
    const second = 1 - k.p(7, 0, 0.3);
    frames(
      c,
      pattern.perFrame,
      Math.floor(k.p(6, 0.2, 2.2, (t) => t) * pattern.perFrame.length),
      second,
    );
    big(c, pct(pattern.read), "of frames read", k.p(6, 2.2, 0.3) * second);

    track(
      c,
      230,
      30,
      k.p(7, 0.3, 0.3),
      k.p(7, 0.7, 1.4, (t) => t),
    );
    track(
      c,
      530,
      5,
      k.p(7, 2.4, 0.3),
      k.p(7, 2.8, 1.4, (t) => t),
    );
    text(c, "each shot is 1/60 of a second", PX, 800, {
      font: sans(32),
      color: GRAY,
      alpha: k.p(7, 0.7, 0.3),
    });
  },
};
