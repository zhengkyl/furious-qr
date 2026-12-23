# Bad Apple in a QR code

The source for a 6 minute video that explains how Bad Apple plays in a QR code using `PixelArt`.

Every QR code on screen is real solver output, and the playing sections can be scanned from the finished video.

## Rendering

Needs Node 22.18+, `ffmpeg`, and the repo's git history, which is where the per-frame messages are read from.

```sh
cd video
pnpm install

# place the video at ./assets/bad_apple.mp4 (excluded in .gitignore)

node src/prepare.ts    # solve every frame, about 30s
node src/cli.ts render # draw all scenes, about 3 min on 4 cores
node src/audio.ts      # build the soundtrack
node src/cli.ts mux    # out/bad_apple_qr.mp4 and .srt
```

While editing, render a single scene or just a few stills:

```sh
node src/cli.ts list                  # scene ids and start times
node src/cli.ts still scan 0.5,5.5    # halfway through caption lines 0 and 5
node src/cli.ts render scan           # then mux again
```

If a change moves the timing, run `src/audio.ts` again as well.

## Variations

A section can have more than one version. They are listed together in `src/scenes/index.ts`, and the first one is the default. Name a variation to use it instead:

```sh
node src/audio.ts curve
node src/cli.ts mux curve   # out/bad_apple_qr.curve.mp4
```

Error correction has two:

- `rules` uses the checks a scanner really does: XOR every byte and get zero, then the same with weights.
- `curve` treats the bytes as points on a curve, then shows what the real curve looks like in GF(256).

## Layout

- `src/scenes/` has one file per scene. A scene is a list of caption lines and a `draw(c, k)` function. Animations are placed relative to a caption line (`k.p(2, 0.5, 1)` starts half a second into line 2 and lasts a second), so editing a caption moves everything after it.
- `src/engine.ts` has captions, chapter cards, and colors.
- `src/picture.ts` has the version, where the picture sits, and which bytes it lands on.
- `src/audio.ts` synthesizes the quiet sound from the same cues, then plays the real track in the finale.

## Where the numbers come from

Byte counts are computed from the code layout. Scan rates come from `tools/scan_test.py`, which writes `data/measured.json`. It needs `pip install opencv-python-headless zxing-cpp`.

- **8% and 74% of frames read**: OpenCV's `QRCodeDetector` on all 1160 undistorted frames, without and with the pattern. ZXing reads all of them either way.
- **Photos that scan**: ZXing on a simulated camera (tilt, blur, uneven light, noise). One chart changes the version and the other changes `reservedEc`, with the same blur. More or less blur moves the version where scanning stops working. This is not a test with real phones.

`tools/check_video.py` scans the finished MP4 and lists what every code says.

Bad Apple!! is by Alstroemeria Records feat. nomico, from an original song by ZUN, with shadow art by Anira. The audio and video are not included here.
