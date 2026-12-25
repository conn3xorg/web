// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// After a build: every circuit in the directory data has a page with its
// breadcrumb and its three links, the Circuits page's tiles link to those
// pages, the public count leaves out what the data says not to count, and
// lastrack is nowhere on either site.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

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
    if (!html.includes(`<link rel="canonical" href="https://conn3x.org/circuits/${c.name}"`)) bad.push(`${c.name}: canonical`);
  }
  assert.deepEqual(bad, []);
});

test("every tile on the Circuits page links to its circuit's page", { skip: unbuilt }, () => {
  const html = read(join(SITE, "circuits.html"));
  // Circuit tiles only: the "Share yours" cards are on the same Card base.
  const tiles = [...html.matchAll(/<a class="card circuit[^"]*" href="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(tiles.sort(), circuits.map((c) => `/circuits/${c.name}`).sort());
});

test("the circuit pages are in the sitemap", { skip: unbuilt }, () => {
  const xml = readdirSync(SITE).filter((f) => /^sitemap-\d+\.xml$/.test(f)).map((f) => read(join(SITE, f))).join("");
  const missing = circuits.filter((c) => !xml.includes(`<loc>https://conn3x.org/circuits/${c.name}</loc>`)).map((c) => c.name);
  assert.deepEqual(missing, []);
});

test("the public count leaves out lempa-homelab and lastrack", { skip: unbuilt }, () => {
  const counted = circuits.filter((c) => c.counted !== false && c.name !== "lastrack");
  assert.ok(circuits.some((c) => c.name === "lempa-homelab" && c.counted === false), "lempa-homelab is listed and not counted");
  const all = /class="chip[^"]*"[^>]*>All <span[^>]*>(\d+)/.exec(read(join(SITE, "circuits.html")))?.[1];
  assert.equal(Number(all), counted.length, "the All chip on /circuits");
  const build = /of the (\d+) official circuits/.exec(read(join(SITE, "build.html")))?.[1];
  assert.equal(Number(build), counted.length, "the count on /build");
});

test("lastrack is nowhere on either site", { skip: unbuilt }, () => {
  const hits = [];
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.(html|xml|json|txt|js|svg)$/.test(e.name) && /lastrack/i.test(readFileSync(p, "utf8"))) hits.push(p);
    }
  };
  for (const d of [SITE, "apps/docs/dist"]) {
    assert.ok(existsSync(d), `${d} is missing: run pnpm build first`);
    walk(d);
  }
  assert.deepEqual(hits, []);
});
