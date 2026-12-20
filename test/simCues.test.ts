import { describe, expect, it } from "vitest";
import type { LogEntry } from "../src/sim/model.js";
import { callFact, clashFact, coverBadge, reachBadge } from "../web/src/play/advice.js";
import { cuesOf, tensionOf } from "../web/src/play/cues.js";
import { quick } from "../src/sim/bot.js";
import { begin, choose, newState } from "../src/sim/session.js";
import { BU, DOOM, cards, covered, scene, side, unitOf } from "./scene.js";

const LOW = "SD03-013";
const HIGH = [...cards.values()].find((c) => c.level === 4 && c.no.startsWith("SD03"))?.no ?? "";
const entry = (tone: LogEntry["tone"], who: 0 | 1, extra: Partial<LogEntry> = {}): LogEntry => ({ turn: 1, side: who, tone, text: "", ...extra });

describe("suara ngikutin kejadian di game", () => {
  it("game beneran bunyiin semua jenis kejadian penting dan ditutup suara akhir", () => {
    const logs: LogEntry[] = [];
    const s = begin(newState({ seed: 7, decks: [BU, DOOM], names: ["Lu", "Bot"], first: 0 }), cards, (e) => logs.push(e));
    while (s.decision) choose(s, quick(s, 7));
    const heard = new Set(logs.flatMap((e) => cuesOf([e], null, 0)));
    for (const cue of ["place", "draw", "swing", "hit", "fall", "point", "foePoint", "turn"] as const) expect(heard.has(cue), cue).toBe(true);
    expect(["win", "lose", "tie"]).toContain(cuesOf(logs, null, 0).at(-1));
  });

  it("poin dan menang dibedain dari sisi pemain", () => {
    expect(cuesOf([entry("point", 0)], null, 0)).toEqual(["point"]);
    expect(cuesOf([entry("point", 0)], null, 1)).toEqual(["foePoint"]);
    expect([cuesOf([entry("win", 0)], null, 0), cuesOf([entry("win", 0)], null, 1), cuesOf([entry("win", 0, { text: "Seri: habis" })], null, 0)]).toEqual([["win"], ["lose"], ["tie"]]);
  });

  it("kejadian kembar nggak numpuk dan panjangnya dibatasin", () => {
    expect(cuesOf([entry("effect", 0), entry("effect", 1)], null, 0)).toEqual(["effect"]);
    const many = Array.from({ length: 20 }, (_, i) => entry(i % 2 ? "effect" : "point", 0));
    expect(cuesOf([...many, entry("win", 0)], null, 0)).toHaveLength(6);
    expect(cuesOf([...many, entry("win", 0)], null, 0).at(-1)).toBe("win");
  });

  it("musik makin tegang pas ada yang mau menang", () => {
    expect([[0, 3], [4, 0], [2, 8]].map(tensionOf)).toEqual([0, 1, 2]);
  });
});

describe("bantuan mutusin langkah", () => {
  const handUid = (s: ReturnType<typeof scene>): number => side(s, 0).hand[0]?.uid ?? -1;

  it("badge jangkauan ngikutin tempat dan nggak ngubah game", () => {
    const s = scene({ hand: [LOW] }, { field: [{ no: LOW, place: "FRONT" }] });
    const before = JSON.stringify(s.game.state);
    const range = cards.get(LOW)?.range ?? 0;
    expect(reachBadge(s.game, 0, handUid(s), "FRONT")).toBe(range >= 3 ? "Nyampe semua" : range === 2 ? "Sampe WING" : "Sampe FRONT");
    expect(reachBadge(s.game, 0, handUid(s), "BACK")).toBe(range >= 3 ? "Sampe FRONT" : "Nggak nyampe");
    expect(reachBadge(s.game, 0, handUid(s), "BASE")).toBe("");
    expect(JSON.stringify(s.game.state)).toBe(before);
  });

  it("ngasih alasan kenapa kartu belum bisa dipanggil", () => {
    expect(HIGH).not.toBe("");
    const s = scene({ hand: [HIGH], field: covered(1) }, {});
    const card = side(s, 0).hand[0];
    if (!card) throw new Error("Tangan kosong");
    expect(callFact(s.game, 0, card, false, 3)).toBe("butuh korban total Lv4, lu baru punya Lv1");
    expect(callFact(s.game, 0, card, false, 0)).toBe("jatah panggil udah abis");
  });

  it("ngasih tau akibat kalau serangan dibiarin", () => {
    const s = scene({}, { field: [{ no: LOW, place: "FRONT" }] });
    const attacker = unitOf(s, 1, LOW).card.uid;
    expect(clashFact(s.game, 0, { uid: attacker, side: 1, place: "FRONT" })).toBe("Kalau dibiarin, lawan dapet 1 Rush Point.");
    expect(clashFact(s.game, 0, null)).toBe("");
    const full = scene({ hand: [LOW] }, { field: [{ no: LOW, place: "FRONT" }] });
    expect(coverBadge(full.game, 0, handUid(full), "FRONT", { uid: unitOf(full, 1, LOW).card.uid, side: 1, place: "FRONT" })).toBe("Seri");
  });
});
