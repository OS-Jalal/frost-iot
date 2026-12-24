// Builds the Persian page (index.html), then the English one (en.html) by translating the text in src/.
import { readFile } from "node:fs/promises";
import { build } from "vite";

const dictionary = JSON.parse(await readFile("src/en.json", "utf8"));
const missing = new Set();
const persian = /[\u0621-\u06ff][\u0600-\u06ff\u200c ]*/g;

function translate(code) {
  return code
    .replace(persian, (run) => {
      const text = run.trim();
      if (!(text in dictionary)) missing.add(text);
      return (dictionary[text] ?? text) + run.slice(text.length);
    })
    .replaceAll("fa-IR", "en-GB")
    .replaceAll('dir="rtl"', 'dir="ltr"')
    .replaceAll("،", ",");
}

const english = {
  name: "frost-english",
  enforce: "pre",
  transform: (code, id) => (/\/src\/\w+\.tsx?$/.test(id) ? translate(code) : null),
};

await build({ build: { emptyOutDir: true } });
await build({
  plugins: [english],
  build: { emptyOutDir: false, rollupOptions: { input: "en.html" } },
});
if (missing.size) console.log("No translation for:", [...missing]);
