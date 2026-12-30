// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

import { defineRouteMiddleware } from "@astrojs/starlight/route-data";
import { pathToFileURL } from "node:url";
import { SECTIONS, entriesOf, groupOf, hrefOf, sectionOf, type Entry } from "./sections";
import { pageTitle } from "./titles";
import { gradeOf } from "./grades";
import { jsonLd } from "../../../scripts/json-ld.mjs";
import { lastModified } from "../../../scripts/sitemap.mjs";

// With build.format "file", Starlight's canonical and og:url end in .html,
// which the host 307s to the bare path. Google then reads every page as an
// alternate of a redirect, so point both at the URL the page is served at.
const bare = (url: string) => url.replace(/\/index\.html$/, "/").replace(/\.html$/, "");

const SITE = "https://docs.conn3x.org";
const ORG = {
  "@type": "Organization",
  name: "Conn3x",
  url: "https://conn3x.org",
  logo: "https://conn3x.org/logo.png",
  sameAs: ["https://github.com/conn3xorg", "https://x.com/conn3xone", "https://www.youtube.com/@conn3xlabs"],
};
// The date a page's sitemap <lastmod> carries, so dateModified agrees with
// it. The build runs in apps/docs (this file is bundled elsewhere, so its
// own URL doesn't point there).
const dateOf = lastModified(pathToFileURL(process.cwd() + "/"));

export const onRequest = defineRouteMiddleware((context) => {
  const route = context.locals.starlightRoute;
  const slug = route.id || "index";
  const { title: heading, description = "" } = route.entry.data;
  const title = pageTitle(slug, heading, description);
  for (const entry of route.head) {
    const { tag, attrs } = entry;
    if (tag === "title") entry.content = title;
    if (!attrs) continue;
    if (tag === "meta" && attrs.property === "og:title") attrs.content = title;
    if (tag === "link" && attrs.rel === "canonical" && typeof attrs.href === "string") {
      attrs.href = bare(attrs.href);
    }
    if (tag === "meta" && attrs.property === "og:url" && typeof attrs.content === "string") {
      attrs.content = bare(attrs.content);
    }
  }

  // Search engines read what a page is from schema.org data: the home page
  // says who publishes the docs, every other page that it's an article.
  if (slug !== "404") {
    const url = new URL(slug === "index" ? "/" : `/${slug}`, SITE).href;
    const modified = dateOf(new URL(url).pathname);
    // In UTC, as @astrojs/sitemap writes the same date.
    const dateModified = modified && new Date(modified).toISOString();
    const data =
      slug === "index"
        ? { "@context": "https://schema.org", ...ORG }
        : {
            "@context": "https://schema.org",
            "@type": "TechArticle",
            headline: title.replace(/ \| Conn3x docs$/, ""),
            description,
            ...(dateModified ? { dateModified } : {}),
            inLanguage: "en",
            mainEntityOfPage: { "@type": "WebPage", "@id": url },
            publisher: ORG,
          };
    route.head.push({ tag: "script", attrs: { type: "application/ld+json" }, content: jsonLd(data) });
  }

  // A circuit page's grade is added after its Markdown renders
  // (components/MarkdownContent.astro), so "On this page" lists it here.
  const toc = route.toc?.items;
  if (toc && /^circuits\/[a-z0-9-]+$/.test(slug) && gradeOf(slug.slice("circuits/".length))) {
    const at = toc.findIndex((i) => i.slug === "source");
    toc.splice(at < 0 ? toc.length : at, 0, { depth: 2, slug: "grade", text: "Grade", children: [] });
  }

  // Sections: the tabs read which is current, and the sidebar shows only
  // its pages, in their groups. (Flattening a one-group section would turn
  // its pages into top-level links, which Starlight styles as headings.)
  const full = route.sidebar as Entry[];
  const current = sectionOf(full, context.url.pathname);
  const group = groupOf(full);
  context.locals.conn3xNav = {
    current: current.id,
    // A section made of one group is that group: no second crumb for it.
    group: group && !(current.groups.length === 1 && current.groups[0] === group.label) ? { label: group.label, href: hrefOfGroup(group) } : undefined,
    sections: SECTIONS.map((s) => ({ id: s.id, label: s.label, href: hrefOf(full, s), current: s === current })),
  };
  const mine = entriesOf(full, current);
  route.sidebar = mine as typeof route.sidebar;
});

// Modules has no overview page of its own, and its first page is acl, so
// its crumb goes where the footer's Modules link goes: the part of Steps
// that introduces modules.
const GROUP_HOME: Record<string, string> = { Modules: "/reference/circuits/steps#modules" };

function hrefOfGroup(g: Entry): string {
  if (g.type === "group" && GROUP_HOME[g.label]) return GROUP_HOME[g.label];
  const walk = (e: Entry): string | undefined => (e.type === "link" ? e.href : e.entries.map(walk).find(Boolean));
  return bare(walk(g) ?? "/").replace(/\/$/, "") || "/";
}
