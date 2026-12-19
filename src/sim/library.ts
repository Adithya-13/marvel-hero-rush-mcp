import type { Script } from "./engine.js";
import { REPRINTS } from "./reprints.js";
import { SCRIPTS as CORE } from "./scripts.js";
import { BP01A } from "./sets/bp01a.js";
import { BP01B } from "./sets/bp01b.js";
import { BP02A } from "./sets/bp02a.js";
import { BP02B } from "./sets/bp02b.js";
import { SP01A } from "./sets/sp01a.js";
import { SP01B } from "./sets/sp01b.js";
import { STARTER } from "./sets/starter.js";

const written = new Map<string, Script>([...CORE, ...BP01A, ...BP01B, ...BP02A, ...BP02B, ...SP01A, ...SP01B, ...STARTER]);
const reprints = Object.entries(REPRINTS).flatMap(([no, original]): [string, Script][] => {
  const found = written.get(original);
  return found ? [[no, found]] : [];
});

export const SCRIPTS: ReadonlyMap<string, Script> = new Map([...written, ...reprints]);
