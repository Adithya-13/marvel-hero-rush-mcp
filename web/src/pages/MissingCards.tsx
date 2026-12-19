import { useState } from "preact/hooks";
import { totalCount, type DeckCard } from "../../../src/deck/analyze.js";
import { missingAsText } from "../deck.js";
import { cardName } from "../text.js";

export const MissingCards = ({ missing }: { missing: DeckCard[] }) => {
  const [copied, setCopied] = useState("");
  const copy = (): void => {
    navigator.clipboard.writeText(missingAsText(missing)).then(
      () => setCopied("Daftar tersalin"),
      () => setCopied("Gagal nyalin"),
    );
  };
  if (missing.length === 0) {
    return (
      <div class="stack tight">
        <h3>Kartu yang kurang</h3>
        <p class="ok">Semua kartu deck ini ada di koleksi lu.</p>
      </div>
    );
  }
  return (
    <div class="stack tight">
      <h3>Kartu yang kurang</h3>
      <p>
        <b class="num">{totalCount(missing)}</b> lembar dari {missing.length} kartu
      </p>
      <ul class="found">
        {missing.map((card) => (
          <li>
            <b>{card.count}x</b> {cardName(card)} <span class="soft">{card.cardNo}</span>
          </li>
        ))}
      </ul>
      <div class="row">
        <button class="btn" onClick={copy}>
          Salin yang kurang
        </button>
        <span class="soft" role="status">
          {copied}
        </span>
      </div>
    </div>
  );
};
