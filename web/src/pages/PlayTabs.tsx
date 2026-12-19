const tabs = [
  { page: "main", label: "Lawan bot" },
  { page: "simulasi", label: "Simulasi" },
  { page: "temen", label: "Lawan temen" },
  { page: "catatan", label: "Catatan match" },
] as const;

export const PlayTabs = ({ current }: { current: (typeof tabs)[number]["page"] }) => (
  <nav class="opts" aria-label="Bagian Main">
    {tabs.map(({ page, label }) => (
      <a class="opt" href={`#/${page}`} aria-current={page === current ? "page" : undefined}>
        {label}
      </a>
    ))}
  </nav>
);
