// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0
import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";

const dir = new URL("../src/data/circuits/", import.meta.url);
const all = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
const counted = all.filter((c) => c.counted !== false).length;
const held = all.length - counted;

test("the chips count official circuits, and held-out cards say why", async ({ page }) => {
  await page.goto("/circuits");
  await expect(page.locator("#list > li")).toHaveCount(counted + held);
  await expect(page.locator(".chip").first()).toHaveText(new RegExp(`^\\s*All\\s+${counted}\\s*$`));
  await expect(page.locator("#list > li", { hasText: "Not in the official count" })).toHaveCount(held);
  if (held) await expect(page.locator(".extra")).toContainText(`Plus ${held} more`);
});

test("the count speaks once, after you stop typing, in the chips' terms", async ({ page }) => {
  await page.goto("/circuits");
  const live = page.locator("#shown");
  await expect(live).toHaveAttribute("aria-live", "polite");
  await page.evaluate(() => {
    (window as unknown as { __said: string[] }).__said = [];
    new MutationObserver(() => (window as unknown as { __said: string[] }).__said.push(document.getElementById("shown")!.textContent!)).observe(document.getElementById("shown")!, { childList: true, characterData: true, subtree: true });
  });
  await page.locator("#q").pressSequentially("post", { delay: 60 });
  await expect(live).not.toHaveText("");
  await page.waitForTimeout(600);
  const said = await page.evaluate(() => (window as unknown as { __said: string[] }).__said);
  expect(said).toHaveLength(1);
  const official = await page.locator("#list > li:visible:not([data-extra])").count();
  expect(said[0]).toBe(`${official} ${official === 1 ? "circuit" : "circuits"} shown`);

  // A chip speaks at once; with nothing typed, "All" says official and extra apart.
  await page.locator("#q").fill("");
  await page.locator(".chip").first().click();
  await expect(live).toHaveText(held ? `${counted} official circuits shown, plus ${held} more` : `${counted} circuits shown`);
});

test("each card names its category instead of a dot pattern", async ({ page }) => {
  await page.goto("/circuits");
  const first = page.locator("#list > li").first();
  // From the link, not the text: the link ends in a hidden " circuit".
  const name = (await first.locator(".name a").getAttribute("href"))!.split("/")[2];
  await expect(first.locator(".cat")).toHaveText(all.find((c) => c.name === name)!.category);
  await expect(page.locator("#list svg.mark")).toHaveCount(0);
});
