// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Fixes from the 24 December 2026 site audit: claims that say only what's
// tested, long caching for fingerprinted files, HSTS, security.txt, and
// redirects for the short URLs people try.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const read = (p) => readFileSync(p, "utf8");
const SITE = "apps/site/dist";
const DOCS = "apps/docs/dist";
const unbuilt = (!existsSync(SITE) || !existsSync(DOCS)) && !process.env.CI && "not built";
const built = (p) => {
  assert.ok(existsSync(p), `${p} is missing: run pnpm build first`);
  return read(p);
};

const OLD_CLAIM = /every (Terraform and OpenTofu |OpenTofu and Terraform )?provider (in the OpenTofu Registry )?works|every provider[^.]{0,60}\bworks?\b|provider works as it is|>any provider</i;
const NEW_CLAIM = /runs providers as OpenTofu does, so anything in the OpenTofu Registry installs the same way/;
const CLAIM_PAGES = ["apps/site/src/pages/index.astro", "apps/site/src/pages/providers.astro", "apps/site/src/pages/faq.astro", "apps/site/public/llms.txt"];

test("the provider claim says how providers run and names the tested clouds", () => {
  for (const p of CLAIM_PAGES) {
    const s = read(p);
    assert.doesNotMatch(s, OLD_CLAIM, p);
    assert.match(s, NEW_CLAIM, p);
    assert.match(s, /AWS, Azure, Google Cloud and DigitalOcean/, p);
  }
});

// The old band diagram once said "any provider". The homepage's diagrams
// live in its hero and components now; none may claim a provider either.
test("the homepage and its diagrams don't claim any provider", () => {
  const dir = "apps/site/src/components/home";
  for (const f of ["apps/site/src/pages/index.astro", ...readdirSync(dir).map((n) => join(dir, n))]) {
    assert.doesNotMatch(read(f), OLD_CLAIM, f);
  }
});

test("the hero has no marquee, only what's tested", () => {
  const hero = read("apps/site/src/components/home/Hero.astro");
  assert.doesNotMatch(hero, /marquee|infinite/);
  assert.match(hero, /providers\.filter\(\(p\) => p\.tutorial\)/);
});

test("built home page: two tested rows, one first-run time", { skip: unbuilt }, () => {
  const html = built(join(SITE, "index.html"));
  const text = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  assert.match(text, /Tested end to end AWS Azure Google Cloud DigitalOcean/);
  assert.match(text, /Tested on every change Rocky Linux 10 Fedora 45 Ubuntu 24\.04 Debian 13/);
  assert.doesNotMatch(text, /Hetzner|RHEL|AlmaLinux/, "untested names stay off the hero");
  assert.doesNotMatch(text, /[Ff]ifteen minutes/);
  assert.match(text, /about ten minutes/);
  assert.match(text, /tested on lab images, not yet in CI and not on hardware/);
});

test("HSTS is a year without preload, and no path rule makes a 404 immutable", { skip: unbuilt }, () => {
  for (const dist of [SITE, DOCS]) {
    const h = built(join(dist, "_headers"));
    // _headers path rules apply to 404s too, so an immutable rule would let a missing file be cached for a year.
    assert.doesNotMatch(h, /immutable/, dist);
    assert.match(h, /Strict-Transport-Security: max-age=31536000; includeSubDomains\n/, dist);
    assert.doesNotMatch(h, /preload/, dist);
  }
});

test("both sites serve security.txt with a contact and an expiry in the future", { skip: unbuilt }, () => {
  for (const [dist, host] of [[SITE, "conn3x.org"], [DOCS, "docs.conn3x.org"]]) {
    const t = built(join(dist, ".well-known/security.txt"));
    assert.match(t, /^Contact: https:\/\/github\.com\/conn3xorg\/conn3x\/security\/advisories\/new$/m);
    assert.match(t, /^Policy: https:\/\/github\.com\/conn3xorg\/conn3x\/security\/policy$/m);
    assert.match(t, new RegExp(`^Canonical: https://${host.replace(/\./g, "\\.")}/\\.well-known/security\\.txt$`, "m"));
    const expires = new Date(/^Expires: (.+)$/m.exec(t)[1]);
    assert.ok(expires > new Date(), `security.txt on ${host} has expired`);
  }
});

test("short URLs redirect to pages that exist", { skip: unbuilt }, () => {
  const page = (dist, path) => existsSync(join(dist, `${path}.html`)) || existsSync(join(dist, path, "index.html"));
  const rules = [
    ...read("apps/site/public/_redirects").split("\n").map((l) => ["site", l]),
    ...read("apps/docs/public/_redirects").split("\n").map((l) => ["docs", l]),
  ].filter(([, l]) => l && !l.startsWith("#") && !l.includes("sitemap"));
  const both = (paths) => paths.flatMap((p) => [p, `${p}/`]);
  const want = { site: both(["/security", "/roadmap", "/install"]), docs: both(["/modules", "/guides", "/reference", "/compare"]) };
  for (const [app, sources] of Object.entries(want)) {
    for (const from of sources) {
      const rule = rules.find(([a, l]) => a === app && l.split(/\s+/)[0] === from);
      assert.ok(rule, `${app} has a redirect for ${from}`);
      const [, to, code] = rule[1].split(/\s+/);
      assert.equal(code, "301");
      const url = new URL(to, app === "site" ? "https://conn3x.org" : "https://docs.conn3x.org");
      const dist = url.hostname === "docs.conn3x.org" ? DOCS : SITE;
      assert.ok(!page(app === "site" ? SITE : DOCS, from.slice(1).replace(/\/$/, "")), `${from} is a real page, so it doesn't need a redirect`);
      assert.ok(page(dist, url.pathname.slice(1)), `${from} -> ${to} lands on a page`);
    }
  }
});

test("blog posts and the graphics rendered for them don't make the old provider claim", () => {
  // A re-render or a new post copied from an old one would bring the claim back without touching any page above.
  const roots = [["scripts/post-graphics", /\.html$/], ["apps/site/src/content/blog", /\.mdx?$/]];
  let seen = 0;
  for (const [root, ext] of roots) {
    for (const f of readdirSync(root, { recursive: true })) {
      if (!ext.test(f)) continue;
      seen++;
      assert.doesNotMatch(read(join(root, f)), OLD_CLAIM, join(root, f));
    }
  }
  assert.ok(seen > 50, `only ${seen} sources found`);
});
