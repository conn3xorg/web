// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Plays the diagrams. A diagram is an element with data-play="<cycle ms>";
// inside it, anything with data-at="<ms>" gets the class "on" at that time.
// A diagram plays once, the first time it's on screen, and then holds its
// last frame, with a Replay button. Nothing loops (WCAG 2.2.2).
//
// The resting styles are the finished picture. "armed" is what hides the
// pieces until their turn, and it's only added here, so without JavaScript
// or with reduced motion the diagram shows complete and still.

function player(root: HTMLElement) {
  const cycle = Number(root.dataset.play) || 10000;
  const items = [...root.querySelectorAll<HTMLElement | SVGElement>("[data-at]")].map(
    (el) => [el, Number(el.dataset.at)] as const,
  );
  let timers: number[] = [];
  let replay: HTMLButtonElement | undefined;

  const run = () => {
    timers.forEach(clearTimeout);
    timers = [];
    if (replay) replay.hidden = true;
    items.forEach(([el]) => el.classList.remove("on"));
    root.classList.add("armed", "play");
    for (const [el, at] of items) timers.push(window.setTimeout(() => el.classList.add("on"), at));
    timers.push(
      window.setTimeout(() => {
        if (!replay) {
          replay = document.createElement("button");
          replay.type = "button";
          replay.className = "replay";
          replay.textContent = "Replay";
          replay.addEventListener("click", run);
          root.append(replay);
        }
        replay.hidden = false;
      }, cycle),
    );
  };
  return run;
}

export function play() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const roots = document.querySelectorAll<HTMLElement>("[data-play]");
  if (!roots.length) return;
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        player(e.target as HTMLElement)();
      }
    },
    { threshold: 0.3 },
  );
  roots.forEach((r) => io.observe(r));
}
