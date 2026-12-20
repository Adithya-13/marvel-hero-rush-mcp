import type { Card } from "./schema.js";

type Correction = {
  power?: number;
  range?: number;
  name?: string;
  effect?: string;
};

const indonesianCorrections: Record<string, Correction> = {
  "BP01-003": { name: "[Thunder Ally] Thor" },
  "BP01-004": { name: "[Never Back Down] Hulk" },
  "BP02-013": {
    effect:
      "[UNIQUE]\n[AUTO FRONT] Kartu ini mendapat Power +X000. X adalah jumlah kartu di FIELD Anda yang memiliki Trait [Machine].\n[ACTI FIELD / TWICE PER TURN] Kembalikan 1 karakter dari RETREAT Anda ke bagian bawah deck. Jika dilakukan, kartu ini mendapat R +1 pada giliran ini.",
  },
  "BP02-024": {
    effect:
      "[UNIQUE]\n[COUNTER·ACTI HAND] Jika jumlah kartu di tangan Anda adalah 4, tempatkan kartu ini dari tangan ke FIELD Anda. Jika dilakukan, kembalikan 1 dari karakter Lv4 Anda dan yang memiliki Trait [Fantastic Four] selain kartu ini dari FIELD ke tangan Anda.\n[TRIG FIELD] Saat kartu ini masuk ke FIELD, 1 karakter Lv4 atau lebih rendah di BATTLE lawan mendapat Power -2000 pada giliran ini.",
  },
  "BP02-028": {
    range: 0,
    effect:
      "[BLOCK]\n[TRIG FIELD / ONCE PER TURN] Saat kartu ini melakukan BATTLE-BASE Move, kartu ini mendapat Power +X pada giliran ini. X adalah Power 1 karakter Lv1 di VOID Anda.",
  },
  "BP02-043": {
    effect:
      "[UNIQUE]\n[TRIG BATTLE / ONCE PER TURN] Saat kartu ini menyerang, Anda dapat mengembalikan 1 karakter di BATTLE Anda selain kartu ini ke bagian bawah deck. Jika dilakukan, Tunjukkan kartu teratas deck Anda. Jika namanya berbeda dari semua karakter di BATTLE Anda, tempatkan kartu tersebut ke BATTLE Anda.",
  },
  "BP02-045": {
    effect:
      "[TRIG BATTLE] Saat kartu ini dipanggil ke FIELD, Anda dapat Prune 1 kartu dari tangan Anda. Jika dilakukan, Pasang 1 karakter dari RETREAT Anda yang memiliki Trait [Asgard] ke kartu ini.",
  },
  "BP02-057": {
    effect:
      "[UNIQUE]\n[AUTO BATTLE] Jika jumlah karakter di BATTLE Anda lebih sedikit daripada karakter di BATTLE lawan, kartu ini mendapat R +1.\n[TRIG BATTLE] Saat kartu ini dipanggil ke FIELD, jika ada karakter di BASE Anda yang memiliki Trait [Human], RETREAT 1 karakter di BATTLE lawan yang memiliki R4 atau lebih. Jika dilakukan, kartu ini mendapat R -1 pada giliran ini.",
  },
  "BP02-060": {
    effect:
      "[TRIG RETREAT] Saat kartu ini dari FIELD masuk ke RETREAT, Anda dapat membuang kartu teratas dari deck Anda. Jika dilakukan, kembalikan kartu ini dari RETREAT ke bagian atas deck.",
  },
  "BP02-075": {
    name: "[The Conqueror] Kang",
    effect:
      "[UNIQUE]\n[AUTO FIELD] Jika ada 7 karakter atau lebih di VOID Anda, kartu ini mendapatkan kemampuan [DOUBLE ATTACK].\n[ACTI HAND] Jika ada 5 karakter atau lebih di VOID Anda, tempatkan kartu ini dari tangan ke FIELD Anda.",
  },
  "BP02-088": {
    effect:
      "[TRIG BATTLE / ONCE PER TURN] Saat kartu ini menyerang, Anda dapat Prune 1 karakter dari RETREAT Anda. Jika dilakukan, 1 karakter di BATTLE lawan mendapat Power -X pada giliran ini. X adalah Power kartu ini.",
  },
  "BP02-095": {
    effect:
      "[BLOCK]\n[AUTO BATTLE] Selama giliran Anda, jika jumlah kartu di tangan Anda adalah 5 atau kurang, kartu ini mendapat R +X. X adalah jumlah kartu di tangan Anda.\n[AUTO BATTLE] Selama giliran lawan, jika jumlah kartu di tangan Anda adalah 5 atau kurang, kartu ini mendapat Power +X000. X adalah jumlah kartu di tangan Anda.",
  },
  "BP02-098": { power: 2500 },
  "SP01-054": { name: "[Spider-Archenemy] Lasher" },
  "SP01-081": { name: "[Spider-Archenemy] Mr. Negative" },
};

const englishCorrections: Record<string, Correction> = {
  "SP01-065": {
    effect:
      "UNIQUE\nTRIG【FIELD】:When you attach this card to a character on the field, you move 1 of your characters with 【Web】 in their features from RETREAT or VOID back to your HAND.\nACTI【HAND】:If you have any Weaknesses, you prune 5 of your characters with 【Web】 in their features in RETREAT. If you do, you place this card from HAND onto your BATTLE and retreat 1 of your opponent's characters on the field.",
  },
};

const correctionsByLanguage = { en: englishCorrections, id: indonesianCorrections } as const;

export const correctCard = (card: Card, language: "en" | "id"): Card => {
  const correction = correctionsByLanguage[language][card.cardNo];
  if (!correction) return card;
  return {
    ...card,
    power: correction.power ?? card.power,
    range: correction.range ?? card.range,
    name: correction.name ? { ...card.name, [language]: correction.name } : card.name,
    effect: correction.effect ? { ...card.effect, [language]: correction.effect } : card.effect,
  };
};
