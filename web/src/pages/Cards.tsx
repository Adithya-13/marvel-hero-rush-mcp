import { useMemo, useState } from "preact/hooks";
import type { Card } from "../../../src/cards/schema.js";
import { searchCards, type CardFilter } from "../../../src/catalog/search.js";
import type { Catalog } from "../data.js";
import { cardName, colors, pictureUrl } from "../text.js";

const pageSize = 60;
const levels = [1, 2, 3, 4, 5, 6] as const;

type Props = { catalog: Catalog; filter: CardFilter; onFilter: (filter: CardFilter) => void };

const Tile = ({ card }: { card: Card }) => {
  const picture = pictureUrl(card, 320);
  return (
    <a class="tile" href={`#/kartu/${encodeURIComponent(card.cardNo)}`} aria-label={`${cardName(card)}, ${card.cardNo}`}>
      {picture ? <img src={picture} alt="" loading="lazy" decoding="async" width="320" height="447" /> : <span>{cardName(card)}</span>}
    </a>
  );
};

export const Cards = ({ catalog, filter, onFilter }: Props) => {
  const [shown, setShown] = useState(pageSize);
  const found = useMemo(() => searchCards(catalog.cards, filter), [catalog, filter]);
  const change = (patch: CardFilter): void => {
    setShown(pageSize);
    onFilter({ ...filter, ...patch });
  };
  const filtered = Boolean(filter.query || filter.color || filter.level || filter.series);
  return (
    <section class="stack">
      <h1 class="title">Daftar kartu</h1>
      <input
        type="search"
        class="search"
        placeholder="Cari nama, nomor, trait, atau isi efek"
        aria-label="Cari kartu"
        value={filter.query ?? ""}
        onInput={(event) => change({ query: event.currentTarget.value })}
      />
      <div class="filters">
      <div class="opts" role="group" aria-label="Warna">
        <span class="lab">Warna</span>
        {colors.map(({ id, label }) => (
          <button class={`opt ${id}`} aria-pressed={filter.color === id} onClick={() => change({ color: filter.color === id ? undefined : id })}>
            {label}
          </button>
        ))}
      </div>
      <div class="opts" role="group" aria-label="Level">
        <span class="lab">Level</span>
        {levels.map((level) => (
          <button class="opt" aria-pressed={filter.level === level} onClick={() => change({ level: filter.level === level ? undefined : level })}>
            {level}
          </button>
        ))}
      </div>
      <div class="opts">
        <span class="lab">Set</span>
        <select aria-label="Set" value={filter.series ?? ""} onChange={(event) => change({ series: event.currentTarget.value || undefined })}>
          <option value="">Semua set</option>
          {catalog.series.map((series) => (
            <option value={series}>{series}</option>
          ))}
        </select>
      </div>
      </div>
      <p class="soft">
        <b class="num">{found.length}</b> kartu
        {filtered && (
          <button class="link" onClick={() => change({ query: undefined, color: undefined, level: undefined, series: undefined })}>
            Hapus filter
          </button>
        )}
      </p>
      {found.length === 0 ? (
        <p class="empty">Nggak ada kartu yang cocok. Coba kata lain atau hapus filter.</p>
      ) : (
        <div class="grid">
          {found.slice(0, shown).map((card) => (
            <Tile key={card.cardNo} card={card} />
          ))}
        </div>
      )}
      {found.length > shown && (
        <button class="btn wide" onClick={() => setShown(shown + pageSize)}>
          Lihat {Math.min(pageSize, found.length - shown)} kartu lagi
        </button>
      )}
    </section>
  );
};
