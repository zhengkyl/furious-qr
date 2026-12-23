// node src/cli.ts still <scene> <seconds or line.frac, comma separated> [out.png]
// node src/cli.ts render [scene ids...] [--fps 30] [--scale 1]
// node src/cli.ts list | mux [variation ids...]
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { CARD, Clock, drawAt, makeCanvas, type Scene, sceneDur, toSrt, W, H } from "./engine.ts";
import { allScenes, film, filmName, sections } from "./scenes/index.ts";
import { OUT } from "./source.ts";

const argv = process.argv.slice(2);
const flag = (name: string, def: number) => {
  const i = argv.indexOf(`--${name}`);
  return i < 0 ? def : Number(argv.splice(i, 2)[1]);
};
const fps = flag("fps", 30);
const scale = flag("scale", 1);
const [cmd, ...args] = argv;
mkdirSync(join(OUT, "parts"), { recursive: true });

const find = (id: string) => {
  const s = allScenes.find((s) => s.id === id);
  if (!s) throw new Error(`no scene ${id}, have ${allScenes.map((s) => s.id).join(" ")}`);
  return s;
};
const JOBS = cpus().length;
const beforeOf = (s: Scene) => sections[sections.findIndex((v) => v.includes(s)) - 1] ?? [];

// A chapter card wipes over the scene before it, so it is rendered once for
// every variation that can come before. The rest of a scene never depends on it.
type Part = { path: string; scene: Scene; prev: Scene | null; from: number; to: number };
function partsOf(s: Scene, before: Scene[]): Part[] {
  const card = s.card ? Math.round(CARD * fps) : 0;
  const total = Math.round(sceneDur(s) * fps);
  const at = (n: number) => card + Math.floor(((total - card) * n) / JOBS);
  const path = (name: string) => join(OUT, "parts", `${s.id}.${name}.mp4`);
  const cards: Part[] = card
    ? before.map((prev) => ({ path: path(`after-${prev.id}`), scene: s, prev, from: 0, to: card }))
    : [];
  return cards.concat(
    Array.from({ length: JOBS }, (_, n) => ({
      path: path(String(n)),
      scene: s,
      prev: null,
      from: at(n),
      to: at(n + 1),
    })),
  );
}

if (cmd === "list") {
  let at = 0;
  for (const section of sections) {
    for (const s of section)
      console.log(at.toFixed(1).padStart(6), sceneDur(s).toFixed(1).padStart(5), s.id);
    at += sceneDur(section[0]);
  }
  console.log(at.toFixed(1).padStart(6), "total");
} else if (cmd === "still") {
  // "2.5" means halfway through caption line 2, "c1.2" means 1.2s into the card
  const s = find(args[0]);
  const k = new Clock(s, 0);
  const times = args[1].split(",").map((v) => {
    if (v[0] === "c") return Number(v.slice(1));
    const l = Math.floor(Number(v));
    const at = k.starts[l] + (k.starts[l + 1] - k.starts[l]) * (Number(v) - l);
    return (s.card ? CARD : 0) + at;
  });
  const cols = times.length === 1 ? 1 : 2;
  const sw = times.length === 1 ? W : W / 2;
  const sh = (sw * H) / W;
  const sheet = createCanvas(cols * sw, Math.ceil(times.length / cols) * sh);
  const sc = sheet.getContext("2d");
  for (const [n, t] of times.entries()) {
    const { canvas, c } = makeCanvas();
    drawAt(c, s, beforeOf(s)[0] ?? null, t);
    const img = await loadImage(canvas.toBuffer("image/png"));
    sc.drawImage(img, (n % cols) * sw, Math.floor(n / cols) * sh, sw, sh);
    sc.strokeStyle = "#bbb";
    if (times.length > 1) sc.strokeRect((n % cols) * sw, Math.floor(n / cols) * sh, sw, sh);
  }
  writeFileSync(args[2] ?? join(OUT, "still.png"), sheet.toBuffer("image/png"));
} else if (cmd === "part") {
  const s = find(args[0]);
  const { path, prev, from, to } = partsOf(s, beforeOf(s))[Number(args[1])];
  const { canvas, c } = makeCanvas(scale);
  const ff = spawn(
    "ffmpeg",
    `-v error -y -f rawvideo -pix_fmt rgba -s ${canvas.width}x${canvas.height} -r ${fps} -i - -c:v libx264 -preset veryfast -crf 14 -threads 1 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -vf scale=out_color_matrix=bt709 -video_track_timescale 90000`
      .split(" ")
      .concat(path),
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  for (let f = from; f < to; f++) {
    drawAt(c, s, prev, f / fps);
    const px = c.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!ff.stdin.write(Buffer.from(px.buffer, px.byteOffset, px.length)))
      await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
} else if (cmd === "render") {
  const picked = args.length ? args.map(find) : allScenes;
  const jobs = picked.flatMap((s) => partsOf(s, beforeOf(s)).map((_, n) => [s.id, String(n)]));
  const started = Date.now();
  const flags = ["--fps", String(fps), "--scale", String(scale)];
  await Promise.all(
    Array.from({ length: JOBS }, async () => {
      for (let job; (job = jobs.shift()); ) {
        const cmdline = [import.meta.filename, "part", ...job, ...flags];
        const code = await new Promise((r) =>
          spawn(process.execPath, cmdline, { stdio: "inherit" }).on("close", r),
        );
        if (code !== 0) throw new Error(`part ${job} failed`);
      }
    }),
  );
  const took = ((Date.now() - started) / 1000).toFixed(0);
  console.log(`rendered ${picked.map((s) => s.id).join(" ")} in ${took}s`);
} else if (cmd === "mux") {
  const scenes = film(args);
  const name = filmName(args);
  const list = scenes.flatMap((s, i) => partsOf(s, i ? [scenes[i - 1]] : []).map((p) => p.path));
  const missing = list.filter((p) => !existsSync(p));
  if (missing.length) throw new Error(`render first, missing ${missing.join(" ")}`);
  const listFile = join(OUT, `${name}.txt`);
  writeFileSync(listFile, list.map((p) => `file '${p}'`).join("\n"));
  writeFileSync(join(OUT, `${name}.srt`), toSrt(scenes));
  const audio = join(OUT, `${name}.wav`);
  const res = spawnSync(
    "ffmpeg",
    ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", listFile]
      .concat(
        existsSync(audio)
          ? ["-i", audio, "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "192k"]
          : [],
      )
      .concat(["-c:v", "copy", "-movflags", "+faststart", join(OUT, `${name}.mp4`)]),
    { stdio: "inherit" },
  );
  if (res.status) process.exit(1);
  console.log(join(OUT, `${name}.mp4`));
} else console.log("still | render | mux | list");
