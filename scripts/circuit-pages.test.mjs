// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// After a build: every circuit in the directory data has a page with its
// breadcrumb and its three links, the Circuits page's tiles link to those
// pages, the public count leaves out what the data says not to count, and
// the unlisted circuit is nowhere on either site (scripts/unlisted.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { isUnlisted, containsUnlisted } from "./unlisted.mjs";

const DATA = "apps/site/src/data/circuits";
const SITE = "apps/site/dist";
const circuits = readdirSync(DATA).filter((f) => f.endsWith(".json")).map((f) => JSON.parse(readFileSync(join(DATA, f), "utf8")));
// Locally these skip until you build; in CI, where the build runs first, a
// missing build fails them rather than passing them silently.
const unbuilt = !existsSync(SITE) && !process.env.CI && "not built";
const read = (p) => {
  assert.ok(existsSync(p), `${p} is missing: run pnpm build first`);
  return readFileSync(p, "utf8");
};

test("every circuit has a page with its breadcrumb and three links", { skip: unbuilt }, () => {
  const bad = [];
  for (const c of circuits) {
    const file = join(SITE, "circuits", `${c.name}.html`);
    if (!existsSync(file)) {
      bad.push(`${c.name}: no page`);
      continue;
    }
    const html = readFileSync(file, "utf8");
    const nav = /<nav aria-label="Breadcrumb"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1] ?? "";
    if (!/<a href="\/circuits">Circuits<\/a>/.test(nav) || !new RegExp(`aria-current="page">${c.name}<`).test(nav)) bad.push(`${c.name}: breadcrumb`);
    for (const href of [`https://docs.conn3x.org/circuits/${c.name}`, `/circuits/${c.name}/grade`, `https://github.com/${c.repo}`]) {
      if (!html.includes(`href="${href}"`)) bad.push(`${c.name}: no link to ${href}`);
    }
    if (!/"@type":"SoftwareSourceCode"/.test(html)) bad.push(`${c.name}: no SoftwareSourceCode data`);
    // The docs page is the full version, so it's the canonical where there is one.
    const docs = existsSync(`apps/docs/src/content/docs/circuits/${c.name}.md`);
    const canonical = docs ? `https://docs.conn3x.org/circuits/${c.name}` : `https://conn3x.org/circuits/${c.name}`;
    if (!html.includes(`<link rel="canonical" href="${canonical}"`)) bad.push(`${c.name}: canonical`);
  }
  assert.deepEqual(bad, []);
});

test("every tile on the Circuits page links to its circuit's page", { skip: unbuilt }, () => {
  const html = read(join(SITE, "circuits.html"));
  // Circuit tiles only: the "Share yours" cards are on the same Card base.
  // The link is the tile's title; its ::after covers the rest of the tile.
  const tiles = [...html.matchAll(/<div class="card circuit[^"]*">[\s\S]*?<h2 class="name card-title[^"]*"><a href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tiles.sort(), circuits.map((c) => `/circuits/${c.name}`).sort());
});

test("the sitemap lists /circuits, and a circuit's page only when docs has none", { skip: unbuilt }, () => {
  const xml = read(join(SITE, "sitemap-circuits-0.xml"));
  assert.ok(xml.includes("<loc>https://conn3x.org/circuits</loc>"));
  const wrong = circuits
    .filter((c) => xml.includes(`<loc>https://conn3x.org/circuits/${c.name}</loc>`) === existsSync(`apps/docs/src/content/docs/circuits/${c.name}.md`))
    .map((c) => c.name);
  assert.deepEqual(wrong, []);
});

test("the public count leaves out circuits marked not to count", { skip: unbuilt }, () => {
  const counted = circuits.filter((c) => c.counted !== false && !isUnlisted(c.name));
  assert.ok(circuits.some((c) => c.name === "lempa-homelab" && c.counted === false), "lempa-homelab is listed and not counted");
  const all = /class="chip[^"]*"[^>]*>All <span[^>]*>(\d+)/.exec(read(join(SITE, "circuits.html")))?.[1];
  assert.equal(Number(all), counted.length, "the All chip on /circuits");
  const build = /of the (\d+) official circuits/.exec(read(join(SITE, "build.html")))?.[1];
  assert.equal(Number(build), counted.length, "the count on /build");
});

test("the unlisted circuit has no data file", () => {
  const files = readdirSync(DATA).filter((f) => f.endsWith(".json"));
  assert.deepEqual(files.filter((f) => isUnlisted(f.slice(0, -5))), []);
  assert.deepEqual(circuits.filter((c) => isUnlisted(c.name)).map((c) => c.repo), []);
});

test("the unlisted circuit has no page and no mention on either site", { skip: unbuilt }, () => {
  const hits = [];
  const seen = new Set();
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.name.split(".").some((part) => isUnlisted(part))) hits.push(`${p}: path`);
      if (e.isDirectory()) walk(p);
      else if (/\.(html|xml|json|txt|js|svg)$/.test(e.name) && containsUnlisted(readFileSync(p, "utf8"), seen)) hits.push(`${p}: text`);
    }
  };
  for (const d of [SITE, "apps/docs/dist"]) {
    assert.ok(existsSync(d), `${d} is missing: run pnpm build first`);
    walk(d);
  }
  assert.deepEqual(hits, []);
});
