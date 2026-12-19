export type ParsedList = { entries: { cardNo: string; quantity: number }[]; unread: string[] };

const cardNumber = /(?<![A-Za-z0-9])([A-Za-z]{2}\d{2})\s*[-\u2013_ ]?\s*(\d{3})(?!\d)/;
const maxPerLine = 99;

const quantityIn = (rest: string): number | null => {
  const numbers = rest.match(/\d+/g) ?? [];
  if (numbers.length === 0) return 1;
  const value = Number(numbers[0]);
  return numbers.length === 1 && value >= 1 && value <= maxPerLine ? value : null;
};

export const parseCardList = (text: string): ParsedList => {
  const totals = new Map<string, number>();
  const unread: string[] = [];
  for (const line of text.split(/[\n;]+/).map((raw) => raw.trim()).filter(Boolean)) {
    const found = cardNumber.exec(line);
    const quantity = found ? quantityIn(line.replace(found[0], " ")) : null;
    if (!found || quantity === null) {
      unread.push(line);
      continue;
    }
    const cardNo = `${found[1]?.toUpperCase()}-${found[2]}`;
    totals.set(cardNo, (totals.get(cardNo) ?? 0) + quantity);
  }
  return { entries: [...totals].map(([cardNo, quantity]) => ({ cardNo, quantity })), unread };
};
