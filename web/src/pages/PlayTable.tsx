import { useEffect, useRef, useState } from "preact/hooks";
import { saveGame, type Catalog } from "../data.js";
import { mountTable, startMatch } from "../play/match.js";
import { ME, finishedGame, newId, readGame, storeGame } from "../play/saved.js";
import { adoptCatalog } from "../play/view.js";
import { Board } from "./Board.js";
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
        startMatch(setup, ME, game.level);
      },
      watch: () => {
        location.hash = "#/main/terakhir";
      },
    });
    try {
      startMatch(stored.record.setup, ME, stored.level, stored.record.choices);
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
        Keluar<span class="long"> dari game</span>
      </a>
      <Board panel={panel} urgent={kept === "failed"}>
        {keptLabel[kept]}{" "}
        {kept === "failed" && (
          <button class="link" onClick={() => keep.current()}>
            Coba simpan lagi
          </button>
        )}
      </Board>
      {peek.dialogs}
    </>
  );
};
