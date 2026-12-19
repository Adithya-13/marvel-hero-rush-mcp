import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Card } from "../../../src/cards/schema.js";
import { matchesFilter, type CardFilter } from "../../../src/catalog/search.js";
import { deckRules } from "../../../src/deck/analyze.js";
import type { CardList } from "../../../src/deck/schema.js";
import { deckAsText, encodeDeck } from "../../../src/deck/share.js";
import { saveDeck, type Catalog, type Quantities } from "../data.js";
import { cardsIn, countsOf, entriesOf, missingOf, pileOf, sizeOf, type Counts } from "../deck.js";
import { CardCount } from "./CardCount.js";
import { CardFilters } from "./CardFilters.js";
import { CardSheet } from "./CardSheet.js";
import { DeckForm } from "./DeckForm.js";
import { DeckHand } from "./DeckHand.js";
import { DeckStats } from "./DeckStats.js";
import { DeckSummary } from "./DeckSummary.js";
import { Dialog } from "./Dialog.js";
import { SaveStatus, type Saving } from "./SaveStatus.js";

const pageSize = 60;
const saveDelay = 700;
const views = [
  { id: "cards", label: "Isi deck" },
  { id: "add", label: "Tambah kartu" },
  { id: "stats", label: "Analisa" },
  { id: "hand", label: "Latihan tangan" },
] as const;
type View = (typeof views)[number]["id"];

type Props = {
  catalog: Catalog;
  deck: CardList;
  owned: Quantities | null;
  onSaved: (previousName: string, deck: CardList) => void;
  onDelete: (name: string) => Promise<void>;
};

export const DeckEditor = ({ catalog, deck, owned, onSaved, onDelete }: Props) => {
  const [counts, setCounts] = useState<Counts>(() => countsOf(deck));
  const [view, setView] = useState<View>(deck.entries.length === 0 ? "add" : "cards");
  const [saving, setSaving] = useState<Saving>("idle");
  const [filter, setFilter] = useState<CardFilter>({});
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [shown, setShown] = useState(pageSize);
  const [reading, setReading] = useState<Card | null>(null);
  const [panel, setPanel] = useState<"rename" | "delete" | null>(null);
  const [copied, setCopied] = useState("");
  const latest = useRef(counts);
  const dirty = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const flush = (): void => {
    const snapshot = latest.current;
    const saved = { name: deck.name, entries: entriesOf(snapshot) };
    setSaving("saving");
    saveDeck(deck.name, saved).then(
      () => {
        dirty.current = latest.current !== snapshot;
        onSaved(deck.name, saved);
        setSaving(dirty.current ? "saving" : "saved");
      },
      () => setSaving("failed"),
    );
  };

  const change = (cardNo: string, count: number): void => {
    const next = new Map(latest.current);
    if (count > 0) next.set(cardNo, count);
    else next.delete(cardNo);
    latest.current = next;
    dirty.current = true;
    setCounts(next);
    setSaving("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, saveDelay);
  };

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent): void => {
      if (dirty.current) event.preventDefault();
    };
    addEventListener("beforeunload", warn);
    return () => {
      removeEventListener("beforeunload", warn);
      clearTimeout(timer.current);
      if (dirty.current) flush();
    };
  }, []);

  const cards = useMemo(() => cardsIn(counts, catalog), [counts, catalog]);
  const pile = useMemo(() => pileOf(cards), [cards]);
  const short = owned === null ? 0 : sizeOf(missingOf(cards, owned));
  const found = useMemo(
    () => (view === "add" ? catalog.cards.filter((card) => matchesFilter(card, filter) && (!onlyOwned || (owned?.get(card.cardNo) ?? 0) > 0)) : []),
    [catalog, view, filter, onlyOwned, owned],
  );
  const noteFor = (card: Card): { text: string; warn: boolean } | undefined => {
    if (owned === null) return undefined;
    const have = owned.get(card.cardNo) ?? 0;
    return { text: `punya ${have}`, warn: (counts.get(card.cardNo) ?? 0) > have };
  };
  const tile = (card: Card) => (
    <CardCount
      key={card.cardNo}
      card={card}
      quantity={counts.get(card.cardNo) ?? 0}
      max={deckRules.maxPerName}
      open={() => setReading(card)}
      note={noteFor(card)}
      onChange={(count) => change(card.cardNo, count)}
    />
  );
  const copy = (text: string, done: string): void => {
    navigator.clipboard.writeText(text).then(
      () => setCopied(done),
      () => setCopied("Gagal nyalin"),
    );
  };
  const current = { name: deck.name, entries: entriesOf(counts) };
  const rename = async (name: string): Promise<"saved" | "taken"> => {
    clearTimeout(timer.current);
    const renamed = { name, entries: entriesOf(latest.current) };
    const result = await saveDeck(deck.name, renamed);
    if (result === "saved") {
      dirty.current = false;
      onSaved(deck.name, renamed);
    }
    return result;
  };

  return (
    <section class="stack">
      <a class="back" href="#/deck">
        Semua deck
      </a>
      <h1 class="title">{deck.name}</h1>
      <div class="row between">
        <DeckSummary cards={cards} />
        <SaveStatus saving={saving} onRetry={flush} />
      </div>
      <div class="opts" role="group" aria-label="Bagian deck">
        {views.map(({ id, label }) => (
          <button class="opt" aria-pressed={view === id} onClick={() => setView(id)}>
            {label}
          </button>
        ))}
      </div>
      {view === "cards" &&
        (cards.length === 0 ? (
          <div class="stack narrow">
            <p class="soft">Deck ini masih kosong.</p>
            <button class="btn main" onClick={() => setView("add")}>
              Tambah kartu
            </button>
          </div>
        ) : (
          <>
            {short > 0 && (
              <p class="soft">
                Kurang {short} lembar dari koleksi lu.
                <button class="link" onClick={() => setView("stats")}>
                  Lihat daftarnya
                </button>
              </p>
            )}
            <div class="grid">{cards.map(tile)}</div>
          </>
        ))}
      {view === "add" && (
        <>
          <input
            type="search"
            class="search"
            placeholder="Cari nama, nomor, trait, atau isi efek"
            aria-label="Cari kartu"
            value={filter.query ?? ""}
            onInput={(event) => {
              setShown(pageSize);
              setFilter({ ...filter, query: event.currentTarget.value });
            }}
          />
          <CardFilters
            filter={filter}
            series={catalog.series}
            onChange={(patch) => {
              setShown(pageSize);
              setFilter({ ...filter, ...patch });
            }}
          >
            {owned !== null && (
              <div class="opts">
                <span class="lab">Tampil</span>
                <button class="opt" aria-pressed={!onlyOwned} onClick={() => setOnlyOwned(false)}>
                  Semua kartu
                </button>
                <button class="opt" aria-pressed={onlyOwned} onClick={() => setOnlyOwned(true)}>
                  Yang gua punya
                </button>
              </div>
            )}
          </CardFilters>
          {found.length === 0 ? <p class="empty">Nggak ada kartu yang cocok.</p> : <div class="grid">{found.slice(0, shown).map(tile)}</div>}
          {found.length > shown && (
            <button class="btn wide" onClick={() => setShown(shown + pageSize)}>
              Lihat {Math.min(pageSize, found.length - shown)} kartu lagi
            </button>
          )}
        </>
      )}
      {view === "stats" && <DeckStats cards={cards} owned={owned} />}
      {view === "hand" && <DeckHand pile={pile} />}
      <div class="row end">
        <button class="btn" onClick={() => copy(`${location.origin}/#/deck-bagi/${encodeDeck(current)}`, "Link tersalin")}>
          Salin link bagi
        </button>
        <button class="btn" onClick={() => copy(deckAsText(current), "Daftar tersalin")}>
          Salin daftar kartu
        </button>
        <button class="btn" onClick={() => setPanel("rename")}>
          Ganti nama
        </button>
        <button class="btn" onClick={() => setPanel("delete")}>
          Hapus deck
        </button>
        <span class="soft" role="status">
          {copied}
        </span>
      </div>
      {reading && <CardSheet card={reading} onClose={() => setReading(null)} />}
      {panel === "rename" && (
        <DeckForm catalog={catalog} title="Ganti nama" action="Simpan nama" startName={deck.name} withList={false} onSubmit={(name) => rename(name)} onClose={() => setPanel(null)} />
      )}
      {panel === "delete" && (
        <Dialog title="Hapus deck" onClose={() => setPanel(null)}>
          <p>
            Hapus "{deck.name}"? Deck yang udah dihapus nggak bisa dibalikin.
          </p>
          <button
            class="btn main"
            onClick={() => {
              clearTimeout(timer.current);
              dirty.current = false;
              onDelete(deck.name).catch(() => setCopied("Gagal hapus, coba lagi"));
            }}
          >
            Hapus deck
          </button>
        </Dialog>
      )}
    </section>
  );
};
