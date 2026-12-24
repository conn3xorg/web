// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// After a build: every grade page shows exactly one grade tile, with an
// accessible name, and its letter is the one the same build's badge shows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const dir = "apps/site/dist/circuits";
// Locally this skips until you build; in CI, where the build runs first, a
// missing build fails it rather than passing it silently.
const unbuilt = !existsSync(dir) && !process.env.CI && "not built";

test("every grade page has one tile, named, with the badge's letter", { skip: unbuilt }, () => {
  assert.ok(existsSync(dir), `${dir} is missing: run pnpm build first`);
  const names = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory() && existsSync(join(dir, e.name, "grade.html"))).map((e) => e.name);
  assert.ok(names.length > 50, `only ${names.length} grade pages`);
  const bad = [];
  for (const name of names) {
    const html = readFileSync(join(dir, name, "grade.html"), "utf8");
    const tiles = [...html.matchAll(/<span class="grade-tile[^"]*"[^>]*>/g)].map((m) => m[0]);
    const badge = /aria-label="Conn3x grade: ([^"]+)"/.exec(readFileSync(join(dir, name, "grade.svg"), "utf8"))?.[1];
    if (tiles.length !== 1) {
      bad.push(`${name}: ${tiles.length} tiles`);
      continue;
    }
    const grade = /data-grade="([^"]+)"/.exec(tiles[0])?.[1];
    const label = /aria-label="([^"]+)"/.exec(tiles[0])?.[1] ?? "";
    if (!/\srole="img"/.test(tiles[0])) bad.push(`${name}: tile isn't role="img"`);
    if (grade !== badge) bad.push(`${name}: tile ${grade}, badge ${badge}`);
    if (!label.startsWith(`Grade: ${badge}`)) bad.push(`${name}: label "${label}"`);
    const letter = new RegExp(`data-grade="${grade}"[^>]*>\\s*<span class="letter[^"]*" aria-hidden="true">${grade}</span>`).test(html);
    if (!letter) bad.push(`${name}: the tile doesn't show ${grade}`);
  }
  assert.deepEqual(bad, []);
});
