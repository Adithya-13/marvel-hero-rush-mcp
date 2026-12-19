import { other, type Side, type Slot, type State } from "../../../src/sim/model.js";
import { spotsOf } from "./spots.js";

export type Strike = { uid: number; side: Side; slot: Slot };
type Seen = { rect: DOMRect; node: HTMLElement };
type Flight = { from: Seen; to: Seen; picture: string | null };

const MOVE_MS = 340;
const STRIKE_MS = 380;
const STAGGER_MS = 45;
const STAGGER_LIMIT = 4;
const GLIDE = "cubic-bezier(.22,.8,.24,1)";

export const strikeOf = (side: Side, choice: string): Strike | null => {
  const [kind, uid, slot] = choice.split(":");
  return kind === "serang" && uid && slot ? { uid: Number(uid), side, slot: slot as Slot } : null;
};

const lookAt = (root: HTMLElement): Map<string, Seen> =>
  new Map(
    [...root.querySelectorAll<HTMLElement>("[data-spot]")]
      .map((node): [string, Seen] => [node.dataset.spot ?? "", { node, rect: node.getBoundingClientRect() }])
      .filter(([, seen]) => seen.rect.width > 0),
  );
const isPile = (spot: string): boolean => /^(retreat|void)-/.test(spot);
const samePlace = (a: DOMRect, b: DOMRect): boolean => Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.width - b.width) < 1;
const shift = (from: DOMRect, to: DOMRect): string => `translate(${from.x - to.x}px,${from.y - to.y}px) scale(${from.width / to.width})`;

const layer = document.createElement("div");
layer.className = "fly";
layer.setAttribute("aria-hidden", "true");
document.body.append(layer);
const places = new Map<string, Map<number, string>>();
const drawnPoints = new Map<string, readonly number[]>();
let hidden: HTMLElement[] = [];
let running: Animation[] = [];

const reveal = (node: HTMLElement): void => {
  hidden = hidden.filter((h) => h !== node);
  node.style.removeProperty("visibility");
};
export const settle = (): void => {
  running.forEach((a) => a.cancel());
  running = [];
  hidden.forEach((node) => node.style.removeProperty("visibility"));
  hidden = [];
  layer.replaceChildren();
};

const ghostOf = (node: HTMLElement, rect: DOMRect, picture: string | null): HTMLElement => {
  const ghost = picture === null ? (node.cloneNode(true) as HTMLElement) : document.createElement("img");
  if (ghost instanceof HTMLImageElement && picture !== null) ghost.src = picture;
  ghost.removeAttribute("data-spot");
  ghost.style.cssText = `position:fixed;left:${rect.x}px;top:${rect.y}px;width:${rect.width}px;height:${rect.height}px;margin:0;transform-origin:0 0`;
  ghost.style.setProperty("--c", `${rect.width}px`);
  return ghost;
};
const fly = ({ from, to, picture }: Flight, order: number): void => {
  const ghost = ghostOf(to.node, to.rect, picture);
  const covers = picture === null;
  ghost.classList.add("ghost");
  layer.append(ghost);
  if (covers) {
    to.node.style.visibility = "hidden";
    hidden.push(to.node);
  }
  const motion = ghost.animate([{ transform: shift(from.rect, to.rect) }, { transform: "none" }], {
    duration: MOVE_MS,
    delay: Math.min(order, STAGGER_LIMIT) * STAGGER_MS,
    easing: GLIDE,
    fill: "backwards",
  });
  running.push(motion);
  motion.onfinish = () => {
    if (covers) reveal(to.node);
    ghost.remove();
  };
};
const slide = (from: Seen, to: Seen): void => {
  running.push(to.node.animate([{ transform: shift(from.rect, to.rect) }, { transform: "none" }], { duration: MOVE_MS, easing: GLIDE }));
  to.node.style.transformOrigin = "0 0";
};
const lunge = (root: HTMLElement, attacker: Seen, strike: Strike): void => {
  const target = root.querySelector(`.half.s${other(strike.side)} .${strike.slot}`)?.getBoundingClientRect();
  if (!target) return;
  const { rect, node } = attacker;
  const x = (target.x + target.width / 2 - rect.x - rect.width / 2) * 0.45;
  const y = (target.y + target.height / 2 - rect.y - rect.height / 2) * 0.45;
  const ghost = ghostOf(node, rect, null);
  layer.append(ghost);
  node.style.visibility = "hidden";
  hidden.push(node);
  const motion = ghost.animate([{ transform: "none", easing: "ease-in" }, { transform: `translate(${x}px,${y}px)`, offset: 0.45, easing: "ease-out" }, { transform: "none" }], { duration: STRIKE_MS });
  running.push(motion);
  motion.onfinish = () => {
    reveal(node);
    ghost.remove();
  };
};
const popPoints = (root: HTMLElement, before: readonly number[], now: readonly number[]): void =>
  now.forEach((points, side) => {
    const node = root.querySelector(`.half.s${side} .timeline strong`);
    if (node && points > (before[side] ?? points)) running.push(node.animate([{ transform: "scale(1.7)" }, { transform: "none" }], { duration: MOVE_MS, easing: GLIDE }));
  });

type Scene = { root: HTMLElement; html: string; state: State; pictures: Readonly<Record<string, string>>; animate: boolean; strike: Strike | null; fit: () => void };
export const redraw = ({ root, html, state, pictures, animate, strike, fit }: Scene): boolean => {
  settle();
  const before = animate ? lookAt(root) : new Map<string, Seen>();
  const oldPlaces = places.get(root.id);
  const oldPoints = drawnPoints.get(root.id) ?? [];
  const newPlaces = spotsOf(state);
  const newPoints = state.players.map((p) => p.points);
  root.innerHTML = html;
  fit();
  places.set(root.id, newPlaces);
  drawnPoints.set(root.id, newPoints);
  if (!before.size || !oldPlaces || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return false;

  const after = lookAt(root);
  const numbers = new Map(state.players.flatMap((p) => [...p.retreat, ...p.void, ...p.units.flatMap((u) => u.attached)]).map((c) => [c.uid, c.no]));
  const hosts = new Set(state.players.flatMap((p) => p.units.map((u) => u.card.uid)));
  const flights: Flight[] = [];
  const slides: [Seen, Seen][] = [];
  const stills = new Set<string>();
  for (const [uid, spot] of newPlaces) {
    const oldSpot = oldPlaces.get(uid);
    const from = oldSpot === undefined ? undefined : before.get(oldSpot);
    const to = after.get(spot);
    if (!from || !to || oldSpot === undefined) continue;
    const no = numbers.get(uid);
    if (oldSpot === spot) {
      if (samePlace(from.rect, to.rect)) continue;
      if (spot.startsWith("hand-")) slides.push([from, to]);
      else if (hosts.has(uid)) flights.push({ from, to, picture: null });
      continue;
    }
    if (isPile(spot)) stills.add(spot);
    flights.push({ from, to, picture: no === undefined ? null : (pictures[no] ?? "") });
  }
  for (const spot of stills) {
    const to = after.get(spot);
    if (!to) continue;
    const old = before.get(spot);
    if (old) {
      const still = ghostOf(old.node, to.rect, null);
      layer.append(still);
      const wait = still.animate([{ opacity: 1 }, { opacity: 1 }], { duration: MOVE_MS });
      running.push(wait);
      wait.onfinish = () => still.remove();
    } else {
      to.node.style.visibility = "hidden";
      hidden.push(to.node);
      const wait = to.node.animate([{ opacity: 0 }, { opacity: 0 }], { duration: MOVE_MS });
      running.push(wait);
      wait.onfinish = () => reveal(to.node);
    }
  }
  slides.forEach(([from, to]) => slide(from, to));
  flights.forEach(fly);
  const attacker = strike && after.get(`unit-${strike.uid}`);
  const attackerStays = strike !== null && oldPlaces.get(strike.uid) === newPlaces.get(strike.uid);
  if (strike && attacker && attackerStays) lunge(root, attacker, strike);
  popPoints(root, oldPoints, newPoints);
  return running.length > 0;
};
