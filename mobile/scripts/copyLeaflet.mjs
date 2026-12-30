// The map runs in a WebView without its own files, so Leaflet is kept as text.
// Run this after changing the version: node scripts/copyLeaflet.mjs
import { readFileSync, writeFileSync } from "node:fs";

const read = (name) =>
  readFileSync(
    new URL(`../node_modules/leaflet/dist/${name}`, import.meta.url),
    "utf8",
  );
const script = read("leaflet.js").replace(/\n\/\/# sourceMappingURL.*/, "");

writeFileSync(
  new URL("../src/map/leafletFiles.ts", import.meta.url),
  `export const leafletScript = ${JSON.stringify(script)};\n` +
    `export const leafletStyles = ${JSON.stringify(read("leaflet.css"))};\n`,
);
