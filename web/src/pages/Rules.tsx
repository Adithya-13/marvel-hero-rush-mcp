import { useMemo, useState } from "preact/hooks";
import { searchRules } from "../../../src/rules/search.js";

const examples = ["BASE", "retreat", "counter", "unique", "block", "deck"];
const limit = 40;

const escapeForPattern = (term: string): string => term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const Highlighted = ({ line, terms }: { line: string; terms: string[] }) => {
  const pattern = new RegExp(`(${terms.map(escapeForPattern).join("|")})`, "gi");
  return (
    <li>
      {line.replace(/^#+\s*/, "").split(pattern).map((part, index) => (index % 2 === 1 ? <mark>{part}</mark> : part))}
    </li>
  );
};

export const Rules = ({ rules }: { rules: string }) => {
  const [query, setQuery] = useState("");
  const terms = query.split(/\s+/).filter(Boolean);
  const found = useMemo(() => searchRules(rules, query, limit + 1), [rules, query]);
  return (
    <section class="stack">
      <h1 class="title">Buku aturan</h1>
      <input
        type="search"
        class="search"
        placeholder="Cari di buku aturan (bahasa Inggris)"
        aria-label="Cari aturan"
        value={query}
        onInput={(event) => setQuery(event.currentTarget.value)}
      />
      {terms.length === 0 ? (
        <div class="stack">
          <p class="soft">Isinya buku aturan resmi versi 1.03. Ketik kata kunci, atau coba salah satu ini:</p>
          <div class="opts">
            {examples.map((example) => (
              <button class="opt" onClick={() => setQuery(example)}>
                {example}
              </button>
            ))}
          </div>
        </div>
      ) : found.length === 0 ? (
        <p class="empty">Nggak ada aturan yang nyebut itu. Coba kata bahasa Inggris yang lebih pendek.</p>
      ) : (
        <div class="stack">
          <ul class="rules">
            {found.slice(0, limit).map((line) => (
              <Highlighted line={line} terms={terms} />
            ))}
          </ul>
          {found.length > limit && <p class="soft">Masih ada lagi. Tambah kata kunci biar lebih sempit.</p>}
        </div>
      )}
    </section>
  );
};
