import { useEffect, useRef, useState } from "preact/hooks";
import type { Card, Language } from "../../../src/cards/schema.js";
import { SIMPLE } from "../../../src/cards/simple.js";
import { cardName, effectIn, languagesOf, pictureUrl, splitAbilities } from "../text.js";

const languageLabel: Record<Language, string> = { id: "Indonesia", en: "English" };

export const CardSheet = ({ card, onClose }: { card: Card; onClose: () => void }) => {
  const dialog = useRef<HTMLDialogElement>(null);
  const available = languagesOf(card);
  const [language, setLanguage] = useState<Language>(available[0] ?? "id");
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const picture = pictureUrl(card, 640);
  const simple = SIMPLE[card.cardNo];
  const abilities = splitAbilities(effectIn(card, language));
  return (
    <dialog ref={dialog} class="sheet" onClose={onClose} onClick={(event) => event.target === dialog.current && dialog.current?.close()}>
      <article>
        <button class="close" aria-label="Tutup" onClick={() => dialog.current?.close()}>
          Tutup
        </button>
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
          {simple && (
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
        </div>
      </article>
    </dialog>
  );
};
