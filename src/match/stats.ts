import type { Match, Result } from "./schema.js";

export type Rate = { label: string; played: number; wins: number; losses: number; draws: number };
export type MatchStats = { overall: Rate; turns: Rate[]; mine: Rate[]; foes: Rate[] };

export const solidSample = 5;

const nameKey = (name: string): string => name.trim().toLowerCase();

const newestNames = (names: string[]): string[] =>
  names.filter((name, index) => names.findIndex((other) => nameKey(other) === nameKey(name)) === index);

export const rateOf = (label: string, results: Result[]): Rate => {
  const count = (wanted: Result): number => results.filter((result) => result === wanted).length;
  return { label, played: results.length, wins: count("win"), losses: count("loss"), draws: count("draw") };
};

export const percentOf = ({ wins, played }: Rate): number => (played === 0 ? 0 : Math.round((wins / played) * 100));

const ratesBy = (matches: Match[], nameOf: (match: Match) => string): Rate[] =>
  newestNames(matches.map(nameOf))
    .map((name) => rateOf(name, matches.filter((match) => nameKey(nameOf(match)) === nameKey(name)).map(({ result }) => result)))
    .sort((left, right) => right.played - left.played);

export const matchStats = (matches: Match[]): MatchStats => {
  const resultsWhen = (wentFirst: boolean): Result[] => matches.filter((match) => match.wentFirst === wentFirst).map(({ result }) => result);
  return {
    overall: rateOf("Semua", matches.map(({ result }) => result)),
    turns: [rateOf("Duluan", resultsWhen(true)), rateOf("Kedua", resultsWhen(false))],
    mine: ratesBy(matches, (match) => match.deckName),
    foes: ratesBy(matches, (match) => match.opponentDeck),
  };
};

export const otherNames = (names: string[], known: string[]): string[] =>
  newestNames(names).filter((name) => !known.some((each) => nameKey(each) === nameKey(name)));

export const suggestNames = (names: string[], typed: string, limit: number): string[] =>
  otherNames(names, [typed])
    .filter((name) => nameKey(name).includes(nameKey(typed)))
    .slice(0, limit);
