import { useState } from "preact/hooks";
import type { CardList } from "../../../src/deck/schema.js";
import type { LoggedMatch, Result } from "../../../src/match/schema.js";
import { otherNames, suggestNames } from "../../../src/match/stats.js";
import { saveMatch } from "../data.js";
import { Dialog } from "./Dialog.js";

type Props = { decks: CardList[]; matches: LoggedMatch[]; onSaved: () => void; onClose: () => void };

export const resultLabel: Record<Result, string> = { win: "Menang", loss: "Kalah", draw: "Seri" };
const resultChoices: readonly Result[] = ["win", "loss", "draw"];
const turnChoices: readonly { wentFirst: boolean; label: string }[] = [
  { wentFirst: true, label: "Gua" },
  { wentFirst: false, label: "Lawan" },
];
const suggested = 5;
const handwritten = "";

const today = (): string => new Date().toLocaleDateString("sv-SE");

export const MatchForm = ({ decks, matches, onSaved, onClose }: Props) => {
  const saved = decks.map(({ name }) => name);
  const earlier = otherNames(matches.map(({ deckName }) => deckName), saved);
  const [picked, setPicked] = useState(matches[0]?.deckName ?? saved[0] ?? handwritten);
  const [written, setWritten] = useState("");
  const [foe, setFoe] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [wentFirst, setWentFirst] = useState<boolean | null>(null);
  const [notes, setNotes] = useState("");
  const [problem, setProblem] = useState("");
  const [busy, setBusy] = useState(false);
  const known = [...saved, ...earlier];
  const mine = known.find((name) => name.trim().toLowerCase() === picked.trim().toLowerCase()) ?? handwritten;
  const foes = suggestNames(matches.map(({ opponentDeck }) => opponentDeck), foe, suggested);

  const submit = (event: Event): void => {
    event.preventDefault();
    const deckName = (mine || written).trim();
    if (deckName === "") return setProblem("Isi deck lu dulu.");
    if (foe.trim() === "") return setProblem("Isi deck lawan dulu.");
    if (result === null) return setProblem("Pilih hasilnya dulu.");
    if (wentFirst === null) return setProblem("Pilih siapa yang duluan.");
    setBusy(true);
    saveMatch({ playedOn: today(), deckName, opponentDeck: foe.trim(), wentFirst, result, notes: notes.trim() }).then(onSaved, () => {
      setBusy(false);
      setProblem("Gagal nyimpen. Cek koneksi lu, terus coba lagi.");
    });
  };

  return (
    <Dialog title="Catat match" onClose={onClose}>
      <form class="stack" onSubmit={submit}>
        {known.length > 0 && (
          <label class="stack tight">
            <span>Deck lu</span>
            <select value={mine} onChange={(event) => setPicked(event.currentTarget.value)}>
              {saved.map((name) => (
                <option value={name}>{name}</option>
              ))}
              {earlier.map((name) => (
                <option value={name}>{name}</option>
              ))}
              <option value={handwritten}>Tulis nama lain</option>
            </select>
          </label>
        )}
        {mine === handwritten && (
          <label class="stack tight">
            <span>{known.length > 0 ? "Nama deck" : "Deck lu"}</span>
            <input class="search" value={written} maxLength={100} placeholder="Contoh: Biru Ungu Kontrol" onInput={(event) => setWritten(event.currentTarget.value)} />
          </label>
        )}
        <label class="stack tight">
          <span>Deck lawan</span>
          <input class="search" value={foe} maxLength={100} placeholder="Contoh: Doom" onInput={(event) => setFoe(event.currentTarget.value)} />
        </label>
        {foes.length > 0 && (
          <div class="opts" role="group" aria-label="Lawan yang pernah dicatat">
            {foes.map((name) => (
              <button type="button" class="opt" onClick={() => setFoe(name)}>
                {name}
              </button>
            ))}
          </div>
        )}
        <div class="opts" role="group" aria-label="Hasil">
          <span class="lab">Hasil</span>
          {resultChoices.map((id) => (
            <button type="button" class="opt" aria-pressed={result === id} onClick={() => setResult(id)}>
              {resultLabel[id]}
            </button>
          ))}
        </div>
        <div class="opts" role="group" aria-label="Siapa yang duluan">
          <span class="lab">Duluan</span>
          {turnChoices.map((choice) => (
            <button type="button" class="opt" aria-pressed={wentFirst === choice.wentFirst} onClick={() => setWentFirst(choice.wentFirst)}>
              {choice.label}
            </button>
          ))}
        </div>
        <label class="stack tight">
          <span>Catatan, boleh dikosongin</span>
          <input class="search" value={notes} maxLength={500} onInput={(event) => setNotes(event.currentTarget.value)} />
        </label>
        {problem && (
          <p class="alert" role="alert">
            {problem}
          </p>
        )}
        <button class="btn main" disabled={busy}>
          Simpan
        </button>
      </form>
    </Dialog>
  );
};
