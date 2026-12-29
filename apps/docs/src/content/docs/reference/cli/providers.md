---
title: conn3x providers
description: Show the providers the configuration and state need, including the built-in conn3x provider.
---

`conn3x providers` prints the providers the configuration requires, module by module, and the providers that resources in state belong to. Use it to see why a provider is needed or which version constraint applies.

## Usage

```sh
conn3x providers [options]
conn3x providers lock [options] [PROVIDER...]
conn3x providers mirror [options] DIR
conn3x providers schema -json
```

## What Conn3x changes

Circuits and `conn3x_host` use the `conn3x` provider, `terraform.io/builtin/conn3x`. It's built into the binary, so it has no version to select, isn't downloaded, and isn't written to the lock file. `providers` lists it like any other. Here the configuration has a circuit and a `terraform_data` resource, and only the `terraform_data` resource has been applied:

```text
$ conn3x providers

Providers required by configuration:
.
├── provider[terraform.io/builtin/conn3x]
└── provider[terraform.io/builtin/terraform]

Providers required by state:

    provider[terraform.io/builtin/terraform]
```

A configuration with only circuits needs nothing but the built-in provider, before and after it's applied:

```text
$ conn3x providers

Providers required by configuration:
.
└── provider[terraform.io/builtin/conn3x]

Providers required by state:

    provider[terraform.io/builtin/conn3x]
```

So `conn3x init` downloads nothing for it, and there's no lock file entry to keep up to date.

## What the built-in provider holds

In v0.71.0, `conn3x providers schema -json` lists 177 resource types under `terraform.io/builtin/conn3x`, one for each step module plus a few the circuit lowering adds, such as each network vendor's commit and removals, and 9 data sources:

| Data source | Reads | Page |
| --- | --- | --- |
| `conn3x_host` | A host's OS, architecture, CPUs and memory. | [Host facts](/reference/host-facts) |
| `conn3x_file`, `conn3x_command` | A file on a host, or what a command prints there. | [Files and command output](/reference/host-files-and-commands) |
| `conn3x_packages`, `conn3x_services` | Installed packages and the state of services. | [Packages and services](/reference/host-packages-and-services) |
| `conn3x_eos_device` | An Arista EOS switch's model, version and serial. | [EOS device facts](/reference/eos-device) |
| `conn3x_ios_device`, `conn3x_junos_device`, `conn3x_vyos_device` | Facts from a Cisco IOS, Junos or VyOS device, such as its version. | [Network devices](/network-devices) |

You write steps as module blocks inside a circuit, not as these resource types: the circuit lowers each step to its `conn3x_*` resource. Each [module's page](/modules/file) names the resource it lowers to.

## Subcommands

| Subcommand | What it does |
| --- | --- |
| `providers lock` | Write or update `.terraform.lock.hcl` with checksums for more platforms, with `-platform=OS_ARCH`. Built-in providers are skipped. |
| `providers mirror DIR` | Download the required providers into `DIR`, for a mirror that machines without internet access can use. Built-in providers are skipped. |
| `providers schema -json` | Print every provider's schema as JSON, the built-in `conn3x` provider's resources and data source included. Editors and tools can read module arguments from it. |

For their options, see OpenTofu's pages for [`providers`](https://opentofu.org/docs/cli/commands/providers/), [`providers lock`](https://opentofu.org/docs/cli/commands/providers/lock/), [`providers mirror`](https://opentofu.org/docs/cli/commands/providers/mirror/) and [`providers schema`](https://opentofu.org/docs/cli/commands/providers/schema/).

## Options

| Option | Description |
| --- | --- |
| `-test-directory=DIR` | Also read test files from `DIR`, so providers that only tests use are listed. Defaults to `tests`. |
| `-var` and `-var-file` | Set input variables, for a configuration whose module sources or provider settings need them. |
| `-no-color` | Don't use terminal colors. |

## Examples

Lock checksums for Linux and macOS:

```sh
conn3x providers lock -platform=linux_amd64 -platform=darwin_arm64
```

With only the built-in provider, `lock` has nothing to write:

```text
$ conn3x providers lock
...
Success! Conn3x has validated the lock file and found no need for changes.
```

List the built-in data sources:

```sh
conn3x providers schema -json \
  | jq -r '.provider_schemas["terraform.io/builtin/conn3x"].data_source_schemas | keys[]'
```

List the arguments of the `file` module:

```sh
conn3x providers schema -json \
  | jq '.provider_schemas["terraform.io/builtin/conn3x"].resource_schemas.conn3x_file.block.attributes | keys'
```

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success. |
| 1 | An error. |
