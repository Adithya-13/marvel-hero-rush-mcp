import { short } from "../../../src/sim/engine.js";
import type { Cards, Decision, LogEntry, State } from "../../../src/sim/model.js";
import { begin, choose, cloneState, newState, type Choice, type GameRecord } from "../../../src/sim/session.js";
import { gameOf } from "./view.js";

export type Step = { decision: Decision | null; choice: Choice | null; logs: LogEntry[]; state: State };

export const buildSteps = (record: GameRecord, cards: Cards): Step[] => {
  let logs: LogEntry[] = [];
  const session = begin(newState(record.setup), cards, (entry) => logs.push(entry));
  const steps: Step[] = [{ decision: null, choice: null, logs, state: cloneState(session.game.state) }];
  for (const choice of record.choices) {
    const { decision } = session;
    logs = [];
    choose(session, choice.id);
    steps.push({ decision, choice, logs, state: cloneState(session.game.state) });
  }
  return steps;
};

export const pickedOption = (step: Step): Decision["options"][number] | undefined => step.decision?.options.find((option) => option.id === step.choice?.id);

const cardNumbers = (state: State): Map<number, string> =>
  new Map(state.players.flatMap((p) => [...p.deck, ...p.hand, ...p.retreat, ...p.void, ...p.units.flatMap((u) => [u.card, ...u.attached])]).map((c) => [c.uid, c.no]));

export const relatedCards = (step: Step): string[] => {
  const { decision, logs, state } = step;
  if (!decision) return [];
  const picked = pickedOption(step);
  const numbers = cardNumbers(state);
  const game = gameOf(state);
  const named = (text: string): string[] =>
    [...new Set(numbers.values())]
      .map((no) => ({ no, at: text.indexOf(short(game, { uid: 0, no, owner: 0 })) }))
      .filter(({ at }) => at >= 0)
      .sort((a, b) => a.at - b.at)
      .map(({ no }) => no);
  const chosen = (picked?.uids ?? []).flatMap((uid) => numbers.get(uid) ?? []);
  const happened = logs.filter((entry) => entry.turn === logs[0]?.turn).flatMap((entry) => [...(entry.cards ?? []), ...(entry.to ?? [])]);
  return [...new Set([...named(picked?.label ?? ""), ...chosen, ...(decision.source ? [decision.source] : []), ...named(decision.prompt), ...happened])];
};

export type MoveLine = { at: number; side: 0 | 1; label: string; heading: string | null };

export const moveLines = (steps: Step[]): MoveLine[] => {
  let turn = 0;
  return steps.flatMap((step, at): MoveLine[] => {
    if (!step.decision) return [];
    const before = steps[at - 1]?.state ?? step.state;
    const opens = before.phase !== "setup" && before.turn !== turn;
    if (opens) turn = before.turn;
    const speaker = step.decision.side === before.active ? "" : `${before.players[step.decision.side].name}: `;
    return [{ at, side: step.decision.side, label: `${speaker}${pickedOption(step)?.label ?? ""}`, heading: opens ? `Giliran ${before.turn}: ${before.players[before.active].name}` : null }];
  });
};
