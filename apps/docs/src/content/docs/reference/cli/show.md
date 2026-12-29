---
title: conn3x show
description: Show the current state, or a saved plan, in readable form or as JSON.
---

`conn3x show` prints the current state, or a plan file saved with `conn3x plan -out`. It reads only state or the file. It doesn't connect to the cloud or the hosts.

## Usage

```sh
conn3x show [options] [PLAN]
```

With no arguments, `show` prints the latest state.

## What Conn3x changes

State holds host steps alongside cloud resources, so `show` lists both. Each host step instance appears under its address, `conn3x_MODULE.CIRCUIT__STEP["HOST"]`, with what Conn3x last read from or wrote to the host, and the `ssh` settings it used to connect.

Here is one host's `file` and `command` steps after an apply, from a circuit named `web`:

```text
$ conn3x show
# conn3x_command.web__kernel["web1"]:
resource "conn3x_command" "web__kernel" {
    command   = "uname -r"
    id        = "203.0.113.10:2222:command"
    only_if   = (write-only attribute)
    revision  = "5e5b840c205302c9"
    satisfied = true
    stdin_wo  = (write-only attribute)
    stdout    = (sensitive value)

    ssh {
        host             = "203.0.113.10"
        port             = 2222
        private_key_file = "~/.ssh/id_ed25519"
        user             = "root"
    }
}

# conn3x_file.web__motd["web1"]:
resource "conn3x_file" "web__motd" {
    content    = <<-EOT
        Managed by Conn3x
    EOT
    content_wo = (write-only attribute)
    id         = "203.0.113.10:2222:/etc/motd"
    mode       = "0644"
    on_remove  = "forget"
    only_if    = (write-only attribute)
    path       = "/etc/motd"
    revision   = "fb8f28d3dd3c957b"
    sha256     = "3605d3958d8646b2bbb8cfb333d99aba658e1e0d0e62f198ab9ab3a89324e1a8"
    validate   = (write-only attribute)

    ssh {
        host             = "203.0.113.10"
        port             = 2222
        private_key_file = "~/.ssh/id_ed25519"
        user             = "root"
    }
}
```

A few things to read in it:

- `id` is the host, the port when it isn't 22, and what the step manages there, here the file's path.
- `in_sync`, on the modules that record it, says whether the host matched the step when Conn3x last read it.
- `on_remove` is what removing the step, or [`conn3x destroy`](/reference/cli/destroy), will do on the host.
- Write-only arguments, such as `content_wo` and `only_if`, show as `(write-only attribute)`. State never holds their values.
- Sensitive attributes, such as a command's `stdout`, show as `(sensitive value)` until you pass `-show-sensitive`.

For a file written with `content_wo`, state has no content. `show` displays `content_hmac` instead, and never the secret. See [Secrets in files](/concepts#secrets-in-files).

## Options

| Option | Description |
| --- | --- |
| `-state` | Show the latest state. This is the default. |
| `-plan=FILE` | Show a saved plan. The same as giving the file as an argument. |
| `-config` | Show the configuration. Needs `-json`. |
| `-module=DIR` | Show the module configuration in `DIR`. Needs `-json`. |
| `-json` | Print machine-readable JSON. |
| `-json-into=FILE` | Write the same JSON to `FILE`, and print the text form as usual. |
| `-show-sensitive` | Show sensitive values instead of `(sensitive value)`. |
| `-no-color` | Don't use terminal colors. |

For the JSON formats, see [OpenTofu's `show` page](https://opentofu.org/docs/cli/commands/show/).

## Examples

Show the current state:

```sh
conn3x show
```

Review a saved plan, then apply it:

```sh
conn3x plan -out=tfplan
conn3x show tfplan
conn3x apply tfplan
```

List the address of every host step in the root module, with `jq`:

```sh
conn3x show -json | jq -r '.values.root_module.resources[]
  | select(.mode == "managed" and (.type | startswith("conn3x_")))
  | .address'
```

## Sensitive values in JSON

The text form hides sensitive values. `-json` doesn't: a command step's `stdout` and every sensitive output are in it as plain values, listed by name under `sensitive_values` and beside `"sensitive": true`. Treat `conn3x show -json` as you would the state file itself, and turn on [state encryption](https://opentofu.org/docs/language/state/encryption/) if state holds what a host printed.

Read one step's output that way, when you mean to:

```sh
conn3x show -json | jq -r '.values.root_module.resources[]
  | select(.address == "conn3x_command.web__kernel[\"web1\"]")
  | .values.stdout'
```

## Before the first apply

With no state, `show` prints `No state.` and exits 0.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success. |
| 1 | An error, such as a plan file that can't be read. |
