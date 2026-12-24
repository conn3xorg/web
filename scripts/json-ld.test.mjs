// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

import { test } from "node:test";
import assert from "node:assert/strict";
import { parse } from "parse5";
import { jsonLd } from "./json-ld.mjs";

const hostile = "Tips </script><script>alert(1)</script> & <b>more</b> \u2028 \u2029";

// The <script> elements an HTML parser finds in html.
function scripts(html) {
  const out = [];
  const walk = (n) => {
    if (n.tagName === "script") out.push(n.childNodes.map((c) => c.value).join(""));
    for (const c of n.childNodes ?? []) walk(c);
  };
  walk(parse(html));
  return out;
}

test("a title holding </script> stays inside one ld+json block and parses back", () => {
  const value = { "@type": "BreadcrumbList", itemListElement: [{ name: hostile }] };
  const html = `<!doctype html><html><head><script type="application/ld+json">${jsonLd(value)}</script></head><body></body></html>`;
  const found = scripts(html);
  assert.equal(found.length, 1);
  assert.deepEqual(JSON.parse(found[0]), value);
  assert.doesNotMatch(found[0], /[<>&\u2028\u2029]/);
});

test("plain JSON.stringify would have let it out", () => {
  const html = `<html><head><script type="application/ld+json">${JSON.stringify({ name: hostile })}</script></head></html>`;
  assert.equal(scripts(html).length, 2);
});

test("every ld+json writer goes through jsonLd()", async () => {
  const { execFileSync } = await import("node:child_process");
  let hits = "";
  try {
    hits = execFileSync("git", ["grep", "-nE", "set:html=\\{JSON\\.stringify", "--", "apps/*/src"], { encoding: "utf8" });
  } catch (e) {
    if (e.status !== 1) throw e; // 1: no match
  }
  assert.equal(hits, "");
});
