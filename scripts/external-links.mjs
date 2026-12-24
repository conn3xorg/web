// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Makes every link to another site open in a new tab, after the build, so
// Markdown, components and Starlight's own links are all covered in one
// place. conn3x.org and docs.conn3x.org are one site: links between them
// stay in the tab. Each external link gets target="_blank", rel="noopener
// noreferrer", and text a screen reader announces; a link with only text
// inside also gets a small arrow, hidden from screen readers.
//
//   node scripts/external-links.mjs <distDir>

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const INTERNAL = new Set(["conn3x.org", "www.conn3x.org", "docs.conn3x.org"]);
const NOTE = '<span class="sr-only"> (opens in a new tab)</span>';
const ARROW = '<span class="ext" aria-hidden="true">↗</span>';
// Content that isn't a run of text, such as a card or an icon, gets no arrow.
const BLOCK = /<(?:div|p|h[1-6]|ul|ol|li|img|svg|picture|figure|section|article|header|footer|table)\b/i;
// An <a> start tag, and not <a-foo> or <abbr>.
const OPEN = /<a(?=[\s>\/])[^>]*>/gi;
// A start tag, then its content up to </a>, never past the next <a>: a
// browser closes an unclosed anchor there.
const WHOLE = /(<a(?=[\s>\/])[^>]*>)((?:(?!<a[\s>\/]|<\/a>)[\s\S])*)<\/a>/gi;
// A quoted or unquoted attribute value, as HTML allows.
const value = (name) => new RegExp(`\\s${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s"'=<>\`]+))`, "i");

const decode = (s) =>
  s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|(amp|lt|gt|quot|apos|colon|sol|tab|newline));?/gi, (m, d, x, n) =>
    d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", colon: ":", sol: "/", tab: "\t", newline: "\n" }[n.toLowerCase()],
  );

/** The href of an <a> start tag, decoded as a browser reads it, or undefined. */
export function hrefOf(tag) {
  const m = value("href").exec(tag);
  return m && decode(m[1] ?? m[2] ?? m[3]);
}

/** Whether href, resolved as a browser on conn3x.org would, leaves conn3x.org and docs.conn3x.org. */
export function isExternal(href) {
  try {
    // URL() trims, drops tabs and newlines, reads \ as / and // as the scheme's, as browsers do.
    const url = new URL(href, "https://conn3x.org/");
    return (url.protocol === "https:" || url.protocol === "http:") && !INTERNAL.has(url.hostname);
  } catch {
    return false;
  }
}

function newTab(tag) {
  // Only the ">" goes: a "/" before it may end an unquoted href.
  let t = tag.slice(0, -1);
  const target = value("target");
  t = target.test(t) ? t.replace(target, ' target="_blank"') : `${t} target="_blank"`;
  const rel = value("rel");
  const m = rel.exec(t);
  const words = new Set([...(m ? (m[1] ?? m[2] ?? m[3]).split(/\s+/).filter(Boolean) : []), "noopener", "noreferrer"]);
  t = m ? t.replace(rel, ` rel="${[...words].join(" ")}"`) : `${t} rel="noopener noreferrer"`;
  return `${t}>`;
}

/** html with every external <a> opening in a new tab. */
export function externalLinks(html) {
  // The note goes in first, where the anchor is closed, so the second pass knows which tags it saw.
  const noted = html.replace(WHOLE, (whole, tag, inner) => {
    const href = hrefOf(tag);
    if (href === undefined || href === null || !isExternal(href) || inner.includes(NOTE)) return whole;
    return `${tag}${inner}${BLOCK.test(inner) ? "" : ARROW}${NOTE}</a>`;
  });
  return noted.replace(OPEN, (tag) => {
    const href = hrefOf(tag);
    return href !== undefined && href !== null && isExternal(href) ? newTab(tag) : tag;
  });
}

function* htmlFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(path);
    else if (entry.name.endsWith(".html")) yield path;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dist] = process.argv.slice(2);
  let n = 0;
  for (const file of htmlFiles(dist)) {
    const html = readFileSync(file, "utf8");
    const out = externalLinks(html);
    if (out !== html) {
      writeFileSync(file, out);
      n++;
    }
  }
  console.log(`external-links: ${n} pages rewritten`);
}
