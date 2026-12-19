import { deckStats, type DeckCard } from "../../../src/deck/analyze.js";
import type { Quantities } from "../data.js";
import { cardName, colorLabel } from "../text.js";

const Bars = ({ title, rows }: { title: string; rows: [string, number][] }) => {
  const most = Math.max(1, ...rows.map(([, count]) => count));
  return (
    <div class="stack tight">
      <h3>{title}</h3>
      <dl class="bars">
        {rows.map(([label, count]) => (
          <>
            <dt>{label}</dt>
            <dd>
              <span style={{ width: `${(count / most) * 100}%` }} />
              {count}
            </dd>
          </>
        ))}
      </dl>
    </div>
  );
};

export const DeckStats = ({ cards, owned }: { cards: DeckCard[]; owned: Quantities | null }) => {
  if (cards.length === 0) return <p class="empty">Deck masih kosong, belum ada yang bisa dihitung.</p>;
  const stats = deckStats(cards);
  const sorted = (record: Record<string, number>): [string, number][] => Object.entries(record).sort(([left], [right]) => left.localeCompare(right));
  const missing = owned === null ? [] : cards.filter((card) => card.count > (owned.get(card.cardNo) ?? 0));
  return (
    <div class="stack">
      <div class="panels">
        <Bars title="Level" rows={sorted(stats.levels)} />
        <Bars title="Warna" rows={Object.entries(stats.colors).map(([color, count]) => [colorLabel(color), count])} />
        <Bars title="Jarak serang" rows={sorted(stats.ranges).map(([range, count]) => [range.replace("R", "R-"), count])} />
      </div>
      <p>
        <b class="num">{stats.counterCallers}</b> kartu bisa dipanggil pas COUNTER
      </p>
      <p>
        <b class="num">{stats.strongLowLevel}</b> kartu Lv3 ke bawah dengan Power 3000 ke atas
      </p>
      {owned !== null && (
        <div class="stack tight">
          <h3>Kartu yang belum lu punya</h3>
          {missing.length === 0 ? (
            <p class="ok">Semua kartu deck ini ada di koleksi lu.</p>
          ) : (
            <ul class="found">
              {missing.map((card) => (
                <li>
                  <b>{card.count - (owned.get(card.cardNo) ?? 0)}x</b> {cardName(card)} <span class="soft">{card.cardNo}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
};
