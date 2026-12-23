// Builds out/audio.wav: a quiet synthesized bed with sounds tied to the scene
// cues, then the real track under the finale.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { CARD, Clock, hash, sceneDur } from "./engine.ts";
import { PLAY_FOR, PLAY_FROM, PLAY_LINE } from "./scenes/finale.ts";
import { scenes } from "./scenes/index.ts";
import { OUT, SOURCE } from "./source.ts";

const SR = 48000;
const total = scenes.reduce((a, s) => a + sceneDur(s), 0);
const len = Math.ceil(total * SR);
const L = new Float32Array(len);
const Rt = new Float32Array(len);

const BED = 1.6; // level of everything synthesized, about 10 LU under the song
const add = (i: number, v: number, pan = 0) => {
  if (i < 0 || i >= len) return;
  v *= BED;
  L[i] += v * Math.cos(((pan + 1) * Math.PI) / 4) * 1.414;
  Rt[i] += v * Math.sin(((pan + 1) * Math.PI) / 4) * 1.414;
};
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

// Soft plucked sine with a little second harmonic
function pluck(at: number, midi: number, gain: number, decay = 0.5, pan = 0) {
  const f = hz(midi);
  const n = Math.floor(decay * 6 * SR);
  const s = Math.floor(at * SR);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const env = Math.min(1, t / 0.004) * Math.exp(-t / decay);
    const v =
      Math.sin(2 * Math.PI * f * t) + 0.25 * Math.sin(4 * Math.PI * f * t) * Math.exp(-t / 0.08);
    add(s + i, v * env * gain, pan);
  }
}
// Short square blip, the sound of one module
function tick(at: number, midi: number, gain: number, pan = 0, dur = 0.03) {
  const f = hz(midi);
  const n = Math.floor(dur * SR);
  const s = Math.floor(at * SR);
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    // first few odd harmonics only, so it doesn't alias
    let v = 0;
    for (const h of [1, 3, 5]) v += Math.sin(2 * Math.PI * f * h * t) / h;
    add(s + i, v * Math.min(1, t / 0.002) * (1 - i / n) ** 2 * gain, pan);
  }
}
// Filtered noise sweep under the chapter cards
function sweep(at: number, dur: number, gain: number, up: boolean) {
  const n = Math.floor(dur * SR);
  const s = Math.floor(at * SR);
  let low = 0;
  for (let i = 0; i < n; i++) {
    const p = i / n;
    const cut = up ? 0.02 + 0.1 * p : 0.12 - 0.1 * p;
    low += (hash(i, 77) * 2 - 1 - low) * cut;
    add(s + i, low * Math.sin(Math.PI * p) * gain, 0.8 - 1.6 * p);
  }
}

const starts: number[] = [];
scenes.reduce((at, s) => (starts.push(at), at + sceneDur(s)), 0);
const at = (id: string, line: number, delay = 0) => {
  const i = scenes.findIndex((s) => s.id === id);
  return starts[i] + (scenes[i].card ? CARD : 0) + new Clock(scenes[i], 0).starts[line] + delay;
};
const question = at("finale", 0);
const reveal = at("finale", 1, 1.1);
const music = at("finale", PLAY_LINE);

// ---- pad: four slow chords, stops when the finale asks its question ----
const CHORDS = [
  [50, 57, 60, 64, 65],
  [48, 55, 59, 64, 67],
  [45, 52, 60, 64, 67],
  [43, 50, 59, 62, 69],
];
const BAR = 9;
function pad(from: number, to: number, gain: number) {
  for (let b = 0; from + b * BAR < to; b++) {
    const chord = CHORDS[b % CHORDS.length];
    const s0 = from + b * BAR;
    const dur = BAR + 3;
    chord.forEach((m, v) => {
      for (const det of [-0.06, 0.06]) {
        const f = hz(m + det);
        const pan = (v / 4 - 0.5) * 0.8 + det;
        const n = Math.floor(dur * SR);
        const s = Math.floor(s0 * SR);
        for (let i = 0; i < n; i++) {
          const t = i / SR;
          const time = s0 + t;
          if (time > to + 1.5) break;
          const env =
            Math.min(1, t / 3) *
            Math.min(1, (dur - t) / 3) *
            Math.min(1, Math.max(0, (to + 1.5 - time) / 1.5));
          const wob = 1 + 0.15 * Math.sin(2 * Math.PI * 0.13 * t + v);
          const ph = 2 * Math.PI * f * t;
          add(
            s + i,
            (Math.sin(ph) + 0.2 * Math.sin(2 * ph) + 0.08 * Math.sin(3 * ph)) * env * wob * gain,
            pan,
          );
        }
      }
    });
  }
}
pad(0, question, 0.0085);
pad(music + PLAY_FOR + 0.5, total - 1.5, 0.0085);

// ---- captions and cards ----
const SCALE = [74, 76, 79, 81, 84, 86];
let note = 0;
scenes.forEach((s, i) => {
  const k = new Clock(s, 0);
  const base = starts[i] + (s.card ? CARD : 0);
  if (s.card) {
    sweep(starts[i], 0.75, 0.22, true);
    sweep(starts[i] + CARD - 0.65, 0.65, 0.18, false);
    pluck(starts[i] + 0.6, 38, 0.13, 0.5);
    pluck(starts[i] + 0.6, 62, 0.05, 0.6, -0.3);
    pluck(starts[i] + 0.72, 69, 0.05, 0.7, 0.3);
  }
  s.lines.forEach((l, n) => {
    if (!l.text || s.id === "open" || (s.id === "finale" && n === 0)) return;
    const m = SCALE[(note = (note + 1 + Math.floor(hash(note, 3) * 3)) % SCALE.length)];
    pluck(base + k.starts[n], m, 0.03, 0.55, hash(n, i) - 0.5);
  });
});

// ---- things that move ----
for (let i = 0; i < 80; i++)
  tick(
    at("anatomy", 2, 0.5 + (i * 5.6) / 80),
    67 + (i % 4 < 2 ? i % 4 : 0) * 5,
    0.012,
    0.6 - (i / 80) * 1.2,
  );
for (let i = 0; i < 24; i++)
  if (0.9 + i * 0.2 < 4.6)
    tick(
      at("space", 2, 0.9 + i * 0.2),
      60 + Math.floor(hash(i) * 12),
      0.014,
      hash(i, 2) - 0.5,
      0.05,
    );
for (let i = 0; i < 30; i++) tick(at("space", 4, 0.5 + i * 0.06), 62 + i * 0.6, 0.014, 0);
for (const [i, d] of [0.2, 0.32, 0.44, 0.56].entries())
  pluck(at("curve", 0, d), SCALE[i], 0.035, 0.4, i / 2 - 0.8);
pluck(at("curve", 1, 2.2), 84, 0.035, 0.4, 0.5);
pluck(at("curve", 1, 2.5), 86, 0.035, 0.4, 0.7);
for (let i = 0; i < 26; i++) tick(at("curve", 4, 0.4 + i * 0.1), 57 + i * 0.7, 0.01, 0);
pluck(at("curve", 4, 3), 81, 0.05, 0.7, 0.4);
pluck(at("curve", 4, 3.1), 86, 0.05, 0.7, 0.6);
for (const i of [0, 1, 2, 3])
  tick(at("switches", 1, 1.1 + i * 1.25), i < 2 ? 72 : 67, 0.04, -0.3, 0.06);
for (const i of [0, 1, 2]) tick(at("switches", 4, 0.8 + i * 0.9), 64 + i * 3, 0.035, 0, 0.08);
pluck(at("switches", 5, 1.2), 50, 0.12, 0.25);
for (const i of [0, 1]) pluck(at("switches", 6, 1.4 + i * 1.9), 50 + i * 2, 0.1, 0.25);
// the lock-in climbs as the picture fills
for (let i = 0; i < 112; i++)
  tick(
    at("switches", 7, 1 + i / 16),
    55 + (i / 112) * 24 + (i % 2) * 7,
    0.012 + 0.006 * (i / 112),
    Math.sin(i) * 0.5,
  );
pluck(at("switches", 7, 8), 62, 0.07, 0.9, -0.3);
pluck(at("switches", 7, 8), 69, 0.07, 0.9, 0.3);
pluck(at("switches", 7, 8.1), 74, 0.06, 0.9);
pluck(at("budget", 3, 3), 43, 0.12, 0.5);
for (let i = 0; i < 60; i++) tick(at("scan", 1, 1.8 + (i * 3) / 60), 50, 0.012, 0.4);
pluck(at("scan", 2, 0), 45, 0.12, 0.6);
for (let i = 0; i < 40; i++)
  tick(at("scan", 5, 1.2 + (i * 1.8) / 40), 70 + (i % 3) * 4, 0.012, i / 20 - 1);
for (let i = 0; i < 60; i++) tick(at("scan", 6, 0.2 + (i * 2.2) / 60), 74, 0.012, 0.4);
pluck(at("scan", 6, 2.2), 81, 0.06, 0.7);
pluck(at("scan", 6, 2.3), 86, 0.06, 0.7, 0.3);
for (const i of [0, 1, 2, 3, 4])
  pluck(at("today", 5, 1 + i * 0.75), [86, 84, 81, 76, 64][i], 0.045, 0.4, i / 2.5 - 0.8);

// ---- finale: scanner beep, then the song ----
tick(reveal, 95, 0.12, 0, 0.14);
const track = execFileSync(
  "ffmpeg",
  [
    "-v",
    "error",
    "-ss",
    String(PLAY_FROM),
    "-t",
    String(PLAY_FOR + 1.5),
    "-i",
    SOURCE,
    "-vn",
    "-ac",
    "2",
    "-ar",
    String(SR),
    "-f",
    "f32le",
    "-",
  ],
  { maxBuffer: 2 ** 30 },
);
const song = new Float32Array(
  track.buffer.slice(track.byteOffset, track.byteOffset + track.length),
);
const m0 = Math.round(music * SR);
const SONG_GAIN = 0.3; // the source sits near -6 LUFS
for (let i = 0; i < song.length / 2; i++) {
  if (m0 + i >= len) break;
  const t = i / SR;
  const env = Math.min(1, t / 0.02) * Math.min(1, Math.max(0, (PLAY_FOR + 1.5 - t) / 2));
  L[m0 + i] += song[i * 2] * SONG_GAIN * env;
  Rt[m0 + i] += song[i * 2 + 1] * SONG_GAIN * env;
}

// A quiet ping-pong delay keeps the plucks from sounding dry.
const delay = Math.floor(0.31 * SR);
for (let i = delay; i < Math.min(m0, len); i++) {
  L[i] += Rt[i - delay] * 0.22;
  Rt[i] += L[i - delay] * 0.22;
}

let peak = 0;
for (let i = 0; i < len; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(Rt[i]));
const g = peak > 0.95 ? 0.95 / peak : 1;
const wav = Buffer.alloc(44 + len * 4);
wav.write("RIFF", 0);
wav.writeUInt32LE(36 + len * 4, 4);
wav.write("WAVEfmt ", 8);
wav.writeUInt32LE(16, 16);
wav.writeUInt16LE(1, 20);
wav.writeUInt16LE(2, 22);
wav.writeUInt32LE(SR, 24);
wav.writeUInt32LE(SR * 4, 28);
wav.writeUInt16LE(4, 32);
wav.writeUInt16LE(16, 34);
wav.write("data", 36);
wav.writeUInt32LE(len * 4, 40);
for (let i = 0; i < len; i++) {
  wav.writeInt16LE(Math.round(L[i] * g * 32767), 44 + i * 4);
  wav.writeInt16LE(Math.round(Rt[i] * g * 32767), 46 + i * 4);
}
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, "audio.wav"), wav);
console.log(`audio ${total.toFixed(1)}s, peak ${peak.toFixed(2)}, song at ${music.toFixed(2)}s`);
