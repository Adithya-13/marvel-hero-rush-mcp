import { decide } from "../../../src/sim/bot.js";
import { findUnit } from "../../../src/sim/engine.js";
import { other, type LogEntry, type Place, type Side } from "../../../src/sim/model.js";
import { choose, replay, type Choice, type GameRecord, type Session, type Setup } from "../../../src/sim/session.js";
import { redraw, settle, strikeOf, type Strike } from "./motion.js";
import { NO_DRAFT, NO_PLAN, autoAnswer, callStart, cardOf, openingDraft, press, tableOf, tapGoal, tapSpot, withLayout, type Button, type Draft, type Goal, type Outcome, type Plan, type Table } from "./play.js";
import { byId, cardHtml, cards, esc, fitHands, images, matHtml, momentHtml, moments, recentHtml } from "./view.js";

type Clash = { uid: number; side: Side; place: Place };
type Match = { session: Session; setup: Setup; choices: Choice[]; logs: LogEntry[]; me: Side; strike: Strike | null; clash: Clash | null; told: number; waiting: boolean; note: string };
const THINK_MS = 120;
const TELL_MS = 1800;
const PACE_KEY = "mhr-bot-otomatis";
const DRAG_START = 6;

export type Hooks = {
  zoom: (no: string, under: string[]) => void;
  pile: (title: string, numbers: string[]) => void;
  changed: (record: GameRecord, finished: boolean) => void;
  again: (setup: Setup) => void;
  watch: (record: GameRecord) => void;
};

let hooks: Hooks | null = null;
let match: Match | null = null;
let draft: Draft = NO_DRAFT;
let plan: Plan = NO_PLAN;
let focus = "";
const savedPace = (): boolean => {
  try {
    return localStorage.getItem(PACE_KEY) === "ya";
  } catch {
    return false;
  }
};
const savePace = (auto: boolean): void => {
  try {
    localStorage.setItem(PACE_KEY, auto ? "ya" : "tidak");
  } catch {
    return;
  }
};
let automatic = savedPace();

const myDecision = (m: Match): Session["decision"] => (m.session.decision?.side === m.me ? m.session.decision : null);
const tableNow = (m: Match): Table | null => {
  const decision = myDecision(m);
  return decision && tableOf(m.session.game, decision, draft, m.me);
};

const clashAfter = (m: Match, side: Side, id: string): Clash | null => {
  const [verb, first, slot] = id.split(":");
  if (verb === "serang") return { uid: Number(first), side: other(side), place: slot as Place };
  if (!m.clash) return null;
  if (verb === "target") return { ...m.clash, place: first as Place };
  const blocker = verb === "block" ? findUnit(m.session.game, Number(first)) : undefined;
  return blocker ? { ...m.clash, place: blocker.place } : m.clash;
};
const apply = (m: Match, id: string): void => {
  const side = m.session.decision?.side ?? m.me;
  const clash = clashAfter(m, side, id);
  m.strike = strikeOf(side, id);
  choose(m.session, id);
  m.choices.push({ id });
  const next = m.session.decision;
  m.clash = next && !next.checkpoint && m.session.game.state.phase === "attack" ? clash : null;
};
const commit = (m: Match, ids: string[], next: Plan): void => {
  plan = next;
  ids.forEach((id) => apply(m, id));
  for (let auto = m.session.decision && autoAnswer(m.session.game, m.session.decision, plan, m.me); auto; auto = m.session.decision && autoAnswer(m.session.game, m.session.decision, plan, m.me)) {
    plan = auto.plan;
    apply(m, auto.id);
  }
  step(m);
};
const settleDraft = (m: Match): void => {
  const decision = myDecision(m);
  draft = decision ? openingDraft(m.session.game, decision, plan, m.me) : NO_DRAFT;
  if (decision?.kind !== "sacrifice") plan = NO_PLAN;
  const source = decision?.source ?? m.logs.slice(m.told).flatMap((e) => e.cards ?? []).at(-1);
  if (source) focus = source;
  m.note = m.logs.slice(m.told).filter((e) => e.miss && e.side === m.me).at(-1)?.text ?? "";
};
const botMoves = (m: Match, delay: number): void => {
  window.setTimeout(() => {
    if (match !== m || m.waiting || !m.session.decision || m.session.decision.side === m.me) return;
    apply(m, decide(m.session, { rollouts: 6, horizon: 2, width: 7, seed: m.choices.length }));
    step(m);
  }, delay);
};
const step = (m: Match): void => {
  settleDraft(m);
  const botActed = m.logs.slice(m.told).some((e) => e.side !== m.me && e.tone !== "turn" && e.tone !== "info");
  const botTurn = m.session.decision !== null && m.session.decision.side !== m.me;
  m.told = m.logs.length;
  m.waiting = botTurn && botActed && !automatic;
  draw(m);
  hooks?.changed({ setup: m.setup, choices: m.choices }, m.session.decision === null);
  if (botTurn && !m.waiting) botMoves(m, botActed ? TELL_MS : THINK_MS);
};
const resume = (m: Match): void => {
  if (!m.waiting) return;
  m.waiting = false;
  paint(m);
  botMoves(m, THINK_MS);
};
const switchPace = (m: Match): void => {
  automatic = !automatic;
  savePace(automatic);
  paint(m);
  if (automatic) resume(m);
};
export const startMatch = (setup: Setup, me: Side, choices: Choice[] = []): void => {
  const logs: LogEntry[] = [];
  const session = replay({ setup, choices }, cards, (e) => logs.push(e));
  match = { session, setup, choices: [...choices], logs, me, strike: null, clash: null, told: logs.length, waiting: false, note: "" };
  plan = NO_PLAN;
  step(match);
};

const RESTING = new Set(["mulligan", "action", "attack", "arrange", "counter", "optional", "target", "order", "discard"]);
const undo = (): void => {
  if (!match) return;
  const { setup, me } = match;
  const choices = [...match.choices];
  while (choices.length) {
    choices.pop();
    if (choices.at(-1)?.id.startsWith("balik:")) continue;
    const { decision } = replay({ setup, choices }, cards);
    if (decision?.side === me && RESTING.has(decision.kind)) break;
  }
  startMatch(setup, me, choices);
};
const cancelCall = (m: Match): void => startMatch(m.setup, m.me, m.choices.slice(0, callStart(m.choices)));
const canCancel = (m: Match): boolean => {
  const kind = myDecision(m)?.kind;
  return (kind === "sacrifice" || kind === "place") && callStart(m.choices) >= 0;
};

const buttonHtml = (b: Button): string => `<button class="btn ${b.main ? "main" : ""}" data-act="${esc(b.act)}">${esc(b.label)}</button>`;
const barHtml = (m: Match, table: Table | null): string => {
  const { state } = m.session.game;
  const last = moments(m.logs).at(-1);
  const news = last && last.parts[0]?.tone !== "turn" ? `<ul class="feed">${momentHtml(last, m.me)}</ul>` : "";
  const undoing = `<button class="btn" id="undo" ${m.choices.length && (table || !m.session.decision) ? "" : "disabled"}>Batalin langkah</button>`;
  if (!m.session.decision) {
    const title = state.winner === m.me ? "Lu menang!" : state.winner === null ? "Seri" : "Lu kalah";
    return `<div class="say"><b>${title}</b><span>${esc(state.endReason ?? "")}</span></div><div class="acts">${undoing}<button class="btn" id="watch">Tonton ulang</button><button class="btn main" data-act="again">Main lagi</button></div>`;
  }
  if (!table) {
    const pace = `<button class="btn" data-act="pace" aria-pressed="${automatic}">Otomatis: ${automatic ? "nyala" : "mati"}</button>`;
    const next = automatic ? "" : `<button class="btn main" data-act="next" ${m.waiting ? "" : "disabled"}>Lanjut</button>`;
    return `<div class="say"><b>${state.active === m.me ? "Bot mikir mau bales" : "Giliran bot"}</b>${news}</div><div class="acts">${pace}${next}</div>`;
  }
  const cancel = canCancel(m) ? buttonHtml({ act: "cancel", label: "Nggak jadi", main: false }) : undoing;
  const read = focus ? `<button class="btn only-phone" data-no="${esc(focus)}">Baca kartu</button>` : "";
  return `<div class="say"><b>${esc(table.title)}</b><span class="${m.note ? "warn" : ""}">${esc(m.note || table.hint)}</span></div><div class="acts">${read}${cancel}${table.buttons.map(buttonHtml).join("")}</div>`;
};
const focusHtml = (no: string): string =>
  no ? `<article class="info"><button class="card" data-no="${esc(no)}" aria-label="Perbesar ${esc(cards.get(no)?.name ?? no)}"><img src="${images[no] ?? ""}" alt=""></button><div>${cardHtml(no)}</div></article>` : `<p class="cap">Arahin ke kartu mana aja buat baca efeknya.</p>`;
const trayHtml = (m: Match, tray: NonNullable<Table["tray"]>): string =>
  `<h3>${esc(tray.title)}</h3><div class="choices">${tray.options
    .filter((o) => o.uids?.length)
    .map((o) => {
      const no = cardOf(m.session.game.state, o.uids?.[0] ?? -1)?.no ?? "";
      return `<button class="choice" data-act="choose:${esc(o.id)}" data-peek="${esc(no)}"><img src="${images[no] ?? ""}" alt=""><span>${esc(o.label)}</span></button>`;
    })
    .join("")}</div>`;

const spotNode = (spot: string): HTMLElement | null => byId("table").querySelector<HTMLElement>(`[data-spot="${spot}"]`);
const goalNode = (m: Match, goal: Goal): HTMLElement | null => {
  const half = `.half.s${goal.mine ? m.me : other(m.me)}`;
  return byId("table").querySelector<HTMLElement>(goal.place === "BASE" ? `${half} .baseplate` : `${half} .${goal.place}`);
};
const placeBubble = (): void => {
  const box = byId("bubble");
  const anchor = draft.picked === null || box.hidden ? null : spotNode(draft.picked);
  if (!anchor) return;
  const at = anchor.getBoundingClientRect();
  const size = box.getBoundingClientRect();
  const edge = 8;
  const left = Math.max(edge, Math.min(at.x + at.width / 2 - size.width / 2, window.innerWidth - size.width - edge));
  const top = at.bottom - 26 + size.height > window.innerHeight - edge ? at.y - size.height + 14 : at.bottom - 26;
  box.style.left = `${left}px`;
  box.style.top = `${Math.max(edge, top)}px`;
};
const placeAim = (): void => {
  const clash = match?.clash;
  const from = clash ? spotNode(`unit-${clash.uid}`)?.getBoundingClientRect() : undefined;
  const to = clash && match ? goalNode(match, { mine: clash.side === match.me, place: clash.place })?.getBoundingClientRect() : undefined;
  const shot = byId("shot");
  if (!from || !to) return shot.removeAttribute("d");
  const middle = (r: DOMRect): string => `${r.x + r.width / 2} ${r.y + r.height / 2}`;
  shot.setAttribute("d", `M${middle(from)}L${middle(to)}`);
};
const revealGoals = (): void => {
  const hand = byId("table").querySelector(".ours");
  if (!hand || getComputedStyle(hand).position !== "sticky") return;
  const goals = [...byId("table").querySelectorAll(".slot.goal")].map((n) => n.getBoundingClientRect());
  if (!goals.length) return;
  const margin = 12;
  const top = Math.min(...goals.map((r) => r.top)) - margin;
  const below = Math.max(...goals.map((r) => r.bottom)) + margin - hand.getBoundingClientRect().top;
  const shift = below > 0 ? below : Math.min(0, top);
  if (shift) window.scrollBy({ top: shift, behavior: window.matchMedia("(prefers-reduced-motion:reduce)").matches ? "auto" : "smooth" });
};
const paint = (m: Match): void => {
  const table = tableNow(m);
  const root = byId("table");
  for (const name of ["can", "may", "picked", "marked", "goal"]) root.querySelectorAll(`.${name}`).forEach((n) => n.classList.remove(name));
  root.querySelectorAll("[data-badge]").forEach((n) => n.removeAttribute("data-badge"));
  root.querySelectorAll("[data-reach]").forEach((n) => ["data-reach", "tabindex", "role", "aria-label"].forEach((a) => n.removeAttribute(a)));
  const mark = (spots: string[], name: string): void => spots.forEach((s) => spotNode(s)?.classList.add(name));
  if (table) {
    mark(table.strong, "can");
    mark(table.soft, "may");
    mark(table.marked, "marked");
    if (draft.picked) mark([draft.picked], "picked");
    for (const goal of table.goals) {
      const node = goalNode(m, goal);
      if (!node) continue;
      node.classList.add("goal");
      if (goal.badge) node.dataset.badge = goal.badge;
      Object.entries({ "data-reach": "", tabindex: "0", role: "button", "aria-label": `${goal.mine ? "" : "Serang "}${goal.place.replace("_L", " kiri").replace("_R", " kanan")}${goal.badge ? `, ${goal.badge}` : ""}` }).forEach(([k, v]) => node.setAttribute(k, v));
    }
  }
  byId("bar").innerHTML = barHtml(m, table);
  byId("bar").classList.toggle("mine", table !== null);
  const bubble = byId("bubble");
  bubble.hidden = !table?.bubble.length;
  bubble.innerHTML = table?.bubble.map(buttonHtml).join("") ?? "";
  const tray = byId("tray");
  tray.hidden = !table?.tray;
  tray.innerHTML = table?.tray ? trayHtml(m, table.tray) : "";
  byId("focus").innerHTML = focusHtml(focus);
  placeBubble();
  placeAim();
  revealGoals();
};
const draw = (m: Match): void => {
  const { decision, game } = m.session;
  const state = draft.layout ? withLayout(game.state, m.me, draft.layout) : game.state;
  redraw({
    root: byId("table"),
    html: matHtml(state, m.me, [m.me === 0 || !decision, m.me === 1 || !decision], new Set()),
    state,
    pictures: images,
    animate: true,
    strike: m.strike,
    fit: fitHands,
  });
  m.strike = null;
  byId("events").innerHTML = recentHtml(m.logs, m.me);
  paint(m);
};

const follow = (m: Match, outcome: Outcome | null): boolean => {
  if (!outcome) return false;
  if ("move" in outcome) commit(m, outcome.move.ids, outcome.move.plan);
  else {
    const rearranged = outcome.draft.layout !== draft.layout;
    draft = outcome.draft;
    if (draft.picked) focus = cardOf(m.session.game.state, Number(draft.picked.split("-")[1]))?.no ?? focus;
    if (rearranged) draw(m);
    else paint(m);
  }
  return true;
};
const goalAt = (m: Match, node: Element): Goal | null => {
  const half = node.closest(".half");
  const holder = node.closest(".slot,.baseplate");
  if (!half || !holder) return null;
  const place = (["FRONT", "WING_L", "WING_R", "BACK"] as const).find((p) => holder.classList.contains(p)) ?? "BASE";
  return { mine: half.classList.contains(`s${m.me}`), place };
};
const tap = (node: Element): boolean => {
  const m = match;
  const decision = m && myDecision(m);
  if (!m || !decision) return false;
  const goal = goalAt(m, node);
  if (goal && follow(m, tapGoal(m.session.game, decision, draft, m.me, goal))) return true;
  peek(node);
  const spot = node.closest<HTMLElement>("[data-spot]")?.dataset.spot;
  return spot !== undefined && follow(m, tapSpot(m.session.game, decision, draft, m.me, spot));
};
const act = (name: string): void => {
  const m = match;
  if (!m) return;
  if (name === "again") return hooks?.again({ ...m.setup, seed: Math.floor(Math.random() * 2 ** 31), first: other(m.setup.first) });
  if (name === "cancel") return cancelCall(m);
  if (name === "next") return resume(m);
  if (name === "pace") return switchPace(m);
  const decision = myDecision(m);
  if (decision) follow(m, press(m.session.game, decision, draft, plan, m.me, name));
};

const peek = (node: Element): void => {
  const no = node.closest<HTMLElement>("[data-no],[data-peek]");
  const found = no?.dataset.no ?? no?.dataset.peek;
  if (!found || found === focus) return;
  focus = found;
  byId("focus").innerHTML = focusHtml(focus);
};
type Drag = { spot: string; x: number; y: number; ghost: HTMLElement | null };
let drag: Drag | null = null;
let swallow = false;
const endDrag = (): void => {
  drag?.ghost?.remove();
  if (drag) spotNode(drag.spot)?.classList.remove("held");
  drag = null;
};
const split = (text: string | undefined): string[] => (text ?? "").split(" ").filter(Boolean);
const open = (node: Element): void => {
  const hit = node.closest<HTMLElement>("button");
  const m = match;
  if (!hit || !m) return;
  if (hit.id === "undo") return undo();
  if (hit.id === "watch") return hooks?.watch({ setup: m.setup, choices: m.choices });
  if (hit.dataset.pile) return hooks?.pile(hit.dataset.title ?? "", split(hit.dataset.pile));
  if (hit.dataset.no) hooks?.zoom(hit.dataset.no, split(hit.dataset.under));
};

export const mountTable = (panel: HTMLElement, given: Hooks): (() => void) => {
  const stop = new AbortController();
  const { signal } = stop;
  hooks = given;
  panel.addEventListener(
    "click",
    (event) => {
      const node = event.target as Element;
      if (swallow) {
        swallow = false;
        return event.stopPropagation();
      }
      const pressed = node.closest<HTMLElement>("[data-act]")?.dataset.act;
      if (pressed) {
        event.stopPropagation();
        return act(pressed);
      }
      if (!byId("table").contains(node)) return;
      if (tap(node)) return event.stopPropagation();
      if (draft.picked !== null && match) {
        draft = { ...NO_DRAFT, layout: draft.layout };
        paint(match);
        if (!node.closest("button")) return;
      }
      if (window.matchMedia("(min-width:1180px)").matches && node.closest("[data-no]")) {
        event.stopPropagation();
        peek(node);
      }
    },
    { capture: true, signal },
  );
  panel.addEventListener(
    "pointerover",
    (event) => {
      if (event.pointerType === "mouse") peek(event.target as Element);
    },
    { signal },
  );
  panel.addEventListener("dragstart", (event) => event.preventDefault(), { signal });
  panel.addEventListener("keydown", (event) => {
    const node = event.target as HTMLElement;
    if ((event.key === "Enter" || event.key === " ") && "reach" in node.dataset) {
      event.preventDefault();
      node.click();
    }
    if (event.key === "Escape" && match && draft.picked !== null) {
      draft = { ...NO_DRAFT, layout: draft.layout };
      paint(match);
    }
  }, { signal });

  document.addEventListener("keydown", (event) => {
    if (event.key === "ArrowRight" && match && !panel.hidden && !(event.target as HTMLElement).matches("input,select")) resume(match);
  }, { signal });

  byId("table").addEventListener("pointerdown", (event) => {
    swallow = false;
    const spot = (event.target as Element).closest<HTMLElement>("[data-spot].can,[data-spot].may")?.dataset.spot;
    if (event.pointerType !== "touch" && event.button === 0 && spot && !/^(retreat|void|deck)-/.test(spot)) drag = { spot, x: event.clientX, y: event.clientY, ghost: null };
  }, { signal });
  window.addEventListener("pointermove", (event) => {
    const m = match;
    const decision = m && myDecision(m);
    if (!drag || !m || !decision) return;
    if (!drag.ghost) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_START) return;
      const picked = draft.picked === drag.spot ? { draft } : tapSpot(m.session.game, decision, draft, m.me, drag.spot);
      const node = spotNode(drag.spot);
      if (!picked || !("draft" in picked) || picked.draft.picked !== drag.spot || !node) return endDrag();
      follow(m, picked);
      const size = node.getBoundingClientRect();
      const ghost = node.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-spot");
      ghost.classList.add("dragged");
      ghost.style.cssText = `width:${size.width}px;height:${size.height}px;left:${-size.width / 2}px;top:${-size.height / 2}px`;
      ghost.style.setProperty("--c", `${size.width}px`);
      document.body.append(ghost);
      node.classList.add("held");
      drag.ghost = ghost;
    }
    drag.ghost.style.transform = `translate(${event.clientX}px,${event.clientY}px)`;
  }, { signal });
  window.addEventListener("pointerup", (event) => {
    const m = match;
    const decision = m && myDecision(m);
    const dropped = drag?.ghost;
    endDrag();
    if (!dropped || !m || !decision) return;
    swallow = true;
    window.setTimeout(() => (swallow = false), 0);
    const under = document.elementFromPoint(event.clientX, event.clientY);
    const goal = under && goalAt(m, under);
    if (goal && follow(m, tapGoal(m.session.game, decision, draft, m.me, goal))) return;
    draft = { ...NO_DRAFT, layout: draft.layout };
    paint(m);
  }, { signal });
  window.addEventListener("pointercancel", endDrag, { signal });
  window.addEventListener("scroll", () => (placeBubble(), placeAim()), { passive: true, signal });
  window.addEventListener("resize", () => (settle(), fitHands(), match && paint(match)), { signal });
  panel.addEventListener("click", (event) => open(event.target as Element), { signal });
  return () => {
    stop.abort();
    endDrag();
    settle();
    match = null;
    hooks = null;
    draft = NO_DRAFT;
    plan = NO_PLAN;
    focus = "";
  };
};
