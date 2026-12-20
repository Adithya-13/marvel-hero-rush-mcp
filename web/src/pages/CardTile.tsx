import type { Card } from "../../../src/cards/schema.js";
import { cardName, pictureUrl } from "../text.js";

type Props = { card: Card; count: number; picked?: boolean; dim?: boolean; short?: boolean; onPick: () => void };

export const CardTile = ({ card, count, picked = false, dim = false, short = false, onPick }: Props) => {
  const picture = pictureUrl(card, 320);
  const name = cardName(card);
  return (
    <button class={`tile counted ${dim ? "dim" : ""}`} aria-pressed={picked} aria-label={`${name}, ${count} lembar${short ? ", kurang dari koleksi lu" : ""}`} onClick={onPick}>
      {picture ? <img src={picture} alt="" loading="lazy" decoding="async" width="320" height="447" /> : <span>{name}</span>}
      {count > 0 && <b class={short ? "short" : undefined}>{count}</b>}
    </button>
  );
};
