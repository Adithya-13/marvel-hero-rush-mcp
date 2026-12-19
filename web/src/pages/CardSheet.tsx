import { useEffect, useRef, useState } from "preact/hooks";
import type { Card, Language } from "../../../src/cards/schema.js";
import { simpleOf } from "../../../src/cards/explain.js";
import { cardName, effectIn, languagesOf, pictureUrl, splitAbilities } from "../text.js";

const languageLabel: Record<Language, string> = { id: "Indonesia", en: "English" };

type Props = { card: Card; onClose: () => void; browse?: { before: Card | undefined; after: Card | undefined; versions: Card[]; open: (card: Card) => void } };

export const CardSheet = ({ card, onClose, browse }: Props) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const available = languagesOf(card);
  const [language, setLanguage] = useState<Language>(available[0] ?? "id");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const picture = pictureUrl(card, 640);
  const simple = simpleOf(card.cardNo);
  const abilities = splitAbilities(effectIn(card, language));
  const onKey = (event: KeyboardEvent): void => {
    const next = event.key === "ArrowLeft" ? browse?.before : event.key === "ArrowRight" ? browse?.after : undefined;
    if (next) browse?.open(next);
  };
  return (
    <dialog ref={dialog} class="sheet" onClose={onClose} onKeyDown={onKey} onClick={(event) => event.target === dialog.current && dialog.current?.close()}>
      <article>
        <div class="sheetbar">
          {browse && (
            <>
              <button disabled={!browse.before} onClick={() => browse.before && browse.open(browse.before)}>
                Sebelumnya
              </button>
              <button disabled={!browse.after} onClick={() => browse.after && browse.open(browse.after)}>
                Berikutnya
              </button>
            </>
          )}
          <button onClick={() => dialog.current?.close()}>Tutup</button>
        </div>
        {picture && <img class="big" src={picture} alt="" width="640" height="895" />}
        <div class="stack">
          <h2>{cardName(card)}</h2>
          <p class="facts">
            {card.level !== null && <span class="lv">Lv{card.level}</span>}
            {card.power !== null && (
              <span class="plate">
                <span>
                  R-{card.range ?? 0} / {card.power}
                </span>
              </span>
            )}
            <span>{card.cardNo}</span>
            {card.traits.length > 0 && <span>{card.traits.join(" / ")}</span>}
          </p>
          {simple.length > 0 && (
            <div class="simple">
              <h3>Gampangnya</h3>
              {simple.map((line) => (
                <p>{line}</p>
              ))}
            </div>
          )}
          <div class="row">
            <h3>Teks kartu</h3>
            {available.length > 1 &&
              available.map((option) => (
                <button class="opt" aria-pressed={language === option} onClick={() => setLanguage(option)}>
                  {languageLabel[option]}
                </button>
              ))}
          </div>
          {abilities.length === 0 ? <p class="soft">Kartu ini nggak punya efek.</p> : abilities.map((ability) => <p class="ability">{ability}</p>)}
          {browse && browse.versions.length > 0 && (
            <details>
              <summary>Versi lain karakter ini ({browse.versions.length})</summary>
              <div class="grid versions">
                {browse.versions.map((other) => {
                  const face = pictureUrl(other, 320);
                  return (
                    <button class="tile" aria-label={`${cardName(other)}, ${other.cardNo}`} onClick={() => browse.open(other)}>
                      {face ? <img src={face} alt="" loading="lazy" /> : <span>{cardName(other)}</span>}
                    </button>
                  );
                })}
              </div>
            </details>
          )}
        </div>
      </article>
    </dialog>
  );
};
