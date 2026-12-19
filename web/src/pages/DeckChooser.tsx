import { useEffect, useMemo, useState } from "preact/hooks";
import type { CardList } from "../../../src/deck/schema.js";
import { loadDecks, type Catalog } from "../data.js";
import { sampleDecks, sortDecks, type ReadyDeck } from "../play/decks.js";
import { adoptCatalog } from "../play/view.js";
import { DeckSelect } from "./Play.js";

export const DeckChooser = ({ catalog, action, busy, onPick }: { catalog: Catalog; action: string; busy: boolean; onPick: (deck: ReadyDeck) => void }) => {
  const cards = useMemo(() => adoptCatalog(catalog), [catalog]);
  const [decks, setDecks] = useState<CardList[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState("");
  const load = (): void => {
    setFailed(false);
    loadDecks().then(setDecks, () => setFailed(true));
  };
  useEffect(load, []);
  const sorted = useMemo(() => sortDecks(decks ?? [], catalog, cards), [decks, catalog, cards]);
  const deck = [...sorted.ready, ...sampleDecks].find(({ key }) => key === picked) ?? sorted.ready[0] ?? sampleDecks[0];

  if (failed) {
    return (
      <>
        <p class="alert">Deck lu gagal dimuat. Cek koneksi lu.</p>
        <button class="btn" onClick={load}>
          Coba lagi
        </button>
      </>
    );
  }
  if (decks === null) return <p class="soft">Bentar, deck lu lagi dimuat.</p>;
  return (
    <>
      <DeckSelect label="Deck lu" value={deck?.key ?? ""} own={sorted.ready} samples={sampleDecks} onChange={setPicked} />
      {sorted.blocked.length > 0 && (
        <p class="soft">
          {sorted.blocked.length} deck lu belum bisa dipakai. <a href="#/main">Lihat alasannya</a>
        </p>
      )}
      <button class="btn main" disabled={busy || !deck} onClick={() => deck && onPick(deck)}>
        {action}
      </button>
    </>
  );
};
