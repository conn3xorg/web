---
title: Run commands with handlers and flush
description: Re-export NFS shares only when exports change, and run the handler before a later step needs it.
---

An NFS server needs `exportfs -ra` after `/etc/exports` changes. A Conn3x handler can run that command only when the step that notifies it changes the host. A `flush` runs the handler between steps, before a later step needs the updated export.

This guide uses Conn3x v0.48.0 or later and a Linux host with `nfs-utils` installed. It assumes `/srv/share` and `/srv/backup` already exist. To use the throwaway host from [Try Conn3x locally](/tutorials/try-locally), install `nfs-utils` in the container before continuing:

```sh
podman exec -u 0 conn3x-try dnf install -y nfs-utils
podman exec -u 0 conn3x-try mkdir -p /srv/share /srv/backup
```

If you started the container with Docker, use `docker exec` instead of `podman exec`. On a real Linux host, run the equivalent package and directory commands there.

The check below verifies the export table with `exportfs -v`; it doesn't mount the share or start the NFS server. Set up and enable the server separately if you want clients to mount it.

## Notify a command handler

The `exports` step manages `/etc/exports` and notifies `reexport` when the file changes. Put a flush after the step so a later step can run after the handler:

```hcl
circuit "nfs" {
  hosts = { files1 = "127.0.0.1" }

  ssh {
    port             = 2222
    user             = "root"
    private_key_file = "./id_ed25519"
    known_hosts_file = "./known_hosts"
  }

  step "exports" {
    file {
      path    = "/etc/exports"
      content = "/srv/share 192.0.2.0/24(rw,sync)\n"
    }
    notify = [handler.reexport]
  }

  flush "after_exports" {}

  handler "reexport" {
    command {
      command = "exportfs -ra"
    }
  }
}
```

Initialize the directory and apply once to create `/etc/exports` and run the newly notified handler:

```sh
conn3x init
conn3x apply -auto-approve
```

`-auto-approve` is convenient for this throwaway example. On a real host, omit it to review the plan and approve the apply interactively.

Now add a second export to `file.content`, leaving the first one in place:

```hcl
content = "/srv/share 192.0.2.0/24(rw,sync)\n/srv/backup 192.0.2.0/25(rw,sync)\n"
```

Add a check after the flush. It succeeds only when `exportfs -v` lists the new share:

```hcl
  step "verify_export" {
    command {
      command = "exportfs -v | grep -F '/srv/backup'"
      unless  = "exportfs -v | grep -Fq '/srv/backup'"
    }
  }
```

Run `conn3x plan`:

```sh
conn3x plan
```

This is the handler's in-place update and its `runs` value:

```text
  # conn3x_command_action.nfs__reexport__after_exports["files1"] will be updated in-place
  ~ resource "conn3x_command_action" "nfs__reexport__after_exports" {
        id       = "127.0.0.1:2222:command-action"
      ~ revision = "2356d295b873f078" -> (known after apply)
      ~ runs     = false -> (known after apply)
      ~ triggers = {
          ~ "conn3x_file.nfs__exports" = "59630705979ad615" -> (known after apply)
        }
        # (1 unchanged attribute hidden)
    }

Plan: 1 to add, 2 to change, 0 to destroy.
```

`runs = false -> (known after apply)` means Conn3x knows a notifying step may change this host, but can confirm whether the handler runs only during apply.

The `unless` guard skips the check when `exportfs -v` already lists the new share. If it doesn't, the command runs and the apply fails if the export is still missing.

Apply the changed configuration. The output shows the file update, then the handler at the flush, then the check below it:

```sh
conn3x apply -auto-approve
```

```text
conn3x_file.nfs__exports["files1"]: Modifying... [id=127.0.0.1:2222:/etc/exports]
conn3x_file.nfs__exports["files1"]: Modifications complete after 0s [id=127.0.0.1:2222:/etc/exports]
conn3x_command_action.nfs__reexport__after_exports["files1"]: Modifying... [id=127.0.0.1:2222:command-action]
conn3x_command_action.nfs__reexport__after_exports["files1"]: Modifications complete after 0s [id=127.0.0.1:2222:command-action]
conn3x_command.nfs__verify_export["files1"]: Creating...
conn3x_command.nfs__verify_export["files1"]: Creation complete after 0s [id=127.0.0.1:2222:command]

Apply complete! Resources: 1 added, 2 changed, 0 destroyed.
```

The flush is the boundary: without it, the handler waits until the circuit's steps finish, too late for `verify_export`.

## Apply again

With the file and export already current, another apply has no changes and does not run the handler:

```sh
conn3x apply -auto-approve
```

```text
conn3x_file.nfs__exports["files1"]: Refreshing state... [id=127.0.0.1:2222:/etc/exports]
conn3x_command_action.nfs__reexport__after_exports["files1"]: Refreshing state... [id=127.0.0.1:2222:command-action]
conn3x_command.nfs__verify_export["files1"]: Refreshing state... [id=127.0.0.1:2222:command]

No changes. Your infrastructure matches the configuration.

Apply complete! Resources: 0 added, 0 changed, 0 destroyed.
```

`exportfs -ra` runs when a step that notifies `reexport` changes the host, not on every apply. For the full set of rules, see [Handlers](/reference/circuits/handlers).
