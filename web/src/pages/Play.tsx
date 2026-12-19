import { useEffect, useMemo, useState } from "preact/hooks";
import type { CardList } from "../../../src/deck/schema.js";
import type { GameSummary } from "../../../src/game/schema.js";
import type { Side } from "../../../src/sim/model.js";
import { loadDecks, loadGames, type Catalog } from "../data.js";
import { levels, type Level } from "../play/levels.js";
import { sampleDecks, sortDecks, type ReadyDeck } from "../play/decks.js";
import { ME, isFinished, newId, readGame, storeGame, type LocalGame } from "../play/saved.js";
import { adoptCatalog } from "../play/view.js";
import { PlayTabs } from "./PlayTabs.js";

type First = "lu" | "bot" | "acak";
const firstChoices: readonly { id: First; label: string }[] = [
  { id: "acak", label: "Acak" },
  { id: "lu", label: "Gua" },
  { id: "bot", label: "Bot" },
];
const outcomeLabel: Record<GameSummary["outcome"], string> = { win: "Menang", loss: "Kalah", draw: "Seri" };

const dayOf = (playedAt: string): string =>
  new Date(`${playedAt.replace(" ", "T")}Z`).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

export const DeckSelect = ({ label, value, own, samples, onChange }: { label: string; value: string; own: ReadyDeck[]; samples: ReadyDeck[]; onChange: (key: string) => void }) => (
  <label class="stack tight">
    <span class="lab">{label}</span>
    <select value={value} onChange={(event) => onChange((event.target as HTMLSelectElement).value)}>
      {own.length > 0 && (
        <optgroup label="Deck lu">
          {own.map((deck) => (
            <option value={deck.key}>{deck.name}</option>
          ))}
        </optgroup>
      )}
      <optgroup label="Deck contoh">
        {samples.map((deck) => (
          <option value={deck.key}>{deck.name}</option>
        ))}
      </optgroup>
    </select>
  </label>
);

const History = ({ games }: { games: GameSummary[] }) => {
  const wins = games.filter((game) => game.outcome === "win").length;
  return (
    <section class="stack end">
      <h2>Riwayat game</h2>
      {games.length === 0 ? (
        <p class="soft">Belum ada game yang selesai. Game yang lu mainin sampai habis otomatis masuk sini.</p>
      ) : (
        <>
          <p class="soft">
            <span class="num">{wins}</span> menang dari {games.length} game. Klik satu buat diputar ulang.
          </p>
          <div class="decks">
            {games.map((game) => (
              <a class="deck" href={`#/main/${game.id}`}>
                <strong class={game.outcome === "win" ? "ok" : ""}>
                  {outcomeLabel[game.outcome]} {game.myPoints}-{game.foePoints}
                </strong>
                <span>
                  {game.myDeck} lawan {game.foeDeck}
                </span>
                <span class="soft">
                  {dayOf(game.playedAt)}, {game.turns} giliran, {game.wentFirst ? "lu duluan" : "lawan duluan"}
                </span>
              </a>
            ))}
          </div>
        </>
      )}
    </section>
  );
};

export const Play = ({ catalog, signedIn }: { catalog: Catalog; signedIn: boolean }) => {
  const cards = useMemo(() => adoptCatalog(catalog), [catalog]);
  const [decks, setDecks] = useState<CardList[] | null>(signedIn ? null : []);
  const [games, setGames] = useState<GameSummary[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [mine, setMine] = useState("");
  const [foe, setFoe] = useState("contoh:doom");
  const [first, setFirst] = useState<First>("acak");
  const [level, setLevel] = useState<Level>("normal");
  const [paused, setPaused] = useState<LocalGame | null>(() => {
    const found = readGame();
    return found && !isFinished(found, cards) ? found : null;
  });

  const load = (): void => {
    if (!signedIn) return;
    setFailed(false);
    loadDecks().then(setDecks, () => setFailed(true));
    loadGames().then(setGames, () => setGames(null));
  };
  useEffect(load, [signedIn]);

  const sorted = useMemo(() => sortDecks(decks ?? [], catalog, cards), [decks, catalog, cards]);
  const choices = [...sorted.ready, ...sampleDecks];
  const myDeck = choices.find((deck) => deck.key === mine) ?? choices[0];
  const foeDeck = choices.find((deck) => deck.key === foe) ?? sampleDecks[0];

  const start = (): void => {
    if (!myDeck || !foeDeck) return;
    const goesFirst: Side = first === "lu" ? ME : first === "bot" ? 1 : Math.random() < 0.5 ? ME : 1;
    storeGame({
      id: newId(),
      myDeck: myDeck.name,
      foeDeck: foeDeck.name,
      level,
      record: { setup: { seed: Math.floor(Math.random() * 2 ** 31), decks: [myDeck.text, foeDeck.text], names: ["Lu", "Bot"], first: goesFirst, freeHand: ME }, choices: [] },
    });
    location.hash = "#/main/game";
  };

  if (failed) {
    return (
      <div class="stack narrow">
        <p class="alert">Deck lu gagal dimuat. Cek koneksi lu.</p>
        <button class="btn" onClick={load}>
          Coba lagi
        </button>
      </div>
    );
  }
  if (decks === null) return <p class="empty">Bentar, lagi dimuat.</p>;

  return (
    <section class="stack">
      <PlayTabs current="main" />
      <h1 class="title">Main lawan bot</h1>
      {paused && (
        <div class="alert stack tight">
          <p>
            Ada game yang belum selesai: <b>{paused.myDeck}</b> lawan <b>{paused.foeDeck}</b>.
          </p>
          <div class="row">
            <a class="btn main" href="#/main/game">
              Lanjutin
            </a>
            <button
              class="btn"
              onClick={() => {
                storeGame(null);
                setPaused(null);
              }}
            >
              Buang
            </button>
          </div>
        </div>
      )}
      <div class="filters">
        <DeckSelect label="Deck lu" value={myDeck?.key ?? ""} own={sorted.ready} samples={sampleDecks} onChange={setMine} />
        <DeckSelect label="Deck bot" value={foeDeck?.key ?? ""} own={sorted.ready} samples={sampleDecks} onChange={setFoe} />
        <div class="opts">
          <span class="lab">Duluan</span>
          {firstChoices.map(({ id, label }) => (
            <button class="opt" aria-pressed={first === id} onClick={() => setFirst(id)}>
              {label}
            </button>
          ))}
        </div>
        <div class="opts" role="group" aria-label="Seberapa jago bot-nya">
          <span class="lab">Bot</span>
          {levels.map(({ id, label }) => (
            <button class="opt" aria-pressed={level === id} onClick={() => setLevel(id)}>
              {label}
            </button>
          ))}
        </div>
        <p class="soft">{levels.find(({ id }) => id === level)?.hint}</p>
      </div>
      <div class="row">
        <button class="btn main" onClick={start}>
          Mulai main
        </button>
      </div>
      <p class="soft">
        Bot-nya jalan di HP atau laptop lu sendiri, jadi bisa dimainin kapan aja. Dia cuma lihat tangannya sendiri, sama kayak lawan beneran.
      </p>
      {!signedIn && (
        <p class="soft">
          Belum masuk, jadi cuma bisa pakai deck contoh dan game-nya nggak kesimpen. <a href="#/akun">Masuk</a> buat pakai deck lu sendiri.
        </p>
      )}
      {sorted.blocked.length > 0 && (
        <details class="blocked">
          <summary>{sorted.blocked.length} deck lu belum bisa dipakai main</summary>
          <div class="stack">
            <p class="soft">Bot baru ngerti efek sebagian kartu. Deck harus sah dan semua kartunya udah dingertiin bot.</p>
            {sorted.blocked.map((deck) => (
              <div class="stack tight">
                <a href={`#/deck/${encodeURIComponent(deck.name)}`}>
                  <b>{deck.name}</b>
                </a>
                {deck.problems.map((problem) => (
                  <p class="soft">{problem}</p>
                ))}
                {deck.unknown.length > 0 && (
                  <p class="soft">
                    {deck.unknown.length} kartu belum dingertiin bot: {deck.unknown.join(", ")}
                  </p>
                )}
              </div>
            ))}
          </div>
        </details>
      )}
      {signedIn && games !== null && <History games={games} />}
    </section>
  );
};
