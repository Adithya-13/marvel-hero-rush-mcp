import { useMemo, useState } from "preact/hooks";
import { entriesFromText } from "../../../src/deck/share.js";
import type { CardList } from "../../../src/deck/schema.js";
import type { Catalog } from "../data.js";
import { Dialog } from "./Dialog.js";

type Props = {
  catalog: Catalog;
  title: string;
  action: string;
  startName: string;
  withList: boolean;
  onSubmit: (name: string, entries: CardList["entries"]) => Promise<"saved" | "taken">;
  onClose: () => void;
};

export const DeckForm = ({ catalog, title, action, startName, withList, onSubmit, onClose }: Props) => {
  const [name, setName] = useState(startName);
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = useMemo(() => entriesFromText(text), [text]);
  const known = parsed.entries.filter(({ cardNo }) => catalog.byNumber.has(cardNo));
  const skipped = [...parsed.entries.filter(({ cardNo }) => !catalog.byNumber.has(cardNo)).map(({ cardNo }) => `${cardNo} (nomor nggak dikenal)`), ...parsed.unread];
  const submit = (event: Event): void => {
    event.preventDefault();
    if (name.trim() === "") return setProblem("Kasih nama dulu.");
    setBusy(true);
    onSubmit(name.trim(), known).then(
      (result) => {
        setBusy(false);
        if (result === "taken") setProblem("Nama itu udah dipakai deck lain. Pakai nama lain.");
      },
      () => {
        setBusy(false);
        setProblem("Gagal nyimpen. Cek koneksi lu, terus coba lagi.");
      },
    );
  };
  return (
    <Dialog title={title} onClose={onClose}>
      <form class="stack" onSubmit={submit}>
        <label class="stack tight">
          <span>Nama deck</span>
          <input class="search" value={name} maxLength={100} placeholder="Contoh: Biru Ungu Kontrol" onInput={(event) => setName(event.currentTarget.value)} />
        </label>
        {withList && (
          <label class="stack tight">
            <span>Daftar kartu, boleh dikosongin</span>
            <span class="soft">Satu kartu per baris. Contoh: 3 BP02-071</span>
            <textarea rows={6} value={text} placeholder={"3 BP02-071\n3 SD03-002"} onInput={(event) => setText(event.currentTarget.value)} />
          </label>
        )}
        {skipped.length > 0 && (
          <div class="alert stack tight">
            <strong>Baris ini nggak kebaca dan bakal dilewatin:</strong>
            {skipped.map((line) => (
              <span>{line}</span>
            ))}
          </div>
        )}
        {known.length > 0 && (
          <p>
            Kebaca <b class="num">{known.reduce((sum, { count }) => sum + count, 0)}</b> lembar dari {known.length} kartu
          </p>
        )}
        {problem && (
          <p class="alert" role="alert">
            {problem}
          </p>
        )}
        <button class="btn main" disabled={busy}>
          {action}
        </button>
      </form>
    </Dialog>
  );
};
