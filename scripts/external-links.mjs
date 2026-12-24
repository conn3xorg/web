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

function* htmlFiles(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) yield* htmlFiles(path);
    else if (entry.name.endsWith(".html")) yield path;
  }
}

/** Whether href leaves conn3x.org and docs.conn3x.org. */
export function isExternal(href) {
  if (!/^https?:\/\//i.test(href)) return false;
  try {
    return !INTERNAL.has(new URL(href).hostname.toLowerCase());
  } catch {
    return false;
  }
}

/** html with every external <a> opening in a new tab. Anchors don't nest, so the next </a> closes each one. */
export function externalLinks(html) {
  return html.replace(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi, (whole, attrs, inner) => {
    const href = /\shref\s*=\s*"([^"]*)"/i.exec(attrs)?.[1].replace(/&amp;/g, "&");
    if (!href || !isExternal(href) || inner.includes('class="sr-only"> (opens')) return whole;
    let a = attrs;
    if (/\starget\s*=/i.test(a)) a = a.replace(/\starget\s*=\s*"[^"]*"/i, ' target="_blank"');
    else a += ' target="_blank"';
    if (/\srel\s*=/i.test(a)) a = a.replace(/\srel\s*=\s*"([^"]*)"/i, (_, r) => ` rel="${[...new Set([...r.split(/\s+/).filter(Boolean), "noopener", "noreferrer"])].join(" ")}"`);
    else a += ' rel="noopener noreferrer"';
    return `<a${a}>${inner}${BLOCK.test(inner) ? "" : ARROW}${NOTE}</a>`;
  });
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
