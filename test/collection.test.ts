import { describe, expect, it } from "vitest";
import { parseCardList } from "../src/collection/parse.js";

describe("pasted card lists", () => {
  it.each([
    ["3 BP02-071", "BP02-071", 3],
    ["BP02-071 x3", "BP02-071", 3],
    ["3x bp02-071", "BP02-071", 3],
    ["BP02-071: 2", "BP02-071", 2],
    ["- 2 SD03 002 [Wing Gust] Falcon", "SD03-002", 2],
    ["SD03-002", "SD03-002", 1],
    ["| 4 | BP01\u2013063 |", "BP01-063", 4],
  ])("reads %j", (line, cardNo, quantity) => {
    expect(parseCardList(line)).toEqual({ entries: [{ cardNo, quantity }], unread: [] });
  });

  it("adds repeated cards and keeps lines it cannot read", () => {
    expect(parseCardList("2 BP02-071\n\nBP02-071\nTIDAK TERBACA: kartu kiri bawah\n0 SD03-002\n3 BP02-071 Lv3 Power 4500")).toEqual({
      entries: [{ cardNo: "BP02-071", quantity: 3 }],
      unread: ["TIDAK TERBACA: kartu kiri bawah", "0 SD03-002", "3 BP02-071 Lv3 Power 4500"],
    });
  });

  it("does not read part of a longer number", () => {
    expect(parseCardList("BP02-0711").entries).toEqual([]);
  });
});
