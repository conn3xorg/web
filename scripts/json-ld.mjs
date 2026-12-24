// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// JSON for a <script type="application/ld+json"> element. JSON.stringify
// leaves "</script>" as it is, so a title holding it would end the element
// and the rest would run as a script, which csp.mjs would then hash and
// allow. Escaping <, > and & (and the two line separators old parsers end
// strings at) keeps the JSON identical once parsed and the markup inert.
const ESCAPES = { "<": "\\u003c", ">": "\\u003e", "&": "\\u0026", "\u2028": "\\u2028", "\u2029": "\\u2029" };

/** value as JSON that is safe inside a <script> element. */
export function jsonLd(value) {
  return JSON.stringify(value).replace(/[<>&\u2028\u2029]/g, (c) => ESCAPES[c]);
}
