import type { Card } from "../../../src/cards/schema.js";
import { cardName, pictureUrl } from "../text.js";

type Props = {
  card: Card;
  quantity: number;
  max: number;
  open: string | (() => void);
  dim?: boolean | undefined;
  note?: { text: string; warn: boolean } | undefined;
  onChange?: ((quantity: number) => void) | undefined;
};

export const CardCount = ({ card, quantity, max, open, dim, note, onChange }: Props) => {
  const picture = pictureUrl(card, 320);
  const name = cardName(card);
  const face = picture ? <img src={picture} alt="" loading="lazy" decoding="async" width="320" height="447" /> : <span>{name}</span>;
  return (
    <div class={`own ${quantity > 0 ? "has" : ""} ${dim ? "dim" : ""}`}>
      {typeof open === "string" ? (
        <a class="tile" href={open} aria-label={`Baca ${name}`}>
          {face}
        </a>
      ) : (
        <button class="tile" onClick={open} aria-label={`Baca ${name}`}>
          {face}
        </button>
      )}
      {onChange ? (
        <div class="stepper">
          <button aria-label={`Kurangi ${name}`} disabled={quantity === 0} onClick={() => onChange(quantity - 1)}>
            {"\u2212"}
          </button>
          <output aria-label={`${name}: ${quantity} lembar`}>{quantity}</output>
          <button aria-label={`Tambah ${name}`} disabled={quantity >= max} onClick={() => onChange(quantity + 1)}>
            +
          </button>
        </div>
      ) : (
        <p class="stepper solo">
          <output>{quantity}x</output>
        </p>
      )}
      {note && <p class={`note ${note.warn ? "bad" : ""}`}>{note.text}</p>}
    </div>
  );
};
