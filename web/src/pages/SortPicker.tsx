import { sorts, type SortId } from "../sorting.js";

export const SortPicker = ({ sort, onChange }: { sort: SortId; onChange: (sort: SortId) => void }) => (
  <select aria-label="Urutkan" value={sort} onChange={(event) => onChange(sorts.find(({ id }) => id === event.currentTarget.value)?.id ?? "level")}>
    {sorts.map(({ id, label }) => (
      <option value={id}>{label}</option>
    ))}
  </select>
);
