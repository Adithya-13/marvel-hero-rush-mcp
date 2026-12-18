export const searchRules = (rules: string, query: string, limit: number): string[] => {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  return rules
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => terms.every((term) => line.toLowerCase().includes(term)))
    .slice(0, limit);
};
