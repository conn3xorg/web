// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { externalLinks, isExternal } from "./external-links.mjs";

// Locally a test of built pages skips until you build; in CI, where the build
// runs first, a missing build fails it rather than passing it silently.
const unbuilt = (p) => !existsSync(p) && !process.env.CI && "not built";
const needBuilt = (p) => assert.ok(existsSync(p), `${p} is missing: run pnpm build first`);

const NEW_TAB = /\starget="_blank"/;
const REL = /\srel="[^"]*\bnoopener\b[^"]*\bnoreferrer\b[^"]*"/;

// Every <a> in html with an href: [href, the opening tag].
const anchors = (html) => [...html.matchAll(/<a\b[^>]*\shref="([^"]*)"[^>]*>/gi)].map((m) => [m[1].replace(/&amp;/g, "&"), m[0]]);

function check(html) {
  const bad = [];
  for (const [href, tag] of anchors(html)) {
    const ext = isExternal(href);
    if (ext && !(NEW_TAB.test(tag) && REL.test(tag))) bad.push(`external without target/rel: ${tag}`);
    if (!ext && NEW_TAB.test(tag)) bad.push(`internal opens a new tab: ${tag}`);
  }
  return bad;
}

const page = `<!doctype html><html><head><link href="https://fonts.example.com/a.css" rel="stylesheet"></head><body>
<nav><a href="/">Home</a><a href="https://docs.conn3x.org/install">Docs</a><a href="https://conn3x.org/circuits">Circuits</a></nav>
<p>See <a href="https://github.com/conn3xorg/conn3x">GitHub</a> and <a href="https://opentofu.org/docs/?a=1&amp;b=2"><code>tofu</code></a>.</p>
<a class="card" href="https://github.com/conn3xorg/circuit-k3s"><div><h2>k3s</h2></div></a>
<a href="https://x.com/conn3xone" rel="me"><svg aria-hidden="true"></svg><span class="sr-only">X</span></a>
<a href="https://example.com/a" target="_self">self</a>
<a href="mailto:hi@conn3x.org">mail</a><a href="#top">top</a><a href="https://docs.conn3x.org.evil.com/">evil</a>
<pre><code>&lt;a href="https://example.com"&gt;</code></pre>
</body></html>`;

test("a rendered page: every external link opens a new tab, internal ones don't", () => {
  assert.ok(check(page).length > 0, "the sample starts with untagged external links");
  const out = externalLinks(page);
  assert.deepEqual(check(out), []);
  assert.equal(externalLinks(out), out, "running it twice changes nothing");
});

test("text links get an arrow and a note; cards and icons get only the note", () => {
  const out = externalLinks(page);
  assert.match(out, /GitHub<span class="ext" aria-hidden="true">↗<\/span><span class="sr-only"> \(opens in a new tab\)<\/span><\/a>/);
  assert.match(out, /<\/div><span class="sr-only"> \(opens in a new tab\)<\/span><\/a>/);
  assert.match(out, /<span class="sr-only">X<\/span><span class="sr-only"> \(opens in a new tab\)<\/span><\/a>/);
  assert.match(out, /rel="me noopener noreferrer"/);
  assert.match(out, /href="https:\/\/example.com\/a" target="_blank"/);
  assert.match(out, /&lt;a href="https:\/\/example.com"&gt;/, "code is left alone");
});

test("conn3x.org and docs.conn3x.org are internal; look-alikes aren't", () => {
  for (const h of ["/", "#x", "mailto:a@b", "https://conn3x.org/", "https://docs.conn3x.org/a", "https://www.conn3x.org"]) assert.equal(isExternal(h), false, h);
  for (const h of ["https://github.com/", "http://example.com", "https://docs.conn3x.org.evil.com/", "https://conn3x.org.example/"]) assert.equal(isExternal(h), true, h);
});

// After a build, check the real pages too.
for (const dist of ["apps/site/dist", "apps/docs/dist"]) {
  test(`built pages in ${dist}`, { skip: unbuilt(dist) }, () => {
    needBuilt(dist);
    const bad = [];
    const walk = (d) => {
      for (const e of readdirSync(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) walk(p);
        else if (e.name.endsWith(".html")) bad.push(...check(readFileSync(p, "utf8")).map((b) => `${p}: ${b}`));
      }
    };
    walk(dist);
    assert.deepEqual(bad.slice(0, 20), []);
  });
}

// Markdown goes through Astro's own processor (Sätteri in Astro 7, and
// Starlight's), not a rehype plugin, so check links that came from Markdown
// after the build rewrote them.
const fromMarkdown = [
  ["apps/docs/dist/reference/cli/state.html", "https://opentofu.org/docs/cli/commands/state/list/"],
  ["apps/site/dist/blog/a-server-for-every-test.html", null],
];
for (const [file, href] of fromMarkdown) {
  test(`links from Markdown in ${file}`, { skip: unbuilt(file) }, () => {
    needBuilt(file);
    const links = anchors(readFileSync(file, "utf8")).filter(([h]) => isExternal(h) && (!href || h === href));
    assert.ok(links.length > 0, "the page has an external link");
    for (const [, tag] of links) assert.ok(NEW_TAB.test(tag) && REL.test(tag), tag);
  });
}
