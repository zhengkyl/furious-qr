import type { Scene } from "../engine.ts";
import { anatomy } from "./anatomy.ts";
import { breaks } from "./breaks.ts";
import { curve } from "./curve.ts";
import { finale } from "./finale.ts";
import { open } from "./open.ts";
import { reserve } from "./reserve.ts";
import { rules } from "./rules.ts";
import { scan } from "./scan.ts";
import { size } from "./size.ts";
import { solve } from "./solve.ts";
import { space } from "./space.ts";

// The film, in order. A section can have several variations. The first is used
// unless another one is picked by id.
export const sections: Scene[][] = [
  [open],
  [anatomy],
  [size],
  [space],
  [rules, curve],
  [solve],
  [breaks],
  [scan],
  [reserve],
  [finale],
];
export const allScenes = sections.flat();

export function film(picks: string[]): Scene[] {
  for (const id of picks)
    if (!allScenes.some((s) => s.id === id)) throw new Error(`no scene called ${id}`);
  return sections.map((s) => s.find((v) => picks.includes(v.id)) ?? s[0]);
}
// bad_apple_qr for the default film, bad_apple_qr.curve with a variation picked
export const filmName = (picks: string[]) =>
  ["bad_apple_qr", ...film(picks).flatMap((s, i) => (s === sections[i][0] ? [] : [s.id]))].join(
    ".",
  );
