// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// A stylesheet linked from inside <body> holds back everything after it
// until it loads, so the page paints in two steps. Expressive Code's
// stylesheet did that on every docs page with code, and /install's largest
// paint flipped between about 0.9 and 1.7 s on mobile (web#695). No built
// page, site or docs, may link a stylesheet from its body.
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

test("no page links a stylesheet from its body", { skip: unbuilt }, () => {
  const bad = [];
  for (const dist of dists) {
    assert.ok(existsSync(dist), `${dist} is missing: run pnpm build first`);
    for (const f of html(dist)) {
      const s = readFileSync(f, "utf8");
      const body = s.indexOf("<body");
      if (body === -1) continue;
      if (/<link\b[^>]*\brel\s*=\s*["']?stylesheet\b/i.test(s.slice(body))) bad.push(f);
    }
  }
  assert.deepEqual(bad, []);
});
