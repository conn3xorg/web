---
title: conn3x version
description: Print the Conn3x version and the OpenTofu release it's built on.
---

`conn3x version` prints the Conn3x version, the OpenTofu release it's built on, the platform the binary was built for, and the host agent builds it carries.

## Usage

```sh
conn3x version [-json]
conn3x -version
```

`conn3x version`, `conn3x -version`, `conn3x -v` and `conn3x --version` print the same thing. Run it before you report a bug, and paste all three lines: the agent hashes say exactly which build you have.

## Output

```text
$ conn3x version
Conn3x v0.71.0 (built on OpenTofu v1.13.13)
on darwin_arm64
agent: linux/amd64 567b10b7710a, linux/arm64 60c86bccf8cc
```

The platform is `OS_ARCH`, such as `linux_amd64` or `darwin_arm64`.

The `agent` line lists the builds of the Conn3x host agent inside the binary, by architecture, with the first 12 characters of each build's SHA-256. The agent is experimental and off by default, so Conn3x runs every command over plain SSH. A build without the agent prints `agent: none (shell commands only)`.

Scripts should ask for `-json`, which prints one object:

```text
$ conn3x version -json
{
  "conn3x_version": "0.71.0",
  "terraform_version": "1.13.13",
  "platform": "darwin_arm64",
  "provider_selections": {},
  "agent": {
    "linux/amd64": "567b10b7710a745a3262bf05ed1648670ac8497b8072169991b5339d4a6dc54b",
    "linux/arm64": "60c86bccf8cc43bb2fd783a16f4bb92a747888e896178dc93c8ce6569e8488c6"
  }
}
```

## In scripts

Read one field with `jq`:

```text
$ conn3x version -json | jq -r .conn3x_version
0.71.0
```

Fail a CI job that runs an older Conn3x than your circuits need:

```sh
want=0.71.0
have=$(conn3x version -json | jq -r .conn3x_version)
if [ "$(printf '%s\n' "$want" "$have" | sort -V | head -n1)" != "$want" ]; then
  echo "conn3x $have is older than $want" >&2
  exit 1
fi
```

A binary built from a source checkout with `scripts/build-conn3x.sh`, rather than downloaded from a release, prints `v0.0.0-dev`, and its `terraform_version` ends in `-dev`. See [Install](/install) for released builds.

## What Conn3x changes

The JSON has OpenTofu's fields plus `conn3x_version` and `agent`, which holds each agent build's full SHA-256, or `null` for a build without one. `terraform_version` is the OpenTofu release, under the name OpenTofu gives it, so a tool that already reads OpenTofu's `version -json` keeps working.

OpenTofu's text output also lists the providers the working directory uses. Conn3x's prints only the lines above. To see providers, use [`conn3x providers`](/reference/cli/providers).

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Always. |
