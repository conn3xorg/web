---
title: Conn3x web UI
description: "Runs the Conn3x web UI from pinned, checksummed releases under a locked-down systemd unit, with its credentials key made on the host."
---

<!-- Generated from the README, variables and outputs of conn3xorg/circuit-conn3x-ui at v0.5.15. -->

[![Conn3x grade](https://conn3x.org/circuits/conn3x-ui/grade.svg)](https://conn3x.org/circuits/conn3x-ui/grade)

A Conn3x circuit that installs [conn3x-ui](https://github.com/conn3xorg/conn3x-ui), the web UI for Conn3x, and keeps it running. It downloads pinned releases of `conn3x-ui` and of the `conn3x` it plans and applies with, checks each one's SHA-256 before using it, and runs the UI as its own `conn3x-ui` user under a locked-down systemd unit. The credentials key is made on the host and never appears in your plan or state.

## Usage

```hcl
module "conn3x_ui" {
  source = "github.com/conn3xorg/circuit-conn3x-ui?ref=v0.5.15"

  hosts                = { ops1 = "203.0.113.20" }
  ssh_private_key_file = "~/.ssh/id_ed25519"
}
```

Then run `conn3x init` and `conn3x apply`. A second `conn3x plan` says `No changes.`

The UI listens on `127.0.0.1:8080`. Reach it through an SSH tunnel to start with:

```sh
ssh -L 8080:127.0.0.1:8080 root@203.0.113.20
```

Open <http://127.0.0.1:8080> and sign in as `admin`. The UI prints that account's password to its log once, on its first start:

```sh
journalctl -u conn3x-ui | grep -i password
```

To serve it to your team, put a TLS proxy in front, such as [circuit-caddy](/circuits/caddy), and keep the UI on loopback. Off localhost, the session cookie needs https, so plain http to another machine won't sign anyone in.

To try it on a throwaway container first, see [examples/local](https://github.com/conn3xorg/circuit-conn3x-ui/tree/v0.5.15/examples/local).

## Before you run it for others

Read the UI's [trust model](https://github.com/conn3xorg/conn3x-ui#trust-model). In short: every run executes a project's circuit on this host, as the `conn3x-ui` user, which can read every project's credentials. Anyone who can push to a project's repository can run commands here. Give this host to the UI alone, and push access only to people you'd trust with it.

## What it does

On each host, in order:

1. Installs `curl`, `tar`, `gzip`, `git` and the ssh client if they're missing. The UI clones each project's repository for every run.
2. Creates the `conn3x-ui` system user, with home `/var/lib/conn3x-ui` and no login shell.
3. Makes `/var/lib/conn3x-ui` (`0700`, the UI's user only) for the database, saved plans and run credentials, and `/etc/conn3x-ui` (`0750`, root and the UI's group).
4. Downloads the `conn3x-ui` and `conn3x` release archives for the host's architecture into `/opt/conn3x-ui`. If a checksum doesn't match, the apply fails and nothing is unpacked.
5. Unpacks each into a directory of its own, such as `/opt/conn3x-ui/conn3x-ui-0.13.14/`.
6. Makes the credentials key, `/etc/conn3x-ui/key` (`0640`, root and the UI's group), from `/dev/urandom`, if there isn't one. It's made once and never replaced by the circuit.
7. Writes `/etc/systemd/system/conn3x-ui.service`, and restarts the UI when the file changes. A project's `conn3x` binary, the default, is the pinned release, through the unit's `PATH`.
8. Starts the UI now and at boot.

Before the circuit runs, the `conn3x_host` data source reads each host's architecture and family over SSH. `x86_64` maps to `amd64` and `aarch64` to `arm64`; other architectures fail the plan.

The unit sets `ProtectSystem=strict`, `ProtectHome=true`, `PrivateTmp=true` and `NoNewPrivileges=true`, and only `/var/lib/conn3x-ui` is writable.

### Back up two things, apart

`/var/lib/conn3x-ui` holds the database. `/etc/conn3x-ui/key` opens the credentials in it. Keep their backups apart: one without the other opens nothing. Lose the key and the saved credentials are gone; set them again in the UI.

To change the key, follow the UI's [key rotation](https://github.com/conn3xorg/conn3x-ui#run-it) steps on the host. The circuit leaves an existing key alone.

### Upgrading

Set a version and its checksums together, from the release's `checksums.txt`:

```hcl
module "conn3x_ui" {
  source = "github.com/conn3xorg/circuit-conn3x-ui?ref=v0.5.15"

  hosts             = { ops1 = "203.0.113.20" }
  conn3x_ui_version = "0.13.14"
  conn3x_ui_checksums = {
    amd64 = "efaa1613a49e5368e3f092f331e56564e33ea5c085dc3a67eacae4ebe4f1a13e"
    arm64 = "412af637734d61eb41308bd228e2785b1bee628d62e37fe0095446d365e99303"
  }
}
```

`conn3x_version` and `conn3x_checksums` work the same way. The new release unpacks beside the old one, the unit file points at it, and the handler restarts the UI. The old directory stays until you remove it.

From 0.13.13, conn3x-ui 0.13.14 has no database migration, and signed-in users stay signed in. It's a security update, though nothing in the UI itself changed: its image ships Conn3x v0.72.0, and the default Conn3x here moves from 0.71.1 to 0.72.0 with it. v0.72.0 moves the OpenTelemetry exporters past three advisories ([GHSA-g3pw-h497-xqr9](https://github.com/advisories/GHSA-g3pw-h497-xqr9), [GHSA-49pp-h3pg-v763](https://github.com/advisories/GHSA-49pp-h3pg-v763) and [GHSA-fjhj-hvgg-j937](https://github.com/advisories/GHSA-fjhj-hvgg-j937)) and gRPC past [GHSA-c8wq-grc8-qgrw](https://github.com/grpc/grpc-go/security/advisories/GHSA-c8wq-grc8-qgrw). You're only exposed to the OpenTelemetry ones if you've set `OTEL_TRACES_EXPORTER=otlp` for the runs, and with trace export on, an `https://` OTLP endpoint now wins over `OTEL_EXPORTER_OTLP_INSECURE=true`. If you run `conn3x convert` with the pinned binary, it now reads Chef Policyfiles and Puppet classes. The [v0.72.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.72.0) have the details.

From 0.13.12, conn3x-ui 0.13.13 has no database migration, and signed-in users stay signed in. It's a security update: its image ships Conn3x v0.71.1, and the default Conn3x here moves from 0.71.0 to 0.71.1 with it. v0.71.1 fixes [GHSA-3crm-hwwj-wjm8](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-3crm-hwwj-wjm8): a remote circuit could use symlinks to read files on the host while `init` installed it. A nested `file:` module source that can't be resolved on disk now fails at `init`. Upgrade if your UI runs circuits from sources you don't control.

From 0.13.11, conn3x-ui 0.13.12 has no database migration, and signed-in users stay signed in. Nothing in the UI itself changed: its image ships Conn3x v0.71.0, and the default Conn3x here moves from 0.70.0 to 0.71.0 with it. A UI run plans and applies exactly as before. If you run `conn3x convert ansible` with the pinned binary, it finds a play's become password however `hosts:` is written, and passes the password file to the roles a play calls. The [v0.71.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.71.0) have the details.

From 0.13.10, conn3x-ui 0.13.11 has no database migration, and signed-in users stay signed in. Nothing in the UI itself changed: its image ships Conn3x v0.70.0, and the default Conn3x here moves from 0.69.0 to 0.70.0 with it. In a UI run, a reload handler written after a restart of the same service is now skipped where that restart runs. If you run `conn3x convert ansible` with the pinned binary, it finds a become password in more places. The [v0.70.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.70.0) have the details.

From 0.13.9, conn3x-ui 0.13.10 has no database migration, and signed-in users stay signed in. Nothing in the UI itself changed: its image ships Conn3x v0.69.0, and the default Conn3x here moves from 0.68.0 to 0.69.0 with it. A UI run plans and applies exactly as before. If you run `conn3x convert ansible` with the pinned binary, a playbook that uses `become` with a password now gets a TODO instead of converting silently, and a sudo play also gets a password file. The [v0.69.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.69.0) have the details.

From 0.13.8, conn3x-ui 0.13.9 has no database migration, and signed-in users stay signed in. Nothing in the UI itself changed: its image ships Conn3x v0.68.0, and the default Conn3x here moves from 0.67.0 to 0.68.0 with it. A UI run plans and applies exactly as before. If you run `conn3x convert ansible` with the pinned binary, big roles with thousands of references in a path or task argument convert in seconds, with output byte-identical to 0.67.0. The [v0.68.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.68.0) have the details.

From 0.13.7, conn3x-ui 0.13.8 has no database migration, and signed-in users stay signed in. Nothing in the UI itself changed: its image ships Conn3x v0.67.0, and the default Conn3x here moves from 0.66.0 to 0.67.0 with it. In a UI run, a hung `apt-get update` in the `pkg` module now stops after 600 s instead of holding the run. If you run `conn3x convert ansible` with the pinned binary, big roles convert much faster: defaults and `set_fact` chains that took minutes, or never finished, now take seconds, and a value that expands past 64 MiB in a role is left for review with a TODO saying why. The [v0.67.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.67.0) have the details.

From 0.13.6, conn3x-ui 0.13.7 has no database migration, and signed-in users stay signed in. Conn3x stays at 0.66.0. A project's **Branch or tag** is now checked with git's own rules, and its **Path** must be a clean path inside the repository that doesn't lead into `.git`, by name or through a symlink. A project already saved with a branch or path that fails these checks shows the error on its page, and its runs stop before git; edit the project to fix it. A path that only reaches `.git` through a symlink in the repository is refused once the run has cloned it (conn3xorg/conn3x-ui#150, conn3xorg/conn3x-ui#151). The [v0.13.7 notes](https://github.com/conn3xorg/conn3x-ui/releases/tag/v0.13.7) have the details.

From 0.13.5, conn3x-ui 0.13.6 has no database migration, and signed-in users stay signed in. Nothing in the UI itself changed: its image ships Conn3x v0.66.0, and the default Conn3x here moves from 0.65.0 to 0.66.0 with it. That release closes the last ways `conn3x convert ansible` could write a secret into a converted `variables.tf` through an `include_vars` name built with Jinja, `~` or `$` ([GHSA-73x2-3j7v-58rm](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-73x2-3j7v-58rm)), so re-run any conversion whose names use them. In a UI run, `locale_gen` now builds only the locale you name and leaves the system `LANG` alone. The [v0.66.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.66.0) have the details.

From 0.13.4, conn3x-ui 0.13.5 has no database migration, and signed-in users stay signed in. Conn3x stays at 0.65.0. Run output with a carriage return in it, as progress bars often print, no longer cuts the live view short: the rest of a run used to show only after a reload (conn3xorg/conn3x-ui#140). And a multi-line secret whose lines end in a bare carriage return is now hidden part by part, the way one with ordinary line endings always was (conn3xorg/conn3x-ui#143). The [v0.13.5 notes](https://github.com/conn3xorg/conn3x-ui/releases/tag/v0.13.5) have the details.

From 0.13.3, conn3x-ui 0.13.4 has no database migration, and signed-in users stay signed in. Nothing in the UI itself changed. What moves is the default Conn3x, from 0.64.0 to 0.65.0. That release is mostly about `conn3x convert ansible`, which no longer writes a value that free text reads into the files it generates ([GHSA-h43v-fwh2-fgwq](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-h43v-fwh2-fgwq)). If you've converted Ansible with an earlier Conn3x, re-run the conversion, compare it with what you committed, and rotate any secret an old version wrote in clear. The [v0.65.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.65.0) have the details.

From 0.13.2, conn3x-ui 0.13.3 has no database migration, and signed-in users stay signed in. An apply's run page now shows one row per step, older runs included, and a step that was running when Conn3x was killed reads "started, not finished", so you know that host may have part of the change. Raw colour codes are gone from run output. And a secret split by an escape code is now masked, because escape codes are stripped before masking. A run stored before the upgrade can still show a secret split that way. The [v0.13.3 notes](https://github.com/conn3xorg/conn3x-ui/releases/tag/v0.13.3) have the details.

From 0.13.1, conn3x-ui 0.13.2 has no database migration, and signed-in users stay signed in. The UI now gives SIGTERM the same graceful shutdown as SIGINT, which matters for Docker, Kubernetes and plain systemd units. This circuit's unit already sends SIGINT, so nothing changes for an install made with it. The [v0.13.2 notes](https://github.com/conn3xorg/conn3x-ui/releases/tag/v0.13.2) have the details.

From 0.13.0, conn3x-ui 0.13.1 has two security fixes, and both reach the upgrade. Over TLS, or with an `https://` `-public-url`, the cookies now carry the `__Host-` prefix and the old ones are ignored, so everyone signs in once more. Browse with the https URL too, because some browsers won't store those cookies over plain `http://localhost`. IDs are never reused now, which on SQLite means a one-off migration on the first start: it copies the users, projects, runs, event rules and API tokens tables. Back up `/var/lib/conn3x-ui` first. A big store pauses briefly, it needs free disk space about the size of those tables, and the file doesn't shrink afterwards. If a row points at one that no longer exists, the upgrade stops and leaves the store at the old version. The error gives the `sqlite3` (3.38 or later) command that fixes the row: back up, run it, and start the UI again. PostgreSQL needs no migration. The [v0.13.1 notes](https://github.com/conn3xorg/conn3x-ui/releases/tag/v0.13.1) have the details.

From 0.12.2, conn3x-ui 0.13.0 changes what Cancel does. The steps already running now finish, nothing new starts, and what finished is saved, so a cancelled run can take as long as its slowest step, up to 11 minutes. If you can't wait, the new Stop now button kills the running steps at once and still saves every step that finished. Conn3x stays at 0.64.0. SQLite needs no migration. On a shared PostgreSQL database, migration 6 adds a `stop_now` column to `run_cancels`, and instances already running 0.12.x keep working while you roll the upgrade out. But a 0.12.x instance won't start against the new schema, so one that restarts mid-rollout stays down until you upgrade it, and you can't roll back to 0.12.x once the first 0.13.0 instance has started. Upgrade every instance before you rely on Stop now, though: an older one ignores it and kills its run 30 seconds after Cancel. Signed-in users stay signed in. From v0.5.1 of this circuit, a `systemctl stop` or restart goes through the UI's graceful shutdown, the way Ctrl-C does: the unit sends the UI SIGINT and gives it 60 seconds, so its runs get Stop now and their state is saved. Before v0.5.1, systemd's SIGTERM skipped it (#107). The [v0.13.0 notes](https://github.com/conn3xorg/conn3x-ui/releases/tag/v0.13.0) have the details.

From 0.12.1, conn3x-ui 0.12.2 has no database migration, and signed-in users stay signed in. The default Conn3x moves from 0.63.0 to 0.64.0, so a run killed mid-write no longer leaves a project's `terraform.tfstate` empty. Each state write now puts a full copy beside the state file first, and two of the changes can show up in a UI run. If a project's state file is intact but a newer copy sits beside it, the run stops and names both files, with a `cp` line to use the copy and an `rm` line to keep the state you have. And `terraform.tfstate.backup` is now mode `0600`, so if a project's state is shared through a group, give the group access again after a run. The first Ctrl-C of a `conn3x apply` now lets running steps finish, but Cancel in the UI still stops a run 30 seconds after it asks. The [v0.64.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.64.0) have the details.

From 0.12.0, conn3x-ui 0.12.1 has no database migration, and signed-in users stay signed in. The default Conn3x moves from 0.62.1 to 0.63.0, which fixes GHSA-xhv3-932v-4j7m and GHSA-crfr-jq8g-g8jh. Three of its changes can make a UI run plan or fail where it didn't before. A `tls_dh_params` file that's the right size but weak now plans a change, and the next apply writes new parameters, so restart whatever reads it. A `become_password_file` with more than one line is refused, so keep only the password in it. And on IOS, a line starting `ERROR:` now fails the apply and reverts the change, where it used to be read past. The [v0.63.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.63.0) have the details.

From 0.11.0, conn3x-ui 0.12.0 has no database migration, and signed-in users stay signed in. The default Conn3x moves from 0.59.0 to 0.62.1, and two of its changes can alter what a run finds on the host. A step that runs as root now gets a fixed system `PATH`, so a tool under `/opt` needs its full path or a `PATH` in the step's `environment`. A step with `user` starts from a clean environment, as Ansible's `become_user` does. The [v0.62.0 notes](https://github.com/conn3xorg/conn3x/releases/tag/v0.62.0) list both in full.

From 0.10.0, conn3x-ui 0.11.0 has one database migration: 26 on SQLite, 5 on PostgreSQL. It runs once when the UI starts, so the handler's restart applies it. It adds an index so the reaper can find unfinished runs without reading every run, and changes no data. Back up `/var/lib/conn3x-ui` before you move to it.

From 0.9.0, conn3x-ui 0.10.0 has one database migration: 25 on SQLite, 4 on PostgreSQL. It runs once when the UI starts, so the handler's restart applies it. It adds a column for each run's host limit, and every run you already have keeps none, so nothing changes meaning. Back up `/var/lib/conn3x-ui` before you move to it.

From 0.8.3, conn3x-ui 0.9.0 has one database migration (24). It runs once when the UI starts, so the handler's restart applies it. It records which instance runs each run. Since 0.9.0, a start also fails any run the last one left queued or running, so a run the restart cut short ends `failed` rather than blocking the project's schedule. Back up `/var/lib/conn3x-ui` before you move to it. The UI can now keep its store in PostgreSQL, but this circuit still sets it up on SQLite.

From 0.8.2, conn3x-ui 0.8.3 has no database migration. The restart is all it needs.

From 0.8.1, conn3x-ui 0.8.2 has no database migration. The restart is all it needs.

From 0.8.0, conn3x-ui 0.8.1 has no database migration. The restart is all it needs.

From 0.7.0, conn3x-ui 0.8.0 has one database migration (23). It runs once when the UI starts, so the handler's restart applies it. It adds a signature scheme to each event rule, with every existing rule keeping the conn3x-ui scheme. Back up `/var/lib/conn3x-ui` before you move to it.

From 0.6.1, conn3x-ui 0.7.0 has one database migration (22). It runs once when the UI starts, so the handler's restart applies it, and fills a counts table from your existing runs, so on a very large store the first start takes a second or two longer. Back up `/var/lib/conn3x-ui` before you move to it.

From 0.6.0, conn3x-ui 0.6.1 has one database migration (21). It runs when the UI starts, so the handler's restart applies it, and adds an index on runs for `/metrics`, so on a large store the first start takes a little longer. Back up `/var/lib/conn3x-ui` before you move to it.

From 0.5.0, conn3x-ui 0.6.0 has four database migrations (17 to 20). They run when the UI starts, so the handler's restart applies them. Back up `/var/lib/conn3x-ui` before you move to it. Nothing you have gets wider: existing API tokens stay read-only, existing event rules stay Alertmanager, and no plan takes variables until a site admin lists them for its project. Migration 17 adds two indexes to the fleet store, so on a large one the first start takes longer.

From 0.4.1, conn3x-ui 0.5.0 adds migration 16 and the project setting `schedule_runs_handlers`, off until a site admin turns it on.

### Single sign-on

Pass the UI's `-oidc-*` flags in `extra_args`, with the client secret in a file on the host rather than in the circuit:

```hcl
  extra_args = [
    "-oidc-issuer", "https://login.example.com/realms/ops",
    "-oidc-client-id", "conn3x-ui",
    "-oidc-client-secret-file", "/etc/conn3x-ui/oidc-secret",
    "-oidc-redirect-url", "https://conn3x.example.com/login/oidc/callback",
  ]
```

Put the secret in `/etc/conn3x-ui/oidc-secret`, readable by the `conn3x-ui` group, with a `file` step whose content comes from a write-only source, or by hand. See the UI's [single sign-on](https://github.com/conn3xorg/conn3x-ui#single-sign-on-with-oidc) section for the provider side.

## Inputs

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `hosts` | any | Required | Hosts to configure, by name. Each value is an address, such as `"203.0.113.20"`, or a host object such as `{ address = "203.0.113.20", host_key = "ssh-ed25519 AAAA..." }`. A host object can also set `user`, `port`, `private_key_file` and `jump_hosts`. |
| `ssh_user` | string | `"root"` | User to log in as. |
| `ssh_port` | number | `22` | SSH port. |
| `ssh_private_key_file` | string | `null` | Path to a private key. When null, Conn3x uses the SSH agent. |
| `ssh_known_hosts_file` | string | `null` | known_hosts file to check host keys against. When null, `~/.ssh/known_hosts`. |
| `ssh_become` | bool | `false` | Run commands as root through sudo. Set it when `ssh_user` isn't root. |
| `conn3x_ui_version` | string | `"0.13.14"` | conn3x-ui release to install, without the leading `v`. |
| `conn3x_ui_checksums` | map(string) | The 0.13.14 checksums | SHA-256 of the conn3x-ui archive for `amd64` and `arm64`. |
| `conn3x_version` | string | `"0.72.0"` | Conn3x release the UI runs, without the leading `v`. A project can name another binary. |
| `conn3x_checksums` | map(string) | The 0.72.0 checksums | SHA-256 of the conn3x archive for `amd64` and `arm64`. |
| `listen` | string | `"127.0.0.1:8080"` | Address the UI listens on. Keep it on loopback behind a TLS proxy. |
| `extra_args` | list(string) | `[]` | More flags for `conn3x-ui serve`, such as the `-oidc-*` ones. Each one is passed as a single argument, as written. |

## Outputs

| Name | Description |
| --- | --- |
| `urls` | Each host's UI address as it listens, by host name. |
| `admin_password_hint` | The command that finds the first admin password in the UI's log. |

## Requirements

Requires Conn3x v0.21.0 or later, systemd on each host, and outbound HTTPS to github.com.

## Tested on

CI applies [examples/local](https://github.com/conn3xorg/circuit-conn3x-ui/tree/v0.5.15/examples/local) to Rocky Linux 10, Fedora 45, Ubuntu 24.04 and Debian 13 on amd64. It checks that the second plan has no changes, that the sign-in page answers from outside the host, that the first admin password is in the log, that the key is `0640`, and that the UI's user runs the pinned `conn3x`. Then it restarts the UI and checks the sign-in page again. On a fresh host it then installs conn3x-ui 0.1.0, applies the circuit's pin over it, and checks that the plan has no changes, the running UI is the pinned release, and the key is the one it started with.

## License

MPL-2.0. See [LICENSE](https://github.com/conn3xorg/circuit-conn3x-ui/blob/v0.5.15/LICENSE). conn3x-ui and Conn3x are MPL-2.0 too.

## Source

- Repository: [conn3xorg/circuit-conn3x-ui](https://github.com/conn3xorg/circuit-conn3x-ui). This page covers [v0.5.15](https://github.com/conn3xorg/circuit-conn3x-ui/tree/v0.5.15); the repository's [tags](https://github.com/conn3xorg/circuit-conn3x-ui/tags) list every release.
- Examples: [examples/local](https://github.com/conn3xorg/circuit-conn3x-ui/tree/v0.5.15/examples/local).
- Modules: the steps in [`main.circuit.hcl`](https://github.com/conn3xorg/circuit-conn3x-ui/blob/v0.5.15/main.circuit.hcl) call [`package`](/modules/package) (2 steps), [`user`](/modules/user) (1 step), [`directory`](/modules/directory) (3 steps), [`download`](/modules/download) (2 steps), [`archive`](/modules/archive) (2 steps), [`command`](/modules/command) (1 step), [`file`](/modules/file) (1 step) and [`service`](/modules/service) (1 step).
- Distributions in CI: at v0.5.15, [CI](https://github.com/conn3xorg/circuit-conn3x-ui/blob/v0.5.15/.github/workflows/ci.yml) applies this circuit on Rocky Linux 10, Fedora 45, Ubuntu 24.04 and Debian 13.
- Versions: 69 tagged versions since 16 November 2026; the latest 3 are v0.5.15 on 30 December 2026, v0.5.14 on 29 December 2026 and v0.5.13 on 29 December 2026. GitHub has release notes for [v0.1.9](https://github.com/conn3xorg/circuit-conn3x-ui/releases/tag/v0.1.9), [v0.1.8](https://github.com/conn3xorg/circuit-conn3x-ui/releases/tag/v0.1.8) and [v0.1.7](https://github.com/conn3xorg/circuit-conn3x-ui/releases/tag/v0.1.7).
- Related circuits: [Caddy](/circuits/caddy), [Proxmox VE](/circuits/proxmox), [Forgejo](/circuits/forgejo), [GitLab CE](/circuits/gitlab), [Cockpit](/circuits/cockpit), [n8n](/circuits/n8n), [Fleet](/circuits/fleet), [Homepage](/circuits/homepage), [Home Assistant](/circuits/homeassistant), [Kestra](/circuits/kestra), [Lempa homelab](/circuits/lempa-homelab), [Mini homelab](/circuits/mini-homelab).
