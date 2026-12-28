// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// A circuit's grade for its docs page: the one the site build just read, so
// the docs page and conn3x.org/circuits/<name>/grade agree, or the last good
// file when the docs build on their own.
import { existsSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import fallback from "../../site/src/data/grades.json";
import { BUILD_GRADES } from "../../site/src/lib/grades.js";

// The build runs in apps/docs (this file is bundled elsewhere, so its own URL
// doesn't point there).
const built = new URL(`../site/${BUILD_GRADES}`, pathToFileURL(process.cwd() + "/"));
let all: Record<string, any> | undefined;

export function gradeOf(name: string) {
  all ??= existsSync(built) ? JSON.parse(readFileSync(built, "utf8")) : fallback;
  return all![name];
}
