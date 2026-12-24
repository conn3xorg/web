// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

/** A 5x5 mirrored dot pattern from a circuit's name: the same name always draws the same mark. */
export function mark(name: string): [number, number][] {
  let h = 2166136261;
  for (const ch of name) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const dots: [number, number][] = [];
  for (let y = 0; y < 5; y++)
    for (let x = 0; x < 3; x++)
      if ((h >>> (y * 3 + x)) & 1 || (x === 2 && y === 2)) {
        dots.push([x, y]);
        if (x < 2) dots.push([4 - x, y]);
      }
  return dots;
}
