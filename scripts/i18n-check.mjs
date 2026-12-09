// Every string the application passes to t() is translated into Chinese and Japanese, in the main repository's
// catalogues (locales/zh.json, ja.json, copied unchanged) or in the application's own (locales/app/). The
// application's own hold no string that no source uses and none the main catalogues already have, and their
// placeholders match. Strings the engine sends (its messages, a confirmation's text) are the main catalogues'.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => JSON.parse(fs.readFileSync(path.join(root, f), "utf8"));
const main = { zh: read("locales/zh.json"), ja: read("locales/ja.json") };
const own = { zh: read("locales/app/zh.json"), ja: read("locales/app/ja.json") };
// Strings that reach t() through a variable.
const dynamic = ["The engine stopped", "The engine could not be reached"];

const files = fs
  .readdirSync(path.join(root, "src"), { recursive: true })
  .map(String)
  .filter((f) => f.endsWith(".ts"))
  .map((f) => path.join(root, "src", f));
const used = new Set(dynamic);
for (const f of files) {
  const text = fs.readFileSync(f, "utf8");
  for (const m of text.matchAll(/\bt\(\s*"((?:[^"\\]|\\.)*)"/g)) used.add(JSON.parse(`"${m[1]}"`));
}
const holes = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(",");
const problems = [];
for (const lang of ["zh", "ja"]) {
  for (const s of used) {
    const tr = own[lang][s] ?? main[lang][s];
    if (tr === undefined) problems.push(`${lang}: no translation for "${s}"`);
    else if (holes(tr) !== holes(s)) problems.push(`${lang}: placeholders differ for "${s}"`);
  }
  for (const s of Object.keys(own[lang])) {
    if (!used.has(s)) problems.push(`${lang}: locales/app holds "${s}", which no source uses`);
    if (s in main[lang]) problems.push(`${lang}: locales/app holds "${s}", which the main catalogue has`);
  }
}
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log(`i18n: ${used.size} strings, each in zh and ja`);
