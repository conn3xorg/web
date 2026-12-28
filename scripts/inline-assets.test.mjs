// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { inlineAssets } from "./inline-assets.mjs";

function dist(files) {
  const dir = mkdtempSync(join(tmpdir(), "inline-"));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, ".."), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  return dir;
}

const d = dist({
  "_astro/shared.js": `export const log = [];`,
  "_astro/a.js": `import { log } from "./shared.js"; log.push("a"); globalThis.ran = log;`,
  "_astro/b.js": `import { log } from "./shared.js"; log.push("b"); document.onclick = () => import("./big.js");`,
  "_astro/big.js": `export default 1;`,
  "_astro/print.css": `@media print{a{color:red}}\n`,
});

const page = `<head><link rel="stylesheet" href="/_astro/print.css" media="print"><script type="module" src="/_astro/a.js"></script></head><body><p>x</p><script type="module" src="/_astro/b.js"></script></body>`;

test("bundles a page's module scripts into one inline module, in order", async () => {
  const out = await inlineAssets(page, d);
  assert.doesNotMatch(out, /<script[^>]*\bsrc=/);
  const scripts = [...out.matchAll(/<script type="module">([\s\S]*?)<\/script>/g)];
  assert.equal(scripts.length, 1);
  // After the content, where the last one was.
  assert.ok(out.indexOf("<script") > out.indexOf("<p>x</p>"));
  const js = scripts[0][1];
  assert.ok(js.indexOf('"a"') < js.indexOf('"b"'), "a runs before b");
  assert.equal(js.match(/\[\]/g).length, 1, "shared module included once");
});

test("dynamic imports stay files, by absolute path", async () => {
  const out = await inlineAssets(page, d);
  assert.match(out, /import\("\/_astro\/big\.js"\)/);
  assert.doesNotMatch(out, /export default 1/);
});

test("print stylesheet goes inline", async () => {
  const out = await inlineAssets(page, d);
  assert.match(out, /<style media="print">@media print\{a\{color:red\}\}<\/style>/);
  assert.doesNotMatch(out, /<link rel="stylesheet"/);
});

test("print stylesheet that would end its <style> fails", async () => {
  const d2 = dist({ "_astro/p.css": `a::after{content:"</style>"}` });
  await assert.rejects(inlineAssets(`<link rel="stylesheet" href="/_astro/p.css" media="print">`, d2), /p\.css can't be inlined/);
});

test("a module that a dynamic import also imports stays one file", async () => {
  const d2 = dist({
    "_astro/s.js": `export const helper = () => 1; customElements.define("x-s", class extends HTMLElement {}); document.onclick = () => import("./ui.js");`,
    "_astro/ui.js": `import { helper } from "./s.js"; helper();`,
    "_astro/p.js": `globalThis.p = 1;`,
  });
  const out = await inlineAssets(`<body><script type="module" src="/_astro/p.js"></script><script type="module" src="/_astro/s.js"></script></body>`, d2);
  const js = out.match(/<script type="module">([\s\S]*?)<\/script>/)[1];
  assert.match(js, /import"\/_astro\/s\.js"/);
  assert.doesNotMatch(js, /x-s/);
  assert.match(js, /globalThis\.p=1/);
});

test("a page with neither is unchanged", async () => {
  const html = "<head></head><body><script>a()</script></body>";
  assert.equal(await inlineAssets(html, d), html);
});
