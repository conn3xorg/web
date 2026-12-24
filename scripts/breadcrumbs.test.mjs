// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// After a build: nested pages carry an accessible breadcrumb trail and the
// same trail as schema.org BreadcrumbList data.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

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
  ["apps/site/dist/circuits/k3s/grade.html", ["Circuits", "k3s", "Grade"]],
  ["apps/site/dist/community/giving-back.html", ["Community", "Giving back"]],
  ["apps/docs/dist/reference/cli/state.html", ["Docs", "CLI", "conn3x state"]],
];
for (const [file, names] of cases) {
  test(`breadcrumbs on ${file}`, { skip: unbuilt(file) }, () => assert.deepEqual(trail(file), names));
}
