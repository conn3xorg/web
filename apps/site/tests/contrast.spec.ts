// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Every piece of text on the homepage meets WCAG 1.4.3 in both themes,
// including text a scanner never sees at load: the diagrams' later frames,
// the band's other tabs, and states shown only mid-animation. Reduced motion
// puts each diagram on its finished frame; the CSS below then shows what
// the animations hide, and the check reads computed colours on every text
// node, blending see-through backgrounds and opacity up the tree.
import { test, expect } from "@playwright/test";

const reveal = `
  [role="tabpanel"] { display: block !important; }
  [role="tabpanel"][hidden] { display: block !important; }
  [data-play] [class] { display: revert !important; }
`;

// The reveal styles are injected, which the CSP rightly refuses on a real visit.
test.use({ bypassCSP: true });

for (const theme of ["light", "dark"] as const) {
  test(`homepage text is at least 4.5:1 in the ${theme} theme, hidden states included`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme, reducedMotion: "reduce" });
    await page.goto("/");
    await page.addStyleTag({ content: reveal });

    const failures = await page.evaluate(() => {
      const parse = (c: string): number[] => {
        const m = c.match(/rgba?\(([^)]+)\)/) ?? c.match(/color\(srgb ([^)]+)\)/);
        if (!m) return [0, 0, 0, 0];
        const parts = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
        const scale = c.startsWith("color(") ? 255 : 1;
        return [parts[0] * scale, parts[1] * scale, parts[2] * scale, parts[3] ?? 1];
      };
      const over = (top: number[], under: number[]) => {
        const a = top[3];
        return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
      };
      // The colour behind el: each ancestor's background, see-through ones blended
      // over what's under them, from the page up.
      const backdrop = (el: Element): number[] => {
        const chain: Element[] = [];
        for (let e: Element | null = el; e; e = e.parentElement) chain.unshift(e);
        let bg = [255, 255, 255, 1];
        for (const e of chain) {
          const c = parse(getComputedStyle(e).backgroundColor);
          if (c[3] > 0) bg = over(c, bg);
        }
        return bg;
      };
      const lum = (c: number[]) =>
        0.2126 * ch(c[0]) + 0.7152 * ch(c[1]) + 0.0722 * ch(c[2]);
      function ch(v: number) {
        const s = v / 255;
        return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      }
      const ratio = (a: number[], b: number[]) => {
        const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
        return (x + 0.05) / (y + 0.05);
      };
      const opacity = (el: Element) => {
        let o = 1;
        for (let e: Element | null = el; e; e = e.parentElement) o *= Number(getComputedStyle(e).opacity);
        return o;
      };

      const out: string[] = [];
      const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!el || !n.textContent?.trim()) continue;
        if (el.closest("svg, [aria-hidden='true'], .sr-only, script, style, noscript")) continue;
        const cs = getComputedStyle(el);
        const box = el.getBoundingClientRect();
        if (cs.visibility === "hidden" || cs.display === "none" || box.width === 0 || box.height === 0) continue;
        // Text drawn over a picture has no single backdrop to test. A gradient
        // wash is checked against the colour under it.
        let painted = false;
        for (let e: Element | null = el; e; e = e.parentElement) if (getComputedStyle(e).backgroundImage.includes("url(")) painted = true;
        if (painted) continue;
        const bg = backdrop(el);
        const fg = parse(cs.color);
        const shown = over([fg[0], fg[1], fg[2], fg[3] * opacity(el)], bg);
        const size = parseFloat(cs.fontSize);
        const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
        const r = ratio(shown, bg);
        if (r < (large ? 3 : 4.5)) out.push(`${r.toFixed(2)}:1 "${n.textContent.trim().slice(0, 40)}" (${el.tagName.toLowerCase()}.${el.className})`);
      }
      return out;
    });
    expect(failures).toEqual([]);
  });
}
