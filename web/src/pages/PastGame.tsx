import type { ComponentChildren } from "preact";
import type { Result } from "../../../src/match/schema.js";

export const resultLabel: Record<Result, string> = { win: "Menang", loss: "Kalah", draw: "Seri" };

type PastGameProps = { result: Result; score?: string; mine: string; foe: string; facts: string[]; notes?: string; children?: ComponentChildren };

export const PastGame = ({ result, score, mine, foe, facts, notes, children }: PastGameProps) => (
  <>
    <strong class={result === "win" ? "ok" : undefined}>
      {resultLabel[result]} {score}
    </strong>
    <div class="decknames">
      <b>lawan {foe}</b>
      <span class="soft">pakai {mine}</span>
    </div>
    <span class="soft when">{facts.join(", ")}</span>
    {children}
    {notes && <p class="soft remark">{notes}</p>}
  </>
);
