import { useEffect, useState } from "preact/hooks";
import type { CardList } from "../../../src/deck/schema.js";
import { loadCollection, loadDecks, removeDeck, saveDeck, type Catalog, type Quantities } from "../data.js";
import { cardsIn, countsOf, problemsOf, sizeOf } from "../deck.js";
import { deckRules } from "../../../src/deck/analyze.js";
import { DeckEditor } from "./DeckEditor.js";
import { DeckForm } from "./DeckForm.js";

const linkTo = (name: string): string => `#/deck/${encodeURIComponent(name)}`;

const DeckRow = ({ deck, catalog }: { deck: CardList; catalog: Catalog }) => {
  const cards = cardsIn(countsOf(deck), catalog);
  const problems = problemsOf(cards);
  const colors = [...new Set(cards.map((card) => card.color).filter(Boolean))];
  return (
    <a class="deck" href={linkTo(deck.name)}>
      <span class="dots">
        {colors.map((color) => (
          <i class={color ?? ""} />
        ))}
      </span>
      <strong>{deck.name}</strong>
      <span class={problems.length === 0 ? "ok" : "soft"}>
        {sizeOf(cards)}/{deckRules.size}
        {problems.length === 0 ? ", sah" : ", belum sah"}
      </span>
    </a>
  );
};

export const Decks = ({ catalog, deckName }: { catalog: Catalog; deckName: string | null }) => {
  const [decks, setDecks] = useState<CardList[] | null>(null);
  const [owned, setOwned] = useState<Quantities | null>(null);
  const [failed, setFailed] = useState(false);
  const [creating, setCreating] = useState(false);

  const load = (): void => {
    setFailed(false);
    loadDecks().then(setDecks, () => setFailed(true));
    loadCollection().then(setOwned, () => setOwned(null));
  };
  useEffect(load, []);

  if (failed) {
    return (
      <div class="stack narrow">
        <p class="alert">Deck gagal dimuat. Cek koneksi lu.</p>
        <button class="btn" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }
  if (decks === null) return <p class="empty">Bentar, lagi dimuat.</p>;

  const byName = (left: CardList, right: CardList): number => left.name.localeCompare(right.name);
  const current = deckName === null ? undefined : decks.find((deck) => deck.name === deckName);
  if (current) {
    return (
      <DeckEditor
        key={current.name}
        catalog={catalog}
        deck={current}
        owned={owned}
        onSaved={(previousName, saved) => {
          setDecks((before) => [...(before ?? []).filter((deck) => deck.name !== previousName), saved].sort(byName));
          if (saved.name !== previousName) location.hash = linkTo(saved.name);
        }}
        onDelete={async (name) => {
          await removeDeck(name);
          setDecks((before) => (before ?? []).filter((deck) => deck.name !== name));
          location.hash = "#/deck";
        }}
      />
    );
  }
  if (deckName !== null) {
    return (
      <div class="stack narrow">
        <h1 class="title">Deck</h1>
        <p class="alert">Deck "{deckName}" nggak ketemu. Mungkin udah dihapus atau namanya diganti.</p>
        <a class="btn" href="#/deck">
          Semua deck
        </a>
      </div>
    );
  }
  return (
    <section class="stack">
      <h1 class="title">Deck lu</h1>
      <div class="row">
        <button class="btn main" onClick={() => setCreating(true)}>
          Bikin deck
        </button>
      </div>
      {decks.length === 0 ? (
        <p class="soft">Belum ada deck. Bikin dari nol, atau tempel daftar kartu yang udah lu punya.</p>
      ) : (
        <div class="decks">
          {decks.map((deck) => (
            <DeckRow key={deck.name} deck={deck} catalog={catalog} />
          ))}
        </div>
      )}
      {creating && (
        <DeckForm
          catalog={catalog}
          title="Bikin deck"
          action="Bikin deck"
          startName=""
          withList
          onClose={() => setCreating(false)}
          onSubmit={async (name, entries) => {
            const result = await saveDeck(null, { name, entries });
            if (result === "saved") {
              setDecks((before) => [...(before ?? []), { name, entries }].sort(byName));
              setCreating(false);
              location.hash = linkTo(name);
            }
            return result;
          }}
        />
      )}
    </section>
  );
};
