---
title: conn3x convert salt
description: Convert the Salt states one SLS runs into a circuit, in the order Salt runs them.
---

`conn3x convert salt` reads a Salt state tree and writes the states one SLS runs as a circuit, in the order Salt runs them. A state becomes a step when the converter can show the step leaves the host as Salt would. Every other state stays in the output under a `TODO(convert)` line that says why, for you to finish by hand.

This command is Conn3x only, and new in v0.54.0.

## Usage

```sh
conn3x convert salt -sls NAME [-out FILE] STATE_DIR
```

`STATE_DIR` is the root of one `file_roots` environment, such as `/srv/salt`. `-sls` is required: the converter doesn't read `top.sls` yet. Options can come before or after `STATE_DIR`.

`-sls` takes a name as `state.sls` does. `-sls nginx` reads `nginx.sls`, or `nginx/init.sls` when there's no `nginx.sls`, and every file it includes. `include` (plain and relative, `.b` and `..b`), `extend` and `exclude` (by `id` or `sls`, patterns included) apply as Salt applies them: extend, then the `_in` requisites, then exclude.

The circuit goes to standard output, or to the file `-out` names. A summary goes to standard error, so redirecting standard output captures only the circuit.

## Options

| Option | Description |
| --- | --- |
| `-sls=NAME` | The SLS to convert, as `state.sls` takes it, such as `nginx` or `nginx.conf`. Required. |
| `-out=FILE` | Write the circuit to `FILE` instead of standard output. The files its states copy from the state tree go to `files/` beside it, and the templates it renders to `templates/`, each at its path in the tree. |

A state that copies a file from the tree, with a `salt://` source, reads it with `file()` from `files/` beside the circuit. Without `-out` nothing is written there, and a warning on standard error says how many files the circuit reads:

```text
Warning: the circuit reads 2 files its states copy or render from the state tree, from files/ and templates/ beside it; convert with -out to write them there.
```

A file already in `files/` or `templates/` with other content is never replaced. The run stops before writing anything and names the file, so move it aside or convert into another directory.

## What the circuit looks like

The output declares three variables and one circuit named after the SLS:

- `<sls>_hosts`, a map of host name to address, for you to set. `nginx` gives `nginx_hosts`.
- `ssh_user` and `ssh_private_key_file`, for the `ssh` block.

The `ssh` block sets `become = true`, since Salt runs states as root. Each step is named after its state's ID, with `_pkg` or `_service` added when one ID holds both, and sits under a `# Salt: FILE line N, ID, module.function` comment that points back at the source.

The top of the file says how failure differs. Salt carries on past a failed state that nothing requires. A circuit runs no later step on that host once a step fails, as Salt does with `failhard: True`.

## Example

`nginx/init.sls`, from the converter's test fixtures:

```yaml
nginx:
  pkg.installed: []
  service.running:
    - enable: True
    - require:
      - pkg: nginx
```

```sh
conn3x convert salt -sls nginx -out nginx.tf /srv/salt
```

Standard error:

```text
Converted all 2 states.
```

`nginx.tf`:

```hcl
# Converted from the Salt states nginx by conn3x convert salt.
# Search for TODO(convert) to find what still needs a person.
# Salt carries on past a failed state that nothing requires; a circuit runs no later step once one fails.

variable "nginx_hosts" {
  type        = map(string)
  description = "Hosts to apply the Salt states nginx to, as name = address."
}

variable "ssh_user" {
  type        = string
  description = "User Conn3x logs in as."
}

variable "ssh_private_key_file" {
  type        = string
  description = "Private key Conn3x logs in with."
}

circuit "nginx" {
  hosts = var.nginx_hosts

  ssh {
    user             = var.ssh_user
    private_key_file = var.ssh_private_key_file
    become           = true
  }

  # Salt: nginx/init.sls line 2, nginx, pkg.installed
  step "nginx_pkg" {
    package {
      name = "nginx"
    }
  }

  # Salt: nginx/init.sls line 3, nginx, service.running
  step "nginx_service" {
    service {
      name    = "nginx"
      state   = "started"
      enabled = true
    }
  }
}
```

## States it converts

`names` becomes `for_each` on one step for the `pkg`, `service`, `file`, `user` and `group` states. A state whose `names` Salt runs with other states in between stays for review, since one step can't be split. `names` on `cron.present`, `pkgrepo.managed` or `git.latest` stays for review too.

"Converts with a note" means the step is written, with a `TODO(convert)` comment above it naming something to check or do once. When the same note applies to several states, it's written once at the top of the circuit, listing each state by file and line, and each of those steps gets `# TODO(convert): See note N at the top of the circuit.`, so grepping for `TODO(convert)` still finds every one. "Stays for review" lists the main reasons; an argument not named on either side stays for review as having no exact equivalent.

| Salt state | Step | Converts with a note | Stays for review |
| --- | --- | --- | --- |
| `pkg.installed` | [`package`](/modules/package) | `refresh` is dropped, since Conn3x refreshes the package lists itself when a package isn't found. `pkgs` installs one package at a time, where Salt uses one command. | `version` other than `latest`, `fromrepo`, `hold: False`, `pkgs` entries with a version, `names` with `pkgs`, `reinstall` |
| `pkg.removed` | [`package`](/modules/package), `state = "absent"` | `pkgs` removes one package at a time. | `version` |
| `pkg.latest` | [`package`](/modules/package), `state = "latest"` | `refresh` is dropped. | |
| `pkg.purged` | none | | Always: on Debian and Ubuntu it also deletes the package's configuration files, which `absent` keeps. |
| `service.running`, `service.dead` | [`service`](/modules/service), `state = "started"` or `"stopped"`; `enable` becomes `enabled`. `watch` and `listen` on `service.running` add a handler: see [Requisites and order](#requisites-and-order) | | `sig`, `full_restart`, `force`, `init_delay`, `enable` or `reload` that isn't `True` or `False` |
| `service.enabled`, `service.disabled` | [`service`](/modules/service), `enabled = true` or `false` | | |
| `file.managed` | [`file`](/modules/file) with `content` from `contents` or a `salt://` source in the tree; [`download`](/modules/download) for an `http` or `https` source with a SHA-256 `source_hash`; [`template`](/modules/template) for `template: jinja` | No `mode`: the step sets `0644` where Salt leaves an existing file's mode. Without `follow_symlinks: False`, Salt writes through a link at the path and the step replaces it. | Other template engines, `contents_pillar`, `contents_grains`, source lists, sources outside the tree, `skip_verify`, `replace: False`, `create: False`, `backup`, `mode: keep`, `makedirs` with `user`, `group` or a directory mode other than `0755` |
| `file.directory` | [`directory`](/modules/directory); `recurse` with `user` and `group` becomes `recurse = true` | No `mode`: the step sets `0755` where Salt leaves an existing directory's mode. | `clean`, `force`, `recurse` with `mode`, `ignore_files` or `ignore_dirs`, `max_depth`, `children_only` |
| `file.absent` | [`file`](/modules/file), `state = "absent"` | Salt removes a whole directory tree; the step removes a file and stops at anything else. | `/` |
| `file.replace` | [`replace`](/modules/replace): `pattern` to `regexp`, `repl` to `replace` | Salt keeps a `.bak` copy of each file it changes (or the `backup` suffix you set); the step keeps none. | `append_if_not_found`, `prepend_if_not_found`, `ignore_if_missing`, `count` other than `0`, `flags` other than MULTILINE, `encoding`, patterns Python and Go would match differently |
| `file.line` | none | | Always: Salt edits differently from a `line` step in every mode, and the reason says how for the mode used. |
| `user.present` | [`user`](/modules/user): `uid`, `gid` (a name) to `group`, `groups`, `home`, `shell`, `system`, `fullname` to `comment`, `createhome: False` to `create_home = false`, `remove_groups: False` to `append = true`, `expire` to `expires` | `uid` or `gid` without `allow_uid_change` or `allow_gid_change`. `createhome` left on, since Salt also makes a missing home for an existing user. `fullname`, since Salt keeps what follows the first comma. A `password`: set `password_hash_wo` (a crypt hash) or `password_wo` (`hash_password: True`) from a sensitive variable. | A `password` that isn't a hash without `hash_password`, a numeric `gid`, `groups` naming the user's own group, `optional_groups`, `empty_password`, password ageing |
| `user.absent`, `group.absent` | none | | Always: neither step removes an account. |
| `group.present` | [`group`](/modules/group): `gid`, `system` | | `members`, `addusers`, `delusers`, `gid: 0` |
| `cron.present` | [`cron`](/modules/cron): `name` to `command`, the time fields or `special` to `schedule`, `user` | The job moves to `/etc/cron.d`: delete the line Salt left in the user's crontab once, or it runs twice. `comment` is dropped. | `%` in the command, `commented: True`, `random` times, `names`, two states writing one `/etc/cron.d` file |
| `pkgrepo.managed` | [`repository`](/modules/repository). apt: the `deb [signed-by=...]` line and `key_url`. dnf: the ID, `baseurl`, `gpgcheck`, `gpgkey`. | apt: delete the line Salt wrote once, since apt refuses one source named twice with different keys; `refresh: False` and the key Salt adds to `apt-key`'s shared keyring each get a note. dnf: the step writes the `.repo` file Salt wrote, and `refresh` and `humanname` are dropped. Check that a key saved in the tree is the one at the URL the state names. | `keyid`, `keyserver`, `ppa`, a key over plain `http`, a deb line without `signed-by=`, `enabled: False`, `disabled`, `mirrorlist`, `metalink`, `architectures` |
| `git.latest` | [`git`](/modules/git): `name` to `repo`, `target` to `dest`, `rev` to `ref`, `depth`, `user`, `identity` to `key_file`, `submodules` | The step checks out the commit detached, where Salt keeps a local branch. `force_reset`, `identity` (add a `known_hosts` step), `submodules` and `fetch_tags: False` each say how they differ. | `branch`, `https_user`, `https_pass`, `bare`, `mirror`, a `remote` other than `origin`, more than one `identity`, no `target` |

| `cmd.run` | [`command`](/modules/command): `name` to `command`, `env` to `environment`, `cwd` as a `cd` before the command and its guards. A lone `creates` path stays `creates`; any other mix of `creates`, `unless` and `onlyif` becomes one `unless`, since Salt skips the command when any one of them says so and a command step only when all its guards hold. `onchanges` becomes `triggers`. Since v0.55.0. | With a guard: where the command ran and the guards still say to run it, Salt runs it again on the next highstate, and the step fails. | No `creates`, `unless`, `onlyif` or `onchanges`, since Salt runs it on every highstate; `onchanges` with a guard; `runas`, `shell`, a relative `cwd` or `creates` path, a `fun:` guard |

`hold: True` on `pkg.installed` adds a [`package_hold`](/modules/package_hold) step after the package. A password is never copied into the circuit, its notes or the summary.

Any other state function stays for review: `file.symlink`, `file.recurse` and the rest, custom states from `_states` included.

## Requisites and order

The converter orders states as Salt does, not by where they sit in the file. Included files come before the file that includes them. `order:` takes a number, `first`, `last` or a negative number. Requisites then sort the states as Salt's compiler sorts them, so a `require_in` can pull a state above others. The fixtures check this order against the one Salt 3008.6 reports.

A requisite can name its target by module and ID, by ID or `name:` alone, or with `sls:` for every state in a file.

| Salt | Conn3x |
| --- | --- |
| `require`, `require_in` | Order only. Each step already waits for every step above it. |
| `prereq`, `prereq_in` | A [`prereq`](/reference/circuits/rescues#prereq) block with `before` naming the target steps. Two notes: on the first apply the target is new to Conn3x, so the prereq runs even where Salt would find nothing to change; and if the prereq fails on a host, `conn3x apply` applies nothing more to any host. |
| `onfail`, `onfail_in`, `onfail_any` | A [`rescue`](/reference/circuits/rescues) watching the target steps, and every step they require, since Conn3x skips a step whose requirement failed where Salt fails it. The note says Salt runs the state right after the failure, while a rescue runs once the apply is over. |
| `use`, `use_in` | The arguments are copied at convert time, as Salt copies them: not `name`, `names`, requisites, or an argument the state sets itself. With several targets, the last wins. |
| `watch`, `watch_in` on `service.running` | A [handler](/concepts#handlers) that restarts the service, or reloads it with `reload: True`, and `notify` on each target step. A `flush` right after the service's step runs it where Salt does, unless another handler is waiting there that the flush would run early; then the handler runs at the end, and a note says so. Since v0.55.0. |
| `watch` on anything else | Order only. On a state with no `mod_watch`, such as `file` or `user`, Salt reads `watch` as `require`; on `service.dead`, `pkg` and a guarded `cmd.run`, what Salt's `mod_watch` would do is already done. Since v0.55.0. |
| `listen`, `listen_in` on `service.running` | A handler with no flush, run at the end in the order Salt runs its listeners. Since v0.55.0. |
| `onchanges`, `onchanges_in`, `onchanges_any` on `cmd.run` | The command step's `triggers`, on each target step's `revision`. Since v0.55.0. |

A watch handler has two notes. Salt doesn't restart the service when its own state just changed something, such as starting it, but the handler still runs, so that apply restarts it once more. And on the first apply every step is new to Conn3x, so each handler, and each command with `triggers`, runs once even on a host Salt already set up. A listen handler has only the second.

A `prereq` converts only on the first state Salt runs: Salt tests the target after the states before it, and a Conn3x prereq runs before every step. These also stay for review:

- a prereq or onfail state that another state waits for;
- `onfail` together with `onfail_any`, or with another requisite such as `require`;
- a state with both `prereq` and `onfail`;
- a prereq or onfail state that becomes two steps, such as one with `hold: True`;
- `use` set to something other than a list;
- a target named by a pattern, such as `pkg: app-*`, or one the converter couldn't read;
- `watch` on `service.enabled` or `service.disabled`, which Salt fails whenever a target changed;
- `listen` on anything but `service.running`, and `watch` and `listen` on one state;
- `onchanges` on anything but `cmd.run`;
- a watching or listening state with `names`, a target that isn't a step, and two listeners Salt would run in an order that depends on which target changed.

`require_any`, `watch_any` and `onfail_all` send their state to review too. A state that gets a requisite from another state's `_in` says where it came from.

## Jinja

Salt renders an SLS with Jinja before it reads the YAML. The converter takes only Jinja it can show gives the same states on every host.

**In an SLS**, `{% if %}`, `{% elif %}`, `{% else %}` and `{% endif %}` convert when each tag is alone on its line and wraps whole states. Each state inside gets a `when` on the host's facts, read with a [`conn3x_host`](/reference/host-facts) data source the circuit adds:

| Test | `when` reads |
| --- | --- |
| `grains['os_family']` `==` or `!=` `'RedHat'`, `'Debian'` | `os_family`, as `"redhat"` or `"debian"` |
| `grains['os']` `==` or `!=` `'Debian'`, `'Ubuntu'`, `'Rocky'`, `'AlmaLinux'`, `'Fedora'` | `os_id`, as `"debian"` and so on |
| `grains['osmajorrelease']` `==` or `!=` a whole number | the major version in `os_version` |

`grains.os_family` and `grains.get('os_family')` work too. `elif` and `else` become the negation of the branches before them, and nested ifs are joined with `&&`. From `jinja/written.sls` in the fixtures:

```yaml
{% if grains['os'] == 'Rocky' %}
rocky:
  pkg.installed:
    - name: tar
{% endif %}
```

```hcl
  # Salt: jinja/written.sls line 30, rocky, pkg.installed
  step "rocky" {
    when = data.conn3x_host.facts[each.key].os_id == "rocky"
    package {
      name = "tar"
    }
  }
```

Any other Jinja in an SLS sends the whole file to review, every state in it counted: `{% set %}`, `{{ }}`, `{# #}`, `{% for %}`, macros, a test on `pillar`, a grain or value outside the table (`os_family == 'Suse'`, or `osmajorrelease == '10'` as text), whitespace control (`{%-`, `-%}`), a tag with text beside it, an if inside a state, `include`, `extend` or `exclude` inside an if, one ID in two branches, and a `#jinja2:` settings line. So does a `#!` renderer line other than `#!yaml`, YAML anchors or aliases, and YAML the converter can't parse.

A requisite or `use` that names a state an if can leave out, where the naming state is there, stays for review: Salt fails it on those hosts. So does `extend` of a state inside an if.

**In a template**, `file.managed` with `template: jinja` and a `salt://` source in the tree becomes a [`template`](/modules/template) step. The template is rewritten for `templatefile` under `templates/`, with `.j2` or `.jinja` dropped and `.tftpl` added, and keeps Salt's line breaks: `trim_blocks` and `lstrip_blocks` off. It converts when it uses only text, comments, whitespace control, `{{ name }}` of a text value from the state's `context` or `defaults`, `{{ grains['os_family'] }}`, and `{% if %}` on a grain as in the table above. `context` and `defaults` become the step's `vars`, `context` winning.

A template with `pillar[...]`, `salt[...]` calls, a filter, `{% for %}`, another grain printed, a name neither `context` nor `defaults` sets, Windows line endings or a `#jinja2:` line stays for review.

## The review report

The summary on standard error counts states. Each state left for review is listed with its file, line, ID and function, and why. Notes on converted steps follow under a heading of their own; they don't change the exit code.

`app/init.sls`:

```yaml
migrate:
  cmd.run:
    - name: /opt/app/migrate
    - creates: /opt/app/.migrated

web:
  service.running:
    - onchanges:
      - cmd: migrate
```

```text
Converted 1 state. 1 thing needs you; each is marked TODO(convert):
  app/init.sls line 7, web (service.running): uses onchanges, and only a command step, from cmd.run, runs when another step changed
1 note on a converted step to act on once, also marked TODO(convert):
  app/init.sls line 2, migrate (cmd.run): Where the command ran and creates, unless and onlyif still say to run it, Salt runs it again on the next highstate; Conn3x fails the step.
```

Before v0.55.0, both states stayed for review.

A whole file left for review is listed once, as `SLS NAME`, with the reason. In the circuit, each state left for review is a `TODO(convert)` comment in the place its step would go, and each file left for review is one at the top of the circuit. Search for `TODO(convert)` to find both kinds.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Every state converted. Notes on converted steps don't change it. |
| 1 | An error, such as no `-sls`, no `STATE_DIR`, an SLS that isn't there, or a file in `files/` or `templates/` with other content. |
| 3 | The output was written, and some states are marked `TODO(convert)`. |

Exit code 3 lets a CI job fail until nothing is left to finish.

## What isn't converted yet

Each of these goes to review today, or isn't read at all:

- **`top.sls` and the salt-ssh roster.** The converter reads one SLS at a time and declares `<sls>_hosts` for you to fill. Targeting in `top.sls`, grain and pillar targeting included, isn't read.
- **`cmd.run` with `runas` or `shell`**, or with no guard and no `onchanges`.
- **Pillar.** `{{ pillar }}` in an SLS or a template, and `{% if %}` on pillar, send the file or the template to review.
- **`{{ grains }}` printed in an SLS.** Only the `{% if %}` tests above convert in an SLS.
- **`require_any`, `watch_any` and `onfail_all`**, which have no Conn3x form.
- **Environments other than the one `STATE_DIR` holds**, other renderers, custom `_states` and `_modules`, and orchestrate and reactor files.
- **Arguments such as `failhard`, `parallel`, `retry` and `check_cmd`**, which stay for review as having no exact equivalent.
