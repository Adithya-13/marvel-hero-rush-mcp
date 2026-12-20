import { battle, level, player, power, range } from "./engine.js";
import { other, type Card, type Decision, type Game, type Side, type State } from "./model.js";
import { choose, fork, type Session } from "./session.js";

export type BotOptions = { rollouts: number; horizon: number; width: number; seed: number };
export const FAST: BotOptions = { rollouts: 3, horizon: 2, width: 6, seed: 1 };

const noise = (seed: number): (() => number) => {
  let value = seed | 0;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let t = Math.imul(value ^ (value >>> 15), 1 | value);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const mix = (cards: Card[], rnd: () => number): Card[] => {
  const out = [...cards];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    const a = out[i];
    const b = out[j];
    if (a && b) [out[i], out[j]] = [b, a];
  }
  return out;
};

const imagine = (viewer: Side, rnd: () => number) => (state: State): void => {
  const mine = state.players[viewer];
  mine.deck = mix(mine.deck, rnd);
  const foe = state.players[other(viewer)];
  const hidden = foe.units.filter((u) => u.faceDown && u.card.owner === other(viewer));
  const pool = mix([...foe.deck, ...foe.hand, ...hidden.map((u) => u.card)], rnd);
  foe.hand = pool.splice(0, foe.hand.length);
  hidden.forEach((u) => {
    const card = pool.shift();
    if (card) u.card = card;
  });
  foe.deck = pool;
  state.rng = Math.floor(rnd() * 2 ** 31);
};

const instinct = (decision: Decision, rnd: () => number): string => {
  let best = decision.options[0];
  let bestScore = -Infinity;
  for (const option of decision.options) {
    const score = option.hint + rnd() * 1.5;
    if (score > bestScore) [best, bestScore] = [option, score];
  }
  return best?.id ?? "";
};

const sideValue = (g: Game, side: Side): number => {
  const p = player(g, side);
  const field = battle(g, side);
  const has = (place: string): boolean => field.some((u) => u.place === place);
  const body = field.reduce((sum, u) => sum + 0.5 + power(g, u) / 5000 + Math.min(range(g, u), 4) * 0.12 + u.attached.length * 0.25, 0);
  const reserve = p.units.filter((u) => u.place === "BASE").reduce((sum, u) => sum + (u.faceDown ? 0.3 : 0.35 + level(g, u) * 0.08), 0);
  const cover = (has("FRONT") ? 0.5 : 0) + (has("WING_L") ? 0.4 : 0) + (has("WING_R") ? 0.4 : 0) + (has("BACK") ? 0.15 : 0);
  const hand = Math.min(p.hand.length, 9) * 0.42;
  const deck = p.deck.length < 8 ? (p.deck.length - 8) * 0.5 : 0;
  return p.points * (1.5 + p.points * 0.09) + body + reserve + cover + hand + deck;
};
const score = (g: Game, side: Side): number => {
  if (g.state.winner !== null) return g.state.winner === side ? 1 : 0;
  const gap = sideValue(g, side) - sideValue(g, other(side));
  return 1 / (1 + Math.exp(-gap / 3.2));
};

export const decide = (session: Session, options: BotOptions): string => {
  const { decision, game } = session;
  if (!decision) throw new Error("Tidak ada keputusan");
  const me = decision.side;
  const rnd = noise(options.seed * 7919 + game.state.turn * 104729 + session.since.length * 31 + game.state.stamp);
  const shortlist = [...decision.options].sort((a, b) => b.hint - a.hint).slice(0, options.width);
  if (shortlist.length === 1 || decision.kind === "mulligan") return instinct(decision, () => 0);
  const until = game.state.turn + options.horizon;
  const worlds = Array.from({ length: options.rollouts }, () => Math.floor(rnd() * 2 ** 31));
  const ranked = shortlist.map((option) => {
    const sum = worlds.reduce((acc, world) => {
      const guess = fork(session, imagine(me, noise(world)));
      const trial = guess?.decision?.options.some((o) => o.id === option.id) ? guess : fork(session);
      if (!trial) return acc;
      const local = noise(world + 1);
      choose(trial, option.id);
      for (let guard = 0; trial.decision && guard < 400 && trial.game.state.turn < until; guard++) choose(trial, instinct(trial.decision, local));
      return acc + score(trial.game, me);
    }, 0);
    return { id: option.id, value: sum + option.hint * 0.0005 };
  });
  return ranked.sort((a, b) => b.value - a.value)[0]?.id ?? shortlist[0]?.id ?? "";
};
export const quick = (session: Session, seed: number): string => (session.decision ? instinct(session.decision, noise(seed + session.since.length)) : "");
