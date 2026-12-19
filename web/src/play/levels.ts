import { decide, type BotOptions } from "../../../src/sim/bot.js";
import type { Session } from "../../../src/sim/session.js";

export type Level = "santai" | "normal" | "serius";

export const levels: readonly { id: Level; label: string; hint: string }[] = [
  { id: "santai", label: "Santai", hint: "Bot main cepat dan sering salah langkah. Cocok buat coba deck baru." },
  { id: "normal", label: "Normal", hint: "Bot mikir sebentar tiap langkah." },
  { id: "serius", label: "Serius", hint: "Bot mikir lebih dalam, jadi agak lama kalau di HP." },
];

export const effort: Record<Level, Omit<BotOptions, "seed">> = {
  santai: { rollouts: 1, horizon: 1, width: 4 },
  normal: { rollouts: 6, horizon: 2, width: 7 },
  serius: { rollouts: 16, horizon: 2, width: 10 },
};

export const levelOf = (stored: unknown): Level => levels.find(({ id }) => id === stored)?.id ?? "normal";

export const botChoice = (session: Session, level: Level, seed: number): string => decide(session, { ...effort[level], seed });
