// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// The sticky header blurs what scrolls under it. The built CSS must keep
// the unprefixed backdrop-filter, which Chromium needs: Lightning CSS once
// dropped it in favour of the -webkit- copy that followed it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = "apps/site/dist/_astro";
const unbuilt = !existsSync(dir) && !process.env.CI && "not built";

test("the built header rule has an unprefixed backdrop-filter", { skip: unbuilt }, () => {
  assert.ok(existsSync(dir), `${dir} is missing: run pnpm build first`);
  const css = readdirSync(dir).filter((f) => f.endsWith(".css")).map((f) => readFileSync(join(dir, f), "utf8")).join("\n");
  const rules = [...css.matchAll(/\.site-header[^{,]*\{([^}]*)\}/g)].map((m) => m[1]);
  assert.ok(rules.length > 0, "no .site-header rule");
  assert.ok(rules.some((r) => /(^|;)backdrop-filter:blur\(/.test(r)), `no unprefixed backdrop-filter in: ${rules.join(" | ")}`);
});
