import type { CardList } from "../../../src/deck/schema.js";
import type { Catalog } from "../data.js";
import { colorsOf, deckLink } from "../deck.js";

type Props = { decks: CardList[]; current: string | null; catalog: Catalog; onCreate: () => void };

export const DeckSlots = ({ decks, current, catalog, onCreate }: Props) => (
  <nav class="slots" aria-label="Pilih deck">
    {decks.map((deck, index) => (
      <a href={deckLink(deck.name)} title={deck.name} aria-label={`Deck ${index + 1}: ${deck.name}`} aria-current={deck.name === current ? "page" : undefined}>
        {index + 1}
        <span class="dots">
          {colorsOf(deck, catalog).map((color) => (
            <i class={color} />
          ))}
        </span>
      </a>
    ))}
    <button onClick={onCreate} aria-label="Bikin deck baru">
      +
    </button>
  </nav>
);
