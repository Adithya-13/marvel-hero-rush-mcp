import { useState } from "preact/hooks";
import type { Card } from "../../../src/cards/schema.js";
import { decodeDeck } from "../../../src/deck/share.js";
import { saveDeck, type Catalog } from "../data.js";
import { cardsIn, countsOf } from "../deck.js";
import { CardCount } from "./CardCount.js";
import { CardSheet } from "./CardSheet.js";
import { DeckStats } from "./DeckStats.js";
import { DeckSummary } from "./DeckSummary.js";

type Kept = "idle" | "saving" | "saved" | "taken" | "failed";

const keptLabel: Record<Kept, string> = {
  idle: "",
  saving: "Menyimpan",
  saved: "Tersimpan di deck lu",
  taken: "Lu udah punya deck dengan nama ini. Ganti nama deck lu dulu, terus coba lagi.",
  failed: "Gagal nyimpen. Cek koneksi lu, terus coba lagi.",
};

export const SharedDeck = ({ catalog, code, signedIn }: { catalog: Catalog; code: string | null; signedIn: boolean }) => {
  const [reading, setReading] = useState<Card | null>(null);
  const [kept, setKept] = useState<Kept>("idle");
  const deck = code ? decodeDeck(code) : null;
  if (!deck) {
    return (
      <div class="stack narrow">
        <h1 class="title">Deck</h1>
        <p class="alert">Link deck ini rusak atau kepotong. Minta link-nya dikirim ulang.</p>
      </div>
    );
  }
  const cards = cardsIn(countsOf(deck), catalog);
  const keep = (): void => {
    setKept("saving");
    saveDeck(null, deck).then(
      (result) => setKept(result),
      () => setKept("failed"),
    );
  };
  return (
    <section class="stack">
      <h1 class="title">{deck.name}</h1>
      <p class="soft">Deck ini dibagi lewat link. Lu cuma bisa lihat, kecuali disimpan ke deck lu sendiri.</p>
      <DeckSummary cards={cards} />
      <div class="row">
        {signedIn ? (
          <button class="btn main" disabled={kept === "saving" || kept === "saved"} onClick={keep}>
            Simpan ke deck gua
          </button>
        ) : (
          <a class="btn main" href="#/akun">
            Masuk buat nyimpen deck ini
          </a>
        )}
        <span class={kept === "taken" || kept === "failed" ? "bad" : "soft"} role="status">
          {keptLabel[kept]}
        </span>
      </div>
      <div class="grid">
        {cards.map((card) => (
          <CardCount key={card.cardNo} card={card} quantity={card.count} max={card.count} open={() => setReading(card)} />
        ))}
      </div>
      <DeckStats cards={cards} owned={null} />
      {reading && <CardSheet card={reading} onClose={() => setReading(null)} />}
    </section>
  );
};
