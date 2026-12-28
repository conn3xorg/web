// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// The sitemaps of both sites, one file per section (sitemap-blog-0.xml,
// sitemap-circuits-0.xml, ...) under an index served at /sitemap.xml.
//
// sitemapOptions() is the @astrojs/sitemap config each astro.config uses:
// it splits the URLs into sections and gives each a <lastmod>. A blog post
// is dated by its frontmatter; every other page by the last commit to the
// file it's built from. A URL with no source file gets no lastmod rather
// than a guessed one, and a shallow clone gets none at all, since every
// file there would show the same, latest date.
//
// Run after astro build, it moves the index to /sitemap.xml:
//
//   node scripts/sitemap.mjs <distDir>

import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, renameSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

// A post goes live at 14:00 UTC on its date (apps/site/src/lib/published.js).
const PUBLISH_HOUR_UTC = 14;

/** A section file @astrojs/sitemap writes, as opposed to the index. */
export const SECTION_FILE = /^sitemap-[a-z]+-\d+\.xml$/;

/** Source files a page at path may be built from, most likely first. */
export function candidates(path) {
  const p = path.replace(/^\/+|\/+$/g, "") || "index";
  const [first, second] = p.split("/");
  const files = [];
  for (const ext of ["md", "mdx"]) files.push(`src/content/docs/${p}.${ext}`, `src/content/docs/${p}/index.${ext}`);
  if (first === "blog" && second) for (const ext of ["md", "mdx"]) files.push(`src/content/blog/${second}.${ext}`);
  // /circuits/<name> and /circuits/<name>/grade are built from its data file.
  if (first === "circuits" && second) files.push(`src/data/circuits/${second}.json`);
  files.push(`src/pages/${p}.astro`, `src/pages/${p}/index.astro`);
  return files;
}

/** A blog post's updated date, else its date, as an ISO time; undefined
 * for a file that isn't a post. */
export function postDate(markdown) {
  const front = /^---\n([\s\S]*?)\n---/.exec(markdown)?.[1] ?? "";
  const field = (name) => new RegExp(`^${name}:\\s*["']?(\\d{4}-\\d{2}-\\d{2})`, "m").exec(front)?.[1];
  const day = field("updated") ?? field("date");
  return day ? `${day}T${String(PUBLISH_HOUR_UTC).padStart(2, "0")}:00:00Z` : undefined;
}

/** The section a path belongs to: its first segment, if that's one of
 * sections, else "pages". */
export function sectionOf(path, sections) {
  const first = path.split("/")[1];
  return sections.includes(first) ? first : "pages";
}

/** For the app at appUrl (its directory, as a file: URL), a function from
 * a page's path to the date its sitemap <lastmod> carries, or undefined.
 * The docs' TechArticle dateModified uses the same one, so the two agree. */
export function lastModified(appUrl) {
  const app = fileURLToPath(appUrl);
  const git = (...args) => execFileSync("git", args, { cwd: app, encoding: "utf8" }).trim();
  const shallow = git("rev-parse", "--is-shallow-repository") === "true";
  if (shallow) console.warn("sitemap: shallow clone, so no lastmod is written");
  return (path) => {
    const file = candidates(path).find((f) => existsSync(join(app, f)));
    if (!file) return undefined;
    if (file.startsWith("src/content/blog/")) return postDate(readFileSync(join(app, file), "utf8"));
    if (shallow) return undefined;
    return git("log", "-1", "--format=%cI", "--", file) || undefined;
  };
}

/** Whether conn3x.org leaves path out of its sitemap. hasDocs(name) says
 * whether docs.conn3x.org has a page for that circuit.
 * - /circuits/<name>/grade: noindex, little text of its own.
 * - /circuits/<name> with a docs page: its canonical is the docs page.
 * - /blog/<n>: a page of the post list; /blog and the posts are listed. */
export function leftOut(path, hasDocs) {
  if (/^\/circuits\/[^/]+\/grade$/.test(path) || /^\/blog\/\d+$/.test(path)) return true;
  const circuit = /^\/circuits\/([^/]+)$/.exec(path)?.[1];
  return circuit !== undefined && hasDocs(circuit);
}

/** @astrojs/sitemap options for the app at appUrl (its directory, as a
 * file: URL), split into sections by the first path segment. exclude(path)
 * leaves a page out.
 * @param {URL} appUrl
 * @param {string[]} sections
 * @param {(path: string) => boolean} [exclude] */
export function sitemapOptions(appUrl, sections, exclude = () => false) {
  const dateOf = lastModified(appUrl);
  const chunk = (name) => (item) => (sectionOf(new URL(item.url).pathname, sections) === name ? item : undefined);
  return {
    // Only the sitemap 0.9 namespace: no page lists news, images, video or alternates.
    namespaces: { news: false, xhtml: false, image: false, video: false },
    // A browser renders each file through public/sitemap.xsl, as a table.
    // It must be same-origin, which the site URL @astrojs/sitemap joins it to is.
    xslURL: "/sitemap.xsl",
    serialize(item) {
      const lastmod = dateOf(new URL(item.url).pathname);
      return lastmod ? { ...item, lastmod } : item;
    },
    // Anything not in a named section lands in @astrojs/sitemap's default "pages".
    chunks: Object.fromEntries(sections.map((s) => [s, chunk(s)])),
    filter: (page) => !exclude(new URL(page).pathname),
  };
}

function main(dist) {
  // Serve the index at /sitemap.xml, where crawlers look first; _redirects
  // sends the old /sitemap-index.xml there with a 301.
  renameSync(join(dist, "sitemap-index.xml"), join(dist, "sitemap.xml"));
  for (const name of readdirSync(dist).filter((n) => SECTION_FILE.test(n)).sort()) {
    const xml = readFileSync(join(dist, name), "utf8");
    const total = (xml.match(/<url>/g) || []).length;
    const dated = (xml.match(/<lastmod>/g) || []).length;
    console.log(`sitemap: ${name}: ${total} URLs, ${dated} with lastmod`);
  }
}

if (import.meta.url === `file://${process.argv[1]}`) main(process.argv[2]);
