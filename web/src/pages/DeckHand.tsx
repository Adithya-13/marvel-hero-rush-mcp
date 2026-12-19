import { useMemo, useState } from "preact/hooks";
import type { Card } from "../../../src/cards/schema.js";
import { deckRules } from "../../../src/deck/analyze.js";
import { practiceHand } from "../../../src/deck/hand.js";
import { cardName, pictureUrl } from "../text.js";

const newSeed = (): number => crypto.getRandomValues(new Uint32Array(1))[0] ?? 1;
const drawsPerLook = 3;
const maxLooks = 3;

const Face = ({ card }: { card: Card }) => {
  const picture = pictureUrl(card, 320);
  return picture ? <img src={picture} alt={cardName(card)} loading="lazy" width="320" height="447" /> : <span>{cardName(card)}</span>;
};

export const DeckHand = ({ pile }: { pile: Card[] }) => {
  const [seed, setSeed] = useState(newSeed);
  const [marked, setMarked] = useState<ReadonlySet<number>>(new Set());
  const [decided, setDecided] = useState(false);
  const [looks, setLooks] = useState(0);
  const dealt = useMemo(
    () => practiceHand(pile, { seed, handSize: deckRules.openingHand, replacePositions: decided ? [...marked] : [], upcoming: looks * drawsPerLook }),
    [pile, seed, decided, looks],
  );
  if (pile.length < deckRules.openingHand * 2) return <p class="empty">Isi deck minimal {deckRules.openingHand * 2} kartu dulu buat latihan.</p>;
  const reset = (): void => {
    setSeed(newSeed());
    setMarked(new Set());
    setDecided(false);
    setLooks(0);
  };
  const toggle = (position: number): void => {
    setMarked((before) => {
      const next = new Set(before);
      if (!next.delete(position)) next.add(position);
      return next;
    });
  };
  return (
    <div class="stack">
      <p class="soft">{decided ? "Ini tangan lu setelah mulligan." : "Ini tangan awal lu. Tap kartu yang mau diganti, atau simpan semuanya."}</p>
      <div class="hand">
        {dealt.hand.map((card, index) =>
          decided ? (
            <div class="tile">
              <Face card={card} />
            </div>
          ) : (
            <button class="tile pick" aria-pressed={marked.has(index + 1)} onClick={() => toggle(index + 1)}>
              <Face card={card} />
              {marked.has(index + 1) && <b>Ganti</b>}
            </button>
          ),
        )}
      </div>
      {decided && dealt.upcoming.length > 0 && (
        <div class="stack tight">
          <h3>Kartu berikutnya dari atas deck</h3>
          <div class="hand">
            {dealt.upcoming.map((card) => (
              <div class="tile">
                <Face card={card} />
              </div>
            ))}
          </div>
        </div>
      )}
      <div class="row">
        {!decided && (
          <button class="btn main" onClick={() => setDecided(true)}>
            {marked.size === 0 ? "Simpan semua" : `Ganti ${marked.size} kartu`}
          </button>
        )}
        {decided && looks < maxLooks && (
          <button class="btn main" onClick={() => setLooks(looks + 1)}>
            Lihat {drawsPerLook} kartu berikutnya
          </button>
        )}
        <button class="btn" onClick={reset}>
          Kocok lagi
        </button>
      </div>
    </div>
  );
};
