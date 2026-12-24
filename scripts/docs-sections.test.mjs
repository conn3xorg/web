// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// After a build: every docs page is in exactly one section, its tab is the
// one marked current, and its sidebar lists only pages of that section.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const DIST = "apps/docs/dist";
const unbuilt = !existsSync(DIST) && !process.env.CI && "not built";

function pages(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? pages(p) : e.name.endsWith(".html") && e.name !== "404.html" ? [p] : [];
  });
}
const urlOf = (file) => "/" + relative(DIST, file).replace(/\.html$/, "").replace(/(^|\/)index$/, "");
const bare = (href) => href.replace(/[#?].*$/, "").replace(/\.html$/, "").replace(/\/$/, "") || "/";

test("every docs page is in one section, marked, with a sidebar of that section only", { skip: unbuilt }, () => {
  assert.ok(existsSync(DIST), `${DIST} is missing: run pnpm build first`);
  const sectionOf = new Map();
  const sidebars = new Map();
  const bad = [];
  for (const file of pages(DIST)) {
    const html = readFileSync(file, "utf8");
    const url = urlOf(file);
    const tabs = /<nav class="sections tabs[^"]*" aria-label="Docs sections">([\s\S]*?)<\/nav>/.exec(html)?.[1];
    if (!tabs) {
      bad.push(`${url}: no section tabs`);
      continue;
    }
    const current = [...tabs.matchAll(/<a [^>]*aria-current="true"[^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);
    if (current.length !== 1) bad.push(`${url}: ${current.length} current tabs`);
    sectionOf.set(url, current[0]);
    const start = html.indexOf('class="top-level');
    const end = html.indexOf('<div class="md:sl-hidden">', start);
    if (start !== -1) sidebars.set(url, [...html.slice(start, end).matchAll(/href="([^"]+)"/g)].map((m) => bare(m[1])));
  }
  for (const [url, links] of sidebars) {
    for (const href of links) {
      const s = sectionOf.get(href);
      if (s && s !== sectionOf.get(url)) bad.push(`${url} (${sectionOf.get(url)}): sidebar lists ${href} (${s})`);
    }
  }
  assert.ok(sectionOf.size > 300, `only ${sectionOf.size} pages`);
  assert.deepEqual(bad.slice(0, 20), []);
});
