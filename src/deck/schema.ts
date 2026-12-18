import { z } from "zod";

export const cardListSchema = z.object({
  name: z.string().min(1).max(100),
  entries: z.array(z.object({ cardNo: z.string(), count: z.number().int().positive().max(99) })).max(100),
});

export type CardList = z.infer<typeof cardListSchema>;
