import { simpleOf } from "../../../src/cards/explain.js";
import { clashAfter, isClashing, strikeOf, type Clash, type Strike } from "../../../src/room/clash.js";
import { other, type LogEntry, type Side } from "../../../src/sim/model.js";
import { choose, replay, type Choice, type GameRecord, type Session, type Setup } from "../../../src/sim/session.js";
import { cuesOf, tensionOf } from "./cues.js";
import { botChoice, type Level } from "./levels.js";
import { redraw, settle } from "./motion.js";
import { NO_DRAFT, NO_PLAN, aimsOf, autoAnswer, callStart, cardOf, openingDraft, press, tableOf, tapGoal, tapSpot, withLayout, type Aim, type Button, type Draft, type Goal, type Outcome, type Plan, type Table } from "./play.js";
import { setMusic, sound, wakeSound } from "./sound.js";
import { byId, cardHtml, cards, esc, fitHands, images, matHtml, momentHtml, moments, recentHtml } from "./view.js";

export type Driver = {
  commit: (ids: string[]) => void;
  bar: (table: Table | null) => string;
  reveal: () => [boolean, boolean];
  act: (name: string) => boolean;
  aims: (spot: string) => Aim[];
  open: (id: string) => boolean;
  resume: () => void;
};
export type View = { session: Pick<Session, "game" | "decision">; logs: LogEntry[]; me: Side; seer: Side | null; strike: Strike | null; clash: Clash | null; told: number; note: string; driver: Driver };
type Match = View & { session: Session; setup: Setup; choices: Choice[]; level: Level; waiting: boolean };
const THINK_MS = 120;
const TELL_MS = 1800;
const PACE_KEY = "mhr-bot-otomatis";
const DRAG_START = 6;
const AIM_HINT = "Klik tempat atau kartu yang nyala, atau geser ke situ.";

export type Peeks = {
  zoom: (no: string, under: string[]) => void;
  pile: (title: string, numbers: string[]) => void;
};
export type Hooks = Peeks & {
  changed: (record: GameRecord, finished: boolean) => void;
  again: (setup: Setup) => void;
  watch: (record: GameRecord) => void;
};

let hooks: (Peeks & Partial<Hooks>) | null = null;
let match: View | null = null;
let draft: Draft = NO_DRAFT;
let plan: Plan = NO_PLAN;
let aims: Aim[] = [];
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

const myDecision = (m: View): Session["decision"] => (m.session.decision?.side === m.me ? m.session.decision : null);
const tableNow = (m: View): Table | null => {
  const decision = myDecision(m);
  return decision && tableOf(m.session.game, decision, draft, m.me, m.clash);
};

const apply = (m: Match, id: string): void => {
  const side = m.session.decision?.side ?? m.me;
  const clash = clashAfter(m.session.game, m.clash, side, id);
  m.strike = strikeOf(side, id);
  choose(m.session, id);
  m.choices.push({ id });
  m.clash = isClashing(m.session.game, m.session.decision) ? clash : null;
};
export const nextAuto = (m: View): string | null => {
  const auto = m.session.decision && autoAnswer(m.session.game, m.session.decision, plan, m.me);
  if (!auto) return null;
  plan = auto.plan;
  return auto.id;
};
const commit = (m: Match, ids: string[]): void => {
  ids.forEach((id) => apply(m, id));
  for (let auto = nextAuto(m); auto !== null; auto = nextAuto(m)) apply(m, auto);
  step(m);
};
const settleDraft = (m: View): void => {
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
    apply(m, botChoice(m.session, m.level, m.choices.length));
    step(m);
  }, delay);
};
const hear = (m: View): void => {
  const { state } = m.session.game;
  sound(cuesOf(m.logs.slice(m.told), m.strike, m.me));
  setMusic(state.endReason === null, tensionOf(state.players.map((p) => p.points)));
};
const step = (m: Match): void => {
  settleDraft(m);
  hear(m);
  const botActed = m.logs.slice(m.told).some((e) => e.side !== m.me && e.tone !== "turn" && e.tone !== "info");
  const botTurn = m.session.decision !== null && m.session.decision.side !== m.me;
  m.told = m.logs.length;
  m.waiting = botTurn && botActed && !automatic;
  draw(m);
  hooks?.changed?.({ setup: m.setup, choices: m.choices }, m.session.decision === null);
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
export const startMatch = (setup: Setup, me: Side, level: Level, choices: Choice[] = []): void => {
  const logs: LogEntry[] = [];
  const session = replay({ setup, choices }, cards, (e) => logs.push(e));
  const made: Match = {
    session,
    setup,
    choices: [...choices],
    logs,
    me,
    seer: me,
    level,
    strike: null,
    clash: null,
    told: logs.length,
    waiting: false,
    note: "",
    driver: {
      commit: (ids) => commit(made, ids),
      bar: (table) => barHtml(made, table),
      reveal: () => [me === 0 || !session.decision, me === 1 || !session.decision],
      act: (name) => actLocally(made, name),
      aims: (spot) => aimsOf(made.session, made.me, spot),
      open: (id) => openLocally(made, id),
      resume: () => resume(made),
    },
  };
  match = made;
  plan = NO_PLAN;
  step(made);
};
export const showView = (m: View): void => {
  match = m;
  settleDraft(m);
  hear(m);
  m.told = m.logs.length;
  draw(m);
};
export const repaint = (): void => {
  if (match) paint(match);
};

const RESTING = new Set(["mulligan", "action", "attack", "arrange", "counter", "optional", "target", "order", "discard"]);
const undo = (m: Match): void => {
  const { setup, me, level } = m;
  const choices = [...m.choices];
  while (choices.length) {
    choices.pop();
    if (choices.at(-1)?.id.startsWith("balik:")) continue;
    const { decision } = replay({ setup, choices }, cards);
    if (decision?.side === me && RESTING.has(decision.kind)) break;
  }
  startMatch(setup, me, level, choices);
};
const cancelCall = (m: Match): void => startMatch(m.setup, m.me, m.level, m.choices.slice(0, callStart(m.choices)));
const canCancel = (m: Match): boolean => {
  const kind = myDecision(m)?.kind;
  return (kind === "sacrifice" || kind === "place") && callStart(m.choices) >= 0;
};

const isEffect = (b: Button): boolean => b.act.startsWith("choose:efek:");
const shortened = (table: Table | null): Table | null =>
  table && (aims.length || table.bubble.filter(isEffect).length === 1) ? { ...table, bubble: table.bubble.map((b) => (isEffect(b) ? { ...b, label: "Pakai efek" } : b)) } : table;
export const buttonHtml = (b: Button): string => `<button class="btn ${b.main ? "main" : ""}" data-act="${esc(b.act)}">${esc(b.label)}</button>`;
export const newsHtml = (m: View): string => {
  const last = moments(m.logs).at(-1);
  if (!last || last.parts[0]?.tone === "turn") return "";
  const worked = last.parts.filter((part) => !part.miss);
  return `<ul class="feed">${momentHtml(worked.length ? { ...last, parts: worked } : last, m.seer)}</ul>`;
};
export const decisionHtml = (m: View, table: Table, extra = ""): string => {
  const reading = table.card || focus;
  const read = reading ? `<button class="btn only-phone" data-no="${esc(reading)}">Baca kartu</button>` : "";
  const gist = table.card && !m.note ? simpleOf(table.card).map((line) => (/[.?!]$/.test(line) ? line : `${line}.`)).join(" ") : "";
  return `<div class="say"><b>${esc(table.title)}</b><span class="${m.note ? "warn" : ""}">${esc(m.note || (aims.length ? AIM_HINT : table.hint))}</span>${gist ? `<span class="gist">${esc(gist)}</span>` : ""}</div><div class="acts ${table.bubble.length ? "busy" : ""}">${read}${extra}${table.buttons.map(buttonHtml).join("")}<span class="near">${table.bubble.map(buttonHtml).join("")}</span></div>`;
};
const barHtml = (m: Match, table: Table | null): string => {
  const { state } = m.session.game;
  const news = newsHtml(m);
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
  return decisionHtml(m, table, canCancel(m) ? buttonHtml({ act: "cancel", label: "Nggak jadi", main: false }) : undoing);
};
const focusHtml = (no: string): string =>
  no ? `<article class="info"><button class="card" data-no="${esc(no)}" aria-label="Perbesar ${esc(cards.get(no)?.name ?? no)}"><img src="${images[no] ?? ""}" alt=""></button><div>${cardHtml(no)}</div></article>` : `<p class="cap">Arahin ke kartu mana aja buat baca efeknya.</p>`;
const trayHtml = (m: View, tray: NonNullable<Table["tray"]>): string =>
  `<h3>${esc(tray.title)}</h3><div class="choices">${tray.options
    .filter((o) => o.uids?.length)
    .map((o) => {
      const no = cardOf(m.session.game.state, o.uids?.[0] ?? -1)?.no ?? "";
      return `<button class="choice" data-act="choose:${esc(o.id)}" data-peek="${esc(no)}"><img src="${images[no] ?? ""}" alt=""><span>${esc(o.label)}</span></button>`;
    })
    .join("")}</div>`;

const spotNode = (spot: string): HTMLElement | null => byId("table").querySelector<HTMLElement>(`[data-spot="${spot}"]`);
const goalNode = (m: View, goal: Goal): HTMLElement | null => {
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
const paint = (m: View): void => {
  aims = draft.picked === null ? [] : m.driver.aims(draft.picked);
  const table = shortened(tableNow(m));
  const root = byId("table");
  for (const name of ["can", "may", "picked", "marked", "goal", "landing"]) root.querySelectorAll(`.${name}`).forEach((n) => n.classList.remove(name));
  root.querySelectorAll("[data-badge]").forEach((n) => n.removeAttribute("data-badge"));
  root.querySelectorAll("[data-reach]").forEach((n) => ["data-reach", "tabindex", "role", "aria-label"].forEach((a) => n.removeAttribute(a)));
  const mark = (spots: string[], name: string): void => spots.forEach((s) => spotNode(s)?.classList.add(name));
  if (table) {
    mark(table.strong, "can");
    mark(table.soft, "may");
    mark(table.marked, "marked");
    if (draft.picked) mark([draft.picked], "picked");
    mark(aims.map((a) => a.spot), "landing");
    for (const goal of table.goals) {
      const node = goalNode(m, goal);
      if (!node) continue;
      node.classList.add("goal");
      if (goal.badge) node.dataset.badge = goal.badge;
      Object.entries({ "data-reach": "", tabindex: "0", role: "button", "aria-label": `${goal.mine ? "" : "Serang "}${goal.place.replace("_L", " kiri").replace("_R", " kanan")}${goal.badge ? `, ${goal.badge}` : ""}` }).forEach(([k, v]) => node.setAttribute(k, v));
    }
  }
  byId("bar").innerHTML = m.driver.bar(table);
  byId("bar").classList.toggle("mine", table !== null);
  fitWords();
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
const fitWords = (): void => {
  const say = byId("bar").querySelector(".say");
  if (say && [say, ...say.children].some((part) => part.scrollHeight > part.clientHeight + 1)) say.classList.add("tight");
};
const draw = (m: View): void => {
  const { game } = m.session;
  const state = draft.layout ? withLayout(game.state, m.me, draft.layout) : game.state;
  byId("table").classList.toggle("opening", myDecision(m)?.kind === "mulligan");
  redraw({
    root: byId("table"),
    html: matHtml(state, m.me, m.driver.reveal(), new Set()),
    state,
    pictures: images,
    animate: true,
    strike: m.strike,
    fit: fitHands,
  });
  m.strike = null;
  byId("events").innerHTML = recentHtml(m.logs, m.seer);
  paint(m);
};

const follow = (m: View, outcome: Outcome | null): boolean => {
  if (!outcome) return false;
  if ("move" in outcome) {
    plan = outcome.move.plan;
    m.driver.commit(outcome.move.ids);
  } else {
    const rearranged = outcome.draft.layout !== draft.layout;
    draft = outcome.draft;
    m.note = "";
    sound(["tap"]);
    if (draft.picked) focus = cardOf(m.session.game.state, Number(draft.picked.split("-")[1]))?.no ?? focus;
    if (rearranged) draw(m);
    else paint(m);
  }
  return true;
};
const goalAt = (m: View, node: Element): Goal | null => {
  const half = node.closest(".half");
  const holder = node.closest(".slot,.baseplate");
  if (!half || !holder) return null;
  const place = (["FRONT", "WING_L", "WING_R", "BACK"] as const).find((p) => holder.classList.contains(p)) ?? "BASE";
  return { mine: half.classList.contains(`s${m.me}`), place };
};
const aimAt = (m: View, node: Element): boolean => {
  const spot = node.closest<HTMLElement>("[data-spot]")?.dataset.spot ?? node.closest(".slot")?.querySelector<HTMLElement>("[data-spot]")?.dataset.spot;
  const aim = aims.find((a) => a.spot === spot);
  if (aim) m.driver.commit(aim.ids);
  return aim !== undefined;
};
const missNote = (m: View, goal: Goal | null): string => {
  if (!goal || goal.mine || draft.picked === null || myDecision(m)?.kind === "attack") return "";
  return aims.length ? "Efeknya nggak bisa ke kartu itu. Yang bisa cuma yang nyala." : "Kartu ini nggak bisa ke kartu lawan sekarang. Cek syarat di efeknya.";
};
const tap = (node: Element): boolean => {
  const m = match;
  const decision = m && myDecision(m);
  if (!m || !decision) return false;
  const goal = goalAt(m, node);
  if (goal && follow(m, tapGoal(m.session.game, decision, draft, m.me, goal))) return true;
  if (aimAt(m, node)) return true;
  peek(node);
  const spot = node.closest<HTMLElement>("[data-spot]")?.dataset.spot;
  return spot !== undefined && follow(m, tapSpot(m.session.game, decision, draft, m.me, spot));
};
const actLocally = (m: Match, name: string): boolean => {
  if (name === "again") hooks?.again?.({ ...m.setup, seed: Math.floor(Math.random() * 2 ** 31), first: other(m.setup.first) });
  else if (name === "cancel") cancelCall(m);
  else if (name === "next") resume(m);
  else if (name === "pace") switchPace(m);
  else return false;
  return true;
};
const openLocally = (m: Match, id: string): boolean => {
  if (id === "undo") undo(m);
  else if (id === "watch") hooks?.watch?.({ setup: m.setup, choices: m.choices });
  else return false;
  return true;
};
const act = (name: string): void => {
  const m = match;
  if (!m || m.driver.act(name)) return;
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
  if (m.driver.open(hit.id)) return;
  if (hit.dataset.pile) return hooks?.pile(hit.dataset.title ?? "", split(hit.dataset.pile));
  if (hit.dataset.no) hooks?.zoom(hit.dataset.no, split(hit.dataset.under));
};

export const mountTable = (panel: HTMLElement, given: Peeks & Partial<Hooks>): (() => void) => {
  const stop = new AbortController();
  const { signal } = stop;
  hooks = given;
  for (const gesture of ["pointerup", "click", "keydown"]) document.addEventListener(gesture, wakeSound, { capture: true, signal });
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
    if (event.key === "ArrowRight" && match && !panel.hidden && !(event.target as HTMLElement).matches("input,select")) match.driver.resume();
  }, { signal });

  byId("table").addEventListener("pointerdown", (event) => {
    swallow = false;
    const node = (event.target as Element).closest<HTMLElement>("[data-spot].can,[data-spot].may");
    const spot = node?.dataset.spot;
    const still = node !== null && event.pointerType === "touch" && getComputedStyle(node).touchAction !== "none";
    if (!still && event.button === 0 && spot && !/^(retreat|void|deck)-/.test(spot)) drag = { spot, x: event.clientX, y: event.clientY, ghost: null };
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
    if (under && aimAt(m, under)) return;
    m.note = missNote(m, goal);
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
    setMusic(false);
    match = null;
    hooks = null;
    draft = NO_DRAFT;
    plan = NO_PLAN;
    focus = "";
  };
};
