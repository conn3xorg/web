---
title: Run the web UI
description: "Install conn3x-ui on a server, plan and apply from a browser with an approval in between, check and correct drift on a schedule, give a team roles from your OIDC groups, and query the fleet's facts and step results."
---

[conn3x-ui](https://github.com/conn3xorg/conn3x-ui) is a self-hosted web app for running Conn3x as a team. Each project is a Git repository and a path in it. Someone presses **Plan**, someone else reviews what it would change and presses **Apply**, and the apply runs exactly the plan they saw. Every run, its output and who approved it stay in history.

It's experimental, so expect things to change between releases. This page shows the shape of it; the [README](https://github.com/conn3xorg/conn3x-ui#readme) has every flag and setting.

## Before you start

- **A server of its own.** Every run executes a project's circuits on the UI's server, so anyone who can push to a project's repository can run commands there. On Linux, each run is sandboxed with [Landlock](https://landlock.io): it writes only in its own temporary directory, and of the UI's files it reads only its own credentials, plus `~/.ssh` and the Terraform CLI settings in the UI user's home. Every run can read those, so keep SSH keys in each project's credentials, not there. The database, the credentials key, saved plans and other runs are out of its reach. That needs kernel 5.13 or later with Landlock turned on, and the default, `-sandbox auto`, uses it whenever the kernel can. Without it, on macOS, an older kernel or with `-sandbox=off`, a run can read the database and the key, and through them every project's credentials. Only a site admin can change what shapes a run: a project's Git URL, its Conn3x binary, its environment variables and the variables a plan may take. Read the [trust model](https://github.com/conn3xorg/conn3x-ui#trust-model) before you give anyone access.
- **A remote state backend** for each project, such as S3, Azure Blob, GCS, `pg` or `http`. The UI keeps no state, and a plan of a configuration with local state fails and says so.
- **TLS in front of it** when people reach it from other machines. The session cookie needs https off localhost.

## Install it

The quickest way onto a Linux server is [circuit-conn3x-ui](/circuits/conn3x-ui). It installs pinned, checksum-verified releases of `conn3x-ui` and `conn3x`, runs the UI as its own user under systemd on `127.0.0.1:8080`, and makes the credentials key on the host, so the key never appears in your plan or state:

```hcl
module "conn3x_ui" {
  source = "github.com/conn3xorg/circuit-conn3x-ui?ref=v0.5.15"

  hosts                = { ops1 = "203.0.113.20" }
  ssh_private_key_file = "~/.ssh/id_ed25519"
}
```

Or run the container image, which carries `conn3x`, `git` and an ssh client:

```sh
docker run -d --name conn3x-ui -v ui-data:/data -p 127.0.0.1:8080:8080 \
  ghcr.io/conn3xorg/conn3x-ui:v0.13.14 serve -listen 0.0.0.0:8080 -data /data
```

Or install the package, from the same apt and dnf repositories, Homebrew tap and Scoop bucket as [Conn3x](/install), and run it however you run services: `apt install conn3x-ui`, `dnf install conn3x-ui`, `brew install --cask conn3xorg/tap/conn3x-ui` or `scoop install conn3x/conn3x-ui`. It needs `git` and `conn3x` beside it. The [README](https://github.com/conn3xorg/conn3x-ui#install) has the full commands.

Either way, the first start creates an `admin` account and prints its password to the log once. Sign in with it, then make accounts for everyone else, or turn on single sign-on.

### Upgrading to v0.13.14

From v0.13.1, no release up to v0.13.14 runs a migration, and signed-in users stay signed in. Two changes can still catch you:

- **Branch and path are checked harder.** Since v0.13.7, a project's **Branch or tag** must pass git's own rules, and its **Path** must be a clean path inside the repository that doesn't lead into `.git`, by name or through a symlink. A project saved before with a value that fails shows the error on its page, and its runs stop before git. Edit the project to fix it.
- **The container image ships Conn3x v0.72.0.** v0.13.4 moved it to v0.65.0 and v0.13.6 to v0.66.0, and both close ways `conn3x convert ansible` could write a secret into the files it generates. If you've converted Ansible with an earlier Conn3x, re-run the conversion and compare it with what you committed. v0.13.8 moves it to v0.67.0. The UI itself never runs `convert ansible`, so what reaches a UI run is one fix: a hung `apt-get update` in the `pkg` module now stops after 600 s instead of holding the run. v0.13.9 moves it to v0.68.0, and a UI run plans and applies exactly as before. Only `conn3x convert ansible`, run yourself with the image's binary, changes: big roles with thousands of references in a path or task argument convert in seconds, with the same output as v0.67.0. v0.13.10 moves it to v0.69.0, and a UI run still plans and applies exactly as before. With the image's binary, `conn3x convert ansible` now leaves a play that uses `become` with a password for review, with a TODO, and gives a sudo play a password file. v0.13.11 moves it to v0.70.0, which changes one thing in a UI run: a reload handler written after a restart of the same unit is skipped on any host where that restart runs in the same flush, since the restart already picks up the new config. A reload written before the restart still runs, and the plan shows a skipped one as `runs = false`. With the image's binary, `conn3x convert ansible` also finds a become password in more places, including role vars and `hosts:` patterns and lists. v0.13.12 moves it to v0.71.0, and a UI run plans and applies exactly as before. With the image's binary, `conn3x convert ansible` finds a play's become password however `hosts:` is written, and passes the password file to the roles a play calls. v0.13.13 moves it to v0.71.1, a security update that fixes [GHSA-3crm-hwwj-wjm8](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-3crm-hwwj-wjm8): a remote circuit could use symlinks to read files on the host while `init` installed it. A nested `file:` module source that can't be resolved on disk now fails at `init`, with `unable to follow module source`. If your UI runs circuits from sources you don't control, upgrade. v0.13.14 moves it to v0.72.0, and nothing in the UI itself changes. v0.72.0 moves the OpenTelemetry exporters past three advisories ([GHSA-g3pw-h497-xqr9](https://github.com/advisories/GHSA-g3pw-h497-xqr9), [GHSA-49pp-h3pg-v763](https://github.com/advisories/GHSA-49pp-h3pg-v763) and [GHSA-fjhj-hvgg-j937](https://github.com/advisories/GHSA-fjhj-hvgg-j937)) and gRPC past [GHSA-c8wq-grc8-qgrw](https://github.com/grpc/grpc-go/security/advisories/GHSA-c8wq-grc8-qgrw). You're only exposed to the OpenTelemetry ones if you've set `OTEL_TRACES_EXPORTER=otlp` for the runs. With trace export on, an `https://` OTLP endpoint now wins over `OTEL_EXPORTER_OTLP_INSECURE=true`, and the gRPC exporter refuses invalid header names. With a package, each project runs the Conn3x binary set on it, so upgrade Conn3x the way you installed it.

The [v0.13.14 notes](https://github.com/conn3xorg/conn3x-ui/releases/tag/v0.13.14) and the [release list](https://github.com/conn3xorg/conn3x-ui/releases) have the rest.

#### Coming from v0.13.0 or earlier

conn3x-ui v0.13.1 has two security fixes, and both show up when you upgrade:

- **Everyone signs in once more.** Over TLS, or with an `https://` `-public-url`, the cookies now carry the `__Host-` prefix, and the old ones are ignored. Plain HTTP on localhost is unchanged.
- **Browse with the https URL.** With an `https://` `-public-url`, some browsers won't store the new cookies over plain `http://localhost`, such as through an SSH tunnel.
- **IDs are never reused.** A deleted project's, run's, user's, event rule's or API token's ID no longer goes to the next one made, so an old link can't land on something else.
- **SQLite gets a one-off migration** on the first start, which copies those five tables. Back up the UI's data directory first: `/var/lib/conn3x-ui` with the circuit, the volume mounted at `/data` with the container, or wherever `-data` points for a package. A big store pauses briefly, needs free disk space about the size of those tables, and doesn't shrink afterwards. If a row points at one that no longer exists, the upgrade stops and leaves the store at the old version. The error gives a `sqlite3` command, for sqlite3 3.38 or later, that fixes the row: back up, run it, and start the UI again.
- **PostgreSQL** needs no migration.

The [v0.13.1 notes](https://github.com/conn3xorg/conn3x-ui/releases/tag/v0.13.1) have the details.

## Plan and apply

Add a project with its Git URL, branch and path, then press **Plan**. The form refuses a branch git wouldn't accept, and a path outside the repository or into its `.git` directory. The UI clones the branch, runs `conn3x init` and `conn3x plan`, and shows what would change, host by host and step by step. **Apply** runs that saved plan, not a new one, so what you approved is what happens. If the state changed since, Conn3x refuses the plan and you plan again.

Who may do what is a role per project:

| Role | Can |
| --- | --- |
| viewer | See runs and history |
| planner | Also start plans and drift checks |
| approver | Also apply a plan someone else made |
| admin | Also edit the project, its credentials and its roles |

Site admins are admin on every project. SSH keys, `become` passwords and cloud keys go in each project's **Credentials**, sealed with the UI's key and handed to a run as a file or an environment variable.

### Cancel and Stop now

Since conn3x-ui v0.13.0, **Cancel** on a running plan or apply works like a first Ctrl-C in [`conn3x apply`](/reference/cli/apply#interrupting-an-apply). No new step starts, the steps already running finish, and Conn3x saves what finished. That can take as long as the slowest running step: Conn3x gives them up to 10 minutes, and the UI kills the run if it's still going 11 minutes after Cancel. If you can't wait, press **Stop now**, which appears on the run page after Cancel. It kills the running steps at once, part way through, and still saves every step that finished. Anyone who can cancel a run can stop it now: a planner for a plan or drift check, an approver for an apply.

Stopping the UI with Ctrl-C (`SIGINT`) stops its runs the way Stop now does, and so does an instance losing its lease on a project. With [circuit-conn3x-ui](/circuits/conn3x-ui) v0.5.1 or later, `systemctl stop` and `systemctl restart` do the same: the unit sends the UI `SIGINT` and gives it 60 seconds. Since v0.13.2, `SIGTERM` gets the same shutdown, so `docker stop`, Kubernetes and a systemd unit of your own stop runs cleanly too. Give the UI time to finish: a Conn3x process that ignores its interrupt is killed 30 seconds later, and Docker's default grace is 10 seconds. Use `docker run --stop-timeout 60` (`stop_grace_period: 60s` in Compose), or `terminationGracePeriodSeconds: 60` on Kubernetes.

On a shared PostgreSQL database, v0.13.0 runs migration 6 when its first instance starts. Upgrade every instance before you rely on Stop now: a 0.12.x instance ignores it and kills its run 30 seconds after Cancel. A 0.12.x instance won't start against the new schema either, so one that restarts mid-rollout stays down until you upgrade it, and there's no rolling back to 0.12.x. SQLite needs no migration.

## Drift

Give a project a drift check schedule, an interval such as `6h` or five cron fields in UTC, and the UI runs `conn3x plan -refresh-only` on it. A check that finds a host no longer matching the state ends `drift`, and the project's webhook, email addresses, or both hear about it. **Check drift now** runs one straight away.

What a check does about drift is a site admin's choice:

- **Report it**, the default, changes nothing.
- **Correct it** plans, and applies the plan with nobody approving only when every change in it puts back something that drifted.
- **Converge** applies any plan with no delete or replace in it.

Whichever you pick, a plan that deletes or replaces anything, or makes more changes than the project's limit, waits for an approver. So does one that would run a handler, unless a site admin lets the schedule run them. A splay starts each check up to a number of minutes late, so projects on the same schedule don't all start at once. More in [Drift](/guides/drift) for how drift works in Conn3x itself.

## Single sign-on and groups

With `-oidc-issuer` and a client, people sign in with your OpenID Connect provider, such as Keycloak or Entra ID. Map your provider's groups to the UI's roles, and joining or leaving a team in one place is enough:

```sh
conn3x-ui serve ... \
  -oidc-admin-group conn3x-admins \
  -oidc-role 'platform=web:approver' \
  -oidc-role 'developers=web:planner'
```

Groups are checked at every sign-in. A role an admin set by hand stays as it is, and the last site admin is never demoted. Once a site admin signs in with OIDC, `-no-password-sign-in` turns passwords off.

## The fleet store

As runs finish, the UI keeps each step's result on each host, and the latest facts each project's `conn3x_host`, `conn3x_packages` and `conn3x_services` data sources read. A read-only API answers across them, for the projects you can view. Make an API token on your **Account** page, copy it while it's shown, and send it as a bearer token:

```sh
H="Authorization: Bearer $CONN3X_UI_TOKEN"
curl -H "$H" 'https://conn3x.example.com/api/v1/hosts?fact=os_id:rocky&fact=packages:openssl'
curl -H "$H" 'https://conn3x.example.com/api/v1/hosts/db3/changes?since=2026-11-10'
curl -H "$H" 'https://conn3x.example.com/api/v1/steps?circuit=hardening&outcome=failed'
```

A token works on `/api/` and nothing else, and it sees what your roles let you see. Make it with the **run** scope and it can start plans and drift checks too, never an apply; the README shows [starting runs from CI](https://github.com/conn3xorg/conn3x-ui#starting-runs-from-ci).

Step results are kept for 90 days by default, and the latest facts per host for good. Nothing a plan marks sensitive is stored.

## Audit log

Sign-ins, role changes, credential changes, plans, applies and settings changes all go in an append-only audit log, which a site admin can read on its page or download as JSON lines or CSV. No password or credential value is ever in it.
