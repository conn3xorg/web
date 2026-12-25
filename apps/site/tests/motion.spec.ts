// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// The homepage's honeycomb is the site's one looping animation, so it has
// to be pausable (WCAG 2.2.2) and still under reduced motion. The pause
// choice is stored as "paused" or "playing" and read back before first
// paint; anything else is ignored, and a browser whose storage throws
// still gets a working button.
import { test, expect, type Page } from "@playwright/test";

const button = (page: Page) => page.locator(".hero .motion");
const pulseStates = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => ((a as CSSAnimation).effect as KeyframeEffect | null)?.target?.classList.contains("pulse"))
      .map((a) => a.playState),
  );

test("the pause button stops the honeycomb and remembers it", async ({ page }) => {
  await page.goto("/");
  await expect(button(page)).toBeVisible();
  await expect(button(page)).toHaveAccessibleName("Pause animation");
  expect((await pulseStates(page)).every((s) => s === "running")).toBe(true);

  await button(page).click();
  await expect(button(page)).toHaveAccessibleName("Play animation");
  expect(await page.evaluate(() => [document.documentElement.dataset.motion, localStorage.getItem("motion")])).toEqual(["paused", "paused"]);
  const paused = await pulseStates(page);
  expect(paused.length).toBeGreaterThan(0);
  expect(paused.every((s) => s === "paused")).toBe(true);

  await page.reload();
  await expect(button(page)).toHaveAccessibleName("Play animation");
  expect((await pulseStates(page)).every((s) => s === "paused")).toBe(true);

  await button(page).click();
  expect(await page.evaluate(() => [document.documentElement.dataset.motion ?? null, localStorage.getItem("motion")])).toEqual([null, "playing"]);
  expect((await pulseStates(page)).every((s) => s === "running")).toBe(true);
});

test("a stored value other than paused or playing is ignored", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("motion", '"><img src=x onerror=alert(1)>'));
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.dataset.motion ?? null)).toBeNull();
  await expect(button(page)).toHaveAccessibleName("Pause animation");
});

test("the page and the button work when storage throws", async ({ page }) => {
  await page.addInitScript(() => {
    Storage.prototype.getItem = () => {
      throw new Error("blocked");
    };
    Storage.prototype.setItem = () => {
      throw new Error("blocked");
    };
  });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toMatch(/^(light|dark)$/);
  await button(page).click();
  await expect(button(page)).toHaveAccessibleName("Play animation");
  expect((await pulseStates(page)).every((s) => s === "paused")).toBe(true);
  expect(errors).toEqual([]);
});

test("the button's name is its visible text (WCAG 2.5.3)", async ({ page }) => {
  await page.goto("/");
  const b = button(page);
  expect(await b.getAttribute("aria-label")).toBeNull();
  await expect(b).toHaveAccessibleName((await b.innerText()).trim());
  await b.click();
  await expect(b).toHaveAccessibleName((await b.innerText()).trim());
});

const diagram = (page: Page) =>
  page.locator(".planflow").evaluate((el) => ({
    armed: el.classList.contains("armed"),
    off: el.querySelectorAll("[data-at]:not(.on)").length,
  }));

test("pausing jumps the plan diagram to its finished frame", async ({ page }) => {
  await page.goto("/");
  await page.locator(".planflow").scrollIntoViewIfNeeded();
  await expect.poll(async () => (await diagram(page)).armed).toBe(true);
  await page.evaluate(() => scrollTo(0, 0));
  await button(page).click();
  expect(await diagram(page)).toEqual({ armed: false, off: 0 });
});

test("with the animation paused, the plan diagram shows finished; Replay plays it and keeps focus", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("motion", "paused"));
  await page.goto("/");
  await page.locator(".planflow").scrollIntoViewIfNeeded();
  const replay = page.locator(".planflow .replay");
  await expect(replay).toBeVisible();
  expect(await diagram(page)).toEqual({ armed: false, off: 0 });

  await replay.focus();
  await page.keyboard.press("Enter");
  expect((await diagram(page)).armed).toBe(true);
  await expect(replay).toBeFocused();
  await expect(replay).toHaveAttribute("aria-disabled", "true");
});

test.describe("with reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("nothing moves and there's no pause button to show", async ({ page }) => {
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    await expect(button(page)).toBeHidden();
    expect(await page.evaluate(() => document.getAnimations().length)).toBe(0);
  });
});
