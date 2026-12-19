import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);
const at = (path: string): URL => new URL(path, root);

await mkdir(at("public/data/"), { recursive: true });
await build({
  entryPoints: [at("web/src/main.tsx").pathname],
  outfile: at("public/app.js").pathname,
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  jsx: "automatic",
  jsxImportSource: "preact",
});
await Promise.all(
  ["index.html", "privasi.html", "style.css", "_headers"].map((name) => copyFile(at(`web/${name}`), at(`public/${name}`))),
);
const cards: unknown = JSON.parse(await readFile(at("data/cards.json"), "utf8"));
await writeFile(at("public/data/cards.json"), JSON.stringify(cards));
await copyFile(at("data/rules.txt"), at("public/data/rules.txt"));
