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

/** Markdown inline text as safe HTML: code spans and bold kept, links reduced to their text. */
export function inline(md: string): string {
  // Code spans go out first, as placeholders, so bold can wrap one and
  // nothing inside one is read as Markdown.
  const codes: string[] = [];
  const text = md.replace(/`([^`]+)`/g, (_, c) => `\u0000${codes.push(c) - 1}\u0000`);
  return escape(text.replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1"))
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/\u0000(\d+)\u0000/g, (_, i) => `<code>${escape(codes[+i])}</code>`);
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

  // Only the section's own text: a ### subsection, such as "What it doesn't
  // do", is never read as what it sets up.
  const what = (section(body, "What it does") ?? "").split(/^### /m)[0];
  // The first list in the section: its items, joined across wrapped lines.
  const lines = what.split("\n");
  const items: string[] = [];
  let ordered = false;
  let started = false;
  let leadIn = "";
  for (const line of lines) {
    if (!started && line.trim() && !/^(\d+\.|[-*]) /.test(line)) leadIn = line;
    const m = /^(\d+\.|[-*]) (.*)$/.exec(line);
    if (m) {
      if (!started) ordered = /\d/.test(m[1]);
      started = true;
      items.push(m[2]);
    } else if (started && /^\s{2,}\S/.test(line)) items[items.length - 1] += ` ${line.trim()}`;
    else if (started && line.trim() !== "") break;
    else if (started && line.trim() === "" && items.length) continue;
  }
  // A list introduced as what's left out isn't what it sets up.
  if (/\b(doesn't|does not|won't|will not|not|left out|isn't|never)\b/i.test(leadIn)) items.length = 0;
  // A table instead of a list: its first column, with the first sentence of the second.
  if (!items.length && /^\|/m.test(what)) {
    for (const row of what.split("\n").filter((l) => /^\|/.test(l)).slice(2)) {
      const cells = row.split("|").slice(1, -1).map((c) => c.trim());
      if (cells[0]) items.push(cells[1] ? `**${cells[0]}**: ${cells[1]}` : cells[0]);
    }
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
