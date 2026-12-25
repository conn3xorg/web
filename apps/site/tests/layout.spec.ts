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
