import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Card } from "../../../src/cards/schema.js";
import { matchesFilter, type CardFilter } from "../../../src/catalog/search.js";
import { deckRules } from "../../../src/deck/analyze.js";
import type { CardList } from "../../../src/deck/schema.js";
import { deckAsText, encodeDeck } from "../../../src/deck/share.js";
import { saveDeck, type Catalog, type Quantities } from "../data.js";
import { averageLevel, cardsIn, countsOf, entriesOf, missingOf, pileOf, problemsOf, sizeOf, type Counts } from "../deck.js";
import { sortCards, type SortId } from "../sorting.js";
import { CardFilters, isFiltered } from "./CardFilters.js";
import { CardSheet } from "./CardSheet.js";
import { CardTile } from "./CardTile.js";
import { CardTray } from "./CardTray.js";
import { DeckForm } from "./DeckForm.js";
import { DeckHand } from "./DeckHand.js";
import { DeckStats } from "./DeckStats.js";
import { Dialog } from "./Dialog.js";
import { SaveStatus, type Saving } from "./SaveStatus.js";
import { SortPicker } from "./SortPicker.js";

const pageSize = 60;
const saveDelay = 700;
const views = [
  { id: "build", label: "Susun" },
  { id: "stats", label: "Analisa" },
  { id: "hand", label: "Latihan" },
] as const;
type View = (typeof views)[number]["id"];

type Props = {
  catalog: Catalog;
  deck: CardList;
  owned: Quantities | null;
  onChanged: (previousName: string, deck: CardList) => void;
  onDelete: (name: string) => Promise<void>;
};

export const DeckEditor = ({ catalog, deck, owned, onChanged, onDelete }: Props) => {
  const [counts, setCounts] = useState<Counts>(() => countsOf(deck));
  const [view, setView] = useState<View>("build");
  const [saving, setSaving] = useState<Saving>("idle");
  const [filter, setFilter] = useState<CardFilter>({});
  const [everyCard, setEveryCard] = useState(false);
  const [sort, setSort] = useState<SortId>("level");
  const [shown, setShown] = useState(pageSize);
  const [picked, setPicked] = useState<Card | null>(null);
  const [reading, setReading] = useState<Card | null>(null);
  const [panel, setPanel] = useState<"menu" | "rename" | "delete" | null>(null);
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
    onChanged(deck.name, { name: deck.name, entries: entriesOf(next) });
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
  const onlyOwned = owned !== null && owned.size > 0 && !everyCard;
  const found = useMemo(
    () => sortCards(catalog.cards.filter((card) => matchesFilter(card, filter) && (!onlyOwned || (owned?.get(card.cardNo) ?? 0) > 0)), sort),
    [catalog, filter, onlyOwned, owned, sort],
  );
  const narrow = (patch: () => void): void => {
    setShown(pageSize);
    patch();
  };
  const tile = (card: Card, dim: boolean) => {
    const count = counts.get(card.cardNo) ?? 0;
    return (
      <CardTile
        key={card.cardNo}
        card={card}
        count={count}
        dim={dim}
        short={owned !== null && count > (owned.get(card.cardNo) ?? 0)}
        picked={picked?.cardNo === card.cardNo}
        onPick={() => setPicked(picked?.cardNo === card.cardNo ? null : card)}
      />
    );
  };
  const problems = problemsOf(cards);
  const size = sizeOf(cards);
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
      onChanged(deck.name, renamed);
    }
    return result;
  };

  return (
    <div class="stack">
      <div class="row between deckhead">
        <h1 class="title">{deck.name}</h1>
        <button class="btn" onClick={() => setPanel("menu")}>
          Menu
        </button>
      </div>
      <div class="halves" role="group" aria-label="Bagian deck">
        {views.map(({ id, label }) => (
          <button
            class="opt"
            aria-pressed={view === id}
            onClick={() => {
              setPicked(null);
              setView(id);
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {view === "build" && (
        <div class="builder">
          <section class="stack decktop" aria-label="Isi deck">
            <div class="row between">
              <p>
                <b class="num">
                  {size}/{deckRules.size}
                </b>{" "}
                kartu, rata-rata <b class="num">Lv{averageLevel(cards).toFixed(1)}</b>
              </p>
              <SaveStatus saving={saving} onRetry={flush} />
            </div>
            <p class={`status ${problems.length === 0 ? "ok" : "bad"}`}>
              {problems.length === 0 ? "Deck sah" : problems.join(". ")}
              {short > 0 && (
                <button class="link" onClick={() => setView("stats")}>
                  Kurang {short} lembar dari koleksi
                </button>
              )}
            </p>
            <div class="grid dense">
              {cards.map((card) => tile(card, false))}
              {size < deckRules.size && <p class="tile gap">+{deckRules.size - size}</p>}
            </div>
          </section>
          <section class="stack" aria-label="Tambah kartu">
            <div class="row between">
              <h2>{onlyOwned ? "Koleksi lu" : "Semua kartu"}</h2>
              <SortPicker sort={sort} onChange={(next) => narrow(() => setSort(next))} />
            </div>
            <input
              type="search"
              class="search"
              placeholder="Cari nama, nomor, atau isi efek"
              aria-label="Cari kartu"
              value={filter.query ?? ""}
              onInput={(event) => narrow(() => setFilter({ ...filter, query: event.currentTarget.value }))}
            />
            <details>
              <summary>{isFiltered({ ...filter, query: undefined }) ? "Filter nyala" : "Filter"}</summary>
              <CardFilters filter={filter} series={catalog.series} onChange={(patch) => narrow(() => setFilter({ ...filter, ...patch }))}>
                {owned !== null && owned.size > 0 && (
                  <div class="opts">
                    <span class="lab">Tampil</span>
                    <button class="opt" aria-pressed={onlyOwned} onClick={() => narrow(() => setEveryCard(false))}>
                      Yang gua punya
                    </button>
                    <button class="opt" aria-pressed={!onlyOwned} onClick={() => narrow(() => setEveryCard(true))}>
                      Semua kartu
                    </button>
                  </div>
                )}
              </CardFilters>
            </details>
            {found.length === 0 ? <p class="empty">Nggak ada kartu yang cocok.</p> : <div class="grid dense">{found.slice(0, shown).map((card) => tile(card, owned !== null && !owned.has(card.cardNo)))}</div>}
            {found.length > shown && (
              <button class="btn wide" onClick={() => setShown(shown + pageSize)}>
                Lihat {Math.min(pageSize, found.length - shown)} kartu lagi
              </button>
            )}
          </section>
        </div>
      )}
      {view === "stats" && <DeckStats cards={cards} owned={owned} />}
      {view === "hand" && <DeckHand pile={pile} />}
      {picked && view === "build" && (
        <CardTray
          card={picked}
          count={counts.get(picked.cardNo) ?? 0}
          max={deckRules.maxPerName}
          note={`Deck ${size}/${deckRules.size}${owned === null ? "" : `, lu punya ${owned.get(picked.cardNo) ?? 0}`}`}
          onChange={(count) => change(picked.cardNo, count)}
          onRead={() => setReading(picked)}
          onClose={() => setPicked(null)}
        />
      )}
      {panel === "menu" && (
        <Dialog title={deck.name} onClose={() => setPanel((shownPanel) => (shownPanel === "menu" ? null : shownPanel))}>
          <div class="menu">
            <button class="btn" onClick={() => copy(`${location.origin}/#/deck-bagi/${encodeDeck(current)}`, "Link tersalin")}>
              Salin link bagi
            </button>
            <button class="btn" onClick={() => copy(deckAsText(current), "Daftar tersalin")}>
              Salin daftar kartu
            </button>
            <button class="btn" onClick={() => setPanel("rename")}>
              Ganti nama
            </button>
            <button class="btn" onClick={() => (setCopied(""), setPanel("delete"))}>
              Hapus deck
            </button>
          </div>
          <p class="soft" role="status">
            {copied}
          </p>
        </Dialog>
      )}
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
          <p class="bad" role="status">
            {copied}
          </p>
        </Dialog>
      )}
    </div>
  );
};
