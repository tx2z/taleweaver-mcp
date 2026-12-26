import { randomInt } from "node:crypto";
import type { Rng } from "@taleweaver/core";

export const cryptoRng: Rng = { int: (min, max) => randomInt(min, max + 1) };
