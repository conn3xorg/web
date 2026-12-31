// @ts-check
// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0
import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import sitemap from "@astrojs/sitemap";
import { sitemapOptions } from "../../scripts/sitemap.mjs";
import { readdirSync, readFileSync } from "node:fs";
import { isDevice, isWindows } from "./src/module-groups.mjs";

// Module pages are generated flat, so the Windows ones are split out here rather than by folder.
const modules = readdirSync(new URL("./src/content/docs/modules/", import.meta.url))
  .filter((f) => f.endsWith(".md"))
  .map((f) => `modules/${f.slice(0, -3)}`)
  .sort();
// A module whose description starts "Experimental." gets the badge, so the sidebar can't disagree with its page.
const isExperimental = (slug) =>
  /^description: "Experimental\./m.test(readFileSync(new URL(`./src/content/docs/${slug}.md`, import.meta.url), "utf8"));
const badged = (slug) => (isExperimental(slug) ? { slug, badge: { text: "Experimental", variant: "caution" } } : slug);

export default defineConfig({
  site: "https://docs.conn3x.org",
  output: "static",
  trailingSlash: "never",
  // Starlight 0.43 stopped forcing :where() selectors; keep them, so our
  // overrides win as they did before.
  scopedStyleStrategy: "where",
  build: {
    format: "file",
    // Inline, so a page's first paint doesn't wait on a stylesheet round
    // trip; scripts/csp.mjs hashes each <style> into the CSP (one hash, as
    // every page shares the same CSS).
    inlineStylesheets: "always",
  },
  integrations: [
    // Ours, not the one Starlight adds, so the sitemap can be split by section.
    sitemap(sitemapOptions(new URL(".", import.meta.url), ["circuits", "modules", "reference", "guides", "tutorials"])),
    starlight({
      title: "Conn3x",
      description: "Docs for Conn3x, the IaCC tool: infrastructure as code and configuration management in one plan.",
      logo: { light: "./src/logo.svg", dark: "./src/logo-dark.svg", replacesTitle: true },
      favicon: "/favicon.svg",
      editLink: { baseUrl: "https://github.com/conn3xorg/web/edit/main/apps/docs/" },
      // Code-block styles inline in the page, not a stylesheet linked from the
      // body: that link held back every paragraph after the first code block
      // until it loaded, which made /install's largest paint flip between
      // about 0.9 and 1.7 s (web#695).
      expressiveCode: { emitExternalStylesheet: false },
      customCss: ["@conn3x/brand/tokens.css", "./src/styles/brand.css"],
      components: {
        ThemeProvider: "./src/components/ThemeProvider.astro",
        ThemeSelect: "./src/components/ThemeSelect.astro",
        PageTitle: "./src/components/PageTitle.astro",
        Header: "./src/components/Header.astro",
        Sidebar: "./src/components/Sidebar.astro",
        PageFrame: "./src/components/PageFrame.astro",
        MarkdownContent: "./src/components/MarkdownContent.astro",
      },
      lastUpdated: false,
      routeMiddleware: "./src/routeData.ts",
      head: [
        // The fonts are the text a page paints last; fetch them with the HTML,
        // not after the CSS and layout, so they land before the first paint on
        // most loads. Nearly every page has code near the top.
        { tag: "link", attrs: { rel: "preload", href: "/fonts/schibsted-grotesk-core-wght-normal.woff2", as: "font", type: "font/woff2", crossorigin: "" } },
        { tag: "link", attrs: { rel: "preload", href: "/fonts/jetbrains-mono-core-wght-normal.woff2", as: "font", type: "font/woff2", crossorigin: "" } },
        // Idle work waits for the largest paint. Starlight's search fetches its
        // 97 KB UI as soon as the browser is idle, which can be just before that
        // paint, and Lighthouse then charges it to LCP. A browser without LCP
        // entries or requestIdleCallback is left alone; a background tab, which
        // gets no LCP entry, runs the work a second after load.
        { tag: "script", content: 'if(window.requestIdleCallback&&PerformanceObserver.supportedEntryTypes?.includes("largest-contentful-paint")){const ric=requestIdleCallback.bind(window),held=[];let painted=false;const go=()=>{if(painted)return;painted=true;for(const [cb,o] of held)ric(cb,o)};new PerformanceObserver((_,ob)=>{ob.disconnect();go()}).observe({type:"largest-contentful-paint",buffered:true});addEventListener("load",()=>setTimeout(go,1000),{once:true});window.requestIdleCallback=(cb,o)=>painted?ric(cb,o):(held.push([cb,o]),0)}' },
        // A table wider than the page scrolls in its own box (styles/brand.css),
        // so it has to take keyboard focus for the keys to scroll it. Only the
        // tables that overflow get a tab stop, rechecked when the window resizes,
        // and each is named by the heading above it (the page title if there's
        // none), so a screen reader doesn't land on an unnamed table.
        { tag: "script", content: 'addEventListener("DOMContentLoaded",()=>{const t=[...document.querySelectorAll(".sl-markdown-content table")],h=[...document.querySelectorAll(".sl-markdown-content :is(h2,h3)[id]")],n=e=>{let l=document.getElementById("_top");for(const x of h)if(x.compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING)l=x;return l},f=()=>{for(const e of t){if(e.scrollWidth>e.clientWidth){e.setAttribute("tabindex","0");const l=n(e);l&&e.setAttribute("aria-labelledby",l.id)}else{e.removeAttribute("tabindex");e.removeAttribute("aria-labelledby")}}};f();let r=0;addEventListener("resize",()=>{clearTimeout(r);r=setTimeout(f,200)})})' },
        // Expressive Code makes a code block that overflows a focusable region,
        // and drops the role again when it fits, but gives it no name. Several
        // unnamed regions on a page are indistinguishable landmarks, so each one
        // is named while it has the role: "Terminal" or "Code", the heading
        // above it, and a number when a heading has more than one block.
        { tag: "script", content: 'let L;new MutationObserver(m=>{for(const{target:e}of m){if(e.tagName!=="PRE"||!e.closest(".expressive-code"))continue;if(!L){L=new Map;const h=[...document.querySelectorAll(".sl-markdown-content :is(h2,h3)[id]")],c=new Map,p=[...document.querySelectorAll(".expressive-code pre")].map(x=>{let l=document.getElementById("_top");for(const y of h)if(y.compareDocumentPosition(x)&Node.DOCUMENT_POSITION_FOLLOWING)l=y;const t=l?l.textContent.trim():document.title;c.set(t,(c.get(t)||0)+1);return[x,t,c.get(t)]});for(const[x,t,k]of p)L.set(x,(x.closest(".is-terminal")?"Terminal":"Code")+(c.get(t)>1?" "+k:"")+": "+t)}e.getAttribute("role")==="region"?e.setAttribute("aria-label",L.get(e)):e.removeAttribute("aria-label")}}).observe(document.documentElement,{subtree:true,attributeFilter:["role"]})' },
        { tag: "link", attrs: { rel: "sitemap", href: "/sitemap.xml" } },
        { tag: "meta", attrs: { property: "og:image", content: "https://docs.conn3x.org/og.png" } },
        { tag: "meta", attrs: { name: "twitter:card", content: "summary_large_image" } },
        { tag: "meta", attrs: { name: "twitter:image", content: "https://docs.conn3x.org/og.png" } },
        { tag: "meta", attrs: { property: "og:image:alt", content: "The Conn3x logo above the line: One plan for your cloud and the servers it creates. Open source, built on OpenTofu." } },
        { tag: "meta", attrs: { name: "twitter:image:alt", content: "The Conn3x logo above the line: One plan for your cloud and the servers it creates. Open source, built on OpenTofu." } },
        // Cloudflare Web Analytics, shared with conn3x.org; filter by host to see the docs.
        { tag: "script", content: 'if(/(^|\\.)conn3x\\.org$/.test(location.hostname)){const s=document.createElement("script");s.defer=true;s.src="https://static.cloudflareinsights.com/beacon.min.js";s.dataset.cfBeacon=\'{"token":"a6d1b39fdbab4414a50520fcbe318d8a"}\';document.head.append(s)}' },
      ],
      sidebar: [
        { label: "Start here", items: ["install", { slug: "tutorials/try-locally", label: "Try it locally" }, { slug: "tutorials/first-server", label: "Your first server" }, "concepts", "troubleshooting", { slug: "network-devices", badge: { text: "Experimental", variant: "caution" } }] },
        {
          label: "Tutorials",
          items: [
            { slug: "tutorials", label: "All tutorials" },
            // try-locally and first-server are under Get started, so each page sits in one section.
            ...["digitalocean", "google-cloud", "azure", "aws", "bastion", "secrets", "drift-in-ci", "migrate-ansible", "bigquery", "private-ai-box", "active-directory-lab"].map((page) => `tutorials/${page}`),
          ],
        },
        {
          label: "Guides",
          items: ["guides/provision-and-configure", "guides/hosts-from-cloud-tags", "guides/hosts-from-netbox", "guides/bastions", "guides/drift", "guides/undo-a-change", "guides/compliance-checks", "guides/adopt-servers", "guides/database", "guides/secrets-from-managers", "guides/paths-as-root", "guides/share-a-circuit", "guides/test-a-circuit", "guides/handlers-and-flush", "guides/policy-checks", "guides/web-ui", "guides/migrate-from-ansible", "guides/ansible-convert-coverage", "guides/migrate-from-puppet", "guides/migrate-from-terraform"],
        },
        {
          label: "Compare",
          items: [
            { slug: "compare/terraform-and-ansible", label: "Terraform and Ansible" },
            { slug: "compare/ansible", label: "Ansible" },
          ],
        },
        {
          label: "Circuits",
          collapsed: true,
          items: [{ slug: "circuits", label: "Circuits overview" }, { slug: "reference/circuit-grades", label: "How grades work" }, { autogenerate: { directory: "circuits" } }],
        },
        {
          label: "Circuit language",
          items: [
            { slug: "reference/circuits", label: "Language overview" },
            ...["hosts", "ssh", "steps", "handlers", "rescues", "removal", "secrets", "addresses", "expressions"].map((page) => `reference/circuits/${page}`),
            "reference/host-facts",
            "reference/host-packages-and-services",
            "reference/host-files-and-commands",
            "reference/eos-device",
            "reference/security-model",
            "reference/assurance-case",
          ],
        },
        {
          label: "CLI",
          collapsed: true,
          items: [
            { slug: "reference/cli", label: "CLI overview" },
            ...["init", "validate", "plan", "apply", "destroy", "drift", "rollback", "run", "json-output", "convert-ansible", "convert-salt", "convert-puppet", "convert-chef", "generate-step", "each", "lint", "test", "lsp", "mcp", "show", "state", "output", "fmt", "providers", "version"].map(
              (cmd) => `reference/cli/${cmd}`,
            ),
          ],
        },
        {
          label: "Modules",
          collapsed: true,
          items: [
            { slug: "modules", label: "Modules overview" },
            ...modules.filter((m) => !isWindows(m) && !isDevice(m)).map(badged),
            {
              label: "Windows",
              collapsed: true,
              badge: { text: "Preview", variant: "note" },
              items: modules.filter(isWindows).map(badged),
            },
            {
              label: "Network devices",
              collapsed: true,
              badge: { text: "Experimental", variant: "caution" },
              items: modules.filter(isDevice),
            },
          ],
        },
        { label: "Get involved", items: ["contribute", "style", "roadmap"] },
        {
          label: "Internals",
          collapsed: true,
          items: ["plan-reads", "state", "revision-and-handlers", "connections"].map((page) => `internals/${page}`),
        },
        "reference/glossary",
        { slug: "reference/maturity", label: "Maturity labels" },
      ],
    }),
  ],
});
