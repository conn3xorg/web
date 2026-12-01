// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0
import { test, expect } from "@playwright/test";
import { readdirSync, readFileSync } from "node:fs";

const dir = new URL("../src/data/circuits/", import.meta.url);
const all = readdirSync(dir).map((f) => JSON.parse(readFileSync(new URL(f, dir), "utf8")));
const counted = all.filter((c) => c.counted !== false).length;
const held = all.length - counted;

test("the chips count what the cards show, and held-out cards say why", async ({ page }) => {
  await page.goto("/circuits");
  await expect(page.locator("#list > li")).toHaveCount(counted + held);
  await expect(page.locator(".chip").first()).toContainText(held ? `All ${counted} + ${held}` : `All ${counted}`);
  await expect(page.locator("#list > li", { hasText: "Not in the official count" })).toHaveCount(held);
});
