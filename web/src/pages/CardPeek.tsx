import type { ComponentChildren } from "preact";
import { useState } from "preact/hooks";
import type { Catalog } from "../data.js";
import { cardName, pictureUrl } from "../text.js";
import { CardSheet } from "./CardSheet.js";
import { Dialog } from "./Dialog.js";

type Pile = { title: string; numbers: string[] };
export type CardPeek = {
  zoom: (cardNo: string, under?: string[]) => void;
  pile: (title: string, numbers: string[]) => void;
  onClick: (event: MouseEvent) => void;
  dialogs: ComponentChildren;
};

const split = (text: string | undefined): string[] => (text ?? "").split(" ").filter(Boolean);

export const useCardPeek = (catalog: Catalog): CardPeek => {
  const [opened, setOpened] = useState<string | null>(null);
  const [shown, setShown] = useState<Pile | null>(null);
  const zoom = (cardNo: string, under: string[] = []): void =>
    under.length > 0 ? setShown({ title: "Kartu ini dan yang terpasang", numbers: [cardNo, ...under] }) : setOpened(cardNo);
  const pile = (title: string, numbers: string[]): void => setShown({ title, numbers });
  const onClick = (event: MouseEvent): void => {
    const hit = (event.target as Element).closest<HTMLElement>("button[data-pile],button[data-no]");
    if (!hit) return;
    if (hit.dataset.pile) pile(hit.dataset.title ?? "", split(hit.dataset.pile));
    else if (hit.dataset.no) zoom(hit.dataset.no, split(hit.dataset.under));
  };
  const card = opened === null ? undefined : catalog.byNumber.get(opened);
  const dialogs = (
    <>
      {shown && (
        <Dialog title={`${shown.title} (${shown.numbers.length})`} onClose={() => setShown(null)}>
          <div class="grid">
            {shown.numbers.map((cardNo) => {
              const found = catalog.byNumber.get(cardNo);
              const picture = found && pictureUrl(found, 320);
              return (
                <button class="tile" onClick={() => setOpened(cardNo)} aria-label={found ? cardName(found) : cardNo}>
                  {picture ? <img src={picture} alt="" loading="lazy" /> : <span>{cardNo}</span>}
                </button>
              );
            })}
          </div>
        </Dialog>
      )}
      {card && <CardSheet key={card.cardNo} card={card} onClose={() => setOpened(null)} />}
    </>
  );
  return { zoom, pile, onClick, dialogs };
};
