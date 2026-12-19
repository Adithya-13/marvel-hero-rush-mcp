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

export const results = ["win", "loss", "draw"] as const;

export type Result = (typeof results)[number];

export type Match = {
  playedOn: string;
  deckName: string;
  opponentDeck: string;
  wentFirst: boolean;
  result: Result;
  keyMistake: KeyMistake;
  stuckCards: string[];
  notes: string;
};

export type LoggedMatch = Match & { id: number };
