// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Plays the diagrams. A diagram is an element with data-play="<cycle ms>";
// inside it, anything with data-at="<ms>" gets the class "on" at that time.
// A diagram plays once, the first time it's on screen, then holds its last
// frame and offers a Replay button. Nothing loops (WCAG 2.2.2).
//
// The hero's pause button governs the diagrams too: while the root has
// data-motion="paused", a diagram that comes into view shows its finished
// frame, and one that's playing jumps to it. Replay still plays on request.
//
// The resting styles are the finished picture. "armed" is what hides the
// pieces until their turn, and it's only added here, so without JavaScript
// or with reduced motion the diagram shows complete and still.

const paused = () => document.documentElement.dataset.motion === "paused";

function player(root: HTMLElement) {
  const cycle = Number(root.dataset.play) || 10000;
  const items = [...root.querySelectorAll<HTMLElement | SVGElement>("[data-at]")].map(
    (el) => [el, Number(el.dataset.at)] as const,
  );
  let timers: number[] = [];
  let replay: HTMLButtonElement | undefined;

  // The button stays in place once it exists, so focus never drops to the
  // page: while the diagram plays it's marked unavailable instead of hidden.
  const ready = (on: boolean) => {
    if (!replay) {
      replay = document.createElement("button");
      replay.type = "button";
      replay.className = "replay";
      replay.textContent = "Replay";
      replay.addEventListener("click", () => {
        if (replay!.getAttribute("aria-disabled") !== "true") run();
      });
      root.append(replay);
    }
    if (on) replay.removeAttribute("aria-disabled");
    else replay.setAttribute("aria-disabled", "true");
  };
  const finish = () => {
    timers.forEach(clearTimeout);
    timers = [];
    root.classList.remove("armed", "play");
    items.forEach(([el]) => el.classList.add("on"));
    ready(true);
  };
  const run = () => {
    timers.forEach(clearTimeout);
    timers = [];
    if (replay) ready(false);
    items.forEach(([el]) => el.classList.remove("on"));
    root.classList.add("armed", "play");
    for (const [el, at] of items) timers.push(window.setTimeout(() => el.classList.add("on"), at));
    timers.push(window.setTimeout(finish, cycle));
  };
  return { run, finish, playing: () => timers.length > 0 };
}

export function play() {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const roots = document.querySelectorAll<HTMLElement>("[data-play]");
  if (!roots.length) return;
  const players = new Map<Element, ReturnType<typeof player>>();
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        io.unobserve(e.target);
        const p = player(e.target as HTMLElement);
        players.set(e.target, p);
        if (paused()) p.finish();
        else p.run();
      }
    },
    { threshold: 0.3 },
  );
  roots.forEach((r) => io.observe(r));
  // Pausing mid-play jumps every playing diagram to its finished frame.
  new MutationObserver(() => {
    if (paused()) players.forEach((p) => p.playing() && p.finish());
  }).observe(document.documentElement, { attributes: true, attributeFilter: ["data-motion"] });
}
