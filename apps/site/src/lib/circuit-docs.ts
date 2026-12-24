// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// The parts of a circuit's docs page that its conn3x.org page shows. The
// docs pages are generated from each circuit's README at its tag by
// gen-circuit-docs.py, so this reads that output rather than the README:
// the intro paragraph, the first list under "What it does", and the first
// usage example that pins the circuit's source. Nothing is written here
// that the docs page doesn't say.
import { existsSync, readFileSync } from "node:fs";

export type CircuitDocs = {
  intro?: string;
  steps: string[];
  ordered: boolean;
  more: number;
  overview?: string;
  usage?: string;
};

const MAX_STEPS = 6;

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Markdown inline text as safe HTML: code spans and emphasis kept, links reduced to their text. */
export function inline(md: string): string {
  const parts = md.split(/(`[^`]+`)/);
  return parts
    .map((p) =>
      p.startsWith("`") && p.endsWith("`") && p.length > 1
        ? `<code>${escape(p.slice(1, -1))}</code>`
        : escape(p.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")).replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>"),
    )
    .join("");
}

/** The first sentence of a list item, so a long step stays one line or two. */
function firstSentence(md: string): string {
  const flat = md.replace(/\s+/g, " ").trim();
  // A full stop followed by a space and a capital, outside a code span.
  let inCode = false;
  for (let i = 0; i < flat.length - 2; i++) {
    if (flat[i] === "`") inCode = !inCode;
    if (!inCode && flat[i] === "." && flat[i + 1] === " " && /[A-Z]/.test(flat[i + 2])) return flat.slice(0, i + 1);
  }
  return flat;
}

function section(md: string, heading: string): string | undefined {
  const m = new RegExp(`^## ${heading}\\s*$([\\s\\S]*?)(?=^## |(?![\\s\\S]))`, "m").exec(md);
  return m?.[1];
}

function paragraphs(md: string): string[] {
  return md
    .replace(/```[\s\S]*?```/g, "")
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter((p) => p && !/^(#|<!--|\[!\[|!\[|[-*] |\d+\. |\||>)/.test(p));
}

export function parseCircuitDocs(md: string, repo: string): CircuitDocs {
  const body = md.replace(/^---[\s\S]*?---\s*/, "");
  const head = body.split(/^## /m)[0];
  const intro = paragraphs(head)[0];

  const what = section(body, "What it does") ?? "";
  // The first list in the section: its items, joined across wrapped lines.
  const lines = what.split("\n");
  const items: string[] = [];
  let ordered = false;
  let started = false;
  for (const line of lines) {
    const m = /^(\d+\.|[-*]) (.*)$/.exec(line);
    if (m) {
      if (!started) ordered = /\d/.test(m[1]);
      started = true;
      items.push(m[2]);
    } else if (started && /^\s{2,}\S/.test(line)) items[items.length - 1] += ` ${line.trim()}`;
    else if (started && line.trim() !== "") break;
    else if (started && line.trim() === "" && items.length) continue;
  }
  const overview = items.length ? undefined : paragraphs(what)[0];

  const usageMd = section(body, "Usage") ?? body;
  const usage = [...usageMd.matchAll(/```hcl\n([\s\S]*?)```/g)].map((m) => m[1]).find((code) => code.includes(`github.com/${repo}`));

  return {
    intro: intro && inline(intro.replace(/\s+/g, " ")),
    steps: items.slice(0, MAX_STEPS).map((i) => inline(firstSentence(i))),
    ordered,
    more: Math.max(0, items.length - MAX_STEPS),
    overview: overview && inline(overview.replace(/\s+/g, " ")),
    usage: usage?.trimEnd(),
  };
}

/** The docs for circuit name, read from the docs app beside this one, or undefined when it has no page. */
export function circuitDocs(name: string, repo: string): CircuitDocs | undefined {
  const file = `../docs/src/content/docs/circuits/${name}.md`;
  return existsSync(file) ? parseCircuitDocs(readFileSync(file, "utf8"), repo) : undefined;
}
