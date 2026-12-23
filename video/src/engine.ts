import { createCanvas, GlobalFonts, type SKRSContext2D } from "@napi-rs/canvas";
import { join } from "node:path";
import { ROOT } from "./source.ts";

export type Ctx = SKRSContext2D;
export const W = 1920;
export const H = 1080;

const FONTS = join(ROOT, "node_modules/@fontsource");
for (const w of [500, 600]) {
  GlobalFonts.registerFromPath(
    join(FONTS, `instrument-sans/files/instrument-sans-latin-${w}-normal.woff2`),
    `Sans${w}`,
  );
  GlobalFonts.registerFromPath(
    join(FONTS, `handjet/files/handjet-latin-${w}-normal.woff2`),
    `Pixel${w}`,
  );
}
export const sans = (px: number) => `${px}px Sans500`;
export const pixel = (px: number) => `${px}px Pixel600`;

export const INK = "#111";
export const GRAY = "#767676";
export const FAINT = "#e4e4e4";
export const WRONG = "#e5243b";
// m = message, p = padding, e = error correction
export const ROLE = {
  m: { solid: "#2456e6", light: "#d3defc", text: "#fff" },
  p: { solid: "#ffb000", light: "#ffeec7", text: "#111" },
  e: { solid: "#008f7c", light: "#c8ece6", text: "#fff" },
} as const;
export type Role = keyof typeof ROLE;

export const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const easeOut = (t: number) => 1 - (1 - t) ** 3;
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
export const linear = (t: number) => t;
// Stable pseudo random in [0, 1) from integers.
export const hash = (a: number, b = 0) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
};

// Caption text supports {m:...}, {p:...}, {e:...} for role colored chips.
// \n forces a line break. hold adds seconds after the reading time. Empty text is a silent beat.
export type Line = { text: string; hold?: number };

export type Scene = {
  id: string;
  card?: string; // chapter title shown before the scene
  lines: Line[];
  draw: (c: Ctx, k: Clock) => void;
};

const plain = (text: string) => text.replace(/\{\w:([^}]*)\}/g, "$1").replace(/\n/g, " ");
const lineDur = (l: Line) =>
  (l.text ? Math.max(2.2, 0.9 + plain(l.text).length / 17) : 0) + (l.hold ?? 0);

export const CARD = 2.3;

// Time within a scene, addressed relative to its caption lines.
export class Clock {
  t: number;
  starts: number[];
  dur: number;
  constructor(scene: Scene, t: number) {
    this.t = t;
    this.starts = [];
    let at = 0;
    for (const l of scene.lines) {
      this.starts.push(at);
      at += lineDur(l);
    }
    this.starts.push(at);
    this.dur = at;
  }
  // seconds since line i began, plus delay
  since(i: number, delay = 0) {
    return this.t - this.starts[i] - delay;
  }
  // eased 0 to 1, starting delay seconds into line i
  p(i: number, delay = 0, dur = 0.6, ease = easeInOut) {
    return ease(clamp(this.since(i, delay) / dur));
  }
  // 1 between the start of line i and the start of line j, with short fades
  span(i: number, j: number, fade = 0.35) {
    return this.p(i, 0, fade) * (1 - this.p(j, 0, fade));
  }
}

export const sceneDur = (s: Scene) => (s.card ? CARD : 0) + new Clock(s, 0).dur;

export function text(
  c: Ctx,
  str: string,
  x: number,
  y: number,
  opt: { font?: string; color?: string; align?: "left" | "center" | "right"; alpha?: number } = {},
) {
  c.save();
  c.globalAlpha *= opt.alpha ?? 1;
  c.font = opt.font ?? sans(32);
  c.fillStyle = opt.color ?? INK;
  c.textAlign = opt.align ?? "left";
  c.textBaseline = "alphabetic";
  c.fillText(str, x, y);
  c.restore();
}

type Word = { str: string; role?: Role; w: number; first: boolean; last: boolean; br?: boolean };

export function caption(c: Ctx, raw: string, alpha: number, y = 972, size = 46, maxW = 1460) {
  if (!raw || alpha <= 0) return;
  c.save();
  c.globalAlpha *= alpha;
  c.font = sans(size);
  c.textBaseline = "alphabetic";
  const space = c.measureText(" ").width;
  const pad = size * 0.2;
  const words: Word[] = [];
  let br = false;
  for (const m of raw.matchAll(/\{(\w):([^}]*)\}([^\s{]*)|([^\s{]+)|(\n)/g)) {
    if (m[5]) {
      br = true;
      continue;
    }
    const at = words.length;
    if (m[1]) {
      const parts = m[2].split(" ");
      parts.forEach((s, i) => {
        words.push({
          str: s,
          role: m[1] as Role,
          w: c.measureText(s).width,
          first: i === 0,
          last: i === parts.length - 1,
        });
      });
      if (m[3]) words.push({ str: m[3], w: c.measureText(m[3]).width, first: false, last: true });
    } else words.push({ str: m[4], w: c.measureText(m[4]).width, first: true, last: true });
    words[at].br = br;
    br = false;
  }
  const manual = words.some((w) => w.br);
  const gap = (w: Word, i: number) => (i === 0 || (!w.first && !w.role) ? 0 : space);
  const extra = (w: Word) => (w.role ? (w.first ? pad : 0) + (w.last ? pad : 0) : 0);
  // break into balanced lines
  const total = words.reduce((a, w, i) => a + gap(w, i) + w.w + extra(w), 0);
  const rows = Math.ceil(total / maxW);
  const limit = rows > 1 ? Math.max(total / rows + size * 2.2, maxW * 0.5) : maxW;
  const lines: Word[][] = [[]];
  let run = 0;
  words.forEach((w) => {
    const need = gap(w, lines.at(-1)!.length) + w.w + extra(w);
    if (manual ? w.br : run + need > limit && lines.length < rows && (w.first || w.role)) {
      lines.push([]);
      run = 0;
    }
    lines.at(-1)!.push(w);
    run += need;
  });
  const lh = size * 1.36;
  lines.forEach((line, li) => {
    const width = line.reduce((a, w, i) => a + gap(w, i) + w.w + extra(w), 0);
    let x = (W - width) / 2;
    const by = y + (li - (lines.length - 1) / 2) * lh + size * 0.34;
    line.forEach((w, i) => {
      x += gap(w, i);
      if (w.role) {
        const open = w.first || i === 0;
        const joined = !w.last && i + 1 < line.length;
        c.fillStyle = ROLE[w.role].solid;
        c.fillRect(x, by - size * 0.92, w.w + extra(w) + (joined ? space + 1 : 0), size * 1.2);
        c.fillStyle = ROLE[w.role].text;
        c.fillText(w.str, x + (open && w.first ? pad : 0), by);
      } else {
        c.fillStyle = INK;
        c.fillText(w.str, x, by);
      }
      x += w.w + extra(w);
    });
  });
  c.restore();
}

// Chapter cards fill the screen in the order QR data is placed: two wide
// columns, starting bottom right, alternating up and down.
const CELL = 40;
const COLS = W / CELL;
const ROWS = H / CELL;
function wipe(c: Ctx, from: number, to: number) {
  c.fillStyle = INK;
  for (let x = 0; x < COLS; x++) {
    const strip = (COLS - 1 - x) >> 1;
    for (let y = 0; y < ROWS; y++) {
      const along = strip % 2 === 0 ? ROWS - 1 - y : y;
      const order = (strip + (along + hash(x, y) * 5) / (ROWS + 5)) / (COLS / 2);
      if (order < from && order >= to) c.fillRect(x * CELL, y * CELL, CELL, CELL);
    }
  }
}

export function drawScene(c: Ctx, scene: Scene, t: number) {
  const k = new Clock(scene, t);
  c.save();
  c.fillStyle = "#fff";
  c.fillRect(0, 0, W, H);
  scene.draw(c, k);
  c.restore();
  const i = k.starts.findLastIndex((s) => s <= t);
  const line = scene.lines[Math.min(i, scene.lines.length - 1)];
  if (line?.text) caption(c, line.text, k.p(i, 0, 0.18, linear));
}

// t includes the chapter card. prev is what the card covers.
export function drawAt(c: Ctx, scene: Scene, prev: Scene | null, t: number) {
  if (!scene.card || t >= CARD) return drawScene(c, scene, scene.card ? t - CARD : t);
  const cover = clamp(t / 0.7) * 1.05;
  const clear = clamp((t - CARD + 0.6) / 0.6) * 1.05;
  if (clear > 0) drawScene(c, scene, 0);
  else if (prev) drawScene(c, prev, new Clock(prev, 0).dur - 1e-3);
  else {
    c.fillStyle = "#fff";
    c.fillRect(0, 0, W, H);
  }
  wipe(c, cover, clear);
  const a = clamp((t - 0.55) / 0.15) * (1 - clamp((t - CARD + 0.62) / 0.12));
  text(c, scene.card, W / 2, H / 2 + 46, {
    font: pixel(150),
    color: "#fff",
    align: "center",
    alpha: a,
  });
}

export function makeCanvas(scale = 1) {
  const canvas = createCanvas(W * scale, H * scale);
  const c = canvas.getContext("2d");
  c.scale(scale, scale);
  return { canvas, c };
}

export function toSrt(scenes: Scene[]): string {
  const stamp = (s: number) => {
    const ms = Math.round(s * 1000);
    const f = (v: number, n: number) => String(Math.floor(v)).padStart(n, "0");
    return `${f(ms / 3600000, 2)}:${f((ms / 60000) % 60, 2)}:${f((ms / 1000) % 60, 2)},${f(ms % 1000, 3)}`;
  };
  let base = 0;
  let n = 0;
  let out = "";
  for (const s of scenes) {
    const k = new Clock(s, 0);
    const at = base + (s.card ? CARD : 0);
    s.lines.forEach((l, i) => {
      if (l.text)
        out += `${++n}\n${stamp(at + k.starts[i])} --> ${stamp(at + k.starts[i + 1])}\n${plain(l.text)}\n\n`;
    });
    base += sceneDur(s);
  }
  return out;
}
