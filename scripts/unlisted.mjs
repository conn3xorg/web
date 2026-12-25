// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// One circuit is deliberately unlisted: it has no page, no card and no
// mention on either site or in this repository. Its name is never written
// here, only the SHA-256 of its slug, so the tests can look for it without
// naming it.
import { createHash } from "node:crypto";

export const UNLISTED = "6753af0f7b987fdb29472a61649a93022a0a8764a219e8969f95a034c228fb2c";

export const sha = (s) => createHash("sha256").update(s).digest("hex");

/** Whether one word (a slug, a file name, a path part) is the unlisted name. */
export const isUnlisted = (word, target = UNLISTED) => sha(String(word).toLowerCase()) === target;

/**
 * Whether text contains the unlisted name anywhere: every run of six or
 * more letters is checked, and every stretch of 6 to 12 letters inside it,
 * so the name can't hide inside a longer word or a slug. `seen` caches runs
 * already checked, which keeps a whole-repository scan fast. `target` is
 * for the tests, which can't use the real name.
 */
export function containsUnlisted(text, seen = new Set(), target = UNLISTED) {
  for (const [run] of String(text).toLowerCase().matchAll(/[a-z]{6,}/g)) {
    if (seen.has(run)) continue;
    seen.add(run);
    for (let len = 6; len <= 12; len++) {
      for (let i = 0; i + len <= run.length; i++) {
        if (sha(run.slice(i, i + len)) === target) return true;
      }
    }
  }
  return false;
}
