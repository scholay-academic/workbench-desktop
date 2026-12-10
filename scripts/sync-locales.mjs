// Copy the main repository's catalogues (locales/zh.json, locales/ja.json) here unchanged:
// npm run sync:locales -- <main repository>
import fs from "node:fs";
import path from "node:path";

const main = process.argv[2];
if (!main) {
  console.error("Usage: npm run sync:locales -- <main repository>");
  process.exit(1);
}
const here = path.resolve(path.dirname(new URL(import.meta.url).pathname), "..");
for (const name of ["zh.json", "ja.json"]) {
  fs.copyFileSync(path.join(main, "locales", name), path.join(here, "locales", name));
  console.log(`locales/${name} from ${path.join(main, "locales", name)}`);
}
