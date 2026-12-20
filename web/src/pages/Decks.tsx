import { useEffect, useState } from "preact/hooks";
import type { CardList } from "../../../src/deck/schema.js";
import { loadCollection, loadDecks, removeDeck, saveDeck, type Catalog, type Quantities } from "../data.js";
import { deckLink, lastDeck, rememberDeck } from "../deck.js";
import { DeckEditor } from "./DeckEditor.js";
import { DeckForm } from "./DeckForm.js";
import { DeckSlots } from "./DeckSlots.js";
import { DeckTabs } from "./DeckTabs.js";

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
  const current = decks?.find((deck) => deck.name === (deckName ?? lastDeck())) ?? (deckName === null ? decks?.[0] : undefined);
  useEffect(() => {
    if (current) rememberDeck(current.name);
  }, [current?.name]);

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
  return (
    <section class="stack">
      <DeckTabs current="deck" />
      <DeckSlots decks={decks} current={current?.name ?? null} catalog={catalog} onCreate={() => setCreating(true)} />
      {current ? (
        <DeckEditor
          key={current.name}
          catalog={catalog}
          deck={current}
          owned={owned}
          onChanged={(previousName, changed) => {
            setDecks((before) => [...(before ?? []).filter((deck) => deck.name !== previousName), changed].sort(byName));
            if (changed.name !== previousName) location.hash = deckLink(changed.name);
          }}
          onDelete={async (name) => {
            await removeDeck(name);
            setDecks((before) => (before ?? []).filter((deck) => deck.name !== name));
            location.hash = "#/deck";
          }}
        />
      ) : deckName !== null ? (
        <p class="alert">Deck "{deckName}" nggak ketemu. Mungkin udah dihapus atau namanya diganti. Pilih deck lain di atas.</p>
      ) : (
        <div class="stack narrow">
          <p class="soft">Belum ada deck. Bikin dari nol, atau tempel daftar kartu yang udah lu punya.</p>
          <button class="btn main" onClick={() => setCreating(true)}>
            Bikin deck
          </button>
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
              location.hash = deckLink(name);
            }
            return result;
          }}
        />
      )}
    </section>
  );
};
