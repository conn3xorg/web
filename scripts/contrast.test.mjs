// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0
//
// Checks the brand colour tokens against WCAG 2.2 contrast minimums in
// both themes: 4.5:1 for text, 3:1 for the accent as a UI colour.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../packages/brand/tokens.css", import.meta.url), "utf8");

function block(selector) {
  const start = css.indexOf(`${selector} {`);
  assert.notEqual(start, -1, `missing ${selector} block`);
  const body = css.slice(start, css.indexOf("}", start));
  return Object.fromEntries([...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

// A token's hex, following var() through the primitives.
function resolve(vars, name, seen = new Set()) {
  assert.ok(!seen.has(name), `var() loop at ${name}`);
  seen.add(name);
  const v = vars[name];
  assert.ok(v, `missing ${name}`);
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  if (ref) return resolve(vars, ref[1], seen);
  assert.match(v, /^#[0-9a-fA-F]{6}$/, `${name} is ${v}, not a hex or a var()`);
  return v;
}

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function ratio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

// Dark is :root; light overrides it, so light inherits anything it doesn't set.
const dark = block(":root");
const vars = { dark, light: { ...dark, ...block(':root[data-theme="light"]') } };
const text = [
  ...["--color-bg", "--color-surface", "--color-surface-raised"].flatMap((bg) => [
    ["--color-text", bg], ["--color-text-muted", bg], ["--color-text-subtle", bg], ["--color-link", bg],
    ["--color-success", bg], ["--color-info", bg], ["--color-warning", bg], ["--color-danger", bg],
  ]),
  ["--color-on-accent", "--color-accent"], ["--color-on-action", "--color-action"],
  ["--color-code-text", "--color-code-bg"], ["--color-code-muted", "--color-code-bg"],
  ["--color-code-add", "--color-code-bg"], ["--color-code-change", "--color-code-bg"],
  // GradeTile: the letter on the tile's face, and its ring against the page.
  ...["a", "b", "c", "d", "f"].flatMap((g) => [[`--grade-${g}`, "--color-surface"], [`--grade-${g}`, "--color-bg"]]),
];
// UI colours that must stand out from the page at 3:1: the accent, the focus ring and the logo's node.
const ui = [["--color-accent", "--color-bg"], ["--color-focus", "--color-bg"], ["--color-logo-node", "--color-bg"], ["--color-action", "--color-bg"]];

for (const [name, v] of Object.entries(vars)) {
  for (const [fg, bg] of text) {
    test(`${name}: ${fg} on ${bg} is at least 4.5:1`, () => {
      const r = ratio(resolve(v, fg), resolve(v, bg));
      assert.ok(r >= 4.5, `${resolve(v, fg)} on ${resolve(v, bg)} is ${r.toFixed(2)}:1`);
    });
  }
  for (const [fg, bg] of ui) {
    test(`${name}: ${fg} on ${bg} is at least 3:1`, () => {
      const r = ratio(resolve(v, fg), resolve(v, bg));
      assert.ok(r >= 3, `${resolve(v, fg)} on ${resolve(v, bg)} is ${r.toFixed(2)}:1`);
    });
  }
}

// The warm band on the homepage isn't in the design system yet; its hexes
// still live in the site's compatibility layer, the same in both themes.
const site = readFileSync(new URL("../apps/site/src/brand/tokens.css", import.meta.url), "utf8");
const paper = Object.fromEntries([...site.matchAll(/(--c-(?:paper[\w-]*|mark)):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]]));
for (const [fg, bg] of [["--c-paper-text", "--c-paper"], ["--c-paper-muted", "--c-paper"], ["--c-paper-text", "--c-mark"]]) {
  test(`band: ${fg} on ${bg} is at least 4.5:1`, () => {
    assert.ok(paper[fg] && paper[bg], `missing ${fg} or ${bg}`);
    const r = ratio(paper[fg], paper[bg]);
    assert.ok(r >= 4.5, `${paper[fg]} on ${paper[bg]} is ${r.toFixed(2)}:1`);
  });
}

test("ratio matches the WCAG reference values", () => {
  assert.equal(ratio("#000000", "#ffffff").toFixed(2), "21.00");
  assert.equal(ratio("#777777", "#ffffff").toFixed(2), "4.48");
});
