const tabs = [
  { page: "deck", label: "Deck" },
  { page: "koleksi", label: "Koleksi" },
] as const;

export const DeckTabs = ({ current }: { current: (typeof tabs)[number]["page"] }) => (
  <nav class="halves" aria-label="Bagian Deck">
    {tabs.map(({ page, label }) => (
      <a class="opt" href={`#/${page}`} aria-current={page === current ? "page" : undefined}>
        {label}
      </a>
    ))}
  </nav>
);
