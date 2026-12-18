export const chanceOfAtLeastOne = (deckSize: number, copies: number, seen: number): number => {
  let missEvery = 1;
  for (let drawn = 0; drawn < seen; drawn += 1) {
    missEvery *= Math.max(deckSize - copies - drawn, 0) / (deckSize - drawn);
  }
  return 1 - missEvery;
};

export const chanceWithFullMulligan = (
  deckSize: number,
  copies: number,
  openingHand: number,
  extraSeen: number,
): number => {
  const redrawPool = deckSize - openingHand;
  const missOpening = 1 - chanceOfAtLeastOne(deckSize, copies, openingHand);
  const missRedraw = 1 - chanceOfAtLeastOne(redrawPool, copies, openingHand);
  const missLater = 1 - chanceOfAtLeastOne(redrawPool, copies, extraSeen);
  return 1 - missOpening * missRedraw * missLater;
};

export type Random = () => number;

export const seededRandom = (seed: number): Random => {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), state | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
};

export const shuffle = <Item>(items: readonly Item[], random: Random): Item[] => {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other]!, result[index]!];
  }
  return result;
};

export type OpeningPlan<Item> = {
  isWanted: (card: Item) => boolean;
  openingHand: number;
  extraSeen: number;
  mulligan: boolean;
};

const findsWanted = <Item>(deck: readonly Item[], plan: OpeningPlan<Item>, random: Random): boolean => {
  const shuffled = shuffle(deck, random);
  const hand = shuffled.slice(0, plan.openingHand);
  const rest = shuffled.slice(plan.openingHand);
  if (hand.some(plan.isWanted)) return true;
  if (!plan.mulligan) return rest.slice(0, plan.extraSeen).some(plan.isWanted);
  const replacement = rest.slice(0, plan.openingHand);
  if (replacement.some(plan.isWanted)) return true;
  const reshuffled = shuffle([...rest.slice(plan.openingHand), ...hand], random);
  return reshuffled.slice(0, plan.extraSeen).some(plan.isWanted);
};

export const simulateChance = <Item>(
  deck: readonly Item[],
  plan: OpeningPlan<Item>,
  games: number,
  seed: number,
): number => {
  const random = seededRandom(seed);
  let hits = 0;
  for (let game = 0; game < games; game += 1) {
    if (findsWanted(deck, plan, random)) hits += 1;
  }
  return hits / games;
};
