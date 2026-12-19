import { decide, type BotOptions } from "./bot.js";
import type { Cards, Side } from "./model.js";
import { begin, choose, newState, type Choice, type GameRecord, type Setup } from "./session.js";

export type Entrant = { key: string; name: string; text: string };
export type Duel = { foe: string; setup: Setup };
export type DuelResult = { foe: string; winner: Side | null; points: [number, number]; turns: number; first: Side; record: GameRecord };
export type Tally = { played: number; wins: number; losses: number; draws: number; firstPlayed: number; firstWins: number; secondPlayed: number; secondWins: number };

const DUEL_BOT: Omit<BotOptions, "seed"> = { rollouts: 4, horizon: 2, width: 6 };
const NORMAL_95 = 1.96;

export const duelsFor = (mine: Entrant, foes: Entrant[], games: number, seed: number): Duel[] =>
  Array.from({ length: games }, (_, index) =>
    foes.map((foe): Duel => ({
      foe: foe.key,
      setup: {
        seed: (seed + index) % 2 ** 31,
        decks: [mine.text, foe.text],
        names: [mine.name, foe.name === mine.name ? `${foe.name} (lawan)` : foe.name],
        first: index % 2 === 0 ? 0 : 1,
      },
    })),
  ).flat();

export const playDuel = ({ foe, setup }: Duel, cards: Cards): DuelResult => {
  const session = begin(newState(setup), cards);
  const choices: Choice[] = [];
  while (session.decision) {
    const id = decide(session, { ...DUEL_BOT, seed: setup.seed });
    choose(session, id);
    choices.push({ id });
  }
  const { winner, players, turn } = session.game.state;
  return { foe, winner, points: [players[0].points, players[1].points], turns: turn, first: setup.first, record: { setup, choices } };
};

export const tallyOf = (results: DuelResult[]): Tally => {
  const count = (match: (result: DuelResult) => boolean): number => results.filter(match).length;
  return {
    played: results.length,
    wins: count(({ winner }) => winner === 0),
    losses: count(({ winner }) => winner === 1),
    draws: count(({ winner }) => winner === null),
    firstPlayed: count(({ first }) => first === 0),
    firstWins: count(({ first, winner }) => first === 0 && winner === 0),
    secondPlayed: count(({ first }) => first === 1),
    secondWins: count(({ first, winner }) => first === 1 && winner === 0),
  };
};

export const percent = (part: number, whole: number): number => (whole === 0 ? 0 : Math.round((part / whole) * 100));

export const likelyRange = (wins: number, played: number): [number, number] => {
  if (played === 0) return [0, 100];
  const rate = wins / played;
  const spread = NORMAL_95 ** 2 / played;
  const middle = (rate + spread / 2) / (1 + spread);
  const reach = (NORMAL_95 * Math.sqrt((rate * (1 - rate)) / played + spread / (4 * played))) / (1 + spread);
  return [Math.max(0, Math.round((middle - reach) * 100)), Math.min(100, Math.round((middle + reach) * 100))];
};
