// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// What a circuit's conn3x.org page lifts from its docs page: "What it sets
// up" must come from the "What it does" section itself, never from a
// subsection about what the circuit leaves out.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { inline, parseCircuitDocs } from "../apps/site/src/lib/circuit-docs.ts";

const DOCS = "apps/docs/src/content/docs/circuits";
const pages = readdirSync(DOCS).filter((f) => f.endsWith(".md") && f !== "index.md");
const repoOf = (md) => /github\.com\/(conn3xorg\/circuit-[\w-]+)/.exec(md)[1];
const text = (html) => html.replace(/<[^>]+>/g, "").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
const LEFT_OUT = /\b(doesn't|does not|won't|will not|not|left out|isn't|never)\b/i;

test("hardening: what it sets up is its table, not what it leaves out", () => {
  const md = readFileSync(join(DOCS, "hardening.md"), "utf8");
  const d = parseCircuitDocs(md, repoOf(md));
  assert.match(text(d.steps[0]), /^SSH key exchange: Removes/);
  for (const s of d.steps) assert.doesNotMatch(text(s), /ip_forward|accept_ra|rp_filter = 1/);
  assert.ok(d.more > 0);
});

test("no page lifts an item from a subsection about what's left out", () => {
  const bad = [];
  for (const f of pages) {
    const md = readFileSync(join(DOCS, f), "utf8");
    const what = (/^## What it does\s*$([\s\S]*?)(?=^## )/m.exec(md) || [])[1] || "";
    const excluded = what
      .split(/^### /m)
      .slice(1)
      .filter((sub) => LEFT_OUT.test(sub.split("\n")[0]))
      .flatMap((sub) => [...sub.matchAll(/^(?:\d+\.|[-*]) (.*)$/gm)].map((m) => text(inline(m[1])).slice(0, 40)));
    const steps = parseCircuitDocs(md, repoOf(md)).steps.map((s) => text(s));
    for (const e of excluded) if (steps.some((s) => s.startsWith(e.slice(0, 30)))) bad.push(`${f}: ${e}`);
  }
  assert.deepEqual(bad, []);
});

test("bold around a code span becomes markup, not literal asterisks", () => {
  assert.equal(inline("**`ip_forward = 0`** would break Docker"), "<strong><code>ip_forward = 0</code></strong> would break Docker");
  assert.equal(inline("`a**b**c` and [docs](/x)"), "<code>a**b**c</code> and docs");
  assert.equal(inline("<b>&</b>"), "&lt;b&gt;&amp;&lt;/b&gt;");
});

// After a build, on the real pages.
const SITE = "apps/site/dist/circuits";
const unbuilt = !existsSync(SITE) && !process.env.CI && "not built";
test("built pages: no literal ** and no left-out items under What it sets up", { skip: unbuilt }, () => {
  assert.ok(existsSync(SITE), `${SITE} is missing: run pnpm build first`);
  const bad = [];
  for (const f of readdirSync(SITE).filter((f) => f.endsWith(".html"))) {
    const sec = /<section aria-labelledby="sets-up"[\s\S]*?<\/section>/.exec(readFileSync(join(SITE, f), "utf8"))?.[0] ?? "";
    if (sec.includes("**")) bad.push(`${f}: literal **`);
    if (f === "hardening.html" && /ip_forward/.test(sec)) bad.push("hardening: lists what it leaves out");
  }
  assert.deepEqual(bad, []);
});
