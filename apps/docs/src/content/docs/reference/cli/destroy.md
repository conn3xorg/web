---
title: conn3x destroy
description: Remove everything the configuration manages, and what that means for host steps.
---

`conn3x destroy` removes every object the configuration manages. It's the same as `conn3x apply -destroy`: it plans the removal, shows it, and asks you to confirm.

## Usage

```sh
conn3x destroy [options]
```

## What Conn3x changes

Destroying a cloud resource deletes it, as in OpenTofu. Destroying a host step removes it from state, and what happens on the host depends on the step's module and its `on_remove` setting:

- `"forget"` leaves the host as it is. This is the default for files, packages, users and most settings, so `destroy` can't break a running server by surprise.
- `"delete"` removes what the step made. This is the default for SSH keys, firewall rules, cron jobs and timers, so an old key or an open port isn't left behind.

Each [module's page](/modules/file) gives its default. To remove something from the hosts on destroy, set `on_remove = "delete"` in the step's module block and apply that change before you run `destroy`. Conn3x uses the `on_remove` recorded in state.

Steps are removed in the reverse of the order they run in: the last step first. When a circuit's hosts are created in the same configuration, `destroy` removes the host steps before the servers they run on.

Like `plan`, `destroy` reads the cloud and the hosts first, unless you pass `-refresh=false`.

## Options

`destroy` takes the options of [apply](/reference/cli/apply#options). The ones used most:

| Option | Description |
| --- | --- |
| `-auto-approve` | Don't ask for confirmation. |
| `-target=ADDRESS` | Destroy only this address and what depends on it. Repeat it for more. |
| `-target-file=FILE` | Read `-target` addresses from a file, one per line. |
| `-exclude=ADDRESS` | Keep this address and what it depends on. Everything else is destroyed, including what depends on it. Can't be used with `-target`. |
| `-parallelism=N` | How many objects to remove at once. Defaults to 50. |
| `-var` and `-var-file` | Set input variables. |
| `-refresh=false` | Don't read the cloud or the hosts first. |
| `-lock-timeout=DURATION` | How long to retry a state lock. |

To see the plan without destroying anything, run `conn3x plan -destroy`.

For the remaining options, see [OpenTofu's `destroy` page](https://opentofu.org/docs/cli/commands/destroy/).

## A worked example

This circuit writes `/etc/motd`, adds a deploy key for root and runs `uname -r`:

```hcl
circuit "web" {
  hosts = { web1 = "203.0.113.10" }

  ssh {
    user = "root"
  }

  step "motd" {
    file {
      path    = "/etc/motd"
      content = "Managed by Conn3x\n"
    }
  }

  step "deploy_key" {
    authorized_key {
      user = "root"
      key  = "ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAIC5ZuHF7RMctXYnIc0D5ZzHBEglsEqIwxcC5VifRK08x deploy@ci"
    }
  }

  step "kernel" {
    command {
      command = "uname -r"
    }
  }
}
```

After an apply, `destroy` lists all three steps, then asks:

```text
$ conn3x destroy
...
Plan: 0 to add, 0 to change, 3 to destroy.

Do you really want to destroy all resources?
  Conn3x will destroy all your managed infrastructure, as shown above.
  There is no undo. Only 'yes' will be accepted to confirm.

  Enter a value: yes

conn3x_command.web__kernel["web1"]: Destroying... [id=203.0.113.10:command]
conn3x_command.web__kernel["web1"]: Destruction complete after 0s
conn3x_authorized_key.web__deploy_key["web1"]: Destroying... [id=203.0.113.10:authorized_key:root]
conn3x_authorized_key.web__deploy_key["web1"]: Destruction complete after 0s
conn3x_file.web__motd["web1"]: Destroying... [id=203.0.113.10:/etc/motd]
conn3x_file.web__motd["web1"]: Destruction complete after 0s

Destroy complete! Resources: 3 destroyed.
```

All three are gone from state, but not all three are gone from the host:

- `/etc/motd` is still there, with its content. A `file` step's `on_remove` defaults to `"forget"`.
- The deploy key is gone from `/root/.ssh/authorized_keys`. An `authorized_key` step's defaults to `"delete"`, and the plan shows it as `on_remove = "delete" -> null`.
- The command ran once at apply and left nothing for Conn3x to undo.

Any answer but `yes` prints `Destroy cancelled.` and exits 1. Run `destroy` again on an empty state and it says `Destroy complete! Resources: 0 destroyed.`

## Targeting one step

Each step depends on the step before it, so `-target` on an early step takes the later ones with it. In the circuit above, targeting the first step plans to destroy all three:

```text
$ conn3x plan -destroy -target='conn3x_file.web__motd["web1"]'
...
Plan: 0 to add, 0 to change, 3 to destroy.
```

Targeting the last step, `conn3x_command.web__kernel["web1"]`, plans only that one. Read the plan before you approve it. To stop managing one step without touching the others, deleting it from the circuit and running `conn3x apply` is often the cleaner way: see [Removing steps](/reference/circuits/removal).

## Saving the plan first

`destroy` doesn't take a plan file. Save one with `plan -destroy` and apply it:

```sh
conn3x plan -destroy -out=destroy.tfplan
conn3x show destroy.tfplan
conn3x apply destroy.tfplan
```

Given a plan file, `destroy` stops with `Error: Destroy can't be called with a plan file` and tells you to use `apply`.

## Examples

Destroy everything, confirming at the prompt:

```sh
conn3x destroy
```

Stop managing one step on one host, and the steps after it:

```sh
conn3x destroy -target='conn3x_file.web__page["web1"]'
```

Destroy everything but the database server:

```sh
conn3x destroy -exclude=aws_instance.db
```

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Destroyed, or nothing to destroy. |
| 1 | An error, or you didn't confirm. |
