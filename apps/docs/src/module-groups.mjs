// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Module pages are generated flat, so the Windows and network-device ones
// are told apart by name. The sidebar (astro.config.mjs) and the modules
// overview (components/ModuleList.astro) group them with these.
export const isWindows = (slug) => slug.startsWith("modules/windows_");
export const isDevice = (slug) => /^modules\/(eos|ios|junos|vyos)_/.test(slug);
