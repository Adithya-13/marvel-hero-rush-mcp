import type { Strike } from "../../../src/room/clash.js";
import type { LogEntry, Side } from "../../../src/sim/model.js";

export type Cue = "tap" | "place" | "hide" | "draw" | "swing" | "hit" | "fall" | "effect" | "counter" | "block" | "point" | "foePoint" | "turn" | "miss" | "win" | "lose" | "tie";

const CUE_LIMIT = 6;

const fightCue = ({ text, act }: LogEntry): Cue | null => {
  if (text.includes("masuk RETREAT")) return "fall";
  if (act?.startsWith("nyerang")) return "swing";
  return /: (penyerang menang|yang diserang menang|dua-duanya kalah)$/.test(text) ? "hit" : null;
};
const playCue = ({ act = "" }: LogEntry): Cue | null => {
  if (act === "COUNTER!") return "counter";
  if (act === "BLOCK!") return "block";
  if (act === "tertutup di BASE") return "hide";
  return act.startsWith("masuk ") ? "place" : null;
};
const cueOf = (entry: LogEntry, me: Side): Cue | null => {
  const mine = entry.side === me;
  if (entry.miss) return mine ? "miss" : null;
  switch (entry.tone) {
    case "win":
      return entry.text.startsWith("Seri") ? "tie" : mine ? "win" : "lose";
    case "point":
      return mine ? "point" : "foePoint";
    case "turn":
      return mine ? "turn" : null;
    case "info":
      return entry.act?.startsWith("ambil ") ? "draw" : null;
    case "fight":
      return fightCue(entry);
    case "play":
      return playCue(entry);
    case "effect":
      return entry.text.includes("masuk RETREAT") ? "fall" : "effect";
  }
};

export const cuesOf = (fresh: readonly LogEntry[], strike: Strike | null, me: Side): Cue[] => {
  const heard = fresh.map((entry) => cueOf(entry, me)).filter((cue): cue is Cue => cue !== null);
  const all: Cue[] = strike && !heard.includes("swing") ? ["swing", ...heard] : heard;
  const distinct = all.filter((cue, index) => cue !== all[index - 1]);
  const ending = distinct.find((cue) => cue === "win" || cue === "lose" || cue === "tie");
  return ending ? [...distinct.filter((cue) => cue !== ending && cue !== "turn").slice(0, CUE_LIMIT - 1), ending] : distinct.slice(0, CUE_LIMIT);
};

export type Tension = 0 | 1 | 2;
export const tensionOf = (points: readonly number[]): Tension => {
  const top = Math.max(0, ...points);
  return top >= 7 ? 2 : top >= 4 ? 1 : 0;
};
