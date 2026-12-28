// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Writes <dist>/_headers: the base headers plus one site-wide
// Content-Security-Policy that allows exactly the inline scripts and
// styles the build produced, by hash. Inline style attributes and event
// handler attributes can't be hashed into a header, so they fail the build.
//
//   node scripts/csp.mjs <distDir> <headersBaseFile> [--wasm]
//
// --wasm adds 'wasm-unsafe-eval' to script-src, which search needs to
// compile its WebAssembly index reader. It doesn't allow eval().
// --style-attrs allows style="" attributes (style-src-attr), which the docs
// theme puts on icons; <style> elements and scripts stay hash-only.
// --badges allows images from conn3x.org, for the circuit grade badges.

import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parse } from "parse5";

const MAX_LINE = 2000;

export function* htmlFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(path);
    else if (entry.name.endsWith(".html")) yield path;
  }
}

function* elements(node) {
  if (node.tagName) yield node;
  // <template> keeps its children in a separate fragment.
  for (const child of node.content?.childNodes ?? []) yield* elements(child);
  for (const child of node.childNodes ?? []) yield* elements(child);
}

const attr = (el, name) => el.attrs.find((a) => a.name === name)?.value;
const text = (el) => el.childNodes.map((c) => c.value ?? "").join("");
const hash = (s) => `'sha256-${createHash("sha256").update(s).digest("base64")}'`;

// Parse as if scripting were off so <noscript> content is real markup.
const parsePage = (html) => parse(html, { scriptingEnabled: false });

/** The CSP source of each inline script and style in html, hashed the way a browser does. */
export function pageHashes(html, doc = parsePage(html)) {
  const scripts = new Set();
  const styles = new Set();
  for (const el of elements(doc)) {
    if (el.tagName === "script" && attr(el, "src") === undefined) {
      if (attr(el, "type") === "application/ld+json") continue;
      scripts.add(hash(text(el)));
    } else if (el.tagName === "style") {
      styles.add(hash(text(el)));
    }
  }
  return { scripts, styles };
}

function scan(dist, { styleAttrs = false } = {}) {
  const scripts = new Set();
  const styles = new Set();
  const errors = [];
  for (const file of htmlFiles(dist)) {
    const name = relative(dist, file);
    const doc = parsePage(readFileSync(file, "utf8"));
    for (const el of elements(doc)) {
      for (const { name: a } of el.attrs) {
        if (a === "style" && !styleAttrs) errors.push(`inline style attribute in ${name} <${el.tagName}>`);
        else if (a.startsWith("on")) errors.push(`inline event handler ${a} in ${name} <${el.tagName}>`);
      }
    }
    const page = pageHashes(null, doc);
    for (const h of page.scripts) scripts.add(h);
    for (const h of page.styles) styles.add(h);
  }
  return { scripts: [...scripts].sort(), styles: [...styles].sort(), errors };
}

// Cloudflare Web Analytics: the beacon script, and where it reports page
// views. Both sites load it; it sets no cookies.
const BEACON = "https://static.cloudflareinsights.com";
const BEACON_REPORT = "https://cloudflareinsights.com";

export function policy({ scripts, styles }, { wasm = false, styleAttrs = false, badges = false } = {}) {
  const src = (list) => ["'self'", ...list].join(" ");
  return [
    "default-src 'self'",
    `script-src ${src(wasm ? ["'wasm-unsafe-eval'", ...scripts, BEACON] : [...scripts, BEACON])}`,
    `style-src ${src(styles)}`,
    ...(styleAttrs ? ["style-src-attr 'unsafe-inline'"] : []),
    `img-src 'self' data:${badges ? " https://conn3x.org" : ""}`,
    "font-src 'self'",
    `connect-src 'self' ${BEACON_REPORT}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'none'",
    "frame-ancestors 'none'",
    "upgrade-insecure-requests",
  ].join("; ");
}

function main([dist, baseFile, ...flags]) {
  if (!dist || !baseFile) {
    console.error("usage: node scripts/csp.mjs <distDir> <headersBaseFile>");
    return 2;
  }
  const opts = { wasm: flags.includes("--wasm"), styleAttrs: flags.includes("--style-attrs"), badges: flags.includes("--badges") };
  const found = scan(dist, opts);
  if (found.errors.length) {
    for (const e of found.errors) console.error(`csp: ${e}`);
    return 1;
  }
  const line = `  Content-Security-Policy: ${policy(found, opts)}`;
  if (line.length > MAX_LINE) {
    console.error(`csp: policy line is ${line.length} chars, longer than ${MAX_LINE} characters (Cloudflare _headers limit). Move inline code into files.`);
    return 1;
  }
  // The policy belongs to the first block, the site-wide one; later blocks are exceptions.
  const [first, ...rest] = readFileSync(baseFile, "utf8").trimEnd().split("\n\n");
  writeFileSync(join(dist, "_headers"), [`${first}\n${line}`, ...rest].join("\n\n") + "\n");
  console.log(`csp: ${found.scripts.length} script and ${found.styles.length} style hashes`);
  return 0;
}

if (import.meta.main) process.exitCode = main(process.argv.slice(2));
