// Copyright (c) The Conn3x Authors
// SPDX-License-Identifier: MPL-2.0

// Once a release ships something, no page may still call it "next".
// When a feature ships, add the phrases that announced it as future work.

import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const SHIPPED = [
  { feature: "Windows Server preview (v0.7.0)", stale: [/Windows (?:servers?|Server) (?:comes?|is) next/i, /Windows support is coming/i, /Windows comes next/i] },
  { feature: "network-device circuits (N1)", stale: [/Then network devices\./] },
  {
    feature: "Windows domain join and more domain controllers (v0.7.2)",
    stale: [
      /\bno domain join\b/i,
      /domain join (?:isn't|is not|aren't) (?:there|here|supported|available)/i,
      /(?:can't|cannot|can not) join (?:a server to )?(?:a|the) domain/i,
      /joining (?:a server to )?a domain (?:and adding a second domain controller )?(?:isn't|aren't|is not|are not) there/i,
      /joining (?:a server to )?a domain has no module/i,
      /no module (?:adds a second domain controller|joins a (?:member )?server)/i,
      /(?:more|second|additional) domain controllers? and domain join are the work now/i,
    ],
  },
  {
    feature: "Active Directory OUs, groups and users (v0.7.3)",
    stale: [
      /no modules? for OUs, groups or users/i,
      /(?:can't|cannot|can not) manage OUs, groups or users/i,
      /OUs, groups and users (?:are|is) (?:the work|what we're building) now/i,
      /what's next is what lives inside the domain/i,
    ],
  },
  {
    feature: "import and lifecycle on host steps (v0.8.0)",
    stale: [
      /`(?:import|lifecycle)` (?:on|in) a step is new on `main`/i,
      /host steps (?:can't|cannot|can not) be imported/i,
      /(?:can't|cannot|can not) `?import`? (?:the files and packages|what) a server already has/i,
      /(?:a )?steps? (?:can't|cannot|can not) take a `?lifecycle`? block/i,
      /no `?prevent_destroy`? and no precondition/i,
      /no `?lifecycle`? (?:block )?on (?:host )?steps/i,
    ],
  },
  {
    feature: "per_host, EOS, generate step, import_id, wider import and convert -role (v0.9.0)",
    stale: [
      /`strategy` arrives in the next release/i,
      /eos_\*` modules are on `main`/i,
      /`conn3x_eos_device` is on `main`/i,
      /Arista EOS (?:modules|steps)?[^.\n]*arriving in the next release/i,
      /Arista EOS \(next release\)/i,
      /(?:`generate step`|`provider::conn3x::import_id`) is new after v0\.8\.0/i,
      /In releases after v0\.8\.0/i,
      /The next release adds `authorized_key`/i,
      /Coming in the next release: `-role`/i,
      /handles tasks and plays today, not roles/i,
    ],
  },
  {
    feature: "conn3x.exe, Windows import, windows_update, one EOS commit per switch, eos_interface, eos_user, when, run_once, lint, mcp and -report (v0.10.0)",
    stale: [
      /One commit per switch, arriving in the next release/i,
      /The next release pays it once per switch/i,
      /Removals still commit one at a time/i,
      /More EOS modules: interfaces/i,
      /`when` is new after v0\.9\.0/i,
      /New after v0\.9\.0/i,
      /What's left is import on Windows/i,
      /Run a step once, or on a machine/i,
      /Twenty-three `windows_\*` modules/i,
      /runs on Linux and macOS, on amd64 and arm64\.\s/i,
      /itself runs on Linux and macOS\./i,
      /and three of its own: \[`drift`\]/i,
    ],
  },  {
    feature: "child domains, members from other domains, PostgreSQL and MySQL steps, confirm_after, whole roles and role dependencies in convert (v0.11.0)",
    stale: [
      /child domains haven't been tested/i,
      /a group can't list members from another domain/i,
      /converting a role's dependencies along with it/i,
      /Twenty-four `windows_\*` modules/i,
      /since v0\.10\.0 seven Windows modules too/i,
    ],
  },
  {
    feature: "database tasks and win_updates in convert, idempotent test runs, the stricter path guard, mcp limits (v0.12.0)",
    stale: [
      /the converter doesn't map these modules to them yet/i,
      /A run can't assert that/i,
      /so a secret stays on the host/i,
      /writable by a system group with no people in it is still trusted/i,
      /This guide uses Conn3x v0\.11\.0/i,
      /Replace `0\.11\.0` with the version/i,
    ],
  },
  {
    feature: "one circuit per EOS session, role calls in imported files (v0.13.0)",
    stale: [
      /session belongs to the switch, not the circuit/i,
      /first circuit to finish commits what both have added/i,
      /role call in an imported (?:task )?file (?:is|stays) left for review/i,
      /This guide uses Conn3x v0\.12\.0/i,
      /Replace `0\.12\.0` with the version/i,
    ],
  },
  {
    feature: "crontab, package_sources, .deb and .rpm packages, PostgreSQL grants (v0.14.0)",
    stale: [
      /\b38 Linux modules/i,
      /no \.deb or \.rpm/i,
      /This guide uses Conn3x v0\.13\.0/i,
      /Replace `0\.13\.0` with the version/i,
    ],
  },
  {
    feature: "-limit, batched rollouts, on, TLS modules, fifteen Windows modules out of experimental (v0.15.0)",
    stale: [
      /\b40 Linux modules/i,
      /every `windows_\*` module is experimental/i,
      /25 experimental Windows modules/i,
      /`on` without `run_once` is an error/i,
      /so can seven Windows modules/i,
      /This guide uses Conn3x v0\.14\.0/i,
      /Replace `0\.14\.0` with the version/i,
    ],
  },
  {
    feature: "rescue/always/prereq, inventories, Galaxy roles, conn3x run, storage and container steps (v0.16.0)",
    stale: [
      /\b42 Linux modules/i,
      /10 (?:still )?experimental/i,
      /10 of its 25 modules/i,
      /no ad-hoc (?:mode|command)/i,
      /\| Ad-hoc commands \| [^|]+\| None/i,
      /eight Windows ones/i,
      /This guide uses Conn3x v0\.15\.0/i,
      /Replace `0\.15\.0` with the version/i,
    ],
  },
  {
    feature: "Junos modules, directory_copy, run subscripts (v0.17.0); Galaxy roles and ad-hoc runs (v0.16.0)",
    stale: [
      /\b49 Linux modules/i,
      /then Junos, VyOS and classic Cisco IOS/i,
      /What's left is pulling one from Galaxy/i,
      /## Then: ad-hoc commands/i,
      /Bring your Ansible inventory across with its `group_vars`/i,
      /Still to come: running a step on the machine Conn3x runs on/i,
      /This guide uses Conn3x v0\.16\.0/i,
      /Replace `0\.16\.0` with the version/i,
    ],
  },
  {
    feature: "VyOS modules, conn3x_ssh_tunnel, hostdata, conn3x_file/conn3x_command, generate steps, run -task (v0.18.0)",
    stale: [
      /naming a set of steps as a task/i,
      /Still to come: looking a value up by host/i,
      /-m service -a 'name=nginx action=restart'/i,
      /This guide uses Conn3x v0\.17\.0/i,
      /Replace `0\.17\.0` with the version/i,
      /Conn3x v0\.17\.0 \[installed\]/i,
    ],
  },
  {
    feature: "all 25 Windows modules out of experimental, uri, json_value, xml_value, acl, package_hold, plans (v0.19.0)",
    stale: [
      /22 of (?:the|its) 25/i,
      /3 still experimental/i,
      /the other 10 `windows_\*` modules/i,
      /the release after v0\.18\.0/i,
      /This guide uses Conn3x v0\.18\.0/i,
      /Replace `0\.18\.0` with the version/i,
      /\b50 Linux modules/i,
    ],
  },
  {
    feature: "the Active Directory lab, five network-device families and command handlers (v0.48.0)",
    stale: [
      /\b29 host modules/i,
      /A whole lab from one config is what we're building now/i,
      /its modules are experimental, so keep it away/i,
      /the first three network-device circuits/i,
      /handlers for the restarts your tasks notify/i,
    ],
  },
  {
    feature: "38 Windows modules, five of them experimental since v0.20.0 (counted at v0.48.1)",
    stale: [
      /all 25 `windows_\*` modules have left experimental/i,
      /\| All 25 `windows_\*` modules/i,
      /Twenty-five `windows_\*` modules/i,
      /\b55 Linux modules/i,
      /25 Windows modules \(all out of experimental\)/i,
      /15 of which have left \[experimental\]/i,
    ],
  },
  {
    feature: "script step (v0.26.0), every Windows module out of experimental (v0.52.0), SOPS on cloud keys (v0.53.0), the web UI's sandbox, GitHub sign-in and packages (conn3x-ui v0.3.0, v0.4.0)",
    stale: [
      /33 of these modules are out of experimental/i,
      /`windows_ad_domain` and `windows_ad_group` aren't yet/i,
      /Still to come: running each run in its own sandbox/i,
      /A way to write a module without changing Conn3x itself/i,
      /This adds encrypted variable files/i,
    ],
  },
  {
    feature: "five Windows modules experimental again (v0.53.0, #1956), the eight from v0.28.0 labelled experimental, and Active Directory in preview",
    stale: [
      /none of its modules is experimental/i,
      /all out of experimental/i,
      /every `windows_\*` module this lab uses is experimental/i,
      /The `windows_\*` modules are \[experimental\]/i,
      /shipped without (?:it|the experimental label)/i,
      /Classic Cisco IOS is next/i,
      /running the UI as more than one instance/i,
    ],
  },
  {
    feature: "Chef templates, chef-repos and data bags in convert chef (v0.59.0)",
    stale: [
      /`template` resource and data bags don't convert yet/i,
      /The `template` resource doesn't convert yet/i,
    ],
  },
  {
    feature: "copies of local state beside the state file, and the stop on a newer copy (v0.64.0)",
    stale: [/Since the next release \(after v0\.63\.0\)/i],
  },
];

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) return files(p);
    return /\.(astro|md|mdx|json)$/.test(name) ? [p] : [];
  });
}

// Docs too, since the roadmap, maturity and compare pages make these claims.
const pages = [...files("apps/site/src/pages"), ...files("apps/site/src/components"), ...files("apps/docs/src/content/docs")];

test("no page calls a shipped feature future work", () => {
  const hits = [];
  for (const p of pages) {
    const text = readFileSync(p, "utf8");
    for (const { feature, stale } of SHIPPED)
      for (const re of stale) if (re.test(text)) hits.push(`${p}: ${feature} matches ${re}`);
  }
  assert.deepEqual(hits, []);
});

test("the check catches the old Chef converter lines", () => {
  const old = [
    "Since v0.58.0, `conn3x convert chef` turns a cookbook's recipes into a circuit without running Ruby, though Chef's `template` resource and data bags don't convert yet.",
  ];
  for (const line of old) assert.ok(SHIPPED.some(({ stale }) => stale.some((re) => re.test(line))), line);
});

test("the check catches the old homepage line", () => {
  const old = "Windows servers come next, with Azure examples tested end to end. Then network devices.";
  assert.ok(SHIPPED.some(({ stale }) => stale.some((re) => re.test(old))));
});

test("the check catches the old domain join lines", () => {
  const old = [
    "Windows in Conn3x is a preview, every `windows_*` module is experimental, and domain join isn't there yet.",
    "Joining a server to a domain and adding a second domain controller aren't there yet.",
    "Joining a domain and adding a second domain controller aren't there yet.",
    "no module adds a second domain controller to a forest, or joins a member server to a domain.",
    "More domain controllers and domain join are the work now.",
    "Joining a server to a domain has no module yet, so `win_domain_membership` stays for review as well.",
    "Conn3x can't join a domain yet.",
  ];
  for (const line of old) assert.ok(SHIPPED.some(({ stale }) => stale.some((re) => re.test(line))), line);
});

test("the check catches the old OU, group and user lines", () => {
  const old = [
    "A domain can be built, joined and given more controllers, but there are no modules for OUs, groups or users in it yet, and child domains aren't tested.",
    "It can build a forest, join servers and add a domain controller, but it can't manage OUs, groups or users in the domain yet.",
    "OUs, groups and users are the work now.",
    "OUs, groups and users are what we're building now.",
    "What's next is what lives inside the domain: organizational units, groups and users.",
  ];
  for (const line of old) assert.ok(SHIPPED.some(({ stale }) => stale.some((re) => re.test(line))), line);
});

test("the check leaves a circuit that doesn't join a domain alone", () => {
  const ok = "It doesn't join an Active Directory domain or act as a domain controller.";
  assert.ok(!SHIPPED.some(({ stale }) => stale.some((re) => re.test(ok))));
});

test("the check catches the old import and lifecycle lines", () => {
  const old = [
    "`import` on a step is new on `main` and comes in the next release. v0.7.3 and earlier reject it with \"Unsupported argument in step\".",
    "`lifecycle` in a step is new on `main` and comes in the next release. v0.7.3 and earlier reject it with \"Unsupported block in step\".",
    "- Host steps can't be imported with `conn3x import` or `import` blocks.",
    "Host steps don't yet: you can't `import` the files and packages a server already has, and a step can't take a `lifecycle` block, so there's no `prevent_destroy` and no precondition.",
  ];
  for (const line of old) assert.ok(SHIPPED.some(({ stale }) => stale.some((re) => re.test(line))), line);
});

test("the check catches the old v0.9.0 lines", () => {
  const old = [
    '`strategy` arrives in the next release. The current release rejects it with "Unsupported argument".',
    "The `eos_*` modules are on `main` and arrive in the next release.",
    "`conn3x_eos_device` is on `main` and arrives in the next release.",
    "[Arista EOS modules](/network-devices) (`eos_config`, `eos_hostname`, `eos_vlan`), arriving in the next release",
    "`generate step` is new after v0.8.0; earlier releases don't have it.",
    "`provider::conn3x::import_id` is new after v0.8.0; earlier releases don't have it.",
    "The OS build, such as `26100`. In releases after v0.8.0.",
    "The next release adds `authorized_key`, `cron`, `timer`, `sysctl`, `mount`, `repository`, `hostname`, `timezone` and `locale`.",
    "Coming in the next release: `-role`.",
    "`conn3x convert ansible` handles tasks and plays today, not roles.",
  ];
  for (const line of old) assert.ok(SHIPPED.some(({ stale }) => stale.some((re) => re.test(line))), line);
});

test("the check catches the old v0.10.0 lines", () => {
  const old = [
    "## One commit per switch, arriving in the next release",
    "In v0.9.0 each step is its own session, so it's paid once per step that changes. The next release pays it once per switch; see below.",
    "- **Removals still commit one at a time.** A step you delete from the circuit commits its removal in its own session.",
    "- More EOS modules: interfaces, with a check that refuses changes to the management interface at plan; local users.",
    "`when` is new after v0.9.0; earlier releases reject it with \"Unsupported argument in step\".",
    "| Preview | New after v0.9.0. It filters the step's `for_each`. |",
    "What's left is import on Windows, once its preview settles.",
    "Run a step once, or on a machine other than the one it configures.",
    "Twenty-three `windows_*` modules cover PowerShell scripts, reboots and waits.",
    "Conn3x runs on Linux and macOS, on amd64 and arm64. It configures Rocky Linux.",
    "Conn3x itself runs on Linux and macOS. It configures hosts running Rocky Linux.",
    "The `conn3x` binary has every command OpenTofu 1.13.2 has, and three of its own: [`drift`](/reference/cli/drift).",
  ];
  for (const line of old) assert.ok(SHIPPED.some(({ stale }) => stale.some((re) => re.test(line))), line);
});

// Module status lives in each module page's description, which moddoc writes from the provider schema.
// Every count and every maturity row has to agree with it.
const MODULES = "apps/docs/src/content/docs/modules";
const moduleNames = readdirSync(MODULES).filter((f) => f.endsWith(".md")).map((f) => f.slice(0, -3));
const experimental = new Set(
  // moddoc marks a page experimental in its description, its banner, or both (pipx has both from v0.62.1).
  moduleNames.filter((m) => /^description: "Experimental\.|^\*\*Experimental\.\*\*/m.test(readFileSync(join(MODULES, `${m}.md`), "utf8"))),
);
const windows = moduleNames.filter((m) => m.startsWith("windows_"));
const windowsOut = windows.filter((m) => !experimental.has(m)).length;
const devices = moduleNames.filter((m) => /^(eos|ios|junos|vyos)_/.test(m)).length;
const linux = moduleNames.length - windows.length - devices;
const linuxExperimental = moduleNames.filter((m) => experimental.has(m) && !m.startsWith("windows_") && !/^(eos|ios|junos|vyos)_/.test(m)).length;
const WORDS = { seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, "twenty-one": 21, "twenty-two": 22, "twenty-three": 23, "twenty-four": 24, "twenty-five": 25 };

// "N of its M modules ... out of experimental" is about Windows; "N experimental modules" about devices.
function badCounts(text) {
  const bad = [];
  for (const m of text.matchAll(/\b(\d+) of (?:its|the) (\d+)\b(?: `windows_\*`| Windows)? modules\b|\b(\d+) of (?:its|the) (\d+)\b[^.\n]{0,30}out of \[?experimental/gi)) {
    const [n, total] = [Number(m[1] ?? m[3]), Number(m[2] ?? m[4])];
    if (n !== windowsOut || total !== windows.length) bad.push(`"${m[0]}": want ${windowsOut} of ${windows.length}`);
  }
  // The whole set, as the Ansible comparison counts it.
  for (const m of text.matchAll(/\b(\d+) Linux modules, (\d+) Windows modules and (\d+) network device modules, (\d+) of them \[experimental\]\([^)]*\) \((\d+) Linux, (\d+) Windows/g)) {
    const want = [linux, windows.length, devices, experimental.size, linuxExperimental, windows.length - windowsOut];
    if (m.slice(1).map(Number).join() !== want.join()) bad.push(`"${m[0]}": want ${want.join(", ")}`);
  }
  for (const m of text.matchAll(/\b([a-z]+(?:-[a-z]+)?|\d+) experimental modules\b/gi)) {
    const n = WORDS[m[1].toLowerCase()] ?? Number(m[1]);
    if (!Number.isNaN(n) && n !== devices) bad.push(`"${m[0]}": want ${devices}`);
  }
  return bad;
}

test("counts of modules match the module pages", () => {
  const hits = [];
  for (const p of pages) for (const b of badCounts(readFileSync(p, "utf8"))) hits.push(`${p}: ${b}`);
  assert.deepEqual(hits, []);
});

test("the count check catches the old counts", () => {
  assert.ok(badCounts("Windows in Conn3x is a preview, and 38 of its 43 modules are out of experimental.").length);
  assert.ok(badCounts("tested on cEOS-lab: seventeen experimental modules over the device's own CLI").length);
  assert.ok(badCounts("Windows modules, 33 of the 38 out of [experimental](/reference/maturity)").length);
  assert.ok(badCounts("97 Linux modules, 45 Windows modules and 24 network device modules, 35 of them [experimental](/reference/maturity) (20 Linux, 15 Windows").length);
  assert.deepEqual(badCounts(`${windowsOut} of its ${windows.length} modules are out of experimental`), []);
});

// Named in an Experimental row but stable apart from that row's case: SUSE or Arch only, or the ssh setting, not the step.
const ROW_ONLY = new Set(["repository", "package_sources", "container", "package"]);

test("maturity rows and module pages agree on what's experimental", () => {
  const rows = readFileSync("apps/docs/src/content/docs/reference/maturity.md", "utf8")
    .split("\n")
    .filter((l) => /^\| .* \| Experimental \|/.test(l));
  const named = new Set(rows.flatMap((l) => [...l.matchAll(/`([a-z0-9_]+)`/g)].map((m) => m[1])).filter((m) => moduleNames.includes(m)));
  const notInRows = [...experimental].filter((m) => !named.has(m)).sort();
  const notExperimental = [...named].filter((m) => !experimental.has(m) && !ROW_ONLY.has(m)).sort();
  assert.deepEqual({ notInRows, notExperimental }, { notInRows: [], notExperimental: [] });
});
