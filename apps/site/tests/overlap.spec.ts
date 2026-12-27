// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// No block on any page sits on top of the block before it. A negative top
// margin once pulled the note under the Providers cards into the last card,
// and the strip under the homepage hero once lost its margins. This walks
// every page in the built sitemap at 375 and 1280 and flags in-flow block
// siblings whose boxes overlap.
import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";

const dist = new URL("../dist/", import.meta.url);
const xml = readdirSync(dist).filter((f) => /^sitemap-[a-z]+-\d+\.xml$/.test(f)).map((f) => readFileSync(new URL(f, dist), "utf8")).join("");
const paths = [...xml.matchAll(/<loc>https:\/\/conn3x\.org([^<]*)<\/loc>/g)].map((m) => m[1] || "/");

const overlaps = () => {
  const out: string[] = [];
  const flow = (el: Element) => {
    const s = getComputedStyle(el);
    if (s.display === "none" || s.display.startsWith("inline") || s.display === "contents" || s.visibility === "hidden") return false;
    if (s.position === "absolute" || s.position === "fixed" || s.float !== "none") return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const name = (e: Element) => e.tagName.toLowerCase() + [...e.classList].filter((c) => !c.startsWith("astro-")).map((c) => "." + c).join("");
  for (const parent of document.querySelectorAll("body *")) {
    if (parent.closest("svg")) continue;
    // Grid areas place children on purpose, sometimes in the same cell.
    const ps = getComputedStyle(parent);
    if (ps.display.includes("grid") && ps.gridTemplateAreas !== "none") continue;
    const kids = [...parent.children].filter((k) => !["SCRIPT", "STYLE", "TEMPLATE"].includes(k.tagName) && flow(k));
    for (let i = 1; i < kids.length; i++) {
      const a = kids[i - 1].getBoundingClientRect(), b = kids[i].getBoundingClientRect();
      const v = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      const h = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      if (v > 1 && h > 1) out.push(`${name(parent)} > ${name(kids[i - 1])} + ${name(kids[i])} (${Math.round(v)}px)`);
    }
  }
  return out;
};

for (const width of [375, 1280]) {
  test(`no block overlaps the one before it, on every page at ${width}px`, async ({ page }) => {
    test.setTimeout(paths.length * 2000);
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const found: string[] = [];
    for (const path of paths) {
      await page.goto(path, { waitUntil: "load" });
      for (const o of await page.evaluate(overlaps)) found.push(`${path}: ${o}`);
    }
    expect(found).toEqual([]);
  });
}

test("no page scrolls sideways at 375px", async ({ page }) => {
  test.setTimeout(paths.length * 2000);
  await page.setViewportSize({ width: 375, height: 900 });
  const wide: string[] = [];
  for (const path of paths) {
    await page.goto(path, { waitUntil: "load" });
    const w = await page.evaluate(() => document.documentElement.scrollWidth);
    if (w > 375) wide.push(`${path}: ${w}px`);
  }
  expect(wide).toEqual([]);
});

for (const width of [375, 820, 1280]) {
  test(`the note under the tested providers starts below the cards at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/providers");
    const gap = await page.evaluate(() => {
      const grid = document.querySelector("ul.grid")!;
      const last = Math.max(...[...grid.children].map((c) => c.getBoundingClientRect().bottom));
      return Math.round(grid.nextElementSibling!.getBoundingClientRect().top - last);
    });
    expect(gap).toBeGreaterThanOrEqual(24);
  });
}
