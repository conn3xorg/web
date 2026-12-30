// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// The docs' sections: the tabs under the header. Each takes some of the
// sidebar's top-level groups and links; a page belongs to the section that
// holds it in the sidebar, or, for a page the sidebar doesn't list, the one
// its path points to. URLs don't change: only the navigation does.

export type Entry =
  | { type: "link"; label: string; href: string; isCurrent: boolean; attrs?: Record<string, unknown>; badge?: unknown }
  | { type: "group"; label: string; entries: Entry[]; collapsed: boolean; badge?: unknown };

export type Section = { id: string; label: string; groups: string[]; links: string[]; paths: RegExp };

export const SECTIONS: Section[] = [
  { id: "start", label: "Get started", groups: ["Start here", "Compare"], links: [], paths: /^$/ },
  { id: "tutorials", label: "Tutorials", groups: ["Tutorials"], links: [], paths: /^tutorials(\/|$)/ },
  { id: "guides", label: "Guides", groups: ["Guides"], links: [], paths: /^guides(\/|$)/ },
  { id: "circuits", label: "Circuit docs", groups: ["Circuits"], links: [], paths: /^circuits(\/|$)/ },
  { id: "reference", label: "Reference", groups: ["Circuit language", "CLI", "Modules"], links: ["/reference/glossary", "/reference/maturity"], paths: /^(reference|modules)(\/|$)/ },
  { id: "project", label: "Project", groups: ["Internals", "Get involved"], links: [], paths: /^internals(\/|$)/ },
];

const bare = (href: string) => href.replace(/\/index\.html$/, "/").replace(/\.html$/, "").replace(/\/$/, "") || "/";
const has = (e: Entry): boolean => (e.type === "link" ? e.isCurrent : e.entries.some(has));
export const first = (e: Entry): string | undefined => (e.type === "link" ? e.href : e.entries.map(first).find(Boolean));

/** The section a top-level sidebar entry belongs to. */
export function sectionOfEntry(e: Entry): Section | undefined {
  return SECTIONS.find((s) => (e.type === "group" ? s.groups.includes(e.label) : s.links.includes(bare(e.href))));
}

/** The entries of the full sidebar that belong to section s. */
export function entriesOf(sidebar: Entry[], s: Section): Entry[] {
  return sidebar.filter((e) => sectionOfEntry(e) === s);
}

/** The section for a page: the one holding it in the sidebar, else the one its path is under, else Get started. */
export function sectionOf(sidebar: Entry[], pathname: string): Section {
  const top = sidebar.find(has);
  const held = top && sectionOfEntry(top);
  if (held) return held;
  const path = bare(pathname).replace(/^\//, "");
  return SECTIONS.find((s) => s.paths.test(path)) ?? SECTIONS[0];
}

/** Where a section's tab goes: its first page. */
export function hrefOf(sidebar: Entry[], s: Section): string {
  return bare(entriesOf(sidebar, s).map(first).find(Boolean) ?? "/");
}

/** The top-level sidebar group holding the current page, if any. */
export function groupOf(sidebar: Entry[]): Entry | undefined {
  return sidebar.find((e) => e.type === "group" && has(e));
}
