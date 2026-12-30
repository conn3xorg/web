// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// After a build: nested pages carry an accessible breadcrumb trail and the
// same trail as schema.org BreadcrumbList data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

// Locally these skip until you build; in CI, where the build runs first, a
// missing build fails them rather than passing them silently.
const unbuilt = (p) => !existsSync(p) && !process.env.CI && "not built";

function trail(file) {
  assert.ok(existsSync(file), `${file} is missing: run pnpm build first`);
  const html = readFileSync(file, "utf8");
  const nav = /<nav aria-label="Breadcrumb"[^>]*>([\s\S]*?)<\/nav>/.exec(html)?.[1];
  assert.ok(nav, `${file} has no breadcrumb nav`);
  const items = [...nav.matchAll(/<li\b[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
  assert.match(items.at(-1), /aria-current="page"/, "the last item is the page");
  for (const item of items.slice(0, -1)) assert.doesNotMatch(item, /aria-current/);
  const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(nav)[1]);
  assert.equal(ld["@type"], "BreadcrumbList");
  assert.equal(ld.itemListElement.length, items.length);
  return ld.itemListElement.map((i) => i.name);
}

const cases = [
  ["apps/site/dist/circuits/k3s/grade.html", ["Circuits", "Conn3x k3s circuit", "Grade"]],
  ["apps/site/dist/community/giving-back.html", ["Community", "Giving back"]],
  ["apps/docs/dist/reference/cli/state.html", ["Docs", "Reference", "CLI", "conn3x state"]],
  ["apps/docs/dist/guides/drift.html", ["Docs", "Guides", "Find drift"]],
];
for (const [file, names] of cases) {
  test(`breadcrumbs on ${file}`, { skip: unbuilt(file) }, () => assert.deepEqual(trail(file), names));
}

// Every ld+json block on every built page is one element that parses, with
// no raw < or & a title could have used to end it early.
for (const dist of ["apps/site/dist", "apps/docs/dist"]) {
  test(`ld+json blocks in ${dist} parse and are escaped`, { skip: unbuilt(dist) }, () => {
    assert.ok(existsSync(dist), `${dist} is missing: run pnpm build first`);
    const bad = [];
    const walk = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".html")) {
          for (const [, body] of readFileSync(p, "utf8").matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
            try {
              JSON.parse(body);
              if (/[<&]/.test(body)) bad.push(`${p}: unescaped < or &`);
            } catch {
              bad.push(`${p}: doesn't parse`);
            }
          }
        }
      }
    };
    walk(dist);
    assert.deepEqual(bad.slice(0, 10), []);
  });
}
