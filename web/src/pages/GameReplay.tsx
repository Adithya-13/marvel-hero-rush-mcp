import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { strikeOf } from "../../../src/room/clash.js";
import { other, type Side } from "../../../src/sim/model.js";
import type { GameRecord } from "../../../src/sim/session.js";
import { loadGame, removeGame, type Catalog } from "../data.js";
import { redraw, settle } from "../play/motion.js";
import { buildSteps, moveLines, pickedOption, relatedCards, type Step } from "../play/replay.js";
import { readGame } from "../play/saved.js";
import { isSimulatedGame, simulatedGame } from "../play/simulation.js";
import { adoptCatalog, cardHtml, cards as tableCards, fitHands, images, logHtml, matHtml } from "../play/view.js";
import { useCardPeek } from "./CardPeek.js";
import { Dialog } from "./Dialog.js";

type Source = { title: string; record: GameRecord; stored: boolean; seat: Side; won: boolean | null };
type Found = { state: "loading" } | { state: "missing" } | { state: "failed" } | { state: "ready"; source: Source };
const PLAY_MS = 2600;
export const LAST_GAME = "terakhir";

const outcomeOf = (steps: Step[], { seat, won }: Source): string => {
  const last = steps.at(-1)?.state;
  if (!last) return "";
  if (last.winner === null) {
    if (last.endReason) return `Seri (${last.endReason})`;
    if (won === null) return "Game ini belum selesai";
    return `${last.players[won ? seat : other(seat)].name} menang, ${last.players[won ? other(seat) : seat].name} berhenti di tengah jalan`;
  }
  const winner = last.players[last.winner];
  return `${winner.name} menang ${winner.points}-${last.players[other(last.winner)].points}, ${last.turn} giliran (${last.endReason ?? ""})`;
};

const Viewer = ({ catalog, source, id }: { catalog: Catalog; source: Source; id: string }) => {
  const peek = useCardPeek(catalog);
  const mat = useRef<HTMLDivElement>(null);
  const related = useRef<HTMLDivElement>(null);
  const shownAt = useRef(-1);
  const [at, setAt] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [listing, setListing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const steps = useMemo((): Step[] | null => {
    try {
      return buildSteps(source.record, adoptCatalog(catalog));
    } catch {
      return null;
    }
  }, [source, catalog]);
  const last = (steps?.length ?? 1) - 1;
  const go = (to: number): void => setAt(Math.max(0, Math.min(to, last)));
  const step = steps?.[at];

  useEffect(() => {
    if (!step || !mat.current) return;
    const forward = at === shownAt.current + 1;
    redraw({
      root: mat.current,
      html: matHtml(step.state, source.seat, [true, true], new Set(pickedOption(step)?.uids ?? [])),
      state: step.state,
      pictures: images,
      animate: shownAt.current >= 0,
      strike: forward && step.decision && step.choice ? strikeOf(step.decision.side, step.choice.id) : null,
      fit: fitHands,
    });
    shownAt.current = at;
    const box = related.current;
    if (!box) return;
    box.scrollTop = 0;
    for (const tight of ["0", "1", "2", "3"]) {
      box.dataset.tight = tight;
      if (box.scrollHeight <= box.clientHeight + 1) break;
    }
  }, [step]);
  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => setAt((now) => Math.min(now + 1, last)), PLAY_MS);
    return () => window.clearInterval(timer);
  }, [playing, last]);
  useEffect(() => {
    if (at >= last) setPlaying(false);
  }, [at, last]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.target as HTMLElement).matches("input,select,textarea") || document.querySelector("dialog[open]")) return;
      if (event.key === "ArrowRight") setAt((now) => Math.min(now + 1, last));
      if (event.key === "ArrowLeft") setAt((now) => Math.max(now - 1, 0));
    };
    const onResize = (): void => (settle(), fitHands());
    document.addEventListener("keydown", onKey);
    window.addEventListener("resize", onResize);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener("resize", onResize);
      settle();
    };
  }, [last]);

  if (!steps || !step) {
    return (
      <div class="stack narrow">
        <h1 class="title">Putar ulang</h1>
        <p class="alert">Game ini direkam pakai versi aturan yang lama, jadi nggak bisa diputar ulang lagi.</p>
        <a class="btn" href="#/main">
          Balik
        </a>
      </div>
    );
  }
  const picked = pickedOption(step);
  const others = step.decision?.options.filter((option) => option !== picked) ?? [];
  const shown = relatedCards(step);
  const stop = (action: () => void) => (): void => {
    setPlaying(false);
    action();
  };
  return (
    <>
      <a class="back leave" href={isSimulatedGame(id) ? "#/simulasi" : "#/main"}>
        {isSimulatedGame(id) ? "Balik ke simulasi" : "Balik ke menu Main"}
      </a>
      <div data-panel="tonton" class="play" onClick={peek.onClick}>
        <div class="mat" id="mat" ref={mat} />
        <div class="side">
          <p class="lead">
            <b>{source.title}</b>
            <br />
            <span class="cap">{outcomeOf(steps, source)}</span>
          </p>
          <div class="nav">
            <input type="range" min="0" max={last} value={at} aria-label="Langkah" onInput={(event) => stop(() => go(Number((event.target as HTMLInputElement).value)))()} />
            <button class="btn" onClick={stop(() => go(at - 1))} disabled={at === 0}>
              Mundur
            </button>
            <button class="btn main" onClick={stop(() => go(at + 1))} disabled={at === last}>
              Lanjut
            </button>
            <button
              class="btn"
              onClick={stop(() => {
                const next = steps.findIndex((each) => each.state.turn > step.state.turn);
                go(next < 0 ? last : next);
              })}
              disabled={at === last}
            >
              Giliran +1
            </button>
            <button class="btn" onClick={() => setPlaying(!playing)} disabled={at === last}>
              {playing ? "Berhenti" : "Putar"}
            </button>
          </div>
          <div class="box lead" id="think">
            {step.decision ? (
              <>
                <p class="cap">
                  Langkah {at} dari {last}. Giliran {step.state.turn}
                </p>
                <h2 class={`s${step.decision.side} toned`}>{step.state.players[step.decision.side].name}</h2>
                <p>{step.decision.prompt}</p>
                <p class="picked">{picked?.label ?? ""}</p>
                {others.length > 0 && (
                  <details>
                    <summary>Pilihan lain ({others.length})</summary>
                    <ul class="log">
                      {others.map((option) => (
                        <li>{option.label}</li>
                      ))}
                    </ul>
                  </details>
                )}
                {step.logs.length > 0 && (
                  <>
                    <h3>Yang terjadi</h3>
                    <div dangerouslySetInnerHTML={{ __html: logHtml(step.logs, null) }} />
                  </>
                )}
              </>
            ) : (
              <>
                <h2>Awal game</h2>
                <p>Tekan Lanjut buat lihat langkah pertama.</p>
              </>
            )}
          </div>
          <div class="row">
            <button class="link" onClick={() => setListing(true)}>
              Semua langkah
            </button>
            {source.stored && (
              <button class="link" onClick={() => setDeleting(true)}>
                Hapus game ini
              </button>
            )}
          </div>
        </div>
        <div class="box" id="related" role="region" aria-label="Kartu di langkah ini" ref={related}>
          <div>
            {shown.length === 0 ? (
              <p class="cap">{step.decision ? "Nggak ada kartu yang dipakai di langkah ini." : "Detail kartunya muncul di sini tiap langkah."}</p>
            ) : (
              shown.map((cardNo) => (
                <article class="info">
                  <button class="card" data-no={cardNo} aria-label={`Perbesar ${tableCards.get(cardNo)?.name ?? cardNo}`}>
                    <img src={images[cardNo] ?? ""} alt="" />
                  </button>
                  <div dangerouslySetInnerHTML={{ __html: cardHtml(cardNo) }} />
                </article>
              ))
            )}
          </div>
        </div>
      </div>
      {listing && (
        <Dialog title="Semua langkah" onClose={() => setListing(false)}>
          <div class="moves">
            {moveLines(steps).map((line) => (
              <>
                {line.heading && <h3 class={`s${line.side}`}>{line.heading}</h3>}
                <button
                  class={`s${line.side}`}
                  aria-current={line.at === at ? "true" : undefined}
                  onClick={() => {
                    setPlaying(false);
                    go(line.at);
                    setListing(false);
                  }}
                >
                  {line.label}
                </button>
              </>
            ))}
          </div>
        </Dialog>
      )}
      {deleting && (
        <Dialog title="Hapus game ini?" onClose={() => setDeleting(false)}>
          <p>Game ini hilang dari riwayat lu dan nggak bisa dibalikin.</p>
          <div class="row">
            <button
              class="btn main"
              onClick={() =>
                removeGame(id).then(
                  () => (location.hash = "#/main"),
                  () => setDeleting(false),
                )
              }
            >
              Hapus
            </button>
          </div>
        </Dialog>
      )}
      {peek.dialogs}
    </>
  );
};

export const GameReplay = ({ catalog, id }: { catalog: Catalog; id: string }) => {
  const [found, setFound] = useState<Found>({ state: "loading" });
  useEffect(() => {
    setFound({ state: "loading" });
    if (id === LAST_GAME) {
      const local = readGame();
      return setFound(local ? { state: "ready", source: { title: `${local.myDeck} lawan ${local.foeDeck}`, record: local.record, stored: false, seat: 0, won: null } } : { state: "missing" });
    }
    if (isSimulatedGame(id)) {
      const game = simulatedGame(id);
      return setFound(game ? { state: "ready", source: { title: game.record.setup.names.join(" lawan "), record: game.record, stored: false, seat: 0, won: null } } : { state: "missing" });
    }
    let current = true;
    loadGame(id).then(
      (game) => current && setFound(game ? { state: "ready", source: { title: `${game.myDeck} lawan ${game.foeDeck}`, record: game.record, stored: true, seat: game.record.seat ?? 0, won: game.outcome === "draw" ? null : game.outcome === "win" } } : { state: "missing" }),
      () => current && setFound({ state: "failed" }),
    );
    return () => {
      current = false;
    };
  }, [id]);
  if (found.state === "loading") return <p class="empty">Bentar, lagi dimuat.</p>;
  if (found.state === "ready") return <Viewer key={id} catalog={catalog} source={found.source} id={id} />;
  return (
    <div class="stack narrow">
      <h1 class="title">Putar ulang</h1>
      <p class="alert">{found.state === "missing" ? "Game itu nggak ketemu. Mungkin udah dihapus, atau lu belum masuk." : "Gagal memuat. Cek koneksi lu."}</p>
      <a class="btn" href="#/main">
        Balik
      </a>
    </div>
  );
};
