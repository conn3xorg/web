// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// The navigation both properties share: the header links, the primary
// action and the footer columns. Hrefs are absolute so one list serves
// conn3x.org and docs.conn3x.org; local() makes a property's own links
// relative, so they work on a preview host too.
export const SITE = "https://conn3x.org";
export const DOCS = "https://docs.conn3x.org";
export const REPO = "https://github.com/conn3xorg/conn3x";

export const primary = [
  { label: "Circuits", href: `${SITE}/circuits`, id: "circuits" },
  { label: "Builder", href: `${SITE}/build`, id: "build" },
  { label: "Providers", href: `${SITE}/providers`, id: "providers" },
  { label: "Docs", href: DOCS, id: "docs" },
  { label: "Blog", href: `${SITE}/blog`, id: "blog" },
  { label: "Community", href: `${SITE}/community`, id: "community" },
];

export const action = { label: "Try it locally", href: `${DOCS}/tutorials/try-locally` };

export const footer = [
  ["Product", [["Circuits", `${SITE}/circuits`], ["Builder", `${SITE}/build`], ["Providers", `${SITE}/providers`], ["FAQ", `${SITE}/faq`], ["Roadmap", `${DOCS}/roadmap`], ["Releases", `${REPO}/releases`]]],
  ["Docs", [["Try it locally", `${DOCS}/tutorials/try-locally`], ["Install", `${DOCS}/install`], ["Modules", `${DOCS}/reference/circuits/steps#modules`], ["CLI", `${DOCS}/reference/cli`], ["Maturity labels", `${DOCS}/reference/maturity`]]],
  ["Community", [["People", `${SITE}/community`], ["GitHub", REPO], ["Discussions", "https://github.com/orgs/conn3xorg/discussions"], ["X", "https://x.com/conn3xone"], ["YouTube", "https://www.youtube.com/@conn3xlabs"], ["Blog", `${SITE}/blog`], ["RSS", `${SITE}/rss.xml`]]],
  ["Project", [["Get involved", `${DOCS}/contribute`], ["Governance", `${REPO}/blob/main/GOVERNANCE.md`], ["Security", `${REPO}/blob/main/SECURITY.md`], ["Code of conduct", `${REPO}/blob/main/CODE_OF_CONDUCT.md`]]],
  ["Legal", [["Privacy", `${SITE}/privacy`], ["Trademark", `${SITE}/trademark`], ["License", `${REPO}/blob/main/LICENSE`]]],
];

/** href relative to `here` (SITE or DOCS) when it points there, else unchanged. */
export const local = (href, here) => (href === here ? "/" : href.startsWith(`${here}/`) ? href.slice(here.length) : href);
