import { def, player, short, stat } from "../../../src/sim/engine.js";
import { SLOTS, other, placeLabel, type Card, type Cards, type Game, type LogEntry, type Side, type State, type Unit } from "../../../src/sim/model.js";
import { simpleOf } from "../../../src/cards/explain.js";
import { toCards } from "../../../src/sim/cards.js";
import type { Catalog } from "../data.js";
import { pictureUrl } from "../text.js";

export const byId = (id: string): HTMLElement => {
  const found = document.getElementById(id);
  if (!found) throw new Error(id);
  return found;
};
export let cards: Cards = new Map();
export let images: Readonly<Record<string, string>> = {};
let loaded: Catalog | null = null;
export const adoptCatalog = (catalog: Catalog): Cards => {
  if (loaded === catalog) return cards;
  loaded = catalog;
  cards = toCards(catalog.cards);
  images = Object.fromEntries(catalog.cards.map((card) => [card.cardNo, pictureUrl(card, 320) ?? ""]));
  return cards;
};
export const esc = (text: string | number): string => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const gameOf = (state: State): Game => ({ state, cards, log: () => undefined });

export const statHtml = (g: Game, u: Unit): string => {
  const show = (which: "power" | "range" | "level", prefix: string): string => {
    const now = stat(g, u, which);
    const printed = def(g, u.card)[which];
    return `<span class="${now > printed ? "up" : now < printed ? "down" : ""}">${prefix}${now}</span>`;
  };
  return `<span class="stat">${show("power", "")} ${show("range", "R")} ${show("level", "L")}</span>`;
};
export const face = (no: string, name: string, inner = "", extra = "", under = "", spot = ""): string =>
  `<button class="card ${extra}" ${spot ? `data-spot="${spot}"` : ""} data-no="${esc(no)}" data-under="${esc(under)}" aria-label="${esc(name)}"><img decoding="sync" src="${images[no] ?? ""}" alt="">${inner}</button>`;
export const unitHtml = (g: Game, u: Unit, reveal: boolean, hot: ReadonlySet<number>): string => {
  if (u.faceDown) return reveal ? face(u.card.no, `Tertutup: ${short(g, u.card)}`, `<span class="stat">tutup</span>`, "down", "", `unit-${u.card.uid}`) : `<span class="card cback" data-spot="unit-${u.card.uid}" role="img" aria-label="Kartu tertutup"></span>`;
  const tag = u.attached.length ? `<span class="tag">+${u.attached.length}</span>` : "";
  const tucked = u.attached.slice(0, 3).map((c, i) => `<img class="tuck t${i + 1}" src="${images[c.no] ?? ""}" alt="">`).reverse().join("");
  const lit = [u.card, ...u.attached].some((c) => hot.has(c.uid)) ? "hit" : "";
  const name = u.attached.length ? `${short(g, u.card)}, terpasang ${u.attached.map((c) => short(g, c)).join(", ")}` : short(g, u.card);
  return `<span class="unit" data-spot="unit-${u.card.uid}">${tucked}${face(u.card.no, name, statHtml(g, u) + tag, lit, u.attached.map((c) => c.no).join(" "))}</span>`;
};

export const FLOW: readonly [string, readonly State["phase"][]][] = [["Start & Draw", ["start"]], ["Action", ["action"]], ["Battle", ["arrange", "attack"]], ["Counter", ["counter"]], ["End", ["end"]]];
export const flowHtml = (state: State, side: Side, filled: number): string =>
  `<ol class="flow"><li class="fill">BASE ${filled}/6</li>${FLOW.map(([name, phases]) => `<li ${state.active === side && phases.includes(state.phase) ? 'class="now" aria-current="step"' : ""}>${name}</li>`).join("")}</ol>`;

export const pileHtml = (title: string, list: Card[], spot: string): string => {
  const last = list.at(-1);
  return `<div class="zone ${title.toLowerCase()}"><b>${title}</b>${last ? `<button class="card" data-spot="${spot}" data-pile="${list.map((c) => c.no).reverse().join(" ")}" data-title="${title}" aria-label="${title}, ${list.length} kartu"><img src="${images[last.no] ?? ""}" alt=""><span class="count">${list.length}</span></button>` : `<span class="none">0</span>`}</div>`;
};
export const deckHtml = (title: string, count: number, spot = ""): string =>
  `<div class="zone ${title.toLowerCase().replace(" ", "-")}"><b>${title}</b>${count ? `<span class="card cback" ${spot ? `data-spot="${spot}"` : ""} role="img" aria-label="${title}, ${count} kartu"><span class="count">${count}</span></span>` : `<span class="none">0</span>`}</div>`;
export const RUSH_POINTS = 9;
export const timelineHtml = (points: number): string =>
  `<div class="zone timeline"><b>TIMELINE</b><strong>${points}</strong><span class="pts" role="img" aria-label="${points} dari ${RUSH_POINTS} Rush Point">${Array.from({ length: RUSH_POINTS }, (_, i) => `<i class="${i < points ? "on" : ""}"></i>`).join("")}</span></div>`;

export const halfHtml = (g: Game, side: Side, open: boolean, hot: ReadonlySet<number>, top: boolean): string => {
  const p = player(g, side);
  const slots = SLOTS.map((place) => {
    const u = p.units.find((x) => x.place === place);
    return `<div class="slot ${place}">${u ? unitHtml(g, u, open, hot) : `<span class="card vacant" role="img" aria-label="${placeLabel[place]} kosong"></span>`}<span>${placeLabel[place]}</span></div>`;
  });
  const bases = p.units.filter((u) => u.place === "BASE").map((u) => unitHtml(g, u, open, hot));
  const plate = `<div class="baseplate">${flowHtml(g.state, side, bases.length)}<div class="bases">${bases.join("") || `<span class="none">BASE</span>`}</div></div>`;
  const field = `<div class="field">${slots.join("")}</div>`;
  const outer = [pileHtml("VOID", p.void, `void-${side}`), pileHtml("RETREAT", p.retreat, `retreat-${side}`), deckHtml("DECK", p.deck.length, `deck-${side}`)];
  const inner = [timelineHtml(p.points), deckHtml("RUSH DECK", RUSH_POINTS - p.points)];
  const column = (zones: string[]): string => `<div class="zones">${(top ? [...zones].reverse() : zones).join("")}</div>`;
  return `<section class="half s${side} ${top ? "top" : "bottom"}" aria-label="Papan ${esc(p.name)}">${column(top ? outer : inner)}<div class="centre">${(top ? [plate, field] : [field, plate]).join("")}</div>${column(top ? inner : outer)}</section>`;
};
export const handHtml = (g: Game, side: Side, open: boolean, hot: ReadonlySet<number>, top: boolean): string => {
  const p = player(g, side);
  const held = p.hand.map((c) => (open ? face(c.no, short(g, c), `<span class="peek">${def(g, c).power}<b>R${def(g, c).range}</b></span>`, hot.has(c.uid) ? "hit" : "", "", `hand-${c.uid}`) : `<span class="card cback" data-spot="hand-${c.uid}"></span>`)).join("");
  return `<div class="inhand s${side} ${top ? "foe" : "ours"}"><p class="who"><b>${esc(p.name)}</b> <span>Tangan ${p.hand.length}</span></p><div class="strip">${held}</div></div>`;
};
export const matHtml = (state: State, bottom: Side, reveal: [boolean, boolean], hot: ReadonlySet<number>): string => {
  const g = gameOf(state);
  const foe = other(bottom);
  return `${handHtml(g, foe, reveal[foe], hot, true)}<div class="board">${halfHtml(g, foe, reveal[foe], hot, true)}${halfHtml(g, bottom, reveal[bottom], hot, false)}</div>${handHtml(g, bottom, reveal[bottom], hot, false)}`;
};
export type Moment = { turn: number; side: Side; parts: LogEntry[] };
export type Act = { cards: string[]; act: string; to: string[]; tone: LogEntry["tone"]; full: string };
export const moments = (logs: LogEntry[]): Moment[] => {
  const found: Moment[] = [];
  let open = false;
  for (const entry of logs) {
    const last = found.at(-1);
    if (open && last && !entry.lead && entry.tone !== "turn") last.parts.push(entry);
    else if (entry.lead && last?.parts.every((p) => p.act === "dikorbankan") && entry.act === "dikorbankan" && last.turn === entry.turn) last.parts.push(entry);
    else found.push({ turn: entry.turn, side: entry.side, parts: [entry] });
    open = entry.tone !== "turn";
  }
  return found;
};
export const acts = (parts: LogEntry[], seer: Side | null): Act[] => {
  const merged: Act[] = [];
  for (const e of parts) {
    const knows = seer === null || e.side === seer;
    const full = knows ? (e.secretText ?? e.text) : e.text;
    const next: Act = { cards: (knows ? e.secretCards : undefined) ?? e.cards ?? [], act: e.act ?? e.text, to: e.to ?? [], tone: e.tone, full };
    const last = merged.at(-1);
    if (last && last.act === next.act && last.cards.length && next.cards.length && !next.to.length && !last.to.length) {
      last.cards = [...last.cards, ...next.cards];
      last.full += `. ${full}`;
    } else merged.push(next);
  }
  return merged;
};
export const hero = (no: string): string => cards.get(no)?.name.replace(/^\[.+?\]\s*/, "") ?? no;
export const thumbs = (nos: string[]): string => nos.map((no) => `<button class="thumb" data-no="${esc(no)}" aria-label="${esc(cards.get(no)?.name ?? no)}"><img src="${images[no] ?? ""}" alt=""></button>`).join("");
export const actHtml = (a: Act, first: boolean): string => {
  const mood = a.tone === "point" || a.tone === "win" ? "gain" : /-\d/.test(a.act) ? "down" : /\+\d/.test(a.act) ? "up" : "";
  const name = first && a.cards.length === 1 ? `<b>${esc(hero(a.cards[0] ?? ""))}</b>` : "";
  return `<span class="act ${mood}" title="${esc(a.full)}">${thumbs(a.cards)}<span>${name}${esc(a.act)}</span>${thumbs(a.to)}</span>`;
};
export const momentHtml = (m: Moment, seer: Side | null): string =>
  m.parts[0]?.tone === "turn"
    ? `<li class="turn s${m.side}">${esc(m.parts[0].text)}</li>`
    : `<li class="moment s${m.side}">${acts(m.parts, seer).map((a, i) => actHtml(a, i === 0)).join("")}</li>`;
export const logHtml = (logs: LogEntry[], seer: Side | null): string => `<ul class="feed">${moments(logs).map((m) => momentHtml(m, seer)).join("")}</ul>`;
export const recentHtml = (logs: LogEntry[], seer: Side | null): string => {
  const all = moments(logs);
  const turns = [...new Set(all.map((m) => m.turn))].slice(-2).reverse();
  return `<ul class="feed">${turns
    .map((turn) => {
      const inTurn = all.filter((m) => m.turn === turn);
      const isHead = (m: Moment): boolean => m.parts[0]?.tone === "turn";
      return [...inTurn.filter(isHead), ...inTurn.filter((m) => !isHead(m)).reverse()].map((m) => momentHtml(m, seer)).join("");
    })
    .join("")}</ul>`;
};
export const widestCard = (count: number, width: number, height: number): number => {
  const gap = 6;
  const ratio = 640 / 895;
  const sizes = Array.from({ length: count }, (_, i) => i + 1).map((columns) => {
    const rows = Math.ceil(count / columns);
    return Math.min((width - gap * (columns - 1)) / columns, ((height - gap * (rows - 1)) / rows) * ratio);
  });
  return Math.floor(Math.max(...sizes));
};
export const fanStep = (count: number, width: number, card: number): number => Math.min(card + 4, (width - card) / Math.max(1, count - 1));
export const fitHands = (): void =>
  document.querySelectorAll<HTMLElement>(".inhand .strip").forEach((strip) => {
    if (!strip.clientWidth) return;
    const shown = Math.max(6, strip.childElementCount);
    strip.style.setProperty("--hand", `${widestCard(shown, strip.clientWidth - 8, strip.clientHeight - 8)}px`);
    const card = strip.querySelector<HTMLElement>(".card")?.offsetWidth ?? 0;
    strip.style.setProperty("--step", `${fanStep(strip.childElementCount, strip.clientWidth - 8, card) - card}px`);
  });
export const cardHtml = (no: string): string => {
  const card = cards.get(no);
  if (!card) return "";
  const lines = simpleOf(no).map((line) => `<p>${esc(line)}</p>`).join("");
  const simple = lines ? `<div class="simple"><h3>Gampangnya</h3>${lines}</div>` : "";
  return `<h3>${esc(card.name)}</h3><p class="cap">${esc(`${card.no}. Lv${card.level}, Power ${card.power}, R${card.range}`)}</p>${simple}<b>Teks kartu</b><p>${esc(card.text || "Kartu ini nggak punya efek.")}</p>`;
};
