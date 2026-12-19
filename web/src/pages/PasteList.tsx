import { useMemo, useState } from "preact/hooks";
import { parseCardList } from "../../../src/collection/parse.js";
import type { Catalog, Quantities } from "../data.js";
import { cardName } from "../text.js";
import { Dialog } from "./Dialog.js";

const photoPrompt = `Ini foto kartu Marvel Hero Rush TCG.
Baca nomor kartu di pojok kanan atas tiap kartu. Contoh nomor: BP02-071, SD03-002.
Hitung ada berapa lembar untuk tiap nomor.
Jawab cuma dengan daftar, satu baris per kartu, dengan format: jumlah, spasi, nomor.

Contoh jawaban:
3 BP02-071
1 SD03-002

Kalau ada nomor yang nggak kebaca jelas, jangan ditebak. Tulis di baris terakhir:
TIDAK TERBACA: lalu sebutin posisi kartunya di foto.`;

type Props = {
  catalog: Catalog;
  owned: Quantities;
  startWithPhoto: boolean;
  onApply: (items: { cardNo: string; quantity: number }[]) => void;
  onClose: () => void;
};

export const PasteList = ({ catalog, owned, startWithPhoto, onApply, onClose }: Props) => {
  const [text, setText] = useState("");
  const [copied, setCopied] = useState(false);
  const parsed = useMemo(() => parseCardList(text), [text]);
  const known = parsed.entries.filter(({ cardNo }) => catalog.byNumber.has(cardNo));
  const unknown = parsed.entries.filter(({ cardNo }) => !catalog.byNumber.has(cardNo));
  const copies = known.reduce((sum, { quantity }) => sum + quantity, 0);
  const capped = (quantity: number): number => Math.min(99, quantity);
  const copy = (): void => {
    navigator.clipboard.writeText(photoPrompt).then(
      () => setCopied(true),
      () => setCopied(false),
    );
  };
  return (
    <Dialog title={startWithPhoto ? "Pakai foto" : "Tempel daftar"} onClose={onClose}>
      {startWithPhoto && (
        <div class="stack">
          <ol class="steps">
            <li>Foto kartu lu. Jejerin biar nomor di pojok kanan atas kelihatan, jangan numpuk.</li>
            <li>Buka AI yang lu pakai (ChatGPT, Claude, Gemini), kirim fotonya bareng prompt ini.</li>
            <li>Salin jawabannya, tempel di kotak bawah.</li>
          </ol>
          <pre class="prompt">{photoPrompt}</pre>
          <button class="btn" onClick={copy}>
            {copied ? "Prompt tersalin" : "Salin prompt"}
          </button>
        </div>
      )}
      <label class="stack">
        <span class="soft">Satu kartu per baris. Contoh: 3 BP02-071</span>
        <textarea rows={7} value={text} placeholder={"3 BP02-071\n1 SD03-002"} onInput={(event) => setText(event.currentTarget.value)} />
      </label>
      {(unknown.length > 0 || parsed.unread.length > 0) && (
        <div class="alert stack">
          <strong>Baris ini nggak kebaca dan bakal dilewatin:</strong>
          {[...unknown.map(({ cardNo }) => `${cardNo} (nomor nggak dikenal)`), ...parsed.unread].map((line) => (
            <span>{line}</span>
          ))}
        </div>
      )}
      {known.length > 0 && (
        <div class="stack">
          <strong>
            Kebaca {known.length} kartu, {copies} lembar
          </strong>
          <ul class="found">
            {known.map(({ cardNo, quantity }) => {
              const card = catalog.byNumber.get(cardNo);
              return (
                <li>
                  <b>{quantity}x</b> {card ? cardName(card) : cardNo} <span class="soft">{cardNo}</span>
                </li>
              );
            })}
          </ul>
          <button class="btn main" onClick={() => onApply(known.map(({ cardNo, quantity }) => ({ cardNo, quantity: capped((owned.get(cardNo) ?? 0) + quantity) })))}>
            Tambahin ke koleksi
          </button>
          <button class="btn" onClick={() => onApply(known.map(({ cardNo, quantity }) => ({ cardNo, quantity: capped(quantity) })))}>
            Ganti jumlahnya jadi segini
          </button>
          <p class="soft">"Tambahin" nambah ke jumlah yang udah ada. "Ganti" nimpa jumlah kartu yang ada di daftar ini aja.</p>
        </div>
      )}
    </Dialog>
  );
};
