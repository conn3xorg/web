// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { candidates, leftOut, postDate, sectionOf, SECTION_FILE } from "./sitemap.mjs";
import { isUnlisted } from "./unlisted.mjs";

test("candidates map each kind of page to its source", () => {
  assert.equal(candidates("/")[0], "src/content/docs/index.md");
  assert.ok(candidates("/").includes("src/pages/index.astro"));
  assert.ok(candidates("/modules/file").includes("src/content/docs/modules/file.md"));
  assert.ok(candidates("/blog/a-server-for-every-test").includes("src/content/blog/a-server-for-every-test.md"));
  assert.ok(candidates("/circuits/nginx/grade").includes("src/data/circuits/nginx.json"));
  assert.ok(candidates("/community/giving-back").includes("src/pages/community/giving-back.astro"));
});

test("a post is dated by its updated date, else its date, at the publish hour", () => {
  assert.equal(postDate("---\ntitle: x\ndate: 2026-12-09\n---\nbody"), "2026-12-09T14:00:00Z");
  assert.equal(postDate('---\ndate: "2026-12-09"\nupdated: 2026-12-20\n---\n'), "2026-12-20T14:00:00Z");
  assert.equal(postDate("no frontmatter\ndate: 2026-12-09"), undefined);
});

test("a path's section is its first segment when that's a section", () => {
  assert.equal(sectionOf("/blog/x", ["blog", "circuits"]), "blog");
  assert.equal(sectionOf("/circuits", ["blog", "circuits"]), "circuits");
  assert.equal(sectionOf("/", ["blog", "circuits"]), "pages");
  assert.equal(sectionOf("/blogroll", ["blog", "circuits"]), "pages");
});

test("conn3x.org leaves out grades, circuits the docs cover, and post-list pages", () => {
  const docs = (name) => name !== "no-docs";
  for (const p of ["/circuits/nginx/grade", "/circuits/nginx", "/blog/2", "/blog/14"]) assert.ok(leftOut(p, docs), p);
  for (const p of ["/", "/circuits", "/circuits/no-docs", "/blog", "/blog/why-conn3x", "/community/giving-back"]) assert.ok(!leftOut(p, docs), p);
});

// The built sitemaps, checked against the sitemaps.org schemas in
// scripts/xsd (copied from https://www.sitemaps.org/schemas/sitemap/0.9/,
// CC BY-SA 2.5, so the test never fetches them) with xmllint, and every
// <loc> against the built page it names.
const SITES = [
  ["apps/site/dist", "https://conn3x.org", ["blog", "circuits", "pages"]],
  ["apps/docs/dist", "https://docs.conn3x.org", ["circuits", "guides", "modules", "pages", "reference", "tutorials"]],
];
const unbuilt = SITES.some(([d]) => !existsSync(d)) && !process.env.CI && "not built";
const locs = (xml) => [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
const xmllint = (xsd, file) => execFileSync("xmllint", ["--noout", "--nonet", "--schema", `scripts/xsd/${xsd}`, file], { stdio: "pipe" });

for (const [dist, host, sections] of SITES) {
  test(`${host}/sitemap.xml indexes one valid sitemap per section`, { skip: unbuilt }, () => {
    const index = join(dist, "sitemap.xml");
    assert.ok(existsSync(index), `${index} is missing: run pnpm build first`);
    assert.ok(!existsSync(join(dist, "sitemap-index.xml")), "the old index name is a redirect, not a file");
    xmllint("siteindex.xsd", index);
    const files = readdirSync(dist).filter((n) => SECTION_FILE.test(n)).sort();
    assert.deepEqual(files, sections.map((s) => `sitemap-${s}-0.xml`));
    assert.deepEqual(locs(readFileSync(index, "utf8")).sort(), files.map((f) => `${host}/${f}`));
  });

  test(`${host}'s sitemaps render through a same-origin sitemap.xsl`, { skip: unbuilt }, () => {
    // The XML declaration stays first, then the stylesheet; browsers
    // refuse a stylesheet from another origin.
    const head = `<?xml version="1.0" encoding="UTF-8"?><?xml-stylesheet type="text/xsl" href="${host}/sitemap.xsl"?>`;
    for (const name of ["sitemap.xml", ...readdirSync(dist).filter((n) => SECTION_FILE.test(n))]) {
      assert.ok(readFileSync(join(dist, name), "utf8").startsWith(head), `${name} starts with ${head}`);
    }
    for (const f of ["sitemap.xsl", "sitemap.css"]) assert.ok(existsSync(join(dist, f)), `${f} is built`);
    execFileSync("xmllint", ["--noout", "--nonet", join(dist, "sitemap.xsl")], { stdio: "pipe" });
    const headers = readFileSync(join(dist, "_headers"), "utf8");
    assert.match(headers, /^\/sitemap\.xsl\n  Content-Type: text\/xsl; charset=utf-8$/m);
    // Crawlers fetch and read the sitemaps; no rule for them keeps them out.
    for (const block of headers.split("\n\n").filter((b) => /^\/sitemap/m.test(b))) assert.doesNotMatch(block, /X-Robots-Tag/);
  });

  test(`every URL in ${host}'s sitemaps is a built page with that canonical`, { skip: unbuilt }, () => {
    const bad = [];
    const seen = new Set();
    for (const name of readdirSync(dist).filter((n) => SECTION_FILE.test(n))) {
      const file = join(dist, name);
      xmllint("sitemap.xsd", file);
      const xml = readFileSync(file, "utf8");
      // Only the sitemap namespace: nothing here lists images, news or video.
      assert.deepEqual([...xml.matchAll(/xmlns(:\w+)?="([^"]+)"/g)].map((m) => m[2]), ["http://www.sitemaps.org/schemas/sitemap/0.9"], name);
      for (const m of xml.matchAll(/<lastmod>([^<]+)<\/lastmod>/g)) {
        if (Number.isNaN(Date.parse(m[1])) || new Date(m[1]) > new Date()) bad.push(`${name}: lastmod ${m[1]}`);
      }
      for (const loc of locs(xml)) {
        if (seen.has(loc)) bad.push(`${loc}: listed twice`);
        seen.add(loc);
        const url = new URL(loc);
        if (url.origin !== host) { bad.push(`${loc}: wrong host`); continue; }
        if (url.pathname.split("/").some((p) => isUnlisted(p))) bad.push(`${name}: the unlisted circuit`);
        const path = url.pathname.slice(1);
        const html = [path ? `${path}.html` : "index.html", join(path, "index.html")].map((f) => join(dist, f)).find(existsSync);
        if (!html) { bad.push(`${loc}: no built page`); continue; }
        const page = readFileSync(html, "utf8");
        const canonical = /<link rel="canonical" href="([^"]+)"/.exec(page)?.[1];
        if (canonical !== loc) bad.push(`${loc}: canonical is ${canonical}`);
        if (/<meta name="robots" content="[^"]*noindex/.test(page)) bad.push(`${loc}: noindex`);
        if (sectionOf(url.pathname, sections) !== name.replace(/^sitemap-|-\d+\.xml$/g, "")) bad.push(`${loc}: in ${name}`);
      }
    }
    assert.ok(seen.size > 30, `${host}'s sitemaps list its pages`);
    assert.ok(![...seen].some((l) => /\/404$/.test(l)), "the 404 page isn't listed");
    assert.deepEqual(bad, []);
  });
}

// conn3x.org's built pages: which ones carry noindex or point their canonical
// elsewhere, and that the sitemap leaves out exactly those.
const SITE = "apps/site/dist";
const htmlFiles = (dir) =>
  readdirSync(dir, { recursive: true }).filter((f) => f.endsWith(".html")).map((f) => [f, readFileSync(join(dir, f), "utf8")]);
const pathOf = (f) => "/" + f.replace(/(^|\/)index\.html$/, "").replace(/\.html$/, "");
const canonicalOf = (page) => /<link rel="canonical" href="([^"]+)"/.exec(page)?.[1];
const noindex = (page) => /<meta name="robots" content="[^"]*noindex/.test(page);

test("only grade pages are noindex, and only circuit pages point at docs", { skip: unbuilt }, () => {
  const listed = new Set(readdirSync(SITE).filter((n) => SECTION_FILE.test(n)).flatMap((n) => locs(readFileSync(join(SITE, n), "utf8"))));
  const bad = [];
  let grades = 0;
  let circuits = 0;
  for (const [f, page] of htmlFiles(SITE)) {
    const path = pathOf(f);
    if (path === "/404") continue;
    const canonical = canonicalOf(page);
    const grade = /^\/circuits\/[^/]+\/grade$/.exec(path);
    const circuit = /^\/circuits\/([^/]+)$/.exec(path)?.[1];
    if (grade) {
      grades++;
      if (!page.includes('<meta name="robots" content="noindex, follow">')) bad.push(`${path}: no noindex`);
      if (listed.has(`https://conn3x.org${path}`)) bad.push(`${path}: in the sitemap`);
    } else if (noindex(page)) bad.push(`${path}: noindex`);
    if (circuit && existsSync(`apps/docs/src/content/docs/circuits/${circuit}.md`)) {
      circuits++;
      const docs = `https://docs.conn3x.org/circuits/${circuit}`;
      if (canonical !== docs) bad.push(`${path}: canonical is ${canonical}`);
      if (!page.includes(`<meta property="og:url" content="${docs}">`)) bad.push(`${path}: og:url isn't the docs page`);
      if (listed.has(`https://conn3x.org${path}`)) bad.push(`${path}: in the sitemap`);
    } else if (canonical !== `https://conn3x.org${path === "/" ? "/" : path}`) bad.push(`${path}: canonical is ${canonical}`);
  }
  assert.ok(grades > 100 && circuits > 100, `${grades} grade pages, ${circuits} circuit pages`);
  assert.ok(listed.has("https://conn3x.org/circuits"), "/circuits stays in the sitemap");
  assert.ok(listed.has("https://conn3x.org/blog"), "/blog stays in the sitemap");
  assert.ok(![...listed].some((l) => /\/blog\/\d+$/.test(l)), "no /blog/<n> page is listed");
  assert.match(readFileSync(join(SITE, "circuits.html"), "utf8"), /href="\/circuits\/nginx"/);
  assert.deepEqual(bad, []);
});

test("every post is linked from at least two other pages", { skip: unbuilt }, () => {
  const into = new Map();
  for (const [f, page] of htmlFiles(SITE)) {
    for (const m of page.matchAll(/href="\/blog\/([a-z0-9-]+)"/g)) {
      if (/^\d+$/.test(m[1]) || pathOf(f) === `/blog/${m[1]}`) continue;
      into.set(m[1], (into.get(m[1]) ?? new Set()).add(f));
    }
  }
  const posts = readdirSync(join(SITE, "blog")).filter((f) => /^[a-z].*\.html$/.test(f)).map((f) => f.slice(0, -5));
  assert.ok(posts.length > 20);
  assert.deepEqual(posts.filter((p) => (into.get(p)?.size ?? 0) < 2), []);
});
