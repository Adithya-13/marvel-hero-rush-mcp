import type { ComponentChildren } from "preact";
import type { CardFilter, Mechanic } from "../../../src/catalog/search.js";
import { colors } from "../text.js";

const levels = [1, 2, 3, 4, 5, 6] as const;

const mechanics: readonly { id: Mechanic; label: string }[] = [
  { id: "counter", label: "Counter" },
  { id: "block", label: "Block" },
  { id: "unique", label: "Unique" },
  { id: "extra", label: "Serangan khusus" },
  { id: "attach", label: "Pasang kartu" },
  { id: "draw", label: "Ambil kartu" },
  { id: "retreat", label: "Nyingkirin lawan" },
  { id: "prune", label: "Masukin ke VOID" },
  { id: "none", label: "Tanpa efek" },
];

type Props = { filter: CardFilter; series: string[]; onChange: (patch: CardFilter) => void; children?: ComponentChildren };

export const isFiltered = (filter: CardFilter): boolean => Boolean(filter.query || filter.color || filter.level || filter.series || filter.mechanic);

export const noFilter: CardFilter = { query: undefined, color: undefined, level: undefined, series: undefined, mechanic: undefined };

export const CardFilters = ({ filter, series, onChange, children }: Props) => (
  <div class="filters">
    <div class="opts" role="group" aria-label="Warna">
      <span class="lab">Warna</span>
      {colors.map(({ id, label }) => (
        <button class={`opt ${id}`} aria-pressed={filter.color === id} onClick={() => onChange({ color: filter.color === id ? undefined : id })}>
          {label}
        </button>
      ))}
    </div>
    <div class="opts" role="group" aria-label="Level">
      <span class="lab">Level</span>
      {levels.map((level) => (
        <button class="opt" aria-pressed={filter.level === level} onClick={() => onChange({ level: filter.level === level ? undefined : level })}>
          {level}
        </button>
      ))}
    </div>
    <div class="opts">
      <span class="lab">Set</span>
      <select aria-label="Set" value={filter.series ?? ""} onChange={(event) => onChange({ series: event.currentTarget.value || undefined })}>
        <option value="">Semua set</option>
        {series.map((name) => (
          <option value={name}>{name}</option>
        ))}
      </select>
      <select aria-label="Jenis efek" value={filter.mechanic ?? ""} onChange={(event) => onChange({ mechanic: mechanics.find(({ id }) => id === event.currentTarget.value)?.id })}>
        <option value="">Semua efek</option>
        {mechanics.map(({ id, label }) => (
          <option value={id}>{label}</option>
        ))}
      </select>
    </div>
    {children}
  </div>
);
