// node src/cli.ts still <scene> <seconds or line.frac, comma separated> [out.png]
// node src/cli.ts render [scene ids...] [--fps 30] [--scale 1]
// node src/cli.ts list | mux
import { createCanvas, loadImage } from "@napi-rs/canvas";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { join } from "node:path";
import { CARD, Clock, drawAt, makeCanvas, sceneDur, toSrt, W, H } from "./engine.ts";
import { scenes } from "./scenes/index.ts";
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
  const i = scenes.findIndex((s) => s.id === id);
  if (i < 0) throw new Error(`no scene ${id}, have ${scenes.map((s) => s.id).join(" ")}`);
  return i;
};
const partPath = (id: string, n: number) => join(OUT, "parts", `${id}.${n}.mp4`);
const JOBS = cpus().length;
const frameCount = (i: number) => Math.round(sceneDur(scenes[i]) * fps);

if (cmd === "list") {
  let at = 0;
  for (const s of scenes) {
    console.log(at.toFixed(1).padStart(6), sceneDur(s).toFixed(1).padStart(5), s.id);
    at += sceneDur(s);
  }
  console.log(at.toFixed(1).padStart(6), "total");
} else if (cmd === "still") {
  // "2.5" means halfway through caption line 2, "c1.2" means 1.2s into the card
  const i = find(args[0]);
  const s = scenes[i];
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
    drawAt(c, s, scenes[i - 1] ?? null, t);
    const img = await loadImage(canvas.toBuffer("image/png"));
    sc.drawImage(img, (n % cols) * sw, Math.floor(n / cols) * sh, sw, sh);
    sc.strokeStyle = "#bbb";
    if (times.length > 1) sc.strokeRect((n % cols) * sw, Math.floor(n / cols) * sh, sw, sh);
  }
  writeFileSync(args[2] ?? join(OUT, "still.png"), sheet.toBuffer("image/png"));
} else if (cmd === "part") {
  const i = find(args[0]);
  const part = Number(args[1]);
  const total = frameCount(i);
  const from = Math.floor((total * part) / JOBS);
  const to = Math.floor((total * (part + 1)) / JOBS);
  const { canvas, c } = makeCanvas(scale);
  const ff = spawn(
    "ffmpeg",
    `-v error -y -f rawvideo -pix_fmt rgba -s ${canvas.width}x${canvas.height} -r ${fps} -i - -c:v libx264 -preset veryfast -crf 14 -threads 1 -pix_fmt yuv420p -colorspace bt709 -color_primaries bt709 -color_trc bt709 -vf scale=out_color_matrix=bt709 -video_track_timescale 90000`
      .split(" ")
      .concat(partPath(args[0], part)),
    { stdio: ["pipe", "inherit", "inherit"] },
  );
  for (let f = from; f < to; f++) {
    drawAt(c, scenes[i], scenes[i - 1] ?? null, f / fps);
    const px = c.getImageData(0, 0, canvas.width, canvas.height).data;
    if (!ff.stdin.write(Buffer.from(px.buffer, px.byteOffset, px.length)))
      await new Promise((r) => ff.stdin.once("drain", r));
  }
  ff.stdin.end();
  await new Promise((r) => ff.on("close", r));
} else if (cmd === "render") {
  const ids = args.length ? args : scenes.map((s) => s.id);
  const jobs = ids.flatMap((id) => (find(id), Array.from({ length: JOBS }, (_, n) => [id, n])));
  const started = Date.now();
  await Promise.all(
    Array.from({ length: JOBS }, async () => {
      for (let job; (job = jobs.shift()); ) {
        const code = await new Promise((r) =>
          spawn(
            process.execPath,
            [
              import.meta.filename,
              "part",
              String(job![0]),
              String(job![1]),
              "--fps",
              String(fps),
              "--scale",
              String(scale),
            ],
            { stdio: "inherit" },
          ).on("close", r),
        );
        if (code !== 0) throw new Error(`part ${job} failed`);
      }
    }),
  );
  console.log(`rendered ${ids.join(" ")} in ${((Date.now() - started) / 1000).toFixed(0)}s`);
} else if (cmd === "mux") {
  const list = scenes.flatMap((s) => Array.from({ length: JOBS }, (_, n) => partPath(s.id, n)));
  const missing = list.filter((p) => !existsSync(p));
  if (missing.length) throw new Error(`render first, missing ${missing.join(" ")}`);
  writeFileSync(join(OUT, "parts.txt"), list.map((p) => `file '${p}'`).join("\n"));
  writeFileSync(join(OUT, "bad_apple_qr.srt"), toSrt(scenes));
  const audio = join(OUT, "audio.wav");
  const res = spawnSync(
    "ffmpeg",
    ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", join(OUT, "parts.txt")]
      .concat(
        existsSync(audio)
          ? ["-i", audio, "-map", "0:v", "-map", "1:a", "-c:a", "aac", "-b:a", "192k"]
          : [],
      )
      .concat(["-c:v", "copy", "-movflags", "+faststart", join(OUT, "bad_apple_qr.mp4")]),
    { stdio: "inherit" },
  );
  if (res.status) process.exit(1);
  console.log(join(OUT, "bad_apple_qr.mp4"));
} else console.log("still | render | mux | list");
