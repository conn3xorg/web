// @ts-check
// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0
import { defineConfig, fontProviders } from "astro/config";
import sitemap from "@astrojs/sitemap";
import { existsSync } from "node:fs";
import { leftOut, sitemapOptions } from "../../scripts/sitemap.mjs";

// The same check src/lib/circuit-docs.ts makes before it points a circuit's
// canonical at its docs page.
const docsDir = new URL("../docs/src/content/docs/circuits/", import.meta.url);
/** @param {string} name */
const hasDocs = (name) => existsSync(new URL(`${name}.md`, docsDir));

// Each font ships as a core file holding only what the site prints (ASCII,
// curly quotes, dashes and a few symbols and letters); anything else draws
// in the fallback font. No second face for the rest of Latin-1: Safari turns
// off underline skip-ink for a family with a unicode-range face it never
// loads. Cut the core file again, with fontTools, to add a character:
//   pyftsubset src/fonts/<name>-latin-wght-normal.woff2 --flavor=woff2 \
//     --layout-features=ccmp,locl,mark,mkmk,kern,liga,clig,calt,rlig,rvrn,tnum \
//     --unicodes=<coreRange> --output-file=src/fonts/<name>-core-wght-normal.woff2
// and copy it to ../docs/public/fonts, which uses the same files.
/** @type {[string]} */
const coreRange = ["U+0020-007E,U+00A0,U+00A3,U+00A9,U+00AE,U+00B7,U+00D7,U+00E9,U+00FD,U+2013-2014,U+2018-2019,U+201C-201D,U+2022,U+2026,U+2039-203A"];

export default defineConfig({
  site: "https://conn3x.org",
  output: "static",
  trailingSlash: "never",
  build: {
    format: "file",
    // Every stylesheet ships as a file so the CSP needs no style hashes.
    inlineStylesheets: "never",
  },
  // Scope component styles with a short class rather than a data attribute
  // on every element: same specificity, noticeably smaller pages.
  scopedStyleStrategy: "class",
  integrations: [sitemap(sitemapOptions(new URL(".", import.meta.url), ["blog", "circuits"], (path) => leftOut(path, hasDocs)))],
  // Highlighting writes inline styles, which the CSP doesn't allow.
  markdown: { syntaxHighlight: false },
  fonts: [
    {
      provider: fontProviders.local(),
      name: "Schibsted Grotesk",
      cssVariable: "--font-schibsted",
      fallbacks: ["system-ui", "sans-serif"],
      options: {
        variants: [
          { src: ["./src/fonts/schibsted-grotesk-core-wght-normal.woff2"], weight: "400 800", style: "normal", unicodeRange: coreRange },
        ],
      },
    },
    {
      provider: fontProviders.local(),
      name: "JetBrains Mono",
      cssVariable: "--font-jetbrains",
      fallbacks: ["ui-monospace", "monospace"],
      options: {
        variants: [
          { src: ["./src/fonts/jetbrains-mono-core-wght-normal.woff2"], weight: "400 700", style: "normal", unicodeRange: coreRange },
        ],
      },
    },
  ],
});
