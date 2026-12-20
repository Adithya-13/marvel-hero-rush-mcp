import { useEffect, useRef, useState } from "preact/hooks";
import type { LobbyMessage, ServerMessage, TableMessage } from "../../../src/room/schema.js";
import type { Catalog } from "../data.js";
import { rememberRoom, returnAfterLogin, roomLink } from "../play/invites.js";
import { mountTable } from "../play/match.js";
import { learnRules, playOnline, type Notice, type Online, type OnlineActions } from "../play/online.js";
import { openLink, type RoomLink } from "../play/socket.js";
import { adoptCatalog } from "../play/view.js";
import { Board } from "./Board.js";
import { useCardPeek } from "./CardPeek.js";
import { DeckChooser } from "./DeckChooser.js";

const ShareLink = ({ code }: { code: string }) => {
  const link = roomLink(code);
  const [copied, setCopied] = useState<"no" | "yes" | "failed">("no");
  const copy = (): void => {
    navigator.clipboard.writeText(link).then(
      () => setCopied("yes"),
      () => setCopied("failed"),
    );
  };
  return (
    <>
      <label class="stack tight">
        <span class="lab">Link ruang</span>
        <input class="search" readOnly value={link} onFocus={(event) => (event.target as HTMLInputElement).select()} />
      </label>
      <div class="row">
        {"share" in navigator && (
          <button class="btn main" onClick={() => void navigator.share({ title: "Main Hero Rush", url: link }).catch(() => undefined)}>
            Kirim link
          </button>
        )}
        <button class={"share" in navigator ? "btn" : "btn main"} onClick={copy}>
          {copied === "yes" ? "Udah disalin" : "Salin link"}
        </button>
      </div>
      {copied === "failed" && <p class="soft">Nggak bisa nyalin otomatis. Salin manual dari kotak di atas.</p>}
    </>
  );
};

const Lobby = ({ code, catalog, lobby, problem, onJoin }: { code: string; catalog: Catalog; lobby: LobbyMessage; problem: string | null; onJoin: (deckName: string, deck: string) => void }) => {
  if (lobby.me === 0) {
    return (
      <section class="stack narrow">
        <h1 class="title">Nunggu temen lu</h1>
        <p class="soft">Kirim link ini ke temen lu. Game langsung mulai begitu dia milih deck, jadi biarin halaman ini kebuka.</p>
        <ShareLink code={code} />
        <p class="soft">Orang lain yang buka link ini setelah game mulai cuma bisa nonton.</p>
      </section>
    );
  }
  return (
    <section class="stack narrow">
      <h1 class="title">{lobby.host} ngajak main</h1>
      {lobby.signedIn ? (
        <>
          <p class="soft">Pilih deck. Game langsung mulai, yang duluan diacak.</p>
          <DeckChooser catalog={catalog} action="Mulai main" busy={false} onPick={(deck) => onJoin(deck.name, deck.text)} />
        </>
      ) : (
        <>
          <p class="soft">Masuk dulu buat ikut main. Abis itu lu langsung balik ke sini.</p>
          <a class="btn main" href="#/akun" onClick={() => returnAfterLogin(code)}>
            Masuk
          </a>
        </>
      )}
      {problem && (
        <p class="alert" role="alert">
          {problem}
        </p>
      )}
    </section>
  );
};

type Standing = "playing" | "watching" | "over";
const standingOf = ({ me, ending }: TableMessage): Standing => (ending ? "over" : me === null ? "watching" : "playing");

const GiveUp = ({ onGiveUp }: { onGiveUp: () => void }) => {
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button class="link" onClick={() => setAsking(true)}>
        Nyerah
      </button>
    );
  }
  return (
    <>
      Yakin nyerah? Lu langsung kalah.{" "}
      <button class="link" onClick={onGiveUp}>
        Ya, nyerah
      </button>{" "}
      <button class="link" onClick={() => setAsking(false)}>
        Nggak jadi
      </button>
    </>
  );
};

type TableProps = { catalog: Catalog; standing: Standing; actions: Omit<OnlineActions, "notice">; onReady: (online: Online | null) => void; onGiveUp: () => void };
const LiveTable = ({ catalog, standing, actions, onReady, onGiveUp }: TableProps) => {
  const panel = useRef<HTMLDivElement>(null);
  const peek = useCardPeek(catalog);
  const [notice, setNotice] = useState<Notice | null>(null);

  useEffect(() => {
    if (!panel.current) return;
    const unmount = mountTable(panel.current, { zoom: peek.zoom, pile: peek.pile });
    const online = playOnline({ ...actions, notice: (next) => setNotice((shown) => (shown?.text === next?.text ? shown : next)) });
    onReady(online);
    return () => {
      onReady(null);
      online.close();
      unmount();
    };
  }, []);

  return (
    <>
      <a class="back leave" href="#/temen">
        Keluar<span class="long"> dari ruang</span>
      </a>
      {notice && <p class={`notice ${notice.tone}`}>{notice.text}</p>}
      <Board panel={panel}>
        {standing === "playing" && <GiveUp onGiveUp={onGiveUp} />}
        {standing === "watching" && "Lu lagi nonton. Kartu di tangan mereka nggak kelihatan."}
        {standing === "over" && "Game-nya udah selesai."}
      </Board>
      {peek.dialogs}
    </>
  );
};

type Phase = { name: "connecting" } | { name: "lobby"; lobby: LobbyMessage } | { name: "table"; standing: Standing } | { name: "gone"; text: string };

export const Room = ({ code, catalog, onTable }: { code: string; catalog: Catalog; onTable: (shown: boolean) => void }) => {
  const [phase, setPhase] = useState<Phase>({ name: "connecting" });
  const [problem, setProblem] = useState<string | null>(null);
  const [cutOff, setCutOff] = useState(false);
  const link = useRef<RoomLink | null>(null);
  const online = useRef<Online | null>(null);
  const early = useRef<TableMessage[]>([]);

  useEffect(() => {
    learnRules(adoptCatalog(catalog));
    const hear = (message: ServerMessage): void => {
      if (message.type === "denied") return setProblem(message.text);
      if (message.type === "gone") {
        rememberRoom(null);
        onTable(false);
        return setPhase({ name: "gone", text: message.text });
      }
      if (message.type === "lobby") {
        if (message.me !== null) rememberRoom(code);
        return setPhase({ name: "lobby", lobby: message });
      }
      if (message.me !== null) rememberRoom(message.ending ? null : code);
      onTable(true);
      if (online.current) online.current.receive(message);
      else early.current = [...early.current, message];
      setPhase({ name: "table", standing: standingOf(message) });
    };
    link.current = openLink(code, hear, (connected) => {
      setCutOff(!connected);
      online.current?.connected(connected);
    });
    return () => {
      link.current?.close();
      onTable(false);
    };
  }, []);

  if (phase.name === "table") {
    return (
      <LiveTable
        catalog={catalog}
        standing={phase.standing}
        actions={{
          choose: (id, at) => link.current?.send({ type: "choose", id, at }) ?? false,
          again: () => {
            location.hash = "#/temen";
          },
          watch: (gameId) => {
            location.hash = `#/main/${gameId}`;
          },
        }}
        onReady={(ready) => {
          online.current = ready;
          if (!ready) return;
          early.current.forEach(ready.receive);
          early.current = [];
        }}
        onGiveUp={() => link.current?.send({ type: "surrender" })}
      />
    );
  }
  if (phase.name === "gone") {
    return (
      <div class="stack narrow">
        <h1 class="title">Ruang nggak bisa dibuka</h1>
        <p class="alert">{phase.text}</p>
        <a class="btn main" href="#/temen">
          Bikin ruang baru
        </a>
      </div>
    );
  }
  return (
    <>
      {cutOff && (
        <p class="alert" role="status">
          Belum nyambung ke ruangnya. Lagi dicoba lagi.
        </p>
      )}
      {phase.name === "connecting" ? (
        !cutOff && <p class="empty">Bentar, lagi masuk ke ruang.</p>
      ) : (
        <Lobby
          code={code}
          catalog={catalog}
          lobby={phase.lobby}
          problem={problem}
          onJoin={(deckName, deck) => {
            setProblem(null);
            if (!link.current?.send({ type: "join", deckName, deck })) setProblem("Koneksi lu lagi putus. Coba lagi bentar.");
          }}
        />
      )}
    </>
  );
};
