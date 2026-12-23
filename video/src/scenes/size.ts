import { type Canvas, createCanvas } from "@napi-rs/canvas";
import { generate, type Version } from "../../../typescript/src/furious-qr.ts";
import {
  type Ctx,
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
import { blockAt, BLOCKS, covered, geometry, K, LEVELS, N, QR, R, VERSION } from "../picture.ts";
import { grid, HERO, layout13, measured, mix, MSG } from "../qr.ts";
import { readCache } from "../source.ts";
import { spec } from "./space.ts";

const L = layout13(MSG);
const COVERED = covered.flat().length;
const BYTES = L.byteCount;

const codes = new Map<number, Uint8Array>();
function codeOf(version: number) {
  if (!codes.has(version)) {
    const v = version as Version;
    const qr = generate(MSG, { minVersion: v, maxVersion: v, maxEcl: 0, mask: 0 });
    codes.set(
      version,
      qr.matrix.map((m) => m & 1),
    );
  }
  return codes.get(version)!;
}
function heroAt(version: number) {
  const { qr } = geometry(version);
  const name = version === VERSION ? "reserve_3" : `size_${version}`;
  const at = (version === VERSION ? HERO : HERO / 4) * qr * qr;
  return readCache(`${name}.bin`).subarray(at, at + qr * qr);
}

// Any version at the same physical size. Drawn large first, since the squares
// rarely come out to whole pixels.
const sheets = new Map<string, Canvas>();
function sized(c: Ctx, key: string, m: Uint8Array, cx: number, cy: number, side: number, turn = 0) {
  const n = Math.sqrt(m.length);
  if (!sheets.has(key)) {
    const s = Math.ceil((side * 1.5) / n);
    const sheet = createCanvas(n * s, n * s);
    grid(sheet.getContext("2d"), n, (n * s) / 2, (n * s) / 2, s, turn, (i) => (m[i] ? INK : null));
    sheets.set(key, sheet);
  }
  c.drawImage(sheets.get(key)!, cx - side / 2, cy - side / 2, side, side);
}

const SHOWN = [5, 13, 21];

const SCANS = [5, 7, 9, 11, 13, 15, 17, 19, 21].map((v) => ({
  v,
  scans: measured.camera[v === VERSION ? "reserve_3" : `size_${v}`],
}));
function chart(c: Ctx, grow: number, focus: number) {
  const x0 = 420;
  const step = 134;
  const y0 = 740;
  const y1 = 170;
  text(c, "photos that scan", x0 - 22, y1 - 44, { font: sans(32), color: GRAY, align: "right" });
  text(c, "version", x0 - 22, y0 + 50, { font: sans(32), color: GRAY, align: "right" });
  for (const v of [0, 0.5, 1]) {
    const y = y0 - v * (y0 - y1);
    c.fillStyle = v === 0 ? "#9a9a9a" : FAINT;
    c.fillRect(x0, y - 1, step * SCANS.length, 2);
    text(c, `${v * 100}%`, x0 - 22, y + 12, { font: sans(34), align: "right", color: GRAY });
  }
  SCANS.forEach(({ v, scans }, i) => {
    const a = easeOut(Math.min(1, Math.max(0, grow * (SCANS.length + 2) - i) / 3));
    if (a <= 0) return;
    const on = v === VERSION ? 1 : 0;
    const x = x0 + i * step + 22;
    const h = Math.max(4, scans * (y0 - y1) * a);
    c.fillStyle = mix(INK, "#cfcfcf", focus * (1 - on));
    c.fillRect(x, y0 - h, step - 44, h);
    const mid = x + (step - 44) / 2;
    text(c, `${Math.round(scans * 100)}%`, mid, y0 - h - 16, {
      font: pixel(48),
      align: "center",
      alpha: a * (1 - 0.6 * focus * (1 - on)),
    });
    text(c, String(v), mid, y0 + 50, {
      font: pixel(48),
      align: "center",
      alpha: a * (1 - 0.6 * focus * (1 - on)),
    });
  });
  text(c, "simulated blurry phone photos, all the same size, read with ZXing", 1023, y0 + 112, {
    font: sans(30),
    color: GRAY,
    align: "center",
  });
}

function levels(c: Ctx, shown: (i: number) => number, need: number) {
  const x0 = 330;
  const w = 1330;
  const px = (bytes: number) => (bytes / BYTES) * w;
  LEVELS.forEach(({ name, room, ec }, i) => {
    const a = shown(i) * (1 - (room < COVERED ? 0.72 * need : 0));
    if (a <= 0) return;
    const y = 220 + i * 142;
    c.save();
    c.globalAlpha *= a;
    text(c, name, x0 - 50, y + 72, { font: pixel(88), align: "center" });
    c.fillStyle = ROLE.p.solid;
    c.fillRect(x0, y, px(room), 96);
    c.fillStyle = ROLE.e.solid;
    c.fillRect(x0 + px(room), y, px(ec), 96);
    text(c, String(room), x0 + 28, y + 68, { font: pixel(64), color: ROLE.p.text });
    text(c, String(ec), x0 + w - 28, y + 68, {
      font: pixel(64),
      color: ROLE.e.text,
      align: "right",
    });
    c.restore();
  });
  if (need > 0) {
    const x = x0 + px(COVERED);
    c.save();
    c.globalAlpha *= need;
    c.fillStyle = INK;
    c.fillRect(x - 4, 190, 8, 580 * need);
    text(c, `${COVERED} bytes under the picture`, x + 4, 165, { font: sans(36), align: "right" });
    c.restore();
  }
}

export const size: Scene = {
  id: "size",
  card: "Picking a size",
  lines: [
    {
      text: "QR codes come in 40 sizes, called versions.\nThe smallest is 21 squares wide. The biggest is 177.",
      hold: 0.4,
    },
    { text: "A bigger version has more squares, so the picture is sharper.", hold: 0.6 },
    { text: "But each square gets smaller, and harder for a camera to read.", hold: 1 },
    { text: "Version 13 is about as big as we can go.", hold: 0.5 },
    {
      text: `It's ${QR} squares wide. Take away the squares that never change,\nand there's room for ${BYTES} bytes.`,
      hold: 0.6,
    },
    {
      text: "There are also four levels of {e:error correction}.\nMore of it leaves less room for the {m:message} and {p:padding}.",
      hold: 0.5,
    },
    {
      text: `The picture touches ${COVERED} bytes.\nOnly the lowest level leaves that much room.`,
      hold: 0.8,
    },
    {
      text: `Those ${BYTES} bytes are dealt out into ${BLOCKS} blocks of ${N}.\nEach has ${K} for {m:message} and {p:padding}, and ${R} for {e:error correction}.`,
      hold: 1,
    },
  ],
  draw(c, k) {
    const grow = 1 - k.p(1, 0, 0.35);
    if (grow > 0) {
      c.save();
      c.globalAlpha = grow;
      const v = 1 + Math.round(39 * k.p(0, 0.8, 5.4));
      sized(c, `code${v}`, codeOf(v), 700, 454, 780);
      const w = v * 4 + 17;
      text(c, `version ${v}`, 1210, 440, { font: pixel(120) });
      text(c, `${w} × ${w}`, 1210, 520, { font: pixel(72), color: GRAY });
      c.restore();
    }

    const pics = 1 - k.p(2, 0, 0.35);
    if (pics > 0) {
      SHOWN.forEach((v, i) => {
        const a = k.p(1, 0.3 + i * 0.7, 0.4) * pics;
        if (a <= 0) return;
        c.save();
        c.globalAlpha = a;
        const cx = 370 + i * 590;
        sized(c, `hero${v}`, heroAt(v), cx, 490, 530, 1);
        text(c, `version ${v}`, cx - 265, 192, { font: pixel(64) });
        c.restore();
      });
    }

    const bars = k.p(2, 0.3, 0.4) * (1 - k.p(4, 0, 0.35));
    if (bars > 0) {
      c.save();
      c.globalAlpha = bars;
      chart(c, k.p(2, 0.6, 2.4), k.p(3, 0.2, 0.4));
      c.restore();
    }

    const count = k.p(4, 0.3, 0.4) * (1 - k.p(5, 0, 0.35));
    if (count > 0) {
      c.save();
      c.globalAlpha = count;
      const fade = k.p(4, 2.4, 0.6);
      grid(c, QR, 640, 454, 12, 0, (i) =>
        spec[i] ? (L.role[i] === "f" ? mix(INK, "#ffffff", 0.84 * fade) : INK) : null,
      );
      text(c, `${QR} × ${QR}`, 1180, 400, { font: pixel(100) });
      text(c, `${BYTES} bytes`, 1180, 530, { font: pixel(140), alpha: fade });
      c.restore();
    }

    const lev = k.p(5, 0.3, 0.3) * (1 - k.p(7, 0, 0.35));
    if (lev > 0) {
      c.save();
      c.globalAlpha = lev;
      levels(c, (i) => k.p(5, 0.4 + i * 0.35, 0.4), k.p(6, 0.4, 0.6));
      c.restore();
    }

    const split = k.p(7, 0.3, 0.4);
    if (split > 0) {
      c.save();
      c.globalAlpha = split;
      // one block at a time, then all of them
      const turn = Math.floor(k.since(7, 0.7) / 1.15);
      const lit = (b: number) => turn >= BLOCKS || b === Math.max(0, turn);
      grid(c, QR, 560, 454, 12, 0, (i) => {
        const r = L.role[i];
        if (r === "f") return spec[i] ? "#dcdcdc" : null;
        const on = spec[i] ? ROLE[r].solid : ROLE[r].light;
        return lit(blockAt[i]) ? on : spec[i] ? "#ececec" : null;
      });
      const x0 = 1110;
      const w = 660;
      for (let b = 0; b < BLOCKS; b++) {
        const y = 150 + b * 165;
        c.save();
        c.globalAlpha *= lerp(0.25, 1, +lit(b));
        text(c, `block ${b + 1}`, x0, y, { font: pixel(56) });
        c.fillStyle = ROLE.p.solid;
        c.fillRect(x0, y + 20, (w * K) / N, 64);
        c.fillStyle = ROLE.e.solid;
        c.fillRect(x0 + (w * K) / N, y + 20, (w * R) / N, 64);
        text(c, String(K), x0 + 20, y + 67, { font: pixel(48), color: ROLE.p.text });
        text(c, String(R), x0 + w - 20, y + 67, {
          font: pixel(48),
          color: ROLE.e.text,
          align: "right",
        });
        c.restore();
      }
      c.restore();
    }
  },
};
