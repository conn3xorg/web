// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

import { test, expect, type Page } from "@playwright/test";

const POST = "/blog/why-conn3x";
const CARD = "/media/blog/why-conn3x/card.png";

const meta = (page: Page, key: string) =>
  page.locator(`meta[property="${key}"], meta[name="${key}"]`).getAttribute("content");

test("a post shows its byline", async ({ page }) => {
  await page.goto("/blog/conn3x-v0-1");
  await expect(page.locator(".meta")).toContainText("The Conn3x team");
});

test("an updated post shows when it was updated", async ({ page }) => {
  await page.goto("/blog/two-jobs-a-converted-playbook-left");
  await expect(page.locator(".meta time[datetime='2026-12-22']")).toHaveCount(2);
  await expect(page.locator(".meta")).toContainText("Updated 22 December 2026");
  await page.goto("/blog/conn3x-v0-1");
  await expect(page.locator(".meta")).not.toContainText("Updated");
});

test("a post without an image uses the site card", async ({ page }) => {
  await page.goto("/blog/conn3x-v0-1");
  expect(await meta(page, "og:image")).toMatch(/\/og\.png$/);
});

test("a post with an image uses its own card", async ({ page, request }) => {
  await page.goto(POST);
  expect(await meta(page, "og:image")).toMatch(new RegExp(`${CARD}$`));
  expect(await meta(page, "og:image:alt")).toBeTruthy();
  expect(await meta(page, "twitter:image:alt")).toBe(await meta(page, "og:image:alt"));
  expect((await request.get(CARD)).status()).toBe(200);
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("a clip doesn't play", async ({ page }) => {
    await page.goto(POST);
    const video = page.locator("[data-clip] video").first();
    await video.scrollIntoViewIfNeeded();
    await expect(video).toHaveAttribute("poster", /\.webp$/);
    await page.waitForTimeout(500);
    expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  });
});

test("a clip can be paused", async ({ page }) => {
  await page.goto(POST);
  const video = page.locator("[data-clip] video").first();
  // Clips start when they scroll into view, not with the page.
  await video.scrollIntoViewIfNeeded();
  await expect.poll(() => video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(false);
  const toggle = page.locator("[data-clip-toggle]").first();
  await toggle.click();
  expect(await video.evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  await expect(toggle).toHaveText("Play");
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("a clip can still be played", async ({ page }) => {
    await page.goto(POST);
    await expect(page.locator("[data-clip] video").first()).toHaveAttribute("controls", "");
  });

  test("the infographic opens its full-size image", async ({ page }) => {
    await page.goto(POST);
    const imageLink = page.locator('figure a[href="/media/blog/why-conn3x/infographic.png"]');
    // It shows the WebP and opens the PNG at full size.
    await expect(imageLink.locator("img")).toHaveAttribute("src", "/media/blog/why-conn3x/infographic.webp");
    await imageLink.click();
    await expect(page).toHaveURL(/\/media\/blog\/why-conn3x\/infographic\.png$/);
  });
});

test("the clip's button sits outside its caption", async ({ page }) => {
  await page.goto(POST);
  await expect(page.locator("figcaption [data-clip-toggle]")).toHaveCount(0);
  expect(await page.locator("[data-clip] video").first().evaluate((v: HTMLVideoElement) => v.controls)).toBe(false);
});

test.describe("on a phone", () => {
  test.use({ viewport: { width: 412, height: 823 } });

  // Every other cover loaded ahead of the first post's text and pushed the
  // index's mobile LCP to the 2 s budget.
  test("the blog index shows only the first post's cover", async ({ page }) => {
    await page.goto("/blog");
    await expect(page.locator(".posts img").first()).toBeVisible();
    await expect(page.locator(".posts img:visible")).toHaveCount(1);
  });
});

test("a post is an article, and links three related posts", async ({ page }) => {
  await page.goto("/blog/why-conn3x");
  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute("content", "article");
  const related = page.getByRole("navigation", { name: "Related posts" });
  await expect(related.getByRole("link")).toHaveCount(3);
  await expect(related.locator('a[href="/blog/why-conn3x"]')).toHaveCount(0);
});
