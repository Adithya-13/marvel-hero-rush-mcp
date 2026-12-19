import type { ClientMessage, ServerMessage } from "../../../src/room/schema.js";

export type RoomLink = { send: (message: ClientMessage) => boolean; close: () => void };

const PING_MS = 20_000;
const FIRST_WAIT_MS = 800;
const LONGEST_WAIT_MS = 10_000;

export const openLink = (code: string, hear: (message: ServerMessage) => void, status: (connected: boolean) => void): RoomLink => {
  const stop = new AbortController();
  let socket: WebSocket | null = null;
  let wait = FIRST_WAIT_MS;
  let retry = 0;

  const connect = (): void => {
    window.clearTimeout(retry);
    const opened = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/rooms/${code}`);
    socket = opened;
    opened.onopen = () => {
      if (socket === opened) status(true);
    };
    opened.onmessage = (event: MessageEvent<string>) => {
      if (socket !== opened || event.data === "pong") return;
      wait = FIRST_WAIT_MS;
      const message = JSON.parse(event.data) as ServerMessage;
      if (message.type === "gone") close();
      hear(message);
    };
    opened.onclose = () => {
      if (socket !== opened || stop.signal.aborted) return;
      socket = null;
      status(false);
      retry = window.setTimeout(connect, wait);
      wait = Math.min(wait * 2, LONGEST_WAIT_MS);
    };
  };
  const close = (): void => {
    stop.abort();
    window.clearTimeout(retry);
    window.clearInterval(beat);
    socket?.close();
    socket = null;
  };
  const ping = (): void => {
    if (socket?.readyState === WebSocket.OPEN) socket.send("ping");
  };
  const comeBack = (): void => {
    if (document.visibilityState !== "visible") return;
    if (socket === null) connect();
    else ping();
  };
  const beat = window.setInterval(ping, PING_MS);
  document.addEventListener("visibilitychange", comeBack, { signal: stop.signal });
  window.addEventListener("online", comeBack, { signal: stop.signal });
  connect();
  return {
    send: (message) => {
      if (socket?.readyState !== WebSocket.OPEN) return false;
      socket.send(JSON.stringify(message));
      return true;
    },
    close,
  };
};
