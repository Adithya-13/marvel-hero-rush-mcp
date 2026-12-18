export const keyMistakes = [
  "none",
  "stuck_hand",
  "positioning",
  "forgot_effect",
  "rules_misread",
  "resource_timing",
  "other",
] as const;

export type KeyMistake = (typeof keyMistakes)[number];

export type Match = {
  playedOn: string;
  deckName: string;
  opponentDeck: string;
  wentFirst: boolean;
  result: "win" | "loss";
  keyMistake: KeyMistake;
  stuckCards: string[];
  notes: string;
};
