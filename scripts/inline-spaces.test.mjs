// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Astro's HTML compression drops a line break between a word and an inline
// element, so "See\n<a>maturity labels</a>" in a page's source ships as
// "Seematurity labels". No built page, site or docs, may run a word into a
// link or code span, or a link or code span into a word. A plural after a
// code span (`when`s) is fine.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dists = ["apps/site/dist", "apps/docs/dist"];
const unbuilt = !dists.every(existsSync) && !process.env.CI && "not built";

function* html(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* html(p);
    else if (e.name.endsWith(".html")) yield p;
  }
}

test("no word runs into a link or code span in the built pages", { skip: unbuilt }, () => {
  const bad = [];
  for (const dist of dists) {
    assert.ok(existsSync(dist), `${dist} is missing: run pnpm build first`);
    for (const f of html(dist)) {
      const s = readFileSync(f, "utf8");
      for (const m of s.matchAll(/[a-z]<(?:a|code|strong|em) [^>]*>[^<]{0,30}|[a-z]<(?:code|strong|em)>[^<]{0,30}|<\/(?:a|code|strong|em)>(?!s[^a-z])[a-zA-Z][^<]{0,20}/g)) bad.push(`${f}: ${m[0]}`);
    }
  }
  assert.deepEqual(bad, []);
});
