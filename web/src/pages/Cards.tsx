import { useMemo, useState } from "preact/hooks";
import type { Card } from "../../../src/cards/schema.js";
import { searchCards, type CardFilter } from "../../../src/catalog/search.js";
import type { Catalog } from "../data.js";
import { cardName, pictureUrl } from "../text.js";
import { CardFilters, isFiltered, noFilter } from "./CardFilters.js";

const pageSize = 60;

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
  const filtered = isFiltered(filter);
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
      <details>
        <summary>{isFiltered({ ...filter, query: undefined }) ? "Filter nyala" : "Filter"}</summary>
        <CardFilters filter={filter} series={catalog.series} onChange={change} />
      </details>
      <p class="soft">
        <b class="num">{found.length}</b> kartu
        {filtered && (
          <button class="link" onClick={() => change(noFilter)}>
            Hapus filter
          </button>
        )}
      </p>
      {found.length === 0 ? (
        <p class="empty">Nggak ada kartu yang cocok. Coba kata lain atau hapus filter.</p>
      ) : (
        <div class="grid dense">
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
