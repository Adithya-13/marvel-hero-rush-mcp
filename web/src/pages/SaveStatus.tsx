export type Saving = "idle" | "saving" | "saved" | "failed";

const label: Record<Saving, string> = { idle: "", saving: "Menyimpan", saved: "Tersimpan", failed: "Gagal nyimpen" };

export const SaveStatus = ({ saving, onRetry }: { saving: Saving; onRetry: () => void }) => (
  <p class={`soft ${saving === "failed" ? "bad" : ""}`} role="status">
    {label[saving]}
    {saving === "failed" && (
      <button class="link" onClick={onRetry}>
        Coba lagi
      </button>
    )}
  </p>
);
