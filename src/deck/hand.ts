import { seededRandom, shuffle } from "./probability.js";

export type PracticeHand<Item> = { hand: Item[]; replaced: Item[]; upcoming: Item[] };

export type HandRequest = {
  seed: number;
  handSize: number;
  replacePositions: number[];
  upcoming: number;
};

export const practiceHand = <Item>(deck: readonly Item[], request: HandRequest): PracticeHand<Item> => {
  const { seed, handSize, replacePositions, upcoming } = request;
  const random = seededRandom(seed);
  const shuffled = shuffle(deck, random);
  const opening = shuffled.slice(0, handSize);
  const rest = shuffled.slice(handSize);
  const positions = new Set(replacePositions.filter((position) => position >= 1 && position <= opening.length));
  if (positions.size === 0) return { hand: opening, replaced: [], upcoming: rest.slice(0, upcoming) };

  const replaced = opening.filter((_, index) => positions.has(index + 1));
  const kept = opening.filter((_, index) => !positions.has(index + 1));
  const drawn = rest.slice(0, replaced.length);
  const remaining = shuffle([...rest.slice(replaced.length), ...replaced], random);
  return { hand: [...kept, ...drawn], replaced, upcoming: remaining.slice(0, upcoming) };
};
