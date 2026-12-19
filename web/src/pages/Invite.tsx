import { useState } from "preact/hooks";
import { createRoom, type Catalog } from "../data.js";
import type { ReadyDeck } from "../play/decks.js";
import { lastRoom, roomPath } from "../play/invites.js";
import { DeckChooser } from "./DeckChooser.js";
import { PlayTabs } from "./PlayTabs.js";

export const Invite = ({ catalog, signedIn }: { catalog: Catalog; signedIn: boolean }) => {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const last = lastRoom();

  const create = (deck: ReadyDeck): void => {
    setBusy(true);
    setProblem(null);
    createRoom({ deckName: deck.name, deck: deck.text }).then(
      (code) => {
        location.hash = roomPath(code);
      },
      (reason: unknown) => {
        setBusy(false);
        setProblem(reason instanceof Error ? reason.message : "Ruangnya gagal dibikin. Coba lagi.");
      },
    );
  };

  return (
    <section class="stack narrow">
      <PlayTabs current="temen" />
      <h1 class="title">Main lawan temen</h1>
      <p class="soft">Pilih deck, bikin ruang, terus kirim link-nya ke temen lu.</p>
      {last && (
        <a class="btn" href={roomPath(last)}>
          Balik ke ruang terakhir
        </a>
      )}
      {signedIn ? (
        <DeckChooser catalog={catalog} action={busy ? "Bentar" : "Bikin ruang"} busy={busy} onPick={create} />
      ) : (
        <a class="btn main" href="#/akun">
          Masuk dulu
        </a>
      )}
      {problem && (
        <p class="alert" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
};
