// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

import { defineRouteMiddleware } from "@astrojs/starlight/route-data";
import { SECTIONS, entriesOf, groupOf, hrefOf, sectionOf, type Entry } from "./sections";

// With build.format "file", Starlight's canonical and og:url end in .html,
// which the host 307s to the bare path. Google then reads every page as an
// alternate of a redirect, so point both at the URL the page is served at.
const bare = (url: string) => url.replace(/\/index\.html$/, "/").replace(/\.html$/, "");

export const onRequest = defineRouteMiddleware((context) => {
  const route = context.locals.starlightRoute;
  for (const { tag, attrs } of route.head) {
    if (!attrs) continue;
    if (tag === "link" && attrs.rel === "canonical" && typeof attrs.href === "string") {
      attrs.href = bare(attrs.href);
    }
    if (tag === "meta" && attrs.property === "og:url" && typeof attrs.content === "string") {
      attrs.content = bare(attrs.content);
    }
  }

  // Sections: the tabs read which is current, and the sidebar shows only
  // its pages, in their groups. (Flattening a one-group section would turn
  // its pages into top-level links, which Starlight styles as headings.)
  const full = route.sidebar as Entry[];
  const current = sectionOf(full, context.url.pathname);
  const group = groupOf(full);
  context.locals.conn3xNav = {
    current: current.id,
    group: group && group.label !== current.label ? { label: group.label, href: hrefOfGroup(group) } : undefined,
    sections: SECTIONS.map((s) => ({ id: s.id, label: s.label, href: hrefOf(full, s), current: s === current })),
  };
  const mine = entriesOf(full, current);
  route.sidebar = mine as typeof route.sidebar;
});

function hrefOfGroup(g: Entry): string {
  const walk = (e: Entry): string | undefined => (e.type === "link" ? e.href : e.entries.map(walk).find(Boolean));
  return bare(walk(g) ?? "/").replace(/\/$/, "") || "/";
}
