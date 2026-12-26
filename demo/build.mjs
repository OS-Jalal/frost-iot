// Turns the built app into a static demo (dist-demo/) with a fake API in the browser.
// Run after `npm run build:web`.
import { cp, copyFile, readFile, rm, writeFile } from "node:fs/promises";

const out = "dist-demo";
await rm(out, { recursive: true, force: true });
await cp("server/public", out, { recursive: true, filter: (path) => !/\.(php|htaccess)$/.test(path) });
await copyFile("demo/mock.js", `${out}/mock.js`);
await copyFile("docs/visual/Cabinet-home.png", `${out}/og.png`);

for (const [page, src] of [["index.html", "./mock.js"], ["liquid/index.html", "../mock.js"], ["liquid/en.html", "../mock.js"]]) {
  const html = await readFile(`${out}/${page}`, "utf8");
  // A classic script, so it replaces fetch before the app's module scripts run.
  const next = html.replace('<meta charset="', `<script src="${src}"></script><meta charset="`);
  if (next === html) throw Error(`no place for the demo script in ${page}`);
  await writeFile(`${out}/${page}`, next);
}
