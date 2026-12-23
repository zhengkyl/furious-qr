import type { Scene } from "../engine.ts";
import { anatomy } from "./anatomy.ts";
import { budget } from "./budget.ts";
import { curve } from "./curve.ts";
import { finale } from "./finale.ts";
import { open } from "./open.ts";
import { scan } from "./scan.ts";
import { space } from "./space.ts";
import { switches } from "./switches.ts";
import { today } from "./today.ts";

export const scenes: Scene[] = [open, anatomy, space, curve, switches, budget, scan, today, finale];
