import { useState } from "preact/hooks";
import type { LoggedMatch } from "../../../src/match/schema.js";
import { matchStats, percentOf, rateOf, solidSample, type Rate } from "../../../src/match/stats.js";
import { loadDecks, loadGames, loadMatches, removeMatch } from "../data.js";
import { useLoaded } from "../hooks.js";
import { Dialog } from "./Dialog.js";
import { MatchForm, resultLabel } from "./MatchForm.js";
import { PlayTabs } from "./PlayTabs.js";

const shortList = 5;
const recentList = 10;

const loadAll = async () => {
  const [matches, decks, games] = await Promise.all([loadMatches(), loadDecks(), loadGames()]);
  return { matches, decks, bot: rateOf("Bot", games.filter(({ online }) => !online).map(({ outcome }) => outcome)) };
};

const dayOf = (playedOn: string): string => new Date(`${playedOn}T00:00`).toLocaleDateString("id-ID", { day: "numeric", month: "short" });

const Rates = ({ title, rows }: { title: string; rows: Rate[] }) => {
  const [all, setAll] = useState(false);
  return (
    <div class="stack tight">
      <h3>{title}</h3>
      <ul class="rates">
        {(all ? rows : rows.slice(0, shortList)).map((rate) => (
          <li class={rate.played < solidSample ? "few" : undefined}>
            <span>{rate.label}</span>
            <b>{rate.played === 0 ? "-" : `${percentOf(rate)}%`}</b>
            <span class="soft">{rate.played} game</span>
          </li>
        ))}
      </ul>
      {!all && rows.length > shortList && (
        <button class="link" onClick={() => setAll(true)}>
          Lihat semua ({rows.length})
        </button>
      )}
    </div>
  );
};

const Stats = ({ matches }: { matches: LoggedMatch[] }) => {
  const { overall, turns, mine, foes } = matchStats(matches);
  return (
    <>
      <p>
        <b class="num">{percentOf(overall)}%</b> menang dari {overall.played} game
        <br />
        <span class="soft">
          {overall.wins} menang, {overall.losses} kalah, {overall.draws} seri
        </span>
      </p>
      <div class="panels">
        <Rates title="Giliran" rows={turns} />
        <Rates title="Deck lu" rows={mine} />
        <Rates title="Deck lawan" rows={foes} />
      </div>
      <p class="soft">Angka abu-abu artinya game-nya belum sampai {solidSample}, jadi belum bisa dipegang.</p>
    </>
  );
};

const History = ({ matches, onDelete }: { matches: LoggedMatch[]; onDelete: (match: LoggedMatch) => void }) => {
  const [shown, setShown] = useState(recentList);
  return (
    <section class="stack end">
      <h2>Riwayat</h2>
      <div class="decks">
        {matches.slice(0, shown).map((match) => (
          <article class="deck" key={match.id}>
            <div class="row between">
              <strong class={match.result === "win" ? "ok" : ""}>{resultLabel[match.result]}</strong>
              <button class="link" aria-label={`Hapus match lawan ${match.opponentDeck}`} onClick={() => onDelete(match)}>
                Hapus
              </button>
            </div>
            <span>
              {match.deckName} lawan {match.opponentDeck}
            </span>
            <span class="soft">
              {dayOf(match.playedOn)}, {match.wentFirst ? "lu duluan" : "lawan duluan"}
            </span>
            {match.notes && <span class="soft">{match.notes}</span>}
          </article>
        ))}
      </div>
      {matches.length > shown && (
        <button class="btn wide" onClick={() => setShown(shown + recentList)}>
          Lihat {Math.min(recentList, matches.length - shown)} match lagi
        </button>
      )}
    </section>
  );
};

const DeleteMatch = ({ match, onDeleted, onClose }: { match: LoggedMatch; onDeleted: () => void; onClose: () => void }) => {
  const [failed, setFailed] = useState(false);
  return (
    <Dialog title="Hapus match" onClose={onClose}>
      <p>
        Hapus {match.deckName} lawan {match.opponentDeck} ({resultLabel[match.result].toLowerCase()}, {dayOf(match.playedOn)})? Nggak bisa dibalikin.
      </p>
      {failed && (
        <p class="alert" role="alert">
          Gagal hapus. Cek koneksi lu, terus coba lagi.
        </p>
      )}
      <button class="btn main" onClick={() => removeMatch(match.id).then(onDeleted, () => setFailed(true))}>
        Hapus match
      </button>
    </Dialog>
  );
};

export const Matches = () => {
  const [loaded, reload] = useLoaded(loadAll);
  const [logging, setLogging] = useState(false);
  const [deleting, setDeleting] = useState<LoggedMatch | null>(null);

  if (loaded.state === "loading") return <p class="empty">Bentar, lagi dimuat.</p>;
  if (loaded.state === "failed") {
    return (
      <div class="stack narrow">
        <p class="alert">Catatan lu gagal dimuat. Cek koneksi lu.</p>
        <button class="btn" onClick={reload}>
          Coba lagi
        </button>
      </div>
    );
  }
  const { matches, decks, bot } = loaded.value;
  return (
    <section class="stack">
      <PlayTabs current="catatan" />
      <h1 class="title">Catatan match</h1>
      <div class="row">
        <button class="btn main" onClick={() => setLogging(true)}>
          Catat match
        </button>
      </div>
      {matches.length === 0 ? <p class="soft">Belum ada match. Abis main sama orang, catat di sini biar kelihatan deck mana yang jalan.</p> : <Stats matches={matches} />}
      {bot.played > 0 && (
        <p class="soft">
          Lawan bot dihitung terpisah: {percentOf(bot)}% menang dari {bot.played} game.
        </p>
      )}
      {matches.length > 0 && <History matches={matches} onDelete={setDeleting} />}
      {logging && (
        <MatchForm
          decks={decks}
          matches={matches}
          onClose={() => setLogging(false)}
          onSaved={() => {
            setLogging(false);
            reload();
          }}
        />
      )}
      {deleting && (
        <DeleteMatch
          match={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={() => {
            setDeleting(null);
            reload();
          }}
        />
      )}
    </section>
  );
};
