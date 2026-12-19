import type { SavedGame } from "../../../src/game/schema.js";
import type { Cards } from "../../../src/sim/model.js";
import { replay, type GameRecord } from "../../../src/sim/session.js";
import { levelOf, type Level } from "./levels.js";

export type LocalGame = { id: string; myDeck: string; foeDeck: string; level: Level; record: GameRecord };

const KEY = "mhr-game";
export const ME = 0;

export const newId = (): string => crypto.randomUUID();

export const readGame = (): LocalGame | null => {
  try {
    const found = JSON.parse(localStorage.getItem(KEY) ?? "null") as LocalGame | null;
    return found && Array.isArray(found.record?.choices) ? { ...found, level: levelOf(found.level) } : null;
  } catch {
    return null;
  }
};

export const storeGame = (game: LocalGame | null): void => {
  try {
    if (game) localStorage.setItem(KEY, JSON.stringify(game));
    else localStorage.removeItem(KEY);
  } catch {
    return;
  }
};

export const isFinished = (game: LocalGame, cards: Cards): boolean => {
  try {
    return replay(game.record, cards).decision === null;
  } catch {
    return true;
  }
};

export const finishedGame = ({ id, myDeck, foeDeck, record }: Omit<LocalGame, "level">, cards: Cards): SavedGame => {
  const { winner, players, turn } = replay(record, cards).game.state;
  return {
    id,
    myDeck,
    foeDeck,
    record,
    outcome: winner === null ? "draw" : winner === ME ? "win" : "loss",
    myPoints: players[0].points,
    foePoints: players[1].points,
    turns: turn,
    wentFirst: record.setup.first === ME,
  };
};
