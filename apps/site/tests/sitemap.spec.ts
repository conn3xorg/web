// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0
import { test, expect, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";

const SITE = "https://conn3x.org";

// The sitemaps name their stylesheet by its absolute URL, and a browser
// only applies a same-origin one. So the page is opened at the real origin
// and every request to it is answered by the local server.
async function atSite(page: Page, baseURL: string) {
  await page.route(`${SITE}/**`, async (route) => {
    const local = route.request().url().replace(SITE, baseURL);
    await route.fulfill({ response: await route.fetch({ url: local }) });
  });
}

const count = (file: string, tag: string) => (readFileSync(`dist/${file}`, "utf8").match(new RegExp(`<${tag}>`, "g")) ?? []).length;

// Firefox, because Chromium has dropped XSLT: there a sitemap, ours or
// anyone's, shows as the raw XML.
test.use({ browserName: "firefox" });

test("the sitemap index renders as a table of its sitemaps", async ({ page, baseURL }) => {
  await atSite(page, baseURL!);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(`${SITE}/sitemap.xml`);
  await expect(page.locator("h1")).toHaveText("XML Sitemap Index");
  await expect(page.locator("main > p")).toContainText(`It holds ${count("sitemap.xml", "sitemap")} sitemaps.`);
  await expect(page.locator("main > p a")).toHaveAttribute("href", "https://www.sitemaps.org/");
  await expect(page.locator("tbody tr")).toHaveCount(count("sitemap.xml", "sitemap"));
  await expect(page.locator("thead th")).toHaveText(["URL", "Last Modified"]);
  // sitemap.css applied: the CSP allows it, where it would block an inline style.
  await expect(page.locator("table")).toHaveCSS("font-size", "11px");
  if (process.env.SITEMAP_SHOTS) await page.screenshot({ path: `${process.env.SITEMAP_SHOTS}/conn3x.org-sitemap.xml.png`, fullPage: true });
  await page.locator("tbody a", { hasText: "sitemap-blog-0.xml" }).click();
  await expect(page).toHaveURL(`${SITE}/sitemap-blog-0.xml`);
  await expect(page.locator("h1")).toHaveText("XML Sitemap");
  await expect(page.locator("tbody tr")).toHaveCount(count("sitemap-blog-0.xml", "url"));
  await expect(page.locator("tbody tr").first().locator("a")).toHaveAttribute("href", /^https:\/\/conn3x\.org\/blog/);
  if (process.env.SITEMAP_SHOTS) await page.screenshot({ path: `${process.env.SITEMAP_SHOTS}/conn3x.org-sitemap-blog-0.xml.png`, fullPage: true });
  expect(errors).toEqual([]);
});

test("the sitemaps and their stylesheet are served for crawlers and browsers", async ({ request }) => {
  for (const path of ["/sitemap.xml", "/sitemap-pages-0.xml", "/sitemap.xsl", "/sitemap.css"]) {
    const res = await request.get(path);
    expect(res.status(), path).toBe(200);
    expect(res.headers()["x-robots-tag"], path).toBeUndefined();
  }
  expect((await request.get("/sitemap.xsl")).headers()["content-type"]).toBe("text/xsl; charset=utf-8");
  expect((await request.get("/sitemap.xml")).headers()["content-type"]).toMatch(/^application\/xml/);
});
