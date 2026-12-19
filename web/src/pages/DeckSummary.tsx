import type { DeckCard } from "../../../src/deck/analyze.js";
import { deckRules } from "../../../src/deck/analyze.js";
import { problemsOf, sizeOf } from "../deck.js";

export const DeckSummary = ({ cards }: { cards: DeckCard[] }) => {
  const problems = problemsOf(cards);
  return (
    <div class="stack tight">
      <p>
        <b class="num">{sizeOf(cards)}</b> dari {deckRules.size} kartu
        {problems.length === 0 && <span class="ok">Deck sah, siap dipakai</span>}
      </p>
      {problems.length > 0 && (
        <ul class="problems">
          {problems.map((problem) => (
            <li>{problem}</li>
          ))}
        </ul>
      )}
    </div>
  );
};
