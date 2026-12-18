import { appendFile, mkdir, writeFile } from "node:fs/promises";
import { buildCatalog } from "./normalize.js";
import { fetchAllCards } from "./officialApi.js";

const outputDirectory = new URL("../../data/", import.meta.url);

const writeJson = (fileName: string, value: unknown) =>
  writeFile(new URL(fileName, outputDirectory), `${JSON.stringify(value, null, 2)}\n`);

const english = await fetchAllCards("en");
const indonesian = await fetchAllCards("id");
const { cards, conflicts } = buildCatalog(english, indonesian);

await mkdir(outputDirectory, { recursive: true });
await writeJson("cards.json", cards);
await writeJson("sync-report.json", {
  received: { en: english.length, id: indonesian.length },
  uniqueCharacters: cards.length,
  missingIndonesian: cards.filter((card) => !card.name.id).map((card) => card.cardNo),
  incomplete: cards
    .filter((card) => card.color === null || card.level === null || card.power === null || card.range === null)
    .map((card) => card.cardNo),
  conflicts,
});

await appendFile(new URL("rules.txt", outputDirectory), "");

console.log(`cards=${cards.length} conflicts=${conflicts.length}`);
