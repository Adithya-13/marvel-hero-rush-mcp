import { useEffect, useRef, useState } from "preact/hooks";
import { saveGame, type Catalog } from "../data.js";
import { mountTable, startMatch } from "../play/match.js";
import { ME, finishedGame, newId, readGame, storeGame } from "../play/saved.js";
import { adoptCatalog } from "../play/view.js";
import { useCardPeek } from "./CardPeek.js";

type Kept = "playing" | "saving" | "saved" | "failed" | "guest";
const keptLabel: Record<Kept, string> = {
  playing: "Game ini kesimpen di perangkat ini, jadi aman kalau halamannya ketutup.",
  saving: "Lagi nyimpen ke riwayat.",
  saved: "Udah masuk riwayat game lu.",
  failed: "Gagal nyimpen ke riwayat. Cek koneksi lu.",
  guest: "Lu belum masuk, jadi game ini nggak masuk riwayat.",
};

export const PlayTable = ({ catalog, signedIn }: { catalog: Catalog; signedIn: boolean }) => {
  const panel = useRef<HTMLDivElement>(null);
  const peek = useCardPeek(catalog);
  const [kept, setKept] = useState<Kept>("playing");
  const [missing, setMissing] = useState(false);
  const keep = useRef<() => void>(() => undefined);

  useEffect(() => {
    const stored = readGame();
    if (!stored || !panel.current) return setMissing(true);
    const cards = adoptCatalog(catalog);
    let game = stored;
    const unmount = mountTable(panel.current, {
      zoom: peek.zoom,
      pile: peek.pile,
      changed: (record, finished) => {
        game = { ...game, record: { setup: record.setup, choices: [...record.choices] } };
        storeGame(game);
        if (!finished) return setKept("playing");
        if (!signedIn) return setKept("guest");
        const done = finishedGame(game, cards);
        keep.current = () => {
          setKept("saving");
          saveGame(done).then(
            () => setKept("saved"),
            () => setKept("failed"),
          );
        };
        keep.current();
      },
      again: (setup) => {
        game = { ...game, id: newId(), record: { setup, choices: [] } };
        startMatch(setup, ME);
      },
      watch: () => {
        location.hash = "#/main/terakhir";
      },
    });
    try {
      startMatch(stored.record.setup, ME, stored.record.choices);
    } catch {
      storeGame(null);
      setMissing(true);
    }
    return unmount;
  }, []);

  if (missing) {
    return (
      <div class="stack narrow">
        <h1 class="title">Main lawan bot</h1>
        <p class="alert">Nggak ada game yang lagi jalan di perangkat ini.</p>
        <a class="btn main" href="#/main">
          Pilih deck
        </a>
      </div>
    );
  }
  return (
    <>
      <a class="back leave" href="#/main">
        Keluar dari game
      </a>
      <div data-panel="main" class="play" ref={panel}>
        <div class="mat" id="table" />
        <div class="turnbar" id="bar" aria-live="polite" />
        <div class="side">
          <div class="box" id="focus" />
          <div class="box recent">
            <h3>Baru terjadi</h3>
            <div id="events" />
          </div>
          <p class="cap">
            {keptLabel[kept]}{" "}
            {kept === "failed" && (
              <button class="link" onClick={() => keep.current()}>
                Coba simpan lagi
              </button>
            )}
          </p>
        </div>
        <div class="bubble" id="bubble" hidden />
        <div class="tray" id="tray" role="group" hidden />
        <svg class="aim" id="aim" aria-hidden="true">
          <defs>
            <marker id="tip" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4" markerHeight="4" orient="auto">
              <path d="M0 0 10 5 0 10z" fill="#ffd34d" />
            </marker>
          </defs>
          <path id="shot" marker-end="url(#tip)" />
        </svg>
      </div>
      {peek.dialogs}
    </>
  );
};
