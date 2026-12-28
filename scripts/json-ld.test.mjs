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

// The built pages' JSON-LD: every block parses, posts are BlogPostings with
// the fields Google reads, and the home page describes the app.
const SITE = "apps/site/dist";
const { existsSync, readFileSync, readdirSync } = await import("node:fs");
const built = existsSync(SITE) || process.env.CI ? false : "not built";
// jsonLd() escapes every "<", so no block holds a "</script>" to cut it short.
const blocks = (html) => [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
const ld = (file) => blocks(readFileSync(`${SITE}/${file}`, "utf8")).flatMap((s) => JSON.parse(s));

test("every post carries a BlogPosting and is an og article", { skip: built }, () => {
  const posts = readdirSync(`${SITE}/blog`).filter((f) => /^[a-z].*\.html$/.test(f));
  assert.ok(posts.length > 20);
  for (const f of posts) {
    const html = readFileSync(`${SITE}/blog/${f}`, "utf8");
    const [post, ...more] = ld(`blog/${f}`).filter((x) => x["@type"] === "BlogPosting");
    assert.equal(more.length, 0, f);
    for (const k of ["headline", "description", "datePublished", "dateModified", "image"]) assert.ok(post[k], `${f}: ${k}`);
    assert.ok(post.headline.length <= 110, `${f}: headline over 110 characters`);
    assert.ok(Date.parse(post.datePublished) <= Date.parse(post.dateModified), f);
    assert.match(post.author["@type"], /^(Person|Organization)$/);
    assert.ok(post.author.name, f);
    assert.equal(post.publisher.name, "Conn3x");
    assert.match(post.image, /^https:\/\/conn3x\.org\//);
    assert.equal(post.mainEntityOfPage["@id"], `https://conn3x.org/blog/${f.slice(0, -5)}`);
    assert.match(html, /<meta property="og:type" content="article">/);
    assert.ok(html.includes(`<meta property="article:published_time" content="${post.datePublished}">`), f);
  }
});

test("the home page describes Conn3x as a free SoftwareApplication", { skip: built }, () => {
  const app = ld("index.html").find((x) => x["@type"] === "SoftwareApplication");
  assert.ok(app);
  assert.equal(app.name, "Conn3x");
  assert.equal(app.applicationCategory, "DeveloperApplication");
  assert.equal(app.offers.price, "0");
  assert.equal(app.downloadUrl, "https://github.com/conn3xorg/conn3x/releases");
  assert.equal(app.aggregateRating, undefined, "no ratings we don't have");
});

test("every ld+json block on every built page parses", { skip: built }, () => {
  for (const f of readdirSync(SITE, { recursive: true }).filter((f) => f.endsWith(".html"))) {
    for (const s of blocks(readFileSync(`${SITE}/${f}`, "utf8"))) assert.doesNotThrow(() => JSON.parse(s), f);
  }
});
