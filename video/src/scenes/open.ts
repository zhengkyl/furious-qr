import { type Scene } from "../engine.ts";
import { QR } from "../picture.ts";
import { bw, frame, grid } from "../qr.ts";

const FROM = 27; // seconds into Bad Apple

export const open: Scene = {
  id: "open",
  lines: [
    { text: "This is Bad Apple, playing inside a QR code.", hold: 1 },
    { text: "It isn't an overlay. The code's own data draws the picture.", hold: 0.6 },
    { text: "And you can still scan it.", hold: 1 },
  ],
  draw(c, k) {
    grid(c, QR, 960, 454, 12, 1, bw(frame("reserve_3", (FROM + k.t) * 5)));
  },
};
