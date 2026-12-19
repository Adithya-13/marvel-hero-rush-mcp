import { useEffect, useState } from "preact/hooks";
import type { Card } from "../../../src/cards/schema.js";
import { duelsFor, type DuelResult, type Entrant } from "../../../src/sim/duel.js";
import type { DuelOrder } from "./duelWorker.js";

export type Simulation = { mine: Entrant; foes: Entrant[]; total: number; results: DuelResult[]; state: "running" | "done" | "stopped" | "failed" };

const MOST_WORKERS = 8;
const REPLAY_PREFIX = "simulasi-";

let current: Simulation | null = null;
let workers: Worker[] = [];
const listeners = new Set<() => void>();

const update = (next: Simulation): void => {
  current = next;
  listeners.forEach((listener) => listener());
};
const finish = (state: Simulation["state"]): void => {
  workers.forEach((worker) => worker.terminate());
  workers = [];
  if (current) update({ ...current, state });
};

export const stopSimulation = (): void => finish("stopped");

export const startSimulation = (catalog: Card[], mine: Entrant, foes: Entrant[], games: number): void => {
  workers.forEach((worker) => worker.terminate());
  const waiting = duelsFor(mine, foes, games, Math.floor(Math.random() * 2 ** 31));
  update({ mine, foes, total: waiting.length, results: [], state: "running" });
  const size = Math.min(waiting.length, MOST_WORKERS, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
  workers = Array.from({ length: size }, () => new Worker("/duel-worker.js", { type: "module" }));
  workers.forEach((worker) => {
    const send = (order: DuelOrder): void => worker.postMessage(order);
    const next = (): void => {
      const duel = waiting.shift();
      if (duel) send({ duel });
    };
    worker.onmessage = ({ data }: MessageEvent<DuelResult>): void => {
      if (!current) return;
      update({ ...current, results: [...current.results, data] });
      if (current.results.length === current.total) finish("done");
      else next();
    };
    worker.onerror = (): void => finish("failed");
    send({ catalog });
    next();
  });
};

export const useSimulation = (): Simulation | null => {
  const [shown, setShown] = useState(current);
  useEffect(() => {
    const listener = (): void => setShown(current);
    listeners.add(listener);
    listener();
    return () => void listeners.delete(listener);
  }, []);
  return shown;
};

export const simulatedGamePath = (index: number): string => `#/main/${REPLAY_PREFIX}${index}`;
export const isSimulatedGame = (id: string): boolean => id.startsWith(REPLAY_PREFIX);
export const simulatedGame = (id: string): DuelResult | undefined => current?.results[Number(id.slice(REPLAY_PREFIX.length))];
