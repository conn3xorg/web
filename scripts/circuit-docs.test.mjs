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

// The sections specs/tools/gen-circuit-docs.py adds from the circuit repos,
// so a page carries more than its README: they're there, and their links land.
const MODULES = "apps/docs/src/content/docs/modules";
const sectionOf = (md, h) => (new RegExp(`^## ${h}\\n([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m").exec(md) || [])[1];

test("postgres: Source lists modules, CI distributions, versions and related circuits", () => {
  const md = readFileSync(join(DOCS, "postgres.md"), "utf8");
  const source = sectionOf(md, "Source");
  const line = /^- Modules: .*$/m.exec(source)?.[0] ?? "";
  const mods = [...line.matchAll(/\[`(\w+)`\]\(\/modules\/\1\) \(\d+ steps?\)/g)].map((m) => m[1]);
  assert.ok(mods.includes("package") && mods.includes("service"), mods.join(" "));
  assert.match(source, /^- Distributions in CI: at v[\d.]+, \[CI\]\([^)]+\/ci\.yml\) applies this circuit on Rocky Linux 10, .*Debian 13\.$/m);
  assert.match(source, /^- Versions: \d+ tagged versions since \d{1,2} [A-Z][a-z]+ 20\d\d; the latest 3 are v\d+\.\d+\.\d+ on \d{1,2} [A-Z][a-z]+ 20\d\d, /m);
  assert.match(source, /release notes for \[v[\d.]+\]\(https:\/\/github\.com\/conn3xorg\/circuit-postgres\/releases\/tag\/v[\d.]+\)/);
  assert.match(source, /^- Related circuits: .*\[MariaDB\]\(\/circuits\/mariadb\)/m);
});

test("every module and circuit a circuit page links to has a page", () => {
  const bad = [];
  for (const f of pages) {
    const md = readFileSync(join(DOCS, f), "utf8");
    for (const [, m] of md.matchAll(/\]\(\/modules\/([\w-]+)\)/g)) if (!existsSync(join(MODULES, `${m}.md`))) bad.push(`${f}: /modules/${m}`);
    for (const [, c] of md.matchAll(/\]\(\/circuits\/([\w-]+)\)/g)) if (!existsSync(join(DOCS, `${c}.md`))) bad.push(`${f}: /circuits/${c}`);
  }
  assert.deepEqual(bad, []);
});

const DOCS_DIST = "apps/docs/dist/circuits";
const docsUnbuilt = !existsSync(DOCS_DIST) && !process.env.CI && "not built";
test("built docs: a circuit page has its grade, every check, before Source and in the contents", { skip: docsUnbuilt }, async () => {
  const { RUBRIC } = await import("../apps/site/src/lib/grades.js");
  const html = readFileSync(join(DOCS_DIST, "postgres.html"), "utf8");
  const grade = html.indexOf('<h2 id="grade">');
  assert.ok(grade > 0 && grade < html.indexOf('<h2 id="source">'), "grade before source");
  const sec = html.slice(grade, html.indexOf('<h2 id="source">'));
  assert.match(sec, /<p>\s*Grade [A-F], with \d+% of the points that apply, read from/);
  assert.ok(sec.includes('href="https://conn3x.org/circuits/postgres/grade"'));
  // Every check is a row, or named in the line for those that don't apply.
  const rows = [...sec.matchAll(/<th scope="row">/g)].length;
  const na = (/Checks that don't apply to this circuit: ([^<]*)\./.exec(sec.replace(/&#39;/g, "'"))?.[1] ?? "").split(", ").filter(Boolean).length;
  assert.ok(rows + na >= RUBRIC.length - 2 && rows + na <= RUBRIC.length, `${rows} rows and ${na} that don't apply`);
  assert.match(html, /<a href="#grade"[^>]*><span[^>]*>Grade<\/span>/);
  // Module links land on built module pages.
  const mods = [...html.matchAll(/href="\/modules\/([\w-]+)"/g)].map((m) => m[1]);
  assert.ok(mods.length > 3);
  for (const m of mods) assert.ok(existsSync(`apps/docs/dist/modules/${m}.html`), m);
  // No grade on the circuits overview.
  assert.doesNotMatch(readFileSync(join(DOCS_DIST, "../circuits.html"), "utf8"), /<h2 id="grade">/);
});

test("built docs: each circuit's grade badge names its circuit", { skip: docsUnbuilt }, () => {
  const bad = pages.filter((f) => !readFileSync(join(DOCS_DIST, f.replace(/\.md$/, ".html")), "utf8").includes(`alt="Conn3x grade for the ${f.slice(0, -3)} circuit"`));
  assert.deepEqual(bad, []);
});

test("built docs: the modules overview links every module page, and counts them", { skip: docsUnbuilt }, () => {
  const html = readFileSync("apps/docs/dist/modules.html", "utf8");
  const names = readdirSync(MODULES).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
  assert.deepEqual(names.filter((m) => !html.includes(`href="/modules/${m}"`)), []);
  assert.ok(html.includes(`Conn3x has ${names.length} of them`));
});
