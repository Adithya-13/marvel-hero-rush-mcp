import { useEffect } from "preact/hooks";
import { simpleOf } from "../../../src/cards/explain.js";
import type { Card } from "../../../src/cards/schema.js";
import { cardName, pictureUrl } from "../text.js";

type Props = { card: Card; count: number; max: number; note: string; onChange: (count: number) => void; onRead: () => void; onClose: () => void };

export const CardTray = ({ card, count, max, note, onChange, onRead, onClose }: Props) => {
  const picture = pictureUrl(card, 320);
  const name = cardName(card);
  const gist = simpleOf(card.cardNo).map((line) => (/[.?!]$/.test(line) ? line : `${line}.`)).join(" ");
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (document.querySelector("dialog[open]") || (event.target as HTMLElement).matches("input,select,textarea")) return;
      if (event.key === "Escape") onClose();
      if (event.key === "+" && count < max) onChange(count + 1);
      if (event.key === "-" && count > 0) onChange(count - 1);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  });
  return (
    <div class="cardtray" role="region" aria-label={`Kartu kepilih: ${name}`}>
      <button class="tile" onClick={onRead} aria-label={`Baca ${name}`}>
        {picture ? <img src={picture} alt="" width="320" height="447" /> : <span>{name}</span>}
      </button>
      <div class="about">
        <strong>{name}</strong>
        <span class="soft">{note}</span>
        {gist && <span class="gist">{gist}</span>}
      </div>
      <button class="close" onClick={onClose} aria-label="Tutup pilihan kartu">
        {"\u00d7"}
      </button>
      <button class="btn" onClick={onRead}>
        Baca kartu
      </button>
      <div class={`stepper ${count > 0 ? "has" : ""}`}>
        <button aria-label={`Kurangi ${name}`} disabled={count === 0} onClick={() => onChange(count - 1)}>
          {"\u2212"}
        </button>
        <output aria-label={`${name}: ${count} lembar`}>{count}</output>
        <button aria-label={`Tambah ${name}`} disabled={count >= max} onClick={() => onChange(count + 1)}>
          +
        </button>
      </div>
    </div>
  );
};
