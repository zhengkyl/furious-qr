# Bad Apple in a QR code

The source for a 6 minute video that explains how Bad Apple was made to play in a QR code. It covers the 2024 version (`examples/bad_apple.rs`, removed in `1c9cff6`) and what `PixelArt` does differently now.

Every QR code on screen is real solver output, and the playing sections can be scanned from the finished video.

## Rendering

Needs Node 22.18+, `ffmpeg`, and the repo's git history, which is where the per-frame messages are read from.

```sh
cd video
pnpm install

# place the video at ./assets/bad_apple.mp4 (excluded in .gitignore)

node src/prepare.ts   # solve every frame, about 20s
node src/cli.ts render # draw all scenes, about 2 min on 4 cores
node src/audio.ts     # build the soundtrack
node src/cli.ts mux   # out/bad_apple_qr.mp4 and .srt
```

While editing, render a single scene or just a few stills:

```sh
node src/cli.ts list                  # scene ids and start times
node src/cli.ts still scan 0.5,5.5    # halfway through caption lines 0 and 5
node src/cli.ts render scan           # then mux again
```

If a change moves the timing, run `src/audio.ts` again as well.

## Layout

- `src/scenes/` has one file per scene. A scene is a list of caption lines and a `draw(c, k)` function. Animations are placed relative to a caption line (`k.p(2, 0.5, 1)` starts half a second into line 2 and lasts a second), so editing a caption moves everything after it.
- `src/engine.ts` has captions, chapter cards, and colors.
- `src/legacy.ts` is a TypeScript port of the 2024 solver. `src/verify.ts` checks it against the published `fuqr` 1.0.0 crate.
- `src/audio.ts` synthesizes the quiet sound from the same cues, then plays the real track in the finale.

## Where the numbers come from

`tools/scan_test.py` writes `data/measured.json`, which the scenes read. It needs `pip install opencv-python-headless zxing-cpp`.

- **25% and 86% of frames read**: OpenCV's `QRCodeDetector` on all 1160 undistorted frames of the 2024 solver, without and with the pattern. ZXing reads all of the undistorted frames either way.
- **Wrong squares against photos that scan**: `PixelArt` with `reservedEc` of 13, 9, 6, 3, and 0, read with ZXing through a simulated camera (tilt, blur, uneven light, noise). This is not a test with real phones.

`tools/check_video.py` scans the finished MP4 and lists what every code says.

Bad Apple!! is by Alstroemeria Records feat. nomico, from an original song by ZUN, with shadow art by Anira. The audio and video are not included here.
