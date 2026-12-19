import type { CardList } from "../../../src/deck/schema.js";
import { DECKS } from "../../../src/sim/decks.js";
import type { Cards } from "../../../src/sim/model.js";
import { isPlayable } from "../../../src/sim/session.js";
import type { Catalog } from "../data.js";
import { cardsIn, countsOf, problemsOf } from "../deck.js";
import { cardName } from "../text.js";

export type ReadyDeck = { key: string; name: string; text: string; own: boolean };
export type BlockedDeck = { name: string; problems: string[]; unknown: string[] };

export const sampleDecks: ReadyDeck[] = DECKS.map((deck) => ({ key: `contoh:${deck.id}`, name: deck.name, text: deck.cards, own: false }));

const textOf = (deck: CardList): string => deck.entries.map(({ cardNo, count }) => `${cardNo}x${count}`).join(" ");

export const sortDecks = (decks: CardList[], catalog: Catalog, cards: Cards): { ready: ReadyDeck[]; blocked: BlockedDeck[] } => {
  const checked = decks.map((deck) => {
    const problems = problemsOf(cardsIn(countsOf(deck), catalog));
    const unknown = deck.entries.filter(({ cardNo }) => !isPlayable(cards, cardNo)).map(({ cardNo }) => {
      const card = catalog.byNumber.get(cardNo);
      return card ? `${cardName(card)} (${cardNo})` : cardNo;
    });
    return { deck, problems, unknown };
  });
  return {
    ready: checked.filter((each) => each.problems.length + each.unknown.length === 0).map(({ deck }) => ({ key: `deck:${deck.name}`, name: deck.name, text: textOf(deck), own: true })),
    blocked: checked.filter((each) => each.problems.length + each.unknown.length > 0).map(({ deck, problems, unknown }) => ({ name: deck.name, problems, unknown })),
  };
};
