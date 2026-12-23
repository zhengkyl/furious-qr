import { type Canvas, createCanvas } from "@napi-rs/canvas";
import { buildBlueprint } from "../../../typescript/src/extras/blueprint.ts";
import { generate, Module, type Version } from "../../../typescript/src/furious-qr.ts";
import {
  clamp,
  type Ctx,
  easeOut,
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
import { grid, HERO, layout13, mix, MSG } from "../qr.ts";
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
function sized(
  c: Ctx,
  key: string,
  version: number,
  fill: (i: number) => string | null,
  cx: number,
  cy: number,
  side: number,
  turn = 0,
) {
  const n = geometry(version).qr;
  if (!sheets.has(key)) {
    const s = Math.ceil((side * 1.5) / n);
    const sheet = createCanvas(n * s, n * s);
    grid(sheet.getContext("2d"), n, (n * s) / 2, (n * s) / 2, s, turn, fill);
    sheets.set(key, sheet);
  }
  c.drawImage(sheets.get(key)!, cx - side / 2, cy - side / 2, side, side);
}

// ---- alignment patterns ----
const alignment = (version: number) => {
  const { matrix } = buildBlueprint(version as Version, 0, 0);
  return (i: number) => (matrix[i] & Module.ALIGNMENT) !== 0;
};
const COUNTS = Array.from({ length: 40 }, (_, i) => {
  const { qr } = geometry(i + 1);
  const on = alignment(i + 1);
  return Array.from({ length: qr * qr }, (_, p) => +on(p)).reduce((a, b) => a + b) / 25;
});
const beforeJump = (version: number) =>
  version > 1 && version < 40 && COUNTS[version] > COUNTS[version - 1];
const PICKS = [6, VERSION, 20];
if (!PICKS.every(beforeJump)) throw new Error("the alignment pattern count jumps somewhere else");

// Three versions side by side
function compare(
  c: Ctx,
  a: (i: number) => number,
  marked: number, // 0 shows the picture, 1 shows the alignment patterns
  note: number,
) {
  PICKS.forEach((v, i) => {
    if (a(i) <= 0) return;
    const cx = 370 + i * 590;
    c.save();
    c.globalAlpha *= a(i);
    text(c, `version ${v}`, cx - 265, 148, { font: pixel(64) });
    const hero = heroAt(v);
    sized(c, `hero${v}`, v, (p) => (hero[p] ? INK : null), cx, 446, 530, 1);
    if (marked > 0) {
      c.globalAlpha *= marked;
      c.fillStyle = "#fff";
      c.fillRect(cx - 266, 180, 532, 532);
      const code = codeOf(v);
      const on = alignment(v);
      const fill = (p: number) =>
        on(p) ? (code[p] ? "#ff5a00" : "#ffd3bd") : code[p] ? "#dcdcdc" : null;
      sized(c, `align${v}`, v, fill, cx, 446, 530, 1);
    }
    c.restore();
    const n = COUNTS[v - 1];
    text(c, `${n} alignment pattern${n === 1 ? "" : "s"}`, cx - 265, 768, {
      font: pixel(48),
      color: "#d44a00",
      alpha: a(i) * note,
    });
  });
}

// How many alignment patterns every version has
function stairs(c: Ctx, grow: number, focus: number) {
  const x0 = 240;
  const step = 36;
  const y0 = 750;
  const unit = 12.2;
  COUNTS.forEach((n, i) => {
    const a = easeOut(clamp((grow * 46 - i) / 6));
    if (a <= 0) return;
    const v = i + 1;
    const last = beforeJump(v);
    const x = x0 + i * step;
    c.fillStyle = mix("#ff5a00", last ? INK : "#dcdcdc", focus);
    c.fillRect(x + 3, y0 - n * unit * a, step - 6, n * unit * a);
    if (last || v === 40)
      text(c, String(n), x + step / 2, y0 - n * unit - 16, {
        font: pixel(48),
        align: "center",
        color: "#d44a00",
        alpha: a,
      });
    if (last)
      text(c, String(v), x + step / 2, y0 + 50, {
        font: pixel(52),
        align: "center",
        alpha: Math.max(0.35, focus) * a,
      });
  });
  c.fillStyle = "#9a9a9a";
  c.fillRect(x0, y0, step * COUNTS.length, 3);
  text(c, "version", x0 - 20, y0 + 48, { font: sans(32), color: GRAY, align: "right" });
  text(c, "alignment patterns in each version", x0, 170, { font: pixel(64) });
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
    {
      text: "A bigger version makes a sharper picture.\nIt also needs more alignment patterns, which correct for tilt.",
      hold: 0.8,
    },
    {
      text: "The number of them only jumps every seven versions.\nSo the best picks are the ones right before a jump.",
      hold: 0.8,
    },
    { text: "Version 6 is too small, and I thought 20 looked ugly.\nThat leaves 13.", hold: 1.4 },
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
      const code = codeOf(v);
      sized(c, `code${v}`, v, (p) => (code[p] ? INK : null), 700, 454, 780);
      const w = v * 4 + 17;
      text(c, `version ${v}`, 1210, 440, { font: pixel(120) });
      text(c, `${w} × ${w}`, 1210, 520, { font: pixel(72), color: GRAY });
      c.restore();
    }

    const pics = 1 - k.p(2, 0, 0.35);
    if (pics > 0) {
      const marked = k.p(1, 3, 0.6);
      compare(c, (i) => k.p(1, 0.2 + i * 0.5, 0.4) * pics, marked, marked);
    }
    const jumps = k.p(2, 0.3, 0.4) * (1 - k.p(3, 0, 0.35));
    if (jumps > 0) {
      c.save();
      c.globalAlpha = jumps;
      stairs(c, k.p(2, 0.5, 2), k.p(2, 3.6, 0.5));
      c.restore();
    }
    const pick = k.p(3, 0.3, 0.4) * (1 - k.p(4, 0, 0.35));
    if (pick > 0) {
      // 6 goes first, then 20
      const out = [k.p(3, 1.5, 0.4), 0, k.p(3, 2.6, 0.4)];
      compare(c, (i) => pick * (1 - 0.85 * out[i]), 0, 0);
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
