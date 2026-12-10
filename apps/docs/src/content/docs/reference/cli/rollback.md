---
title: conn3x rollback
description: Put the backup copy of a file back on a host, fast, when a change broke it.
---

A change to `sshd_config` went out, and now the host is in trouble. The real undo is to revert the change in your circuit and apply again. But when the host is broken and you need the old file back right now, `conn3x rollback` copies the backup a step made over the file, with the backup's mode and owner.

This command is Conn3x only. New in v0.52.0.

## Usage

```sh
conn3x rollback [-force] [-json] ADDRESS
```

`ADDRESS` is the step's resource instance, as `conn3x state list` prints it:

```sh
conn3x rollback 'conn3x_line.web__sshd["web1"]'
```

It works for `file`, `template`, `line`, `block`, `ini` and `replace` steps with `backup = true`, once an apply with the backup on has changed the file. That apply recorded where the copy is, in the step's `backup_file`.

## How it works

`rollback` reads the step from state, connects to its host with the step's own `ssh` settings, and writes the copy back over the file, through the same write an apply uses. The file gets the copy's mode and owner. For a `line`, `block`, `ini` or `replace` step whose path is a symlink, the file it points to is put back, since that's the file the edit wrote and the backup copied.

Before writing, it checks that the file is still what that apply left. For a `file` or `template` step, it compares the file with the hash state recorded, as [drift](/reference/cli/drift) does. For an edit step, the file has to be exactly what the step's edit makes of the backup copy. Anything else, a hand edit or another step's edit since, would be lost along with the change, so `rollback` refuses, and says to use `-force` if you mean it.

Whatever happens, the file as it was is copied beside itself first, and the output says where. So even `-force` loses nothing.

Rollback doesn't run handlers. If a handler watches the step, the output lists it with what to run on the host, such as `sudo systemctl restart sshd` for a service handler. For a command handler it points to `conn3x state show`, since a command can hold a secret.

State isn't touched. So the next plan shows the rolled-back file as drift.

## The next apply puts the change back

Your circuit still asks for the new content. `rollback` says so every time, because it's the part that's easy to forget: the next `conn3x apply`, yours or a teammate's, writes the new content again. For an undo that lasts, revert the change in the circuit, with `git revert` or by hand, and apply. The plan then shows exactly what goes back.

## Options

- `-force`: put the copy back even though the file changed since the apply. The current file is still copied beside itself first.
- `-json`: print one JSON object with `address`, `status`, `error`, `path`, `backup_file`, `saved_copy`, `handlers` and `note`. Each entry in `handlers` is `{address, run}`: the handler's address, and what to run on the host.

## Exit codes

- `0`: the copy is back.
- `1`: anything else, such as an address that isn't one of these steps, a step with no `backup_file`, or a file changed since the apply without `-force`.
