import { useState } from "preact/hooks";
import { likelyRange, percent, tallyOf, type DuelResult } from "../../../src/sim/duel.js";
import type { Catalog } from "../data.js";
import { sampleDecks } from "../play/decks.js";
import { simulatedGamePath, startSimulation, stopSimulation, useSimulation, type Simulation as Run } from "../play/simulation.js";
import { useReadyDecks } from "../play/useReadyDecks.js";
import { DeckSelect } from "./Play.js";
import { PlayTabs } from "./PlayTabs.js";

const gameCounts = [20, 50, 100] as const;
const solidRun = 20;

type Numbered = { result: DuelResult; index: number };

const outcomeOf = ({ winner, points }: DuelResult): string => `${winner === 0 ? "Menang" : winner === 1 ? "Kalah" : "Seri"} ${points[0]}-${points[1]}`;

const Score = ({ name, games }: { name: string; games: Numbered[] }) => {
  const tally = tallyOf(games.map(({ result }) => result));
  const rate = percent(tally.wins, tally.played);
  const [low, high] = likelyRange(tally.wins, tally.played);
  return (
    <li class={tally.played < solidRun ? "duel few" : "duel"}>
      <div class="row between">
        <h3>Lawan {name}</h3>
        <b>{tally.played === 0 ? "-" : `${rate}%`}</b>
      </div>
      <div class="meter" role="img" aria-label={`Menang ${rate} persen`}>
        <i style={{ width: `${rate}%` }} />
      </div>
      {tally.played === 0 ? (
        <p class="soft">Belum ada game yang selesai.</p>
      ) : (
        <>
          <p>
            {tally.wins} menang, {tally.losses} kalah{tally.draws > 0 && `, ${tally.draws} seri`}. Angka aslinya kira-kira {low}-{high}%.
          </p>
          {tally.firstPlayed > 0 && tally.secondPlayed > 0 && (
            <p class="soft">
              Menang {percent(tally.firstWins, tally.firstPlayed)}% kalau jalan duluan, {percent(tally.secondWins, tally.secondPlayed)}% kalau jalan kedua
            </p>
          )}
          <details>
            <summary>Tonton game-nya ({tally.played})</summary>
            <div class="opts">
              {games.map(({ result, index }) => (
                <a class="opt" href={simulatedGamePath(index)}>
                  {outcomeOf(result)}
                </a>
              ))}
            </div>
          </details>
        </>
      )}
    </li>
  );
};

const Results = ({ run }: { run: Run }) => {
  const numbered = run.results.map((result, index): Numbered => ({ result, index }));
  const all = tallyOf(run.results);
  return (
    <section class="stack end" aria-label="Hasil simulasi">
      <h2>{run.mine.name}</h2>
      {run.state === "failed" && <p class="alert">Simulasinya berhenti karena ada game yang error. Hasil di bawah cuma dari game yang udah selesai.</p>}
      <p class="soft" role="status">
        {run.state === "running" ? `Lagi jalan, ${all.played} dari ${run.total} game` : run.state === "done" ? `Selesai, ${all.played} game` : `Berhenti di ${all.played} dari ${run.total} game`}
        {run.foes.length > 1 && all.played > 0 && `. Rata-rata menang ${percent(all.wins, all.played)}%`}
      </p>
      <ul class="duels">
        {run.foes.map((foe) => (
          <Score key={foe.key} name={foe.name} games={numbered.filter(({ result }) => result.foe === foe.key)} />
        ))}
      </ul>
      <p class="soft">Angka abu-abu artinya game-nya belum sampai {solidRun}, jadi belum bisa dipegang. Makin banyak game, makin sempit kisaran angka aslinya.</p>
    </section>
  );
};

export const Simulation = ({ catalog, signedIn }: { catalog: Catalog; signedIn: boolean }) => {
  const shelf = useReadyDecks(catalog, signedIn);
  const run = useSimulation();
  const [mine, setMine] = useState(run?.mine.key ?? "");
  const [foes, setFoes] = useState<string[]>(run?.foes.map(({ key }) => key) ?? ["contoh:doom"]);
  const [games, setGames] = useState<number>(gameCounts[0]);

  if (shelf.state === "loading") return <p class="empty">Bentar, lagi dimuat.</p>;
  if (shelf.state === "failed") {
    return (
      <div class="stack narrow">
        <p class="alert">Deck lu gagal dimuat. Cek koneksi lu.</p>
        <button class="btn" onClick={shelf.reload}>
          Coba lagi
        </button>
      </div>
    );
  }
  const choices = [...shelf.ready, ...sampleDecks];
  const myDeck = choices.find(({ key }) => key === mine) ?? choices[0];
  const rivals = choices.filter(({ key }) => foes.includes(key));
  const running = run?.state === "running";
  const toggle = (key: string): void => setFoes(foes.includes(key) ? foes.filter((each) => each !== key) : [...foes, key]);

  return (
    <section class="stack">
      <PlayTabs current="simulasi" />
      <h1 class="title">Simulasi</h1>
      <p>Deck lu diadu bot lawan bot berkali-kali, terus dihitung menangnya berapa persen.</p>
      <div class="filters">
        <DeckSelect label="Deck lu" value={myDeck?.key ?? ""} own={shelf.ready} samples={sampleDecks} onChange={setMine} />
        <div class="opts" role="group" aria-label="Deck lawan, bisa pilih lebih dari satu">
          <span class="lab">Lawan</span>
          {choices.map(({ key, name }) => (
            <button class="opt" aria-pressed={foes.includes(key)} onClick={() => toggle(key)}>
              {name}
            </button>
          ))}
        </div>
        <div class="opts" role="group" aria-label="Jumlah game per lawan">
          <span class="lab">Game</span>
          {gameCounts.map((count) => (
            <button class="opt" aria-pressed={games === count} onClick={() => setGames(count)}>
              {count}
            </button>
          ))}
          <span class="soft">per lawan</span>
        </div>
      </div>
      <div class="row">
        {running ? (
          <button class="btn" onClick={stopSimulation}>
            Berhenti
          </button>
        ) : (
          <button class="btn main" disabled={!myDeck || rivals.length === 0} onClick={() => myDeck && startSimulation(catalog.cards, myDeck, rivals, games)}>
            {rivals.length === 0 ? "Pilih lawan dulu" : `Jalankan ${rivals.length * games} game`}
          </button>
        )}
      </div>
      {run && <Results run={run} />}
      <p class="soft">Yang main dua-duanya bot, jadi angkanya cocok buat bandingin deck, bukan nebak peluang lu di turnamen. Hasilnya hilang kalau halaman ini di-refresh.</p>
      {!signedIn && (
        <p class="soft">
          Belum masuk, jadi cuma bisa pakai deck contoh. <a href="#/akun">Masuk</a> buat pakai deck lu sendiri.
        </p>
      )}
      {shelf.blocked.length > 0 && (
        <p class="soft">
          {shelf.blocked.length} deck lu belum bisa dipakai. <a href="#/main">Lihat alasannya</a>
        </p>
      )}
    </section>
  );
};
