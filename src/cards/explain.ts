import { REPRINTS } from "../sim/reprints.js";
import { SIMPLE } from "./simple.js";
import { SIMPLE_1 } from "./simple1.js";
import { SIMPLE_2 } from "./simple2.js";

const written: Readonly<Record<string, readonly string[]>> = { ...SIMPLE, ...SIMPLE_1, ...SIMPLE_2 };

export const simpleOf = (cardNo: string): readonly string[] => written[cardNo] ?? written[REPRINTS[cardNo] ?? ""] ?? [];
