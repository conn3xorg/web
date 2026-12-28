// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// csp.mjs hashes the inline scripts and styles it finds into _headers. A
// build step that runs after it, or edits a page after it ran, ships a
// policy that blocks the page's own code: the build passes and every page
// loses prefetch, its table of contents and its copy buttons. This checks
// the built pages against the _headers that ships with them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { htmlFiles, pageHashes } from "./csp.mjs";

const dists = ["apps/site/dist", "apps/docs/dist"];
const unbuilt = !dists.every(existsSync) && !process.env.CI && "not built";

// Cloudflare _headers: blocks of a URL pattern and its indented headers.
// shortcut: handles path patterns with * and :name only, enough for ours;
// absolute-URL patterns are skipped.
function rules(text) {
  const out = [];
  for (const line of text.split("\n")) {
    if (!line.trim() || line.trimStart().startsWith("#")) continue;
    if (!/^\s/.test(line)) {
      const re = line.trim().replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/:\w+/g, "[^/]+");
      out.push({ pattern: line.trim(), re: new RegExp(`^${re}$`), csp: [] });
    } else {
      const m = line.match(/^\s+Content-Security-Policy:\s*(.*)$/i);
      if (m && out.length) out.at(-1).csp.push(m[1]);
    }
  }
  return out.filter((r) => r.pattern.startsWith("/"));
}

// The sources a browser checks an inline element against, with CSP's fallbacks.
function sources(csp, kind) {
  const d = new Map(csp.split(";").map((s) => s.trim().split(/\s+/)).filter((p) => p[0]).map(([k, ...v]) => [k.toLowerCase(), v]));
  return new Set(d.get(`${kind}-src-elem`) ?? d.get(`${kind}-src`) ?? d.get("default-src") ?? []);
}

const url = (dist, file) => "/" + relative(dist, file).split(sep).join("/").replace(/(^|\/)index\.html$/, "$1");

const checked = new Map();
const check = (dist) => checked.get(dist) ?? checked.set(dist, checkDist(dist)).get(dist);

function checkDist(dist) {
  const policies = rules(readFileSync(join(dist, "_headers"), "utf8")).flatMap((r) => r.csp.map((csp) => ({ ...r, csp })));
  const missing = [];
  const used = new Map(policies.map((p) => [p, { script: new Set(), style: new Set() }]));
  for (const file of htmlFiles(dist)) {
    const path = url(dist, file);
    const page = pageHashes(readFileSync(file, "utf8"));
    const applies = policies.filter((p) => p.re.test(path));
    if (!applies.length) missing.push(`${path}: no Content-Security-Policy rule matches`);
    // Every policy that applies is enforced, so each must allow every element.
    for (const p of applies) {
      for (const [kind, set] of [["script", page.scripts], ["style", page.styles]]) {
        const allowed = sources(p.csp, kind);
        for (const h of set) {
          used.get(p)[kind].add(h);
          if (!allowed.has(h)) missing.push(`${path}: inline <${kind}> ${h} not in ${p.pattern} ${kind}-src`);
        }
      }
    }
  }
  const unused = [];
  for (const [p, u] of used) {
    for (const kind of ["script", "style"]) {
      for (const h of sources(p.csp, kind)) if (h.startsWith("'sha256-") && !u[kind].has(h)) unused.push(`${p.pattern} ${kind}-src ${h}: no page uses it`);
    }
  }
  return { missing, unused };
}

for (const dist of dists) {
  test(`${dist}: _headers allows every inline script and style`, { skip: unbuilt }, () => {
    assert.ok(existsSync(join(dist, "_headers")), `${dist}/_headers is missing: run pnpm build first`);
    const { missing } = check(dist);
    assert.deepEqual(missing, [], `the CSP blocks these, so the browser won't run them:\n${missing.join("\n")}`);
  });

  // A hash nothing uses allows code the site doesn't ship. csp.mjs writes
  // only what it finds, so one here means a page changed after it ran.
  test(`${dist}: _headers has no hash that no page uses`, { skip: unbuilt }, () => {
    const { unused } = check(dist);
    assert.deepEqual(unused, [], unused.join("\n"));
  });
}
