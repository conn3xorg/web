// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// The proof strip under the hero sits in the same container as the hero.
// It once lost its side margins (a "margin: 0" on the .wrap element) and
// ran flush to the window's edge.
import { test, expect } from "@playwright/test";

for (const width of [375, 1280]) {
  test(`the proof strip lines up with the hero at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const left = (sel: string) => page.locator(sel).first().evaluate((el) => Math.round(el.getBoundingClientRect().left));
    const hero = await left(".hero h1");
    expect(hero).toBeGreaterThan(0);
    expect(await left(".hero .tested")).toBe(hero);
    expect(await left(".hero .tested dt")).toBe(hero);
  });
}

test("the three install tabs fit at 320px", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  await page.goto("/");
  const [list, last] = await page.locator(".hero .tablist").evaluate((l) => [
    Math.round(l.getBoundingClientRect().right),
    Math.round(l.querySelector("button:last-child")!.getBoundingClientRect().right),
  ]);
  expect(last).toBeLessThanOrEqual(list);
});

// The install tabs are laid out for script before first paint (the root's
// "js" class), so the hero doesn't shift when the tab script runs. A shift
// here cost a point of Lighthouse performance. The inner pages are held to
// the same.
for (const path of ["/", "/circuits", "/circuits/k3s", "/circuits/k3s/grade", "/build", "/blog"]) {
  test(`${path} doesn't shift as it loads`, async ({ page }) => {
    await page.addInitScript(() => {
      (window as unknown as { __cls: number }).__cls = 0;
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean })[]) if (!e.hadRecentInput) (window as unknown as { __cls: number }).__cls += e.value;
      }).observe({ type: "layout-shift", buffered: true });
    });
    await page.goto(path);
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window as unknown as { __cls: number }).__cls)).toBe(0);
  });
}

// Every inner page's compact header lines up with the site header and with
// the page's own content: one container, one left edge, and the title near
// the top of the header.
const subpages = ["/circuits", "/circuits/k3s", "/circuits/k3s/grade", "/build", "/providers", "/blog", "/faq", "/community", "/community/giving-back", "/privacy", "/trademark"];
for (const width of [375, 1280]) {
  test(`inner pages' headers and content share the container at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const off: string[] = [];
    for (const path of subpages) {
      await page.goto(path);
      const r = await page.evaluate(() => {
        const left = (el: Element | null) => (el ? Math.round(el.getBoundingClientRect().left) : null);
        // With a grade tile beside the title, the tile is what starts the row.
        const h1 = left(document.querySelector(".page-hero .titled") ?? document.querySelector(".page-hero h1"));
        const lockup = left(document.querySelector(".site-header .home"));
        const content = [...document.querySelectorAll("main > .wrap, main > section > .wrap, main > div > .wrap")].filter((w) => !w.closest(".page-hero")).map(left);
        // Compact: the title starts near the top of the header, whatever the
        // page puts under it (the Circuits filters, for one).
        const top = Math.round(document.querySelector(".page-hero h1")!.getBoundingClientRect().top - document.querySelector(".page-hero")!.getBoundingClientRect().top);
        return { h1, lockup, content, top };
      });
      if (r.h1 !== r.lockup || r.h1 === null || r.h1 <= 0) off.push(`${path}: h1 at ${r.h1}, logo at ${r.lockup}`);
      if (!r.content.length || r.content.some((c) => c !== r.h1)) off.push(`${path}: content at ${r.content.join(", ")} vs h1 at ${r.h1}`);
      if (r.top > 120) off.push(`${path}: title starts ${r.top}px into the header`);
    }
    expect(off).toEqual([]);
  });
}
