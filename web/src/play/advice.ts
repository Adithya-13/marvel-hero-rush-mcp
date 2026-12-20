import { base, callable, clashOf, def, distanceBetween, findUnit, freePlaces, handLevel, keyword, level, payable, player, power, putUnit, range, settle, short } from "../../../src/sim/engine.js";
import { payments } from "../../../src/sim/flow.js";
import { SLOTS, other, type Card, type Game, type Place, type Side, type Unit } from "../../../src/sim/model.js";
import type { Clash } from "../../../src/room/clash.js";

export const plainName = (g: Game, card: Card): string => short(g, card).replace(/ \([^)]*\)$/, "");

const placedAt = (g: Game, me: Side, uid: number, place: Place): { trial: Game; unit: Unit } | null => {
  const trial: Game = { ...g, state: structuredClone(g.state), log: () => undefined };
  const mine = player(trial, me);
  const card = mine.hand.find((c) => c.uid === uid);
  const moving = findUnit(trial, uid);
  const blocker = place === "BASE" ? undefined : mine.units.find((u) => u.place === place && u !== moving);
  if (moving) {
    if (blocker) blocker.place = moving.place;
    moving.place = place;
  } else if (card) {
    mine.hand = mine.hand.filter((c) => c !== card);
    mine.units = mine.units.filter((u) => u !== blocker);
    putUnit(trial, me, card, place, true);
  }
  settle(trial);
  const unit = findUnit(trial, uid);
  return unit ? { trial, unit } : null;
};

export const reachBadge = (g: Game, me: Side, uid: number, place: Place): string => {
  if (place === "BASE") return "";
  const placed = placedAt(g, me, uid, place);
  if (!placed) return "";
  const { trial, unit } = placed;
  const reached = SLOTS.filter((slot) => distanceBetween(trial, unit, slot, player(trial, other(me)).units.find((u) => u.place === slot)) <= range(trial, unit));
  if (reached.length === SLOTS.length) return "Nyampe semua";
  if (reached.some((slot) => slot === "WING_L" || slot === "WING_R")) return "Sampe WING";
  return reached.includes("FRONT") ? "Sampe FRONT" : reached.length ? "Sampe BACK" : "Nggak nyampe";
};

const verdict = (mine: number, theirs: number): string => (mine > theirs ? "Menang" : mine === theirs ? "Seri" : "Kalah");
const fightNow = (g: Game, clash: Clash | null): Clash | null => {
  const live = clashOf(g);
  return live ? { uid: live.attacker.card.uid, side: live.attacker.side, place: live.target.slot } : clash;
};
export const coverBadge = (g: Game, me: Side, uid: number, place: Place, clash: Clash | null): string => {
  const fight = fightNow(g, clash);
  if (!fight) return reachBadge(g, me, uid, place);
  if (fight.side === me || fight.place !== place) return "";
  const placed = placedAt(g, me, uid, place);
  const attacker = placed && findUnit(placed.trial, fight.uid);
  return placed && attacker ? verdict(power(placed.trial, placed.unit), power(placed.trial, attacker)) : "";
};

export const clashFact = (g: Game, me: Side, clash: Clash | null): string => {
  const fight = fightNow(g, clash);
  const attacker = fight && findUnit(g, fight.uid);
  if (!fight || !attacker) return "";
  const owner = (side: Side): string => (side === me ? "lu" : "lawan");
  const target = player(g, other(fight.side)).units.find((u) => u.place === fight.place);
  if (!target) return `Kalau dibiarin, ${owner(fight.side)} dapet ${keyword(g, attacker, "ONSLAUGHT") ? 2 : 1} Rush Point.`;
  const [hit, held] = [power(g, attacker), power(g, target)];
  if (hit === held) return `Kalau dibiarin, seri ${hit}, dua-duanya kalah.`;
  const loser = hit > held ? target : attacker;
  return `Kalau dibiarin, ${loser.faceDown ? "kartunya" : plainName(g, loser.card)} ${owner(loser.side)} kalah, ${Math.min(hit, held)} lawan ${Math.max(hit, held)}.`;
};

const priceFact = (g: Game, me: Side, card: Card, need: number): string => {
  const ways = payments(g, me, card, need);
  const [only] = ways;
  if (!only) {
    const open = player(g, me).units.filter((u) => !u.faceDown && payable(g, me, u));
    const owned = open.reduce((sum, u) => sum + level(g, u), 0) + base(g, me).filter((u) => u.faceDown).length;
    return owned < need ? `butuh korban total Lv${need}, lu baru punya Lv${owned}` : `nggak ada korban yang totalnya pas Lv${need}`;
  }
  if (ways.length > 1) return `bayar korban total Lv${need}, pilih abis ini`;
  const hidden = only.units.filter((u) => u.faceDown).length;
  return `ngorbanin ${[...only.units.filter((u) => !u.faceDown).map((u) => plainName(g, u.card)), ...(hidden ? [`${hidden} kartu tertutup`] : [])].join(" + ")}`;
};
export const callFact = (g: Game, me: Side, card: Card, canCall: boolean, callsLeft: number): string => {
  const need = handLevel(g, card);
  if (canCall) return need > 3 ? priceFact(g, me, card, need) : "";
  if (callsLeft <= 0) return "jatah panggil udah abis";
  if (!callable(g, card)) return "nggak bisa dipanggil biasa, lihat efeknya";
  if (need > 3) return priceFact(g, me, card, need);
  return freePlaces(g, me).length ? `${def(g, card).name.replace(/^\[[^\]]*\] ?/, "")} UNIQUE udah ada di FIELD` : "tempat lu udah penuh";
};
