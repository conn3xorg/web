---
title: Handlers
description: The handler block, a handler that runs a command, notify, a handler's when, flush, when and in what order handlers run, and the revision attribute they watch.
---

A handler restarts or reloads a systemd service on the hosts where a step that notifies it changed something. Since v0.48.0, a handler can run a command instead; see [Running a command](#running-a-command).

```hcl
circuit "web" {
  hosts = {
    web1 = "203.0.113.10"
    web2 = "203.0.113.11"
  }

  ssh {
    user   = "deploy"
    become = true
  }

  step "config" {
    file {
      path    = "/etc/nginx/nginx.conf"
      content = "events {}\nhttp { server { listen 80; } }\n"
    }
    notify = [handler.reload]
  }

  handler "reload" {
    service {
      name   = "nginx"
      action = "reload"
    }
  }
}
```

## Syntax

```text
handler "NAME" {
  when = EXPRESSION                 # optional
  service {
    name   = EXPRESSION
    action = "restart" | "reload"   # optional
    serial = BOOL                   # optional
  }
}
```

Since v0.48.0, a handler can have a `command` block in place of the `service` block:

```text
handler "NAME" {
  when = EXPRESSION                 # optional
  command {
    command     = EXPRESSION
    user        = EXPRESSION        # optional
    environment = { NAME = VALUE }  # optional
  }
}
```

A handler block takes one label, the handler's name, an optional [`when`](#when), and exactly one `service` block, or since v0.48.0 one `command` block. Setting both, or neither, is an error. The `service` block takes:

| Argument | Required | Description |
| --- | --- | --- |
| `name` | Yes | The systemd unit to act on, such as `"nginx"` or `"nginx.service"`. |
| `action` | No | `"restart"` or `"reload"`. Defaults to `"restart"`. |
| `serial` | No | `true` to act on one host at a time. Defaults to `false`. See [One host at a time](#one-host-at-a-time). |

A handler takes no other arguments or blocks, apart from a [`retry` block](/reference/circuits/steps#retry) since v0.48.0.

## Running a command

Since v0.48.0, a handler can run a command, for work that isn't a restart: `exportfs -ra` after `/etc/exports` changes, `newaliases` after `/etc/aliases`, or `update-ca-trust` after a CA lands.

```hcl
circuit "nfs" {
  hosts = {
    files1 = "203.0.113.20"
  }

  ssh {
    user   = "deploy"
    become = true
  }

  step "exports" {
    file {
      path    = "/etc/exports"
      content = "/srv/share 192.0.2.0/24(rw,sync)\n"
    }
    notify = [handler.reexport]
  }

  handler "reexport" {
    command {
      command = "exportfs -ra"
    }
  }
}
```

| Argument | Required | Description |
| --- | --- | --- |
| `command` | Yes | The shell command, run with `/bin/sh`, as a [command step](/modules/command) runs it. |
| `user` | No | Run the command as this user, as on a command step. |
| `environment` | No | Variables exported before the command runs, as on a command step. |

It runs by the same rules as a service handler, below. It has no `creates`, `removes`, `unless`, `stdin_wo` or `triggers`, because the steps that notify it decide when it runs. Editing the command alone runs nothing; the new command runs the next time a notifier changes something. If the command fails, the apply fails with the last lines it printed, and the next apply runs the handler again, even if nothing it watches changed. A failed service handler does the same.

## when

Set `when` and the handler runs only on the hosts where it's true, as a [step's `when`](/reference/circuits/steps#when) picks a step's hosts. A role that restarts the web server only when it manages one, say:

```hcl
handler "restart_webserver" {
  when = var.manage_webserver
  service {
    name = "apache2"
  }
}
```

It's evaluated once for each host, with `each.key` and `each.value` for that host, and has to be known when Conn3x plans. Handlers don't loop, so `item` isn't there.

Where it's false, the steps that notify the handler still run, and nothing restarts. If a host changes from true to false, the handler's instance on that host is removed, which changes nothing there. If it changes back, the handler runs there on the next apply, as it does on a host just added.

`when` on a handler is in Conn3x since v0.22.0.

## notify

A step names the handlers it notifies in `notify`, a list of `handler.NAME` references:

```hcl
circuit "web" {
  hosts = {
    web1 = "203.0.113.10"
  }

  ssh {
    user   = "deploy"
    become = true
  }

  step "site" {
    file {
      path    = "/etc/nginx/conf.d/site.conf"
      content = "server { listen 80; }\n"
    }
    notify = [handler.reload, handler.restart_exporter]
  }

  step "tls" {
    file {
      path    = "/etc/nginx/conf.d/tls.conf"
      content = "ssl_protocols TLSv1.3;\n"
    }
    notify = [handler.reload]
  }

  handler "reload" {
    service {
      name   = "nginx"
      action = "reload"
    }
  }

  handler "restart_exporter" {
    service {
      name = "nginx-exporter"
    }
  }
}
```

- A step can notify several handlers, and several steps can notify the same handler.
- A handler can only be notified by steps in its own circuit. Naming a handler the circuit doesn't have is an error.
- A handler that no step notifies is a warning. It never runs, and Conn3x creates no resource for it.

## flush

Since v0.48.0, a `flush` block between steps runs, right there, each handler that a step above it notified, as Ansible's `meta: flush_handlers` does. The steps below it wait for those handlers. Use it when a later step needs what the handler does: a repository's package lists refreshed before the install, or a service restarted on its new config before the step that checks its port.

```hcl
circuit "nfs" {
  hosts = {
    files1 = "203.0.113.20"
  }

  ssh {
    user   = "deploy"
    become = true
  }

  step "exports" {
    file {
      path    = "/etc/exports"
      content = "/srv/share 127.0.0.1(rw,sync)\n"
    }
    notify = [handler.reexport]
  }

  flush "exported" {}

  step "mount" {
    command {
      command = "mount -t nfs 127.0.0.1:/srv/share /mnt"
      unless  = "mountpoint -q /mnt"
    }
  }

  handler "reexport" {
    command {
      command = "exportfs -ra"
    }
  }
}
```

```text
flush "NAME" {
  when = EXPRESSION   # optional
}
```

A flush takes one label, its name, and an optional `when`. Its name has to be unique among the circuit's flushes.

- It runs each handler notified since the flush before it, or since the top of the circuit, once, in the order the handlers are written. A handler nothing above it notified doesn't run there.
- Each of those runs follows the rules in [When handlers run](#when-handlers-run): only on the hosts where a notifier changed something, only once per host, and in order, so a failed check stops the reload after it.
- A step below the flush that notifies the same handler runs it again, at the next flush or at the end of the circuit. So a handler can run twice in one apply, once for the steps above the flush and once for those below, as in Ansible.
- If a handler fails at a flush, the steps below it don't run on that host, and the next apply runs the handler again.
- Since v0.70.0, a reload written after a restart of the same unit at the same flush doesn't run where that restart does. See [Reload after restart](#reload-after-restart).
- `when` picks the hosts it runs on, as a [step's `when`](/reference/circuits/steps#when) does, with `each.key` and `each.value` for the host. Where it's false, the handlers notified above it wait for the next flush or the end, as Ansible keeps their notifications.

A flush with nothing notified above it does nothing. Adding a flush to a circuit that's already applied runs nothing by itself: a handler's run there starts only when a step above it changes the host. `conn3x convert ansible` writes a flush for `meta: flush_handlers`, and at the end of `pre_tasks`, or of a play's roles and tasks, where Ansible flushes too.

## When handlers run

A handler runs on a host when, during this apply, a step that notifies it changed something on that host:

- It runs only on the hosts that changed. If a notifying step changed `web1` but not `web2`, the handler runs on `web1` only.
- A step whose [`when`](/reference/circuits/steps#when) is false on a host doesn't run there, so it never notifies there. A handler's own [`when`](#when) can keep it from running on a host too.
- A step with [`run_once`](/reference/circuits/steps#run_once) notifies only the host it ran on, as in Ansible. To restart every host after it, use a step that runs everywhere.
- It runs after every step in the circuit has finished on every host, not straight after the step that notified it, unless a [`flush`](#flush) between them runs it there. In a circuit with [`strategy = "per_host"`](/reference/circuits/steps#per-host), it runs on a host once every step has finished on that host, so a slow host doesn't hold up the restarts on the others. That setting is in Conn3x since v0.9.0.
- It runs at most once on each host in an apply, however many of its steps changed.
- Putting back a change someone made by hand counts. If someone edits a file and the apply writes it back, the handler runs, even though the file now matches the previous apply.
- For a step with `for_each`, it runs on a host when any of that host's items changed.
- Since v0.48.0, an item leaving a step's `for_each` runs it only when the step's `on_remove` is `"delete"`, so the removal took something off the host. With `"forget"`, the default, the host is left as it was, and so is the service. The same goes for a host where a step's `when` turns false. Before v0.48.0, any removal ran it.

A step created in an apply counts as a change, even where the host already matched it. So a handler runs when the circuit is first applied, and when a host is added to `hosts`.

Since v0.48.0, adding to a circuit that's already applied runs nothing by itself, as in Ansible. A new handler, a `notify` added to a step that didn't change, or a step moved below a [`flush`](#flush) runs nothing until a step it watches changes the host. Removing a `notify` runs nothing either. A brand-new handler runs only if a step it watches changed in the same apply, so if an apply fails before the new handler's turn, it waits for the next change. Before v0.48.0, a handler that nothing notified before ran when it got its first `notify`, and changing which steps notify a handler ran it on the next apply.

Since v0.48.0, a plan shows a handler that will run as a `conn3x_service_action` instance, or a `conn3x_command_action` one for a command handler, that `will be updated in-place`. The apply runs it only if a notifier changed the host or an item's removal deleted something, so a change that fires nothing, such as a `"forget"` removal, also shows as an update that runs nothing. The `runs` line tells them apart. `runs = false -> true` means the apply runs the handler: one that failed last time, or an `on_remove = "delete"` item that left. `runs = false -> (known after apply)` means a step it watches is about to change, and the apply runs the handler if that change touches the host. An update with no `runs` line only records what the handler watches, and runs nothing. A brand-new handler always shows `runs = (known after apply)`. If you read plans by script, look for `runs`. Before v0.48.0, the plan showed a handler that will run as an instance that `must be replaced`. Changing only a handler's `name` or `action`, or a command handler's `command`, updates the recorded settings and doesn't run it. To run a handler once by hand, apply with `-replace` on its address.

If a step fails on a host, the handler doesn't run on that host in this apply, so a service isn't restarted onto a half-applied change. In lockstep it doesn't run on any host, because it waits for the last step on every host. With `"per_host"`, it still runs on the hosts that finished. Since v0.48.0, a handler keeps what it last ran for until a run succeeds. One that fails, or that a failed handler before it stopped, runs on the next apply, even if nothing it watches changed since.

Since v0.48.0, a circuit's handlers run in the order they're written. Each one waits for the handler written before it, on every host in lockstep, or on the same host with `"per_host"`. A handler that fails stops the ones after it, as in Ansible, so write a check such as `nginx -t` before the reload it guards. Before v0.48.0, handlers in the same circuit had no order among themselves. A handler doesn't run when you remove it, and removing a handler changes nothing on the host. Refresh doesn't read anything for a handler, so a handler never shows drift.

### Reload after restart

Since v0.70.0, a handler with `action = "reload"` or `"try-reload"` doesn't run on a host where a `"restart"` handler of the same unit, written before it, runs in the same flush, or with it at the end of the circuit. A restart handler with no `action` counts, since `"restart"` is the default. The restart already loaded the new configuration. And a reload right behind it can kill the service: `systemctl restart` returns as soon as a `Type=simple` service's process starts, so a `SIGHUP` from its `ExecReload` can arrive before the process installs its handler for it, and the signal ends it.

The unit is matched by name, so `falco` and `falco.service` count as the same, and a name taken from a variable is matched too. The plan shows the reload with `runs = false` where the restart is known to run, and `(known after apply)` until that's known. It still runs:

- when it's written before the restart, since its `SIGHUP` reaches a process that's been running, and the restart replaces it anyway;
- after a `"try-restart"`, which leaves a stopped unit stopped, where a reload would start it;
- when the restart runs at a flush and the reload at a later flush or at the end;
- when either handler's `action` isn't a literal string, such as one set from a variable.

The circuit wires this up through a write-only `restarts` argument on the reload's [`conn3x_service_action`](/modules/service_action) instance. Leave it unset: a `service_action` step that sets it is refused.

## One host at a time

A handler acts on every host that changed at once. For most services that's what you want, and it's quickest. For a cluster it can take the whole thing down: restart two of three etcd members together and the third can't keep quorum on its own.

Set `serial = true` and Conn3x restarts or reloads that unit on one host at a time, starting the next only when `systemctl` has returned for the last:

```hcl
handler "restart" {
  service {
    name   = "k3s"
    serial = true
  }
}
```

For a `Type=notify` unit, `systemctl restart` returns once the service reports it's ready, so each host is back before the next goes down. For other unit types it returns once the process has started, which may be before the service answers.

Serial handlers on the same unit wait for each other across every circuit in the configuration, so the handlers for a cluster's first server and the servers that join it take turns too. Handlers on different units still run at the same time.

## How handlers are built

A handler `NAME` in circuit `CIRCUIT` becomes the resource `conn3x_service_action.CIRCUIT__NAME`, or since v0.48.0, for a command handler, `conn3x_command_action.CIRCUIT__NAME`, with one instance per host. Each instance:

- depends on the circuit's last step, so it runs after every step (with `strategy = "per_host"`, only on the same host);
- since v0.48.0, depends on the handler written before it, in the same way;
- has a `triggers` argument holding the `revision` of each notifying step's instance on the same host. Since v0.48.0, it's keyed by each notifying step's resource address, and for a step with `for_each` or `when` each instance also records its `on_remove`.

Since v0.48.0, a handler's run at a [flush](#flush) `FLUSH` is a resource of its own, `conn3x_service_action.CIRCUIT__NAME__FLUSH` or `conn3x_command_action.CIRCUIT__NAME__FLUSH`. It depends on the step above the flush, its `triggers` hold the notifiers above it, and the step below the flush depends on it. The handler's resource at the end then watches only the notifiers below the last flush, and a handler with none has no resource there.

When a notifying step changes something on a host, its `revision` changes, so the handler's `triggers` on that host change. Since v0.48.0, Conn3x updates that instance in place, and the update runs the action only if the triggers fired: a notifier that was there before has a new revision, an instance was added, or a removed instance had `on_remove = "delete"`. A notifier that's new to the triggers fires only if its step changed in this apply, and one that left fires only if its removal deleted something. State takes the new triggers only after a successful run, so a failed run, or one a failed handler before it kept from happening, fires again on the next plan. Before v0.48.0, Conn3x replaced the instance, and creating it is what ran the action.

## The revision attribute

Every step's resource has a computed `revision` attribute, a random string that Conn3x replaces each time it changes something on the host for that instance. It stays the same when the step plans no change on the host. Settings that change nothing there don't count: changing `on_remove`, the `timeout` of a [reboot](/modules/reboot) or [wait_for](/modules/wait_for) step, or how Conn3x logs in keeps the revision, so handlers don't run. [Where the ssh settings are stored](/reference/circuits/ssh#where-the-ssh-settings-are-stored) lists the login settings. In a plan, it shows as `(known after apply)` on instances that are about to change.

Handlers watch `revision`, and you can use it the same way. A `command` step's `triggers` argument runs the command again whenever its value changes, and a `reboot` step's `triggers` reboots the host:

```hcl
circuit "app" {
  hosts = {
    app1 = "10.0.1.5"
  }

  ssh {
    user   = "deploy"
    become = true
  }

  step "config" {
    file {
      path    = "/etc/app/app.conf"
      content = "workers = 4\n"
    }
  }

  step "migrate" {
    command {
      command  = "/usr/local/bin/app migrate"
      triggers = { config = conn3x_file.app__config[each.key].revision }
    }
  }
}
```
