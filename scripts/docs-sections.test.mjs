// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// After a build: every docs page is in exactly one section, its tab is the
// one marked current, and its sidebar lists only pages of that section.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { gist, pageTitle } from "../apps/docs/src/titles.ts";

const DIST = "apps/docs/dist";
const unbuilt = !existsSync(DIST) && !process.env.CI && "not built";

function pages(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? pages(p) : e.name.endsWith(".html") && e.name !== "404.html" ? [p] : [];
  });
}
const urlOf = (file) => "/" + relative(DIST, file).replace(/\.html$/, "").replace(/(^|\/)index$/, "");
const bare = (href) => href.replace(/[#?].*$/, "").replace(/\.html$/, "").replace(/\/$/, "") || "/";

test("every docs page is in one section, marked, with a sidebar of that section only", { skip: unbuilt }, () => {
  assert.ok(existsSync(DIST), `${DIST} is missing: run pnpm build first`);
  const sectionOf = new Map();
  const sidebars = new Map();
  const bad = [];
  for (const file of pages(DIST)) {
    const html = readFileSync(file, "utf8");
    const url = urlOf(file);
    const tabs = /<nav class="sections tabs[^"]*" aria-label="Docs sections">([\s\S]*?)<\/nav>/.exec(html)?.[1];
    if (!tabs) {
      bad.push(`${url}: no section tabs`);
      continue;
    }
    const current = [...tabs.matchAll(/<a [^>]*aria-current="true"[^>]*>([^<]+)<\/a>/g)].map((m) => m[1]);
    if (current.length !== 1) bad.push(`${url}: ${current.length} current tabs`);
    sectionOf.set(url, current[0]);
    const start = html.indexOf('class="top-level');
    const end = html.indexOf('<div class="md:sl-hidden">', start);
    if (start !== -1) sidebars.set(url, [...html.slice(start, end).matchAll(/href="([^"]+)"/g)].map((m) => bare(m[1])));
  }
  for (const [url, links] of sidebars) {
    for (const href of links) {
      const s = sectionOf.get(href);
      if (s && s !== sectionOf.get(url)) bad.push(`${url} (${sectionOf.get(url)}): sidebar lists ${href} (${s})`);
    }
  }
  assert.ok(sectionOf.size > 300, `only ${sectionOf.size} pages`);
  assert.deepEqual(bad.slice(0, 20), []);
});

// Search results: each page's <title> and og:title say what it is, in 30 to
// 65 characters, and no two pages share a title or a description. Adding a
// page whose title falls outside that fails here: give it an entry in
// apps/docs/src/titles.ts.
test("every docs page has its own title, of 30 to 65 characters, and its own description", { skip: unbuilt }, () => {
  const titles = new Map();
  const descriptions = new Map();
  const bad = [];
  for (const file of pages(DIST)) {
    const html = readFileSync(file, "utf8");
    const url = urlOf(file);
    const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
    const og = /<meta property="og:title" content="([^"]*)"/.exec(html)?.[1];
    const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1];
    if (title.length < 30 || title.length > 65) bad.push(`${url}: title is ${title.length} characters: ${title}`);
    if (!title.endsWith(" | Conn3x docs")) bad.push(`${url}: title doesn't end " | Conn3x docs": ${title}`);
    if (og !== title) bad.push(`${url}: og:title ${og} isn't the title ${title}`);
    if (titles.has(title)) bad.push(`${url}: same title as ${titles.get(title)}`);
    if (!description) bad.push(`${url}: no description`);
    else if (descriptions.has(description)) bad.push(`${url}: same description as ${descriptions.get(description)}`);
    titles.set(title, url);
    descriptions.set(description, url);
  }
  assert.deepEqual(bad.slice(0, 20), []);
});

test("a circuit or module title names it, and a CLI page names the command", () => {
  assert.equal(pageTitle("circuits/nginx", "nginx"), "nginx circuit: serve a site, open the firewall | Conn3x docs");
  assert.equal(pageTitle("modules/acl", "acl"), "acl module: a POSIX ACL entry on a file | Conn3x docs");
  assert.equal(pageTitle("reference/cli/plan", "conn3x plan"), "conn3x plan command | Conn3x docs");
  assert.equal(pageTitle("tutorials/aws", "Provision and configure on AWS"), "Provision and configure on AWS | Conn3x docs");
});

test("a circuit with no hand-written phrase gets its description's opening words, cut at a word", () => {
  assert.equal(gist("Experimental. Installs nginx, writes your site, keeps it running.", 32), "Installs nginx, writes your site");
  assert.equal(gist("Experimental. Installs nginx, writes your site.", 30), "Installs nginx, writes");
  assert.equal(gist("One public key in a user's ~/.ssh/authorized_keys.", 60), "One public key in a user's ~/.ssh/authorized_keys");
  assert.ok(pageTitle("circuits/new-one", "New one", "Runs a thing on every host with a long tail of words.").length <= 60);
});

// Indexing: every page names itself as canonical and none asks not to be
// indexed. The home page says who publishes the docs; every other page is a
// TechArticle whose dateModified is its sitemap <lastmod>.
test("every docs page is canonical to itself, indexable, and carries schema.org data", { skip: unbuilt }, () => {
  const lastmod = new Map();
  for (const name of readdirSync(DIST).filter((n) => /^sitemap-[a-z]+-\d+\.xml$/.test(n))) {
    for (const [, loc, date] of readFileSync(join(DIST, name), "utf8").matchAll(/<loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)) lastmod.set(loc, date);
  }
  assert.ok(lastmod.size > 300, `only ${lastmod.size} sitemap URLs`);
  const bad = [];
  for (const file of pages(DIST)) {
    const html = readFileSync(file, "utf8");
    const url = urlOf(file);
    const self = new URL(url, "https://docs.conn3x.org").href;
    const canonical = /<link rel="canonical" href="([^"]*)"/.exec(html)?.[1];
    if (canonical !== self) bad.push(`${url}: canonical ${canonical}`);
    if (/<meta name="robots" content="[^"]*noindex/i.test(html)) bad.push(`${url}: noindex`);
    const data = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));
    const types = data.map((d) => d["@type"]);
    if (url === "/") {
      const org = data.find((d) => d["@type"] === "Organization");
      if (!org || org.name !== "Conn3x" || !org.logo) bad.push(`/: no Organization with a name and logo`);
      continue;
    }
    if (!types.includes("BreadcrumbList")) bad.push(`${url}: no BreadcrumbList`);
    const article = data.filter((d) => d["@type"] === "TechArticle");
    if (article.length !== 1) {
      bad.push(`${url}: ${article.length} TechArticle blocks`);
      continue;
    }
    const a = article[0];
    const title = /<title>([^<]*)<\/title>/.exec(html)[1];
    if (a["@context"] !== "https://schema.org") bad.push(`${url}: @context ${a["@context"]}`);
    if (`${a.headline} | Conn3x docs` !== title) bad.push(`${url}: headline ${a.headline} isn't the title`);
    if (!a.description || a.description !== /<meta name="description" content="([^"]*)"/.exec(html)?.[1].replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&")) bad.push(`${url}: description isn't the page's`);
    if (a.inLanguage !== "en") bad.push(`${url}: inLanguage ${a.inLanguage}`);
    if (a.mainEntityOfPage?.["@id"] !== self) bad.push(`${url}: mainEntityOfPage ${a.mainEntityOfPage?.["@id"]}`);
    if (a.publisher?.["@type"] !== "Organization" || a.publisher.name !== "Conn3x" || !a.publisher.logo) bad.push(`${url}: publisher`);
    if (a.dateModified !== lastmod.get(self)) bad.push(`${url}: dateModified ${a.dateModified}, sitemap lastmod ${lastmod.get(self)}`);
  }
  assert.deepEqual(bad.slice(0, 20), []);
});
