---
title: conn3x state
description: List, inspect, rename and forget the cloud resources and host steps in state.
---

`conn3x state` has subcommands for looking at and changing state directly. Use them to find an address, read what Conn3x recorded, rename something without re-applying it, or stop managing something without touching it.

## Host steps in state

Conn3x keeps cloud resources and host steps in one state. A step `NAME` in circuit `CIRCUIT`, using module `MODULE`, is the resource `conn3x_MODULE.CIRCUIT__NAME`, with one instance per host, keyed by the host's name in `hosts`:

```text
digitalocean_droplet.web
conn3x_package.web__nginx["web1"]
conn3x_file.web__page["web1"]
conn3x_service.web__running["web1"]
```

A [repeated step](/reference/circuits/steps#for_each) has one instance per host and item, keyed `"HOST/ITEM"`.

Each instance records what Conn3x last read from or wrote to the host, and the `ssh` settings it used. The next refresh connects with those settings.

Instance addresses contain quotes and brackets, so quote them in your shell:

```sh
conn3x state show 'conn3x_file.web__page["web1"]'
```

The subcommands below only change state. None of them connects to a host or changes anything on it.

With local state, `state mv` and `state rm` write a timestamped backup, such as `terraform.tfstate.1792974433.backup`, before they change anything.

## Copies left by an interrupted write

Since v0.64.0, Conn3x writes a full copy of local state beside the state file before it rewrites the file. For `terraform.tfstate`, the copy is a hidden file named `.terraform.tfstate.<32 hex characters>.tmp`, created with mode 0600, and Conn3x removes it once the write lands. If the write fails partway, the error names the copy, which then holds the only complete state.

If a run stops mid-write and leaves the state file empty or damaged, the next run reads state from that copy and prints a warning naming the file it used. When several copies match this state's lineage, it takes the one with the highest serial. Its next state write replaces the state file and removes the copy. Recovery only happens for a state file that already exists: if you delete the state file, a leftover copy isn't used. With `-state` and `-state-out`, the `-state` file recovers from its own copy, and that copy stays, since writes go to the `-state-out` file.

If the state file is intact but a trusted copy of the same lineage beside it has a higher serial, Conn3x can't tell whether a run stopped before rewriting the file or someone rolled the file back on purpose, so it doesn't guess. Every command that takes the state lock, such as `plan`, `apply` and `state push -force`, stops with an error that names the state file, the copy and both serials, and prints `cp` and `rm` lines with absolute paths. Run the `cp` line to use the copy, or the `rm` line to keep the current state, then run the command again. `state push -force` can't clear this for you, since it stops too. `workspace delete` stops as well, `-force` included: run the `rm` line, then delete the workspace again. With `-state` and `-state-out`, a locked command stops on a higher copy beside either file.

Commands that read without the lock, such as `output`, `show` and `state list`, and any command run with `-lock=false`, read the state file as it is: without the lock, a leftover copy looks the same as the copy of a write still in progress. They print one note to stderr naming the copy, and their output and exit code don't change.

When the state file is empty or damaged, Conn3x skips a copy, and names it in a warning, if:

- the copy's lineage isn't this state's;
- on Linux and macOS, the copy is owned by another user, has more than one hard link, or is writable by group or others;
- the copy can't be read or doesn't parse;
- the backup file exists but can't be trusted, read or parsed, so the copy's lineage can't be checked;
- there's no backup file and more than one copy.

On Windows there are no ownership checks. Beside an intact state file, a copy of another lineage, one Conn3x doesn't trust, or one whose serial isn't higher stays without a warning.

To use a kept copy, inspect it first, then run `conn3x state push FILE`. If the copy's lineage doesn't match the current state, or its serial isn't higher, `state push` refuses it; add `-force` to push it anyway, and the warning shows that form. `-force` overwrites the current state. If the state file is damaged and no copy was used, `state push` can't read the file, so copy the copy over the state file instead; the warning says so. A copy Conn3x can't read or trust gets no restore command: inspect it, or delete it.

A later locked write of the same lineage removes the trusted copies whose serial is no higher than the one it writes, and never a copy with a higher serial. A write with `-lock=false` removes only lower serials: a copy at the serial it wrote may be another run's write, so it keeps that copy and names it in a warning with an `rm` line. `state push -force` removes all trusted copies of its lineage, once its write has landed.

## state list

```sh
conn3x state list [options] [ADDRESS...]
```

Lists every resource instance in state, one address per line. Give addresses to list only those resources or modules.

| Option | Description |
| --- | --- |
| `-id=ID` | List only instances whose `id` attribute equals `ID`. |

```sh
$ conn3x state list conn3x_file.web__page
conn3x_file.web__page["web1"]
conn3x_file.web__page["web2"]
```

An address that isn't in state is an error.

## state show

```sh
conn3x state show [options] ADDRESS
```

Shows the attributes of one instance.

| Option | Description |
| --- | --- |
| `-show-sensitive` | Show sensitive values. |
| `-json` | Print JSON. |

## state mv

```sh
conn3x state mv [options] SOURCE DESTINATION
```

Moves an object to a new address. Use it when you rename a step, a circuit, or a host's name in `hosts`, so the next plan sees the same object under its new name instead of removing one and creating another.

| Option | Description |
| --- | --- |
| `-dry-run` | Print what would move, and change nothing. |
| `-lock=false` | Don't lock state. |
| `-lock-timeout=DURATION` | How long to retry a state lock. |

Rename step `page` to `index` in circuit `web`, on every host at once:

```sh
conn3x state mv conn3x_file.web__page conn3x_file.web__index
```

Rename host `web1` to `web-1`. Run it once for every step and handler in the circuit:

```sh
conn3x state mv 'conn3x_file.web__page["web1"]' 'conn3x_file.web__page["web-1"]'
```

Make the matching change in the configuration, then run `conn3x plan` to check that it shows no changes for what you moved.

## state rm

```sh
conn3x state rm [options] ADDRESS...
```

Removes objects from state, so Conn3x stops managing them. For a host step, nothing on the host changes, whatever the step's `on_remove` says. A cloud resource keeps existing.

If the step is still in the configuration, the next plan creates it again. Remove it from the configuration too if you want Conn3x to stop managing it.

| Option | Description |
| --- | --- |
| `-dry-run` | Print what would be removed, and change nothing. |
| `-lock=false` | Don't lock state. |
| `-lock-timeout=DURATION` | How long to retry a state lock. |

```sh
conn3x state rm 'conn3x_file.web__page["web1"]'
```

```text
Removed conn3x_file.web__page["web1"]
Successfully removed 1 resource instance(s).
```

Removing and applying again is also how to recover a write-only file when the HMAC key that wrote it is lost. See [Secrets in files](/concepts#secrets-in-files).

## Other subcommands

| Subcommand | What it does |
| --- | --- |
| `state pull` | Print the raw state to standard output. |
| `state push FILE` | Replace the state with a local state file. `-force` skips the lineage and serial checks. |
| `state replace-provider FROM TO` | Change the provider that resources in state belong to. |

All the `state` subcommands also take `-var` and `-var-file`, and `-no-color`. For everything else, see OpenTofu's pages for [`state list`](https://opentofu.org/docs/cli/commands/state/list/), [`state show`](https://opentofu.org/docs/cli/commands/state/show/), [`state mv`](https://opentofu.org/docs/cli/commands/state/mv/), [`state rm`](https://opentofu.org/docs/cli/commands/state/rm/), [`state pull`](https://opentofu.org/docs/cli/commands/state/pull/), [`state push`](https://opentofu.org/docs/cli/commands/state/push/) and [`state replace-provider`](https://opentofu.org/docs/cli/commands/state/replace-provider/).

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success. |
| 1 | An error, such as an address that isn't in state. |
