import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { Card } from "../../../src/cards/schema.js";
import { matchesFilter } from "../../../src/catalog/search.js";
import { loadCollection, saveQuantities, type Catalog, type Quantities } from "../data.js";
import { sortCards, type SortId } from "../sorting.js";
import { CardTile } from "./CardTile.js";
import { CardTray } from "./CardTray.js";
import { DeckTabs } from "./DeckTabs.js";
import { PasteList } from "./PasteList.js";
import { SaveStatus, type Saving } from "./SaveStatus.js";
import { SortPicker } from "./SortPicker.js";

const pageSize = 60;
const saveDelay = 700;
type Panel = "paste" | "photo" | null;

export const Collection = ({ catalog }: { catalog: Catalog }) => {
  const [owned, setOwned] = useState<Quantities | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState<Saving>("idle");
  const [series, setSeries] = useState("");
  const [onlyOwned, setOnlyOwned] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortId>("level");
  const [picked, setPicked] = useState<Card | null>(null);
  const [shown, setShown] = useState(pageSize);
  const [panel, setPanel] = useState<Panel>(null);
  const pending = useRef(new Map<string, number>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const load = (): void => {
    setFailed(false);
    loadCollection().then(
      (loaded) => {
        setOwned(loaded);
        setOnlyOwned(loaded.size > 0);
        if (loaded.size === 0) setSeries(catalog.series[0] ?? "");
      },
      () => setFailed(true),
    );
  };
  useEffect(load, []);

  const flush = (): void => {
    const items = [...pending.current].map(([cardNo, quantity]) => ({ cardNo, quantity }));
    if (items.length === 0) return;
    pending.current = new Map();
    setSaving("saving");
    saveQuantities(items).then(
      () => setSaving(pending.current.size > 0 ? "saving" : "saved"),
      () => {
        items.forEach(({ cardNo, quantity }) => pending.current.has(cardNo) || pending.current.set(cardNo, quantity));
        setSaving("failed");
      },
    );
  };

  const change = (items: { cardNo: string; quantity: number }[], now: boolean): void => {
    setOwned((before) => {
      const next = new Map(before ?? []);
      items.forEach(({ cardNo, quantity }) => (quantity > 0 ? next.set(cardNo, quantity) : next.delete(cardNo)));
      return next;
    });
    items.forEach(({ cardNo, quantity }) => pending.current.set(cardNo, quantity));
    setSaving("saving");
    clearTimeout(timer.current);
    timer.current = setTimeout(flush, now ? 0 : saveDelay);
  };

  useEffect(() => {
    const warn = (event: BeforeUnloadEvent): void => {
      if (pending.current.size > 0) event.preventDefault();
    };
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, []);

  const listed = useMemo(
    () =>
      owned === null
        ? []
        : sortCards(
            catalog.cards.filter((card) => matchesFilter(card, { query, series: series || undefined }) && (!onlyOwned || (owned.get(card.cardNo) ?? 0) > 0)),
            sort,
          ),
    [catalog, owned === null, query, series, sort, onlyOwned, onlyOwned ? owned : null],
  );

  if (failed) {
    return (
      <div class="stack narrow">
        <p class="alert">Koleksi gagal dimuat. Cek koneksi lu.</p>
        <button class="btn" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }
  if (owned === null) return <p class="empty">Bentar, lagi dimuat.</p>;

  const copies = [...owned.values()].reduce((sum, quantity) => sum + quantity, 0);
  const view = (patch: () => void): void => {
    setShown(pageSize);
    patch();
  };
  return (
    <section class="stack">
      <DeckTabs current="koleksi" />
      <div class="stack tight">
        <div class="row between">
          <p>
            <b class="num">
              {owned.size}/{catalog.cards.length}
            </b>{" "}
            kartu ketemu, <b class="num">{copies}</b> lembar
          </p>
          <SaveStatus saving={saving} onRetry={flush} />
        </div>
        <div class="meter">
          <i style={{ width: `${(owned.size / catalog.cards.length) * 100}%` }} />
        </div>
      </div>
      <div class="row">
        <button class="btn" onClick={() => setPanel("paste")}>
          Tempel daftar
        </button>
        <button class="btn" onClick={() => setPanel("photo")}>
          Pakai foto
        </button>
      </div>
      <input type="search" class="search" placeholder="Cari nama atau nomor" aria-label="Cari di koleksi" value={query} onInput={(event) => view(() => setQuery(event.currentTarget.value))} />
      <div class="opts">
        <button class="opt" aria-pressed={!onlyOwned} onClick={() => view(() => setOnlyOwned(false))}>
          Semua kartu
        </button>
        <button class="opt" aria-pressed={onlyOwned} onClick={() => view(() => setOnlyOwned(true))}>
          Yang gua punya
        </button>
        <SortPicker sort={sort} onChange={(next) => view(() => setSort(next))} />
        <select aria-label="Set" value={series} onChange={(event) => view(() => setSeries(event.currentTarget.value))}>
          <option value="">Semua set</option>
          {catalog.series.map((name) => (
            <option value={name}>{name}</option>
          ))}
        </select>
      </div>
      {listed.length === 0 ? (
        <p class="empty">{onlyOwned && owned.size === 0 ? "Koleksi lu masih kosong. Pilih \"Semua kartu\" terus tap kartu yang lu punya." : "Nggak ada kartu yang cocok."}</p>
      ) : (
        <div class="grid dense">
          {listed.slice(0, shown).map((card) => (
            <CardTile
              key={card.cardNo}
              card={card}
              count={owned.get(card.cardNo) ?? 0}
              dim={!owned.has(card.cardNo)}
              picked={picked?.cardNo === card.cardNo}
              onPick={() => setPicked(picked?.cardNo === card.cardNo ? null : card)}
            />
          ))}
        </div>
      )}
      {listed.length > shown && (
        <button class="btn wide" onClick={() => setShown(shown + pageSize)}>
          Lihat {Math.min(pageSize, listed.length - shown)} kartu lagi
        </button>
      )}
      {picked && (
        <CardTray
          card={picked}
          count={owned.get(picked.cardNo) ?? 0}
          max={99}
          note={`${picked.cardNo}, jumlah yang lu punya`}
          onChange={(quantity) => change([{ cardNo: picked.cardNo, quantity }], false)}
          onRead={() => (location.hash = `#/koleksi/${encodeURIComponent(picked.cardNo)}`)}
          onClose={() => setPicked(null)}
        />
      )}
      {panel && (
        <PasteList
          catalog={catalog}
          owned={owned}
          startWithPhoto={panel === "photo"}
          onClose={() => setPanel(null)}
          onApply={(items) => {
            change(items, true);
            setOnlyOwned(true);
            setSeries("");
            setQuery("");
            setPanel(null);
          }}
        />
      )}
    </section>
  );
};
