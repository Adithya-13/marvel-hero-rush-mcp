import type { Match } from "./schema.js";

const tally = (values: string[]): Record<string, number> =>
  values.reduce<Record<string, number>>((totals, value) => ({ ...totals, [value]: (totals[value] ?? 0) + 1 }), {});

export const summarizeMatches = (matches: Match[]) => ({
  played: matches.length,
  wins: matches.filter((match) => match.result === "win").length,
  draws: matches.filter((match) => match.result === "draw").length,
  mistakes: tally(matches.map((match) => match.keyMistake).filter((mistake) => mistake !== "none")),
  stuckCards: tally(matches.flatMap((match) => match.stuckCards)),
});
