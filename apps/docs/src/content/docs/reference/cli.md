---
title: CLI overview
description: How to run conn3x commands, the global options, the environment variables Conn3x reads, and its exit codes.
---

The `conn3x` binary has every command OpenTofu has, from the version it's built on (`conn3x version` names it), and twelve of its own: [`drift`](/reference/cli/drift), [`rollback`](/reference/cli/rollback), [`run`](/reference/cli/run), [`convert ansible`](/reference/cli/convert-ansible), [`convert salt`](/reference/cli/convert-salt), [`convert puppet`](/reference/cli/convert-puppet), [`convert chef`](/reference/cli/convert-chef), [`generate step`](/reference/cli/generate-step), [`each`](/reference/cli/each), [`lint`](/reference/cli/lint), [`lsp`](/reference/cli/lsp) and [`mcp`](/reference/cli/mcp). It also adds to OpenTofu's [`test`](/reference/cli/test). This section documents the current release.

## Usage

```sh
conn3x [global options] <subcommand> [args]
```

Run `conn3x` with no arguments, or `conn3x -help`, to list the commands. Add `-help` after a command to see its options:

```sh
conn3x plan -help
conn3x state rm -help
```

Command options start with a single dash. Give a value with `=` or a space, `-out=tfplan` or `-out tfplan`. A boolean option that is on by default is turned off with `=false`, as in `-refresh=false`. Global options go before the subcommand.

## Global options

| Option | Description |
| --- | --- |
| `-chdir=DIR` | Switch to `DIR` before running the subcommand. Relative paths in the command's options, such as `-var-file` or `-out`, are then relative to `DIR`. |
| `-help` | Show the list of commands, or a command's help when used after it. |
| `-version` | The same as `conn3x version`. |
| `-install-autocomplete` | Install tab completion for `conn3x` in your shell's startup file. |
| `-uninstall-autocomplete` | Remove it again. |

## Commands

These are the commands most people use. Each has its own page.

| Command | What it does |
| --- | --- |
| [`init`](/reference/cli/init) | Prepare a working directory: install providers and modules, set up the backend. |
| [`validate`](/reference/cli/validate) | Check that the configuration, circuits included, is valid. |
| [`plan`](/reference/cli/plan) | Read the cloud and the hosts, and show what would change. |
| [`apply`](/reference/cli/apply) | Make the planned changes. |
| [`destroy`](/reference/cli/destroy) | Remove everything the configuration manages. |
| [`drift`](/reference/cli/drift) | Report what changed outside Conn3x since the last apply. Conn3x only. |
| [`rollback`](/reference/cli/rollback) | Put a file back from the copy a step's backup made, when a change broke the host. Conn3x only. |
| [`run`](/reference/cli/run) | Run one command or module on a group of hosts, without a circuit. Conn3x only. |
| [`convert ansible`](/reference/cli/convert-ansible) | Turn an Ansible playbook into circuits. Conn3x only. |
| [`convert salt`](/reference/cli/convert-salt) | Turn the Salt states one SLS runs into a circuit. Conn3x only. |
| [`convert puppet`](/reference/cli/convert-puppet) | Turn a Puppet control repo into circuits, one class into a circuit, or a control repo's Hiera data into host data. Conn3x only. |
| [`convert chef`](/reference/cli/convert-chef) | Turn a Chef cookbook, a chef-repo's run lists and nodes, or a Policyfile lock, into circuits. Conn3x only. |
| [`generate step`](/reference/cli/generate-step) | Print a step for something a host already has. Conn3x only. |
| [`each plan`](/reference/cli/each) | Plan every root configuration under a directory in dependency order, or only those a change touched. Conn3x only. |
| [`lint`](/reference/cli/lint) | Check a circuit's own code for what the circuit grader marks down. Conn3x only. |
| [`lsp`](/reference/cli/lsp) | A language server for circuit files, for editors. Conn3x only. |
| [`mcp`](/reference/cli/mcp) | A read-only Model Context Protocol server for assistants. Conn3x only. |
| [`show`](/reference/cli/show) | Show the state or a saved plan. |
| [`state`](/reference/cli/state) | List, inspect, move and remove items in state. |
| [`output`](/reference/cli/output) | Print output values. |
| [`fmt`](/reference/cli/fmt) | Format configuration files. |
| [`conn3x providers`](/reference/cli/providers) | Show the providers the configuration needs. |
| [`version`](/reference/cli/version) | Print the Conn3x version. |

The other OpenTofu commands are there too and behave as OpenTofu documents them: [`console`](https://opentofu.org/docs/cli/commands/console/), [`force-unlock`](https://opentofu.org/docs/cli/commands/force-unlock/), [`get`](https://opentofu.org/docs/cli/commands/get/), [`graph`](https://opentofu.org/docs/cli/commands/graph/), [`import`](https://opentofu.org/docs/cli/commands/import/), [`login`](https://opentofu.org/docs/cli/commands/login/), [`logout`](https://opentofu.org/docs/cli/commands/logout/), [`refresh`](https://opentofu.org/docs/cli/commands/refresh/), [`taint`](https://opentofu.org/docs/cli/commands/taint/), [`untaint`](https://opentofu.org/docs/cli/commands/untaint/) and [`workspace`](https://opentofu.org/docs/cli/commands/workspace/). `conn3x metadata functions -json` prints the signatures of the functions available in configuration.

## What differs from OpenTofu

- The binary is `conn3x`, and help and messages say Conn3x.
- The `conn3x` provider is built into the binary. `init` doesn't download it, and it needs no `required_providers` entry. Its address is `terraform.io/builtin/conn3x`.
- Configuration is read from `.circuit.hcl` files as well as `.tf` and `.tofu` files.
- `init` warns when state isn't encrypted. See [init](/reference/cli/init).
- `plan`, `apply`, `destroy`, `refresh` and `drift` connect to your hosts over SSH to read host steps. See [plan](/reference/cli/plan).
- `fmt` formats `.circuit.hcl` files too. See [fmt](/reference/cli/fmt).
- To adopt what a host already has, put `import` on the step. See [Adopt servers you already run](/guides/adopt-servers). `conn3x import` and hand-written `import` blocks take the same JSON import ID, described under [a step inside a module](/reference/circuits/steps#a-step-inside-a-module).
- `version` prints the Conn3x version and the OpenTofu release it's built on. With `-json`, it adds `conn3x_version` and `agent` to OpenTofu's fields. See [version](/reference/cli/version).
- In `-json` output, the version message that starts the stream names the Conn3x release, and carries a `conn3x` field beside the `tofu` one.

## Environment variables

### Conn3x

| Variable | Description |
| --- | --- |
| `CONN3X_AGENT` | Whether hosts run commands through the Conn3x agent instead of one SSH session per command: `on`, `off` or `require`, which fails an apply rather than fall back to plain SSH. Defaults to `off`. A connection's own `agent` argument overrides it. The agent is [experimental](/reference/maturity). |
| `CONN3X_HMAC_KEY` | The key for the HMACs that state keeps instead of write-only file content. It must be at least 32 bytes; `openssl rand -hex 32` makes one. Without it, Conn3x uses `~/.config/conn3x/hmac.key`, and creates that file the first time it writes a write-only secret. Every machine that runs against the same state needs the same key. See [Secrets in files](/concepts#secrets-in-files). |
| `CONN3X_SSH_MAX_SESSIONS` | The most SSH sessions Conn3x opens at once on one connection to a host. Defaults to `8`, below OpenSSH's default `MaxSessions` of 10. Commands beyond it wait for a free session. If a server allows fewer, Conn3x finds that out on its own and opens fewer, so you only need this to go higher on a server that allows more. Accepts 1 to 1000. |
| `CONN3X_TRACE` | Write a Go execution trace of the run to this file, to find where a slow plan or apply waits. Open it with `go tool trace FILE`. New in v0.15.0. |
| `XDG_CONFIG_HOME` | When set, the key file is `$XDG_CONFIG_HOME/conn3x/hmac.key` instead. |
| `SSH_AUTH_SOCK` | The SSH agent Conn3x logs in with when an `ssh` block has no `private_key_file`. |

### Inherited from OpenTofu

| Variable | Description |
| --- | --- |
| `TF_VAR_name` | Sets the input variable `name`. `TF_VAR_region=nyc3` sets `var.region`. |
| `TF_ENCRYPTION` | State and plan encryption configuration, in HCL or JSON. It's merged with any `encryption` block in the configuration. See [OpenTofu's state encryption](https://opentofu.org/docs/language/state/encryption/). |
| `TF_CLI_ARGS` | Extra options added to every command. `TF_CLI_ARGS_name` adds options to one command only, such as `TF_CLI_ARGS_plan="-parallelism=4"`. |
| `TF_INPUT` | Set to `false` or `0` to turn off interactive prompts for variables, like `-input=false`. |
| `TF_IN_AUTOMATION` | Any value leaves out the messages that suggest which command to run next, for output read in CI logs. |
| `TF_LOG` | Log level written to standard error: `TRACE`, `DEBUG`, `INFO`, `WARN` or `ERROR`. |
| `TF_LOG_PATH` | Write the log to this file instead. |
| `TF_DATA_DIR` | Where `init` keeps its working files. Defaults to `.terraform`. |
| `TF_WORKSPACE` | Selects the workspace, like `conn3x workspace select`. |
| `TF_PLUGIN_CACHE_DIR` | A directory to cache downloaded providers in. |
| `TF_CLI_CONFIG_FILE` | The CLI configuration file. Defaults to `~/.tofurc`. |

OpenTofu documents the rest in [Environment variables](https://opentofu.org/docs/cli/config/environment-variables/).

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success. |
| 1 | An error, an unknown command, or an option that isn't valid. |
| 2 | `plan -detailed-exitcode` and `drift`: success, with changes. `fmt`: an error. |
| 3 | `fmt -check`: some files need formatting. `convert ansible`: some tasks need you. `convert salt`: some states need you. `convert puppet`: some resources or Hiera keys need you. `convert chef`: some resources need you. |
| 127 | A command that only groups subcommands, such as `conn3x state`, run without one. |
