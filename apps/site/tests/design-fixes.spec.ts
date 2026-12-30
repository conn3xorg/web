// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Fixes from James's review of the redesign: the hero mustn't move when
// you switch install tabs, circuit cards show they're links, and the blog
// index pages after ten posts.
import { test, expect, type Page } from "@playwright/test";

const box = (page: Page, sel: string) =>
  page.locator(sel).first().evaluate((el) => {
    const r = el.getBoundingClientRect();
    return r.width ? [Math.round(r.left), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)] : null;
  });

for (const width of [375, 1280]) {
  test(`switching install tabs moves nothing at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const before = [await box(page, ".hero .junction"), await box(page, ".hero .install"), await box(page, ".hero .strip")];
    for (const name of ["Debian, Ubuntu", "macOS", "Fedora, Rocky"]) {
      await page.getByRole("tab", { name }).click();
      await expect(page.getByRole("tab", { name })).toHaveAttribute("aria-selected", "true");
      expect([await box(page, ".hero .junction"), await box(page, ".hero .install"), await box(page, ".hero .strip")]).toEqual(before);
    }
  });
}

for (const path of ["/", "/circuits"]) {
  test(`circuit cards show hover and keyboard focus on ${path}`, async ({ page }) => {
    await page.goto(path);
    const card = page.locator(".card.circuit").first();
    const link = card.locator(".name a");
    await card.scrollIntoViewIfNeeded();
    const look = () => card.evaluate((el) => { const s = getComputedStyle(el); return [s.borderColor, s.backgroundColor].join(" "); });
    const rest = await look();
    await card.hover();
    await expect.poll(look).not.toBe(rest);
    // The hover edge has to show against the page (WCAG 1.4.11), not just change.
    // Read it once the 120 ms transition has finished.
    await page.waitForTimeout(250);
    const ratio = await card.evaluate((el) => {
      const rgb = (c: string) => (c.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number);
      const lum = (c: number[]) => {
        const [r, g, b] = c.map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const [x, y] = [lum(rgb(getComputedStyle(el).borderTopColor)), lum(rgb(getComputedStyle(document.body).backgroundColor))].sort((p, q) => q - p);
      return (x + 0.05) / (y + 0.05);
    });
    expect(ratio).toBeGreaterThanOrEqual(3);
    expect(await link.evaluate((el) => getComputedStyle(el).textDecorationLine)).toBe("underline");

    await page.mouse.move(0, 0);
    await link.focus();
    await page.keyboard.press("Tab");
    await page.keyboard.press("Shift+Tab");
    await expect(link).toBeFocused();
    // The link is the title; the outline goes on the whole card around it.
    expect(await link.evaluate((el) => el.matches(":focus-visible"))).toBe(true);
    expect(await card.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe("solid");
  });
}

test("the homepage's last section has the section gap above the footer", async ({ page }) => {
  await page.goto("/");
  const gap = await page.evaluate(() => {
    const posts = [...document.querySelectorAll(".posts > li")].map((li) => li.getBoundingClientRect().bottom);
    const footer = document.querySelector(".c3-footer")!.getBoundingClientRect().top;
    return Math.round(footer - Math.max(...posts));
  });
  expect(gap).toBeGreaterThanOrEqual(64);
});

test.describe("blog pages", () => {
  test("/blog shows the newest ten, then links to page 2", async ({ page }) => {
    await page.goto("/blog");
    await expect(page.locator(".posts > li")).toHaveCount(10);
    const nav = page.getByRole("navigation", { name: "Blog pages" });
    await expect(nav.locator('[aria-current="page"]')).toHaveText("1");
    await expect(nav.getByRole("link", { name: "Next" })).toHaveAttribute("href", "/blog/2");
    await expect(page.locator('link[rel="next"]')).toHaveAttribute("href", "/blog/2");
    await expect(page.locator('link[rel="prev"]')).toHaveCount(0);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://conn3x.org/blog");
  });

  test("page 2 has its own title, canonical and links back", async ({ page }) => {
    await page.goto("/blog/2");
    await expect(page).toHaveTitle("Blog, page 2: Conn3x");
    await expect(page.locator("h1")).toHaveText("Blog, page 2");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://conn3x.org/blog/2");
    await expect(page.locator('link[rel="prev"]')).toHaveAttribute("href", "/blog");
    const nav = page.getByRole("navigation", { name: "Blog pages" });
    await expect(nav.locator('[aria-current="page"]')).toHaveText("2");
    await expect(nav.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "/blog");
    await expect(page.locator(".posts > li").first()).toBeVisible();
  });

  test("/blog/1 sends you to /blog for good", async ({ request }) => {
    const res = await request.get("/blog/1", { maxRedirects: 0 });
    expect(res.status()).toBe(301);
    expect(new URL(res.headers().location, "http://x").pathname).toBe("/blog");
  });
});
