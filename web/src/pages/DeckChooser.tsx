import { useState } from "preact/hooks";
import type { Catalog } from "../data.js";
import { sampleDecks, type ReadyDeck } from "../play/decks.js";
import { useReadyDecks } from "../play/useReadyDecks.js";
import { DeckSelect } from "./Play.js";

export const DeckChooser = ({ catalog, action, busy, onPick }: { catalog: Catalog; action: string; busy: boolean; onPick: (deck: ReadyDeck) => void }) => {
  const { state, ready, blocked, reload } = useReadyDecks(catalog, true);
  const [picked, setPicked] = useState("");
  const deck = [...ready, ...sampleDecks].find(({ key }) => key === picked) ?? ready[0] ?? sampleDecks[0];

  if (state === "failed") {
    return (
      <>
        <p class="alert">Deck lu gagal dimuat. Cek koneksi lu.</p>
        <button class="btn" onClick={reload}>
          Coba lagi
        </button>
      </>
    );
  }
  if (state === "loading") return <p class="soft">Bentar, deck lu lagi dimuat.</p>;
  return (
    <>
      <DeckSelect label="Deck lu" value={deck?.key ?? ""} own={ready} samples={sampleDecks} onChange={setPicked} />
      {blocked.length > 0 && (
        <p class="soft">
          {blocked.length} deck lu belum bisa dipakai. <a href="#/main">Lihat alasannya</a>
        </p>
      )}
      <button class="btn main" disabled={busy || !deck} onClick={() => deck && onPick(deck)}>
        {action}
      </button>
    </>
  );
};
