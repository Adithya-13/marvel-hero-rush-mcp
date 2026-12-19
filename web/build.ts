import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { build } from "esbuild";

const root = new URL("../", import.meta.url);
const at = (path: string): URL => new URL(path, root);

await mkdir(at("public/data/"), { recursive: true });
await build({
  entryPoints: { app: at("web/src/main.tsx").pathname, "duel-worker": at("web/src/play/duelWorker.ts").pathname },
  outdir: at("public/").pathname,
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  jsx: "automatic",
  jsxImportSource: "preact",
});
await mkdir(at("public/fonts/"), { recursive: true });
const fonts = [
  "barlow/files/barlow-latin-400-normal.woff2",
  "barlow/files/barlow-latin-600-normal.woff2",
  "barlow-condensed/files/barlow-condensed-latin-700-normal.woff2",
  "barlow-condensed/files/barlow-condensed-latin-800-italic.woff2",
];
await Promise.all(fonts.map((path) => copyFile(at(`node_modules/@fontsource/${path}`), at(`public/fonts/${path.split("/").at(-1)}`))));
await Promise.all(
  ["index.html", "privasi.html", "style.css", "play.css", "_headers"].map((name) => copyFile(at(`web/${name}`), at(`public/${name}`))),
);
const cards: unknown = JSON.parse(await readFile(at("data/cards.json"), "utf8"));
await writeFile(at("public/data/cards.json"), JSON.stringify(cards));
await copyFile(at("data/rules.txt"), at("public/data/rules.txt"));
