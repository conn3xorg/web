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
        variants: [{ src: ["./src/fonts/schibsted-grotesk-latin-wght-normal.woff2"], weight: "400 800", style: "normal" }],
      },
    },
    {
      provider: fontProviders.local(),
      name: "JetBrains Mono",
      cssVariable: "--font-jetbrains",
      fallbacks: ["ui-monospace", "monospace"],
      options: {
        variants: [{ src: ["./src/fonts/jetbrains-mono-latin-wght-normal.woff2"], weight: "400 700", style: "normal" }],
      },
    },
  ],
});
