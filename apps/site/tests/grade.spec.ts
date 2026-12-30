// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0
import { test, expect } from "@playwright/test";

test("a grade page says what was checked, when, and what a grade isn't", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/circuits/postgres/grade");
  await expect(page.locator("h1")).toHaveText("postgres");
  await expect(page.getByRole("img", { name: /^Grade: [A-F], \d+% of the points that apply$/ })).toBeVisible();
  await expect(page.locator(".page-hero")).toContainText("conn3xorg/circuit-postgres at v");
  await expect(page.locator(".page-hero")).toContainText("doesn't tell you the circuit is safe");
  await expect(page.locator("tbody tr")).toHaveCount(16);
  await expect(page.locator("tbody tr", { hasText: "CI isn't staying red on main" })).toContainText(/Run of \d{4}-\d{2}-\d{2}/);
  await expect(page.locator('img[src="/circuits/postgres/grade.svg"]')).toBeVisible();
  await expect(page.locator("pre code")).toContainText("https://conn3x.org/circuits/postgres/grade.svg");
  expect(errors).toEqual([]);
});

test("the released checks show a result, and none shows as held", async ({ page }) => {
  for (const name of ["postgres", "nginx"]) {
    await page.goto(`/circuits/${name}/grade`);
    for (const title of ["Default listen address", "Container images pinned by digest", "Privileged shell patterns"]) {
      await expect(page.locator("tbody tr", { hasText: title })).not.toContainText("Held");
    }
  }
});

// Grades are read live at build time, so which circuit (if any) fails changes.
test("a circuit that fails a must-pass check says so and isn't a pass", async ({ page }) => {
  await page.goto("/circuits");
  const failing = page.locator(".card", { has: page.getByRole("img", { name: /^Grade: F$/ }) }).first();
  test.skip((await failing.count()) === 0, "no circuit fails a must-pass check in this build");
  const name = (await failing.locator(".name a").getAttribute("href"))!.split("/")[2];
  await page.goto(`/circuits/${name}/grade`);
  await expect(page.locator("h1")).toHaveText(name);
  await expect(page.getByRole("img", { name: /^Grade: F,/ })).toBeVisible();
  await expect(page.locator(".page-hero")).toContainText("That's not a pass");
});

test("the badge is an SVG another site can embed", async ({ request }) => {
  const res = await request.get("/circuits/postgres/grade.svg");
  expect(res.status()).toBe(200);
  expect(res.headers()["content-type"]).toContain("image/svg+xml");
  expect(res.headers()["cross-origin-resource-policy"]).toBe("cross-origin");
  expect(await res.text()).toContain("not a security guarantee");
});

test("the directory's tile shows the grade, and the circuit's page links to it", async ({ page }) => {
  await page.goto("/circuits");
  const tile = page.locator('.card:has(a[href="/circuits/nginx"])');
  await expect(tile.getByRole("img", { name: /^Grade: [A-F]$/ })).toBeVisible();
  await tile.click();
  await expect(page).toHaveURL(/\/circuits\/nginx$/);
  await expect(page.locator("h1")).toHaveText("nginx");
  await page.getByRole("link", { name: "See the nginx grade" }).click();
  await expect(page).toHaveURL(/\/circuits\/nginx\/grade$/);
});

test("with enforcement on, the builder still offers a passing circuit", async ({ page }) => {
  await page.goto("/build");
  await expect(page.locator('input[name=pick][value="nginx"]')).toHaveCount(1);
});

test("a grade page stays out of search, and its badge still loads", async ({ page, request }) => {
  await page.goto("/circuits/postgres/grade");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
  const svg = await request.get("/circuits/postgres/grade.svg");
  expect(svg.status()).toBe(200);
  expect(svg.headers()["content-type"]).toContain("image/svg+xml");
});

test("a circuit page names its docs page as the canonical", async ({ page }) => {
  await page.goto("/circuits/postgres");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://docs.conn3x.org/circuits/postgres");
  await expect(page.locator('meta[name="robots"]')).toHaveCount(0);
});
