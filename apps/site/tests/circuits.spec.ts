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

test("filtering says how many circuits are showing", async ({ page }) => {
  await page.goto("/circuits");
  await page.locator("#q").fill("nginx");
  const shown = await page.locator("#list > li:visible").count();
  await expect(page.locator("#shown")).toHaveText(`${shown} ${shown === 1 ? "circuit" : "circuits"} shown`);
  await expect(page.locator("#shown")).toHaveAttribute("aria-live", "polite");
});

test("each card names its category instead of a dot pattern", async ({ page }) => {
  await page.goto("/circuits");
  const first = page.locator("#list > li").first();
  const name = await first.locator(".name").innerText();
  await expect(first.locator(".cat")).toHaveText(all.find((c) => c.name === name)!.category);
  await expect(page.locator("#list svg.mark")).toHaveCount(0);
});
