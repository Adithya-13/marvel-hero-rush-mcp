import { z } from "zod";

const side = z.union([z.literal(0), z.literal(1)]);
const deckText = z
  .string()
  .max(1500)
  .regex(/^[A-Z0-9-]+x[1-9]( [A-Z0-9-]+x[1-9])*$/);

export const gameRecordSchema = z.object({
  setup: z.object({
    seed: z.number().int(),
    decks: z.tuple([deckText, deckText]),
    names: z.tuple([z.string().max(40), z.string().max(40)]),
    first: side,
    freeHand: side.optional(),
  }),
  choices: z.array(z.object({ id: z.string().max(80) })).max(4000),
});

export const savedGameSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{8,40}$/),
  myDeck: z.string().trim().min(1).max(100),
  foeDeck: z.string().trim().min(1).max(100),
  outcome: z.enum(["win", "loss", "draw"]),
  myPoints: z.number().int().min(0).max(30),
  foePoints: z.number().int().min(0).max(30),
  turns: z.number().int().min(0).max(500),
  wentFirst: z.boolean(),
  record: gameRecordSchema,
});

export type SavedGame = z.infer<typeof savedGameSchema>;
export type GameSummary = Omit<SavedGame, "record"> & { playedAt: string };

export const cardNumbersIn = (deck: string): string[] => deck.split(" ").map((entry) => entry.slice(0, entry.lastIndexOf("x")));
