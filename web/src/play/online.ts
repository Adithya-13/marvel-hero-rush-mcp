import type { Ending, TableMessage } from "../../../src/room/schema.js";
import { DECKS } from "../../../src/sim/decks.js";
import type { Cards, Side } from "../../../src/sim/model.js";
import { begin, newState } from "../../../src/sim/session.js";
import { decisionHtml, newsHtml, nextAuto, repaint, showView, type View } from "./match.js";
import { setMusic } from "./sound.js";
import { esc, gameOf } from "./view.js";

const WARN_MS = 30_000;
const FLASH_MS = 1800;
const BEAT_MS = 500;
const TITLE = "Hero Rush";

export type OnlineActions = { choose: (id: string, at: number) => boolean; again: () => void; watch: (gameId: string) => void; notice: (notice: Notice | null) => void };
export type Notice = { text: string; tone: "calm" | "urgent" | "turn" };
export type Online = { receive: (message: TableMessage) => void; connected: (on: boolean) => void; close: () => void };

export const learnRules = (cards: Cards): void => {
  const [left, right] = DECKS;
  if (left && right) begin(newState({ seed: 1, decks: [left.cards, right.cards], names: ["", ""], first: 0 }), cards);
};

const clockText = (ms: number): string => `${Math.floor(ms / 60_000)}:${String(Math.ceil(ms / 1000) % 60).padStart(2, "0")}`;

export const endingTitle = (ending: Ending, me: Side | null, names: readonly [string, string]): string =>
  ending.winner === null ? "Seri" : me === null ? `${names[ending.winner]} menang` : ending.winner === me ? "Lu menang!" : "Lu kalah";

type Status = { message: TableMessage; heardAt: number; online: boolean; flashUntil: number };
export const noticeFor = ({ message, heardAt, online, flashUntil }: Status, now: number): Notice | null => {
  if (message.ending) return null;
  if (!online) return { text: "Koneksi lu putus, lagi nyambung lagi", tone: "urgent" };
  const passed = now - heardAt;
  const { me, waiting, names, timeLeft, away } = message;
  const left = timeLeft === null ? Infinity : Math.max(0, timeLeft - passed);
  const mine = waiting !== null && waiting === me;
  if (mine && left <= WARN_MS) return { text: `Waktu lu sisa ${Math.ceil(left / 1000)} detik`, tone: "urgent" };
  const missing = ([0, 1] as const).find((side) => side !== me && away[side] !== null);
  if (missing !== undefined) {
    const rest = clockText(Math.max(0, (away[missing] ?? 0) - passed));
    return { text: me === null ? `${names[missing]} keputus, sisa ${rest}` : `${names[missing]} keputus. Lu menang otomatis dalam ${rest}`, tone: "calm" };
  }
  if (mine && now < flashUntil) return { text: "Giliran lu!", tone: "turn" };
  return waiting !== null && left <= WARN_MS ? { text: `${names[waiting]} sisa ${Math.ceil(left / 1000)} detik`, tone: "calm" } : null;
};

const waitingTitle = ({ me, waiting, names, state }: TableMessage): string => {
  if (waiting === null) return "";
  return waiting === state.active || me === null ? `Giliran ${names[waiting]}` : `${names[waiting]} mikir mau bales`;
};

export const playOnline = (actions: OnlineActions): Online => {
  let view: View | null = null;
  let status: Status | null = null;
  let busyUntil: number | null = null;

  const send = (ids: string[]): void => {
    const at = status?.message.at;
    if (at === undefined || busyUntil !== null || !status?.online) return;
    if (ids.every((id, index) => actions.choose(id, at + index))) busyUntil = at + ids.length;
  };
  const bar: View["driver"]["bar"] = (table) => {
    if (!status || !view) return "";
    const { message } = status;
    if (message.ending) {
      const watch = message.gameId ? `<button class="btn" id="watch">Tonton ulang</button>` : "";
      return `<div class="say"><b>${esc(endingTitle(message.ending, message.me, message.names))}</b><span>${esc(message.ending.reason)}</span></div><div class="acts">${watch}<button class="btn main" data-act="again">Main lagi</button></div>`;
    }
    if (table) return decisionHtml(view, table);
    const watching = message.me === null ? `<span>Lu lagi nonton</span>` : "";
    return `<div class="say"><b>${esc(waitingTitle(message))}</b>${newsHtml(view) || watching}</div>`;
  };
  const driver: View["driver"] = {
    commit: send,
    aims: () => [],
    bar,
    reveal: () => [view?.seer === 0, view?.seer === 1],
    act: (name) => {
      if (name !== "again") return false;
      actions.again();
      return true;
    },
    open: (id) => {
      if (id !== "watch" || !status?.message.gameId) return false;
      actions.watch(status.message.gameId);
      return true;
    },
    resume: () => undefined,
  };
  const beat = (): void => {
    if (status) actions.notice(noticeFor(status, Date.now()));
  };
  const timer = window.setInterval(beat, BEAT_MS);

  const receive = (message: TableMessage): void => {
    const before = status?.message;
    const wasMine = before !== undefined && before.waiting !== null && before.waiting === before.me;
    const mine = message.waiting !== null && message.waiting === message.me;
    const now = Date.now();
    status = { message, heardAt: now, online: true, flashUntil: mine && !wasMine ? now + FLASH_MS : mine ? (status?.flashUntil ?? 0) : 0 };
    document.title = mine ? `Giliran lu! ${TITLE}` : TITLE;
    const logs = message.fresh || !view ? message.logs : [...view.logs, ...message.logs];
    const told = message.fresh ? logs.length : (view?.told ?? 0);
    view = { session: { game: gameOf(message.state), decision: message.decision }, logs, me: message.me ?? 0, seer: message.me, strike: message.strike, clash: message.clash, told, note: "", driver };
    beat();
    if (!message.fresh && !message.ending && busyUntil !== null && message.at < busyUntil) return;
    const unchanged = before !== undefined && before.at === message.at && before.ending === message.ending && !message.fresh;
    busyUntil = null;
    const auto = message.ending ? null : nextAuto(view);
    if (auto !== null) send([auto]);
    else if (!unchanged) showView(view);
    if (message.ending) setMusic(false);
  };
  return {
    receive,
    connected: (on) => {
      if (!status) return;
      status = { ...status, online: on };
      busyUntil = on ? busyUntil : null;
      beat();
      repaint();
    },
    close: () => {
      window.clearInterval(timer);
      document.title = TITLE;
    },
  };
};
