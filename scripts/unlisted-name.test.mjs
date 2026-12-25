// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// The unlisted circuit's name appears in no tracked file: no page, data,
// test, comment or doc. The check compares hashes (scripts/unlisted.mjs),
// so it never has to spell the name either.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { containsUnlisted, isUnlisted, sha } from "./unlisted.mjs";

test("no tracked file contains the unlisted circuit's name", () => {
  const files = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" }).split("\0").filter(Boolean);
  assert.ok(files.length > 100, "git ls-files found the repository");
  const seen = new Set();
  const hits = [];
  for (const f of files) {
    if (f.split(/[/._-]/).some((part) => isUnlisted(part))) hits.push(`${f}: path`);
    let buf;
    try {
      buf = readFileSync(f);
    } catch {
      continue; // listed but deleted in the working tree
    }
    if (buf.includes(0)) continue; // binary
    if (containsUnlisted(buf.toString("utf8"), seen)) hits.push(`${f}: text`);
  }
  assert.deepEqual(hits, []);
});

// The real name can't be written here, so the scan itself is checked with a
// stand-in word and its hash.
test("the scan finds a word by its hash, alone or inside a longer word or slug", () => {
  const target = sha("canary");
  assert.equal(isUnlisted("Canary", target), true);
  assert.equal(containsUnlisted("a canary here", new Set(), target), true);
  assert.equal(containsUnlisted("circuit-canary.json", new Set(), target), true);
  assert.equal(containsUnlisted("xxcanaryxx", new Set(), target), true);
  assert.equal(containsUnlisted("a cannery here", new Set(), target), false);
});
