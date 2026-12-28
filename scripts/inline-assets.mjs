// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Puts a page's own small files into the page: its module scripts, bundled
// into one inline module, and its print stylesheet, as a <style>. Each was a
// request of a few KB that Lighthouse's mobile run makes before the largest
// paint; seven of them, one chained behind another, held every docs page's
// largest paint about 300 ms behind its first. The CSS is inline for the
// same reason (build.inlineStylesheets). Dynamic imports, such as search's
// 97 KB UI, stay files and load when they did, as do the modules they import.
// Run it before csp.mjs, which hashes what this inlines.
//
//   node scripts/inline-assets.mjs <distDir>

import { build } from "esbuild";
import { readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";

function* htmlFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(path);
    else if (entry.name.endsWith(".html")) yield path;
  }
}

const MODULE = /<script type="module" src="(\/[^"]+\.js)"><\/script>/g;
const PRINT = /<link rel="stylesheet" href="(\/[^"]+\.css)" media="print">/g;

// esbuild, with relative imports a file makes at run time, and those of
// keep, left as files at their URL.
async function esb(dist, contents, keep) {
  const later = new Set();
  const out = await build({
    stdin: { contents, resolveDir: dist, loader: "js" },
    absWorkingDir: dist,
    bundle: true,
    format: "esm",
    minify: true,
    write: false,
    metafile: true,
    logLevel: "silent",
    plugins: [
      {
        name: "files-stay-files",
        setup(b) {
          b.onResolve({ filter: /^\./ }, (a) => {
            const file = resolve(a.resolveDir, a.path);
            if (a.kind === "dynamic-import") later.add(file);
            return a.kind === "dynamic-import" || keep.has(file) ? { path: "/" + relative(dist, file), external: true } : undefined;
          });
        },
      },
    ],
  });
  const inputs = Object.keys(out.metafile.inputs).filter((i) => i !== "<stdin>").map((i) => resolve(dist, i));
  return { js: out.outputFiles[0].text.trim(), later, inputs };
}

/** One module that runs srcs (paths under dist) as the page did. */
export async function bundle(dist, srcs) {
  // esbuild reports paths by real path, so a symlinked dist resolves too.
  dist = realpathSync(dist);
  const entry = srcs.map((s) => `import ${JSON.stringify("." + s)};`).join("\n");
  let r = await esb(dist, entry, new Set());
  // A file loaded at run time that imports a module from the bundle would
  // load a second copy of it, which runs again (search's UI imports from
  // search's script). Those modules stay files, so there's one copy.
  const keep = new Set();
  for (const file of r.later) for (const i of (await esb(dist, `import ${JSON.stringify(file)};`, new Set())).inputs) if (i !== file) keep.add(i);
  if (keep.size) r = await esb(dist, entry, keep);
  // Text that would end or comment out the element can't go inline.
  if (/<\/script|<!--/i.test(r.js)) throw new Error(`inline-assets: ${srcs.join(", ")} can't be inlined`);
  return r.js;
}

/** html with its module scripts and print stylesheets inline. */
export async function inlineAssets(html, dist, cache = new Map()) {
  const srcs = [...html.matchAll(MODULE)].map((m) => m[1]);
  if (srcs.length) {
    const key = srcs.join(" ");
    if (!cache.has(key)) cache.set(key, bundle(dist, srcs));
    const js = await cache.get(key);
    // Module scripts all run after parsing, so moving them into one
    // changes when they run only slightly: modules that stay files, such
    // as search's script, are imports of the bundle, and imports run
    // first, so those run before the inlined ones instead of in page
    // order. The last script's place keeps the bundle after the content.
    let left = srcs.length;
    html = html.replace(MODULE, () => (--left ? "" : `<script type="module">${js}</script>`));
  }
  return html.replace(PRINT, (_, href) => {
    const css = readFileSync(join(dist, href), "utf8").trim();
    // Text that would end the element can't go inline.
    if (/<\/style/i.test(css)) throw new Error(`inline-assets: ${href} can't be inlined`);
    return `<style media="print">${css}</style>`;
  });
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dist] = process.argv.slice(2);
  const cache = new Map();
  let n = 0;
  for (const file of htmlFiles(dist)) {
    const html = readFileSync(file, "utf8");
    const out = await inlineAssets(html, dist, cache);
    if (out !== html) {
      writeFileSync(file, out);
      n++;
    }
  }
  console.log(`inline-assets: ${n} pages, ${cache.size} script bundles`);
}
