import { useEffect, useMemo, useState } from "preact/hooks";
import type { CardList } from "../../../src/deck/schema.js";
import { loadDecks, type Catalog } from "../data.js";
import { sortDecks, type BlockedDeck, type ReadyDeck } from "./decks.js";
import { adoptCatalog } from "./view.js";

export type DeckShelf = { state: "loading" | "failed" | "ready"; ready: ReadyDeck[]; blocked: BlockedDeck[]; reload: () => void };

export const useReadyDecks = (catalog: Catalog, signedIn: boolean): DeckShelf => {
  const cards = useMemo(() => adoptCatalog(catalog), [catalog]);
  const [decks, setDecks] = useState<CardList[] | null>(signedIn ? null : []);
  const [failed, setFailed] = useState(false);
  const reload = (): void => {
    if (!signedIn) return;
    setFailed(false);
    loadDecks().then(setDecks, () => setFailed(true));
  };
  useEffect(reload, [signedIn]);
  const sorted = useMemo(() => sortDecks(decks ?? [], catalog, cards), [decks, catalog, cards]);
  return { state: failed ? "failed" : decks === null ? "loading" : "ready", ...sorted, reload };
};
