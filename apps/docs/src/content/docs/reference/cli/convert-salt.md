---
title: conn3x convert salt
description: Convert a Salt highstate, or the states one SLS runs, into circuits, in the order Salt runs them.
---

`conn3x convert salt` reads a Salt state tree and writes what `top.sls` gives your minions, or the states one SLS runs, as circuits, in the order Salt runs them. A state becomes a step when the converter can show the step leaves the host as Salt would. Every other state stays in the output under a `TODO(convert)` line that says why, for you to finish by hand.

This command is Conn3x only, and new in v0.54.0.

## Usage

```sh
conn3x convert salt [-roster FILE [-pillar DIR] [-grains FILE] [-master-config FILE]] [-out FILE] STATE_DIR
conn3x convert salt -sls NAME [-out FILE] STATE_DIR
```

`STATE_DIR` is the root of one `file_roots` environment, such as `/srv/salt`. Options can come before or after `STATE_DIR`.

Links in `STATE_DIR` and the `-pillar` directory are followed, as Salt follows them, when they lead to a regular file inside the same directory: a linked `nginx.sls`, say, or a linked `nginx` directory with an `init.sls` in it. An SLS that's a link leading out of the directory, or that isn't a regular file (a FIFO, say), or that's larger than 10 MiB, isn't read: named with `-sls`, it stops the run with an error that says which; reached through `include`, it stays for review. Since v0.55.0.

Without `-sls`, the converter reads `STATE_DIR/top.sls` and converts the highstate: one circuit for each distinct list of SLS files a minion gets. With `-roster`, each circuit runs on the minions in your salt-ssh roster that get exactly that list. See [top.sls and the roster](#topsls-and-the-roster). Since v0.55.0; before that, `-sls` was required.

`-sls` converts one SLS instead, into one circuit whose hosts you set. It doesn't take `-roster`: without `top.sls` there's no target to match minions against. `-sls` takes a name as `state.sls` does. `-sls nginx` reads `nginx.sls`, or `nginx/init.sls` when there's no `nginx.sls`, and every file it includes. `include` (plain and relative, `.b` and `..b`), `extend` and `exclude` (by `id` or `sls`, patterns included) apply as Salt applies them: extend, then the `_in` requisites, then exclude.

The circuit goes to standard output, or to the file `-out` names. A summary goes to standard error, so redirecting standard output captures only the circuit.

## Options

| Option | Description |
| --- | --- |
| `-roster=FILE` | A salt-ssh roster, such as `/etc/salt/roster`, to match `top.sls`'s targets against and take each circuit's hosts and login from. Not with `-sls`. Since v0.55.0. |
| `-pillar=DIR` | A `pillar_roots` directory, such as `/srv/pillar`, with its own `top.sls`. Each roster minion's pillar is compiled from it and written as host data beside the circuit. Needs `-roster`. See [Pillar](#pillar). Since v0.55.0. |
| `-grains=FILE` | Each roster minion's grains, as `salt '*' grains.items --out=json` prints them, to match grain targets with. Needs `-roster`. See [Grain and pillar targets](#grain-and-pillar-targets). Since v0.55.0. |
| `-master-config=FILE` | Salt's master config, such as `/etc/salt/master`. Only its `roster_defaults` is read, and every roster entry gets it under its own settings. Needs `-roster`. See [Roster defaults](#roster-defaults). Since v0.55.0. |
| `-sls=NAME` | The SLS to convert, as `state.sls` takes it, such as `nginx` or `nginx.conf`, instead of what `top.sls` gives. |
| `-out=FILE` | Write the circuit to `FILE` instead of standard output. The files its states copy from the state tree go to `files/` beside it, and the templates it renders to `templates/`, each at its path in the tree. A path that starts with the tree's own `files/` doesn't get a second one, so `salt://files/RPM-GPG-KEY-example` lands at `files/RPM-GPG-KEY-example`, unless the tree also has `RPM-GPG-KEY-example` at its root. With `-pillar`, each minion's pillar goes to `pillar/`. |

A state that copies a file from the tree, with a `salt://` source, reads it with `file()` from `files/` beside the circuit. Without `-out` nothing is written there, and a warning on standard error says how many files the circuit reads:

```text
Warning: the circuit reads 2 files its states copy or render from the state tree, or its pillar, from files/, templates/ and pillar/ beside it; convert with -out to write them there.
```

A file already in `files/`, `templates/` or `pillar/` with other content is never replaced. The run stops before writing anything and names the file, so move it aside or convert into another directory.

## What the circuit looks like

With `-sls`, the output declares three variables and one circuit named after the SLS:

- `<sls>_hosts`, a map of host name to address, for you to set. `nginx` gives `nginx_hosts`.
- `ssh_user` and `ssh_private_key_file`, for the `ssh` block.

The `ssh` block sets `become = true`, since Salt runs states as root. Each step is named after its state's ID, with `_pkg` or `_service` added when one ID holds both, and sits under a `# Salt: FILE line N, ID, module.function` comment that points back at the source.

With `top.sls`, each circuit is named after its SLS files, joined with `_`, and its hosts and login come from the roster, as the next section shows.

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

## top.sls and the roster

Salt gives a minion the SLS files of every `top.sls` target that matches it, in top-file order, and renders an SLS it has already rendered only once. The converter works that list out for each minion in the roster and writes one circuit per distinct list, so minions that get the same states share a circuit, and states from two targets that depend on each other stay in one circuit, in order. It reads the `base` environment only.

Targets are matched against the roster's minion IDs as Salt 3008.6's own matchers match them:

| Target | Converts? |
| --- | --- |
| glob, the words of a compound target, and `match: glob` | Yes, exactly as Python's `fnmatch.fnmatchcase` matches the minion ID, edge cases included: in `[]a]` or `[!]a]` the first `]` is part of the set, a backwards range such as `[z-a]` matches nothing, and an unclosed `[` is a plain `[`. |
| `match: list`, `L@` | Yes. As in Salt, `web1, web2` with a space lists `web1` only. |
| `match: pcre`, `E@` | Yes, anchored at the start, as `re.match` is. A pattern Go might read differently from Python, such as `\d`, stays for review. |
| `match: ipcidr`, `S@` | Yes, on the roster's `host` when it's an IP address, with a note: Salt matches every address the minion has. A host given as a DNS name sends the target to review. |
| compound, the default | Yes, when it's made of the above with `and`, `or`, `not` and parentheses, evaluated with Python's precedence: `not`, then `and`, then `or`. A target Salt can't evaluate, such as `web* db*`, stays for review, since Salt matches nothing with it. |
| `match: grain`, `grain_pcre`, `G@`, `P@` | With `-grains`. See [Grain and pillar targets](#grain-and-pillar-targets). |
| `match: pillar`, `pillar_pcre`, `pillar_exact`, `I@`, `J@` | With `-pillar`. See [Grain and pillar targets](#grain-and-pillar-targets). |
| nodegroup, range, `N@`, `R@`, `match: compound_pillar_exact` | No, the target stays for review. The reason names the minions it matches whatever the rest, such as `web1` for `N@group or web1`. Salt can't use `compound_pillar_exact` in a top file at all: it has no `match` function. |

Each circuit's `hosts` are its minions, as minion ID = the roster's `host`, or the ID when the roster gives none, as salt-ssh does. The `ssh` block takes:

- `user`, `port` and `private_key_file` from the roster's `user`, `port` and `priv`, when the circuit's minions agree on them; otherwise `var.ssh_user` and `var.ssh_private_key_file`, and minions that disagree stay for review, to split into circuits of their own.
- `become = true` when the minions have `sudo: True`, or when the roster leaves the user to Salt's default, root. A roster `user: root` needs no `become`, and a minion with neither runs the states as the user it logs in as, in Salt and in the circuit.

These roster settings send the minion to review: `passwd`, `priv_passwd`, `priv: agent-forwarding`, `sudo_user`, `ssh_options`, `minion_opts`, `set_path`, `cmd_umask`, `ssh_pre_hook`, `ssh_pre_flight` and `winrm`. A password or passphrase is never copied into the circuit, its notes or the summary. So do a `host` that isn't text, a `sudo` the converter can't read as true or false, and a `port` that isn't a number from 1 to 65535 without a leading zero: salt-ssh passes `0` to ssh as no port at all, and YAML reads an unquoted `0022` as octal, 18. The reason names the setting, never its value. Settings that only tune salt-ssh, such as `tty` and `timeout`, and settings the converter doesn't know get a note.

A minion no target matches, and a target that matches no minion, each get a note at the top of the file. So does another environment in `top.sls`, as review: which environments Salt reads is in the master config.

Salt renders `top.sls` and the roster with Jinja before it reads them, and the converter doesn't. So a `top.sls` with any Jinja in it, or a `#!` renderer line other than `#!yaml`, goes to review and no circuit is written from it, even when only one target is templated and the rest would read. A roster with Jinja goes to review the same way, and the circuits are written as without `-roster`, with hosts for you to set. Either one exits 3, not 1.

### Roster defaults

salt-ssh gives every roster entry the `roster_defaults` from the master config, with the entry's own settings winning key by key. `-master-config /etc/salt/master` reads that mapping, and nothing else, so the converter logs in the way salt-ssh would. A `passwd` or `priv_passwd` in it sends each minion to review, as one in the roster does, and is never copied.

Salt also reads `master.d/*.conf` and any `include` after the master config, and a `roster_defaults` in one of those replaces the main file's whole. The converter reads only the file you name, and adds a note when there are others.

Without `-master-config`, when the roster leaves `user`, `port` or `priv` unset, a note names the minions and says what the converter assumed: salt-ssh's own defaults, root (through `var.ssh_user`), port 22, and a key you set in `var.ssh_private_key_file`. If your master config sets `roster_defaults`, or `ssh_user`, `ssh_port` or `ssh_priv`, those are what salt-ssh uses instead.

### Grain and pillar targets

Grains live on the minions, so give the converter a copy:

```sh
salt '*' grains.items --out=json > grains.json
conn3x convert salt -roster /etc/salt/roster -grains grains.json -pillar /srv/pillar -out site.tf /srv/salt
```

The file can hold one object per minion, as above, or one for all of them, as `--static` prints it. A minion that didn't return has a message instead of grains, and is treated as having none.

Grain targets are then matched on each minion's grains, and with `-pillar`, pillar targets on its compiled pillar. Both use Salt 3008.6's `subdict_match`, the function behind every one of these matchers:

- The target is split at the delimiter, `:` unless the word names another, as in `G|@os|Debian`, and the longest key that exists is tried first. Salt reads a delimiter before `@` first, so `G@@os@Debian` is `os@Debian` split at `@`. `G@meta:dc:name:east-*` matches `meta: {dc: {name: East-1}}`.
- What's left is matched as a glob, or as a Python regular expression for `P@`, `J@`, `grain_pcre` and `pillar_pcre`, or compared exactly for `pillar_exact`. Both sides are lower-cased first, so `G@os:rocky` matches `Rocky`.
- On a list, any item can match: `G@roles:web` matches `roles: [web, db]`, and `G@users:name:bob` matches `users: [{name: ann}, {name: bob}]`. A numeric key picks an item, counting from the end when it's negative.
- A target ending in `*` matches any value the key has, but an empty list or mapping.
- `*:VALUE` matches a top-level grain with that value, or a top-level list holding it: `G@*:kvm` matches `virtual: kvm`. It doesn't look inside mappings for values.

A compound target that mixes these with globs, lists, pcre and ipcidr is worked out per minion. Where the converter can't be sure for one minion, the target goes to review, and the reason names the minions it matches either way. These make it unsure:

- no `-grains`, or a minion missing from the grains file;
- no `-pillar`, or a minion whose pillar didn't compile;
- a value whose `str()` Python prints in its own way (a decimal, a list or a mapping), unless the pattern can't match one;
- text other than ASCII, which Python lower-cases by its own rules;
- a regular expression Go might read differently from Python.

Grains change. An OS upgrade changes `osmajorrelease`, for one. So each target matched on grains gets a note: convert again when a minion's grains change. Pillar targets need no such note, because the converter compiles the pillar itself, from the same tree Salt reads.

A pillar target can match on a key whose name looks like a secret, such as `I@db:password:s3cr*`. The match is made as usual, but the target is shown as `I@db:password:…` in the circuit, the notes and the summary, whatever the delimiter, and with parentheses glued on, as in `(I@db:password:x)`. A wildcard key, as in `I@*:x`, can match a secret under any name, so that target is shown as written: keep secrets out of its pattern.

The `salt-fixtures` job compiles each roster minion's pillar with Salt's own `Pillar`, with grains from a fixture file, and asks `HighState.top_matches` which SLS files each minion gets. A test checks the converter's circuits against it. Another 333 cases check the port against Salt's `subdict_match` directly.

Without `-roster`, each circuit's hosts are a `<name>_hosts` variable whose description names the targets. A minion two of those targets match needs both lists in one circuit, which only the roster lets the converter work out.

`top.sls`:

```yaml
base:
  '*':
    - common
  'web*':
    - nginx
```

`/etc/salt/roster`:

```yaml
web1:
  host: 10.0.0.11
  user: deploy
  sudo: True
web2:
  host: 10.0.0.12
  user: deploy
  sudo: True
db1:
  host: 10.0.0.21
  user: deploy
  sudo: True
```

```sh
conn3x convert salt -roster /etc/salt/roster -out site.tf /srv/salt
```

`site.tf`, with `common.sls` installing `curl` and `nginx` as in the example above. The roster leaves `port` and `priv` unset, so a note at the top says what the converter assumed; with `-master-config`, it takes them from `roster_defaults` instead:

```hcl
# Converted from the Salt top file top.sls and the roster /etc/salt/roster by conn3x convert salt.
# Search for TODO(convert) to find what still needs a person.
# Salt carries on past a failed state that nothing requires; a circuit runs no later step once one fails.

# TODO(convert): roster (/etc/salt/roster) leaves port and priv unset for db1, web1 and web2; salt-ssh fills them from the master config's roster_defaults, which -master-config reads, or else its ssh_user, ssh_port and ssh_priv options, by default root, 22 and salt-ssh.rsa in the master's pki_dir; the converter assumed root, through var.ssh_user, port 22, and the key in var.ssh_private_key_file.

variable "ssh_private_key_file" {
  type        = string
  description = "Private key Conn3x logs in with."
}

# The SLS file common, which top.sls gives db1.
circuit "common" {
  hosts = {
    db1 = "10.0.0.21"
  }

  ssh {
    user             = "deploy"
    private_key_file = var.ssh_private_key_file
    become           = true
  }

  # Salt: common.sls line 2, curl, pkg.installed
  step "curl" {
    package {
      name = "curl"
    }
  }
}

# The SLS files common and nginx, in that order, which top.sls gives web1 and web2.
circuit "common_nginx" {
  hosts = {
    web1 = "10.0.0.11"
    web2 = "10.0.0.12"
  }

  ssh {
    user             = "deploy"
    private_key_file = var.ssh_private_key_file
    become           = true
  }

  # Salt: common.sls line 2, curl, pkg.installed
  step "curl" {
    package {
      name = "curl"
    }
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

The fixtures check, for every minion in a test roster, that the converter's circuit has the SLS files and states, in order, that Salt 3008.6's own `top_matches` and highstate compiler give that minion.

## Pillar

Since v0.55.0. With `-roster`, `-pillar DIR` points the converter at your `pillar_roots` directory. It works out each minion's pillar the way Salt 3008.6 does with the master config's defaults, writes it as [host data](/reference/circuits/hosts#layered-host-data), and states read it from there.

The merge follows Salt's:

- The pillar `top.sls` is matched against the roster like the state one, with the same targets converting, grain targets with `-grains`. Its `base` environment only. A pillar target in the pillar `top.sls` stays for review: Salt matches it against the pillar the minion had before compiling, which with the master config's defaults is none, so it matches no minion.
- In each pillar SLS, the files it `include`s come first, in order, and its own keys go over them.
- Each SLS a minion gets goes over the ones before it, so where two top-file matches set the same key, the later match wins.
- Mappings merge key by key, all the way down. Anything else, lists included, is replaced: `pillar_source_merging_strategy: smart` and `pillar_merge_lists: False`.
- An SLS already rendered for that minion, included again, brings only its own keys, not its includes' again. Salt does this too, and the fixtures check it.

Each minion's pillar lands in `pillar/hosts/MINION.yaml`, next to a `hierarchy.yaml` that names that one layer.

**Prints in an SLS.** A YAML value that is only one of these becomes a host data reference on the step:

| Jinja | Reads |
| --- | --- |
| `{{ pillar['a']['b'] }}` | `a`, then `b`. A minion without the key fails Salt's render, so the file stays for review. |
| `{{ pillar.get('k') }}`, `{{ pillar.get('k', 'default') }}` | The key `k` itself. `pillar` is a plain dictionary in Jinja, so `pillar.get('a:b')` looks up a key named `a:b`; it doesn't walk. |
| `{{ salt['pillar.get']('a:b') }}`, with or without a text default | `a`, then `b`, split on the colons. Without a default, a minion without the key gets empty text. |

Where some minions in the circuit have the key and some don't, the step reads it through `try()`, with the default for the ones that don't. `app.sls`:

```yaml
app_pkg:
  pkg.installed:
    - name: {{ salt['pillar.get']('app:package', 'nginx') }}
```

The pillar's `top.sls` gives every minion `common.sls`, which sets `app:port` and `app:tags`, and gives `web1` `web1.sls` too, which sets `app:package` to `apache2` and replaces `app:tags`:

```sh
conn3x convert salt -roster /etc/salt/roster -pillar /srv/pillar -out site.tf /srv/salt
```

The step reads the pillar through `provider::conn3x::hostdata`, and a provider function works only when its provider is in `required_providers`. So `site.tf` names `conn3x` there, under the notes at the top, as v0.55.1 and later write it. v0.55.0 left the block out, and `conn3x validate` failed with `Provider "conn3x" does not exist within the required_providers of this module`; put the same block in a `versions.tf` beside the circuit if you converted with it, and delete that file when you convert again with v0.55.1, or `conn3x init` stops at `Duplicate required providers configuration`.

```hcl
terraform {
  required_providers {
    conn3x = {
      source = "terraform.io/builtin/conn3x"
    }
  }
}
```

Further down, in the circuit:

```hcl
  # Salt: app.sls line 2, app_pkg, pkg.installed
  step "app_pkg" {
    package {
      name = try(provider::conn3x::hostdata("${path.module}/pillar", { host = each.key }).values["app"]["package"], "nginx")
    }
  }
```

`pillar/hosts/web1.yaml`:

```yaml
"app":
  "package": "apache2"
  "port": 80
  "tags":
    - "web"
```

The same prints in a `template: jinja` file become the template step's `vars`, named `pillar_0`, `pillar_1` and so on.

**Secrets.** Salt doesn't mark any pillar value as secret, so the converter has to guess from two things: the key's name and the value itself. Anything that matches either is left out of host data. Its path goes in a note on the minion, and its value never appears in the circuit, a note or the summary.

- **By name.** The name is read as words, split at anything that isn't a letter and where camel case starts a new word, so `APIKey` reads as `api` and `key`. A name with `password`, `passwd`, `passphrase`, `secret`, `token`, `credential`, `private`, `keyfile` or `keypair` anywhere in it counts. So does a word that ends in `key`, `pass`, `pwd` or `pw`, as in `ssh_key`, `apikey`, `SSHKey`, `privkey`, `dbpass` or `db_pw`. A word like `monkey`, `turkey` or `compass` doesn't. And so does any of these as a whole word: `auth`, `cert`, `pem`, `dsn`, `jwt`, `bearer`, `cookie`, `session`, `hash`, `otp` or `priv`. A name whose last word is `sock`, `socket`, `path`, `dir` or `file`, such as `SSH_AUTH_SOCK` or `tls_cert_file`, names where something is, so only the first list counts for it: `db_password_file` still does. Its value is still checked.
- **By value.** Text counts whatever its key is called if it holds a PEM private key (a certificate doesn't count), a URL with a password in it such as `postgres://app:pw@db/app`, a crypt hash (`$1$`, `$5$`, `$6$`, `$2b$`, `$y$`, `$argon2id$` and the like), or a token in a form AWS (`AKIA…`), GitHub (`ghp_…`, `github_pat_…`), GitLab (`glpat-…`), Slack (`xoxb-…`) or an `sk-` API issues. If such a value sits in a list, the whole list is left out, because dropping one item would shift the ones after it.

Put the secrets in a SOPS-encrypted layer and read them with the ephemeral [`conn3x_hostdata`](/reference/circuits/hosts#encrypted-layers) into a write-only argument. A state that prints one stays for review.

:::caution
Everything else in your pillar is written in plain text. That includes any secret whose name and value both slipped past the checks above, such as a `seed`, a `pin` or a `license` key. Every `-pillar` run says so in a note, and so does the header of `pillar/hierarchy.yaml`. Read `pillar/hosts/` before you commit it, and move anything sensitive the converter missed into a SOPS layer. The converter creates `pillar/` and `pillar/hosts/` readable by you only (`0700`) and writes the files in them as `0600`.
:::

These leave a minion's pillar unwritten, with a note on the minion and the reason in the summary, and send every file that prints its pillar to review:

- a pillar `top.sls` with Jinja, or a `#!` renderer line other than `#!yaml`, which leaves every minion's pillar unwritten and exits 3;
- a pillar SLS with Jinja, or a `#!` renderer line other than `#!yaml`;
- YAML anchors, or a value Salt's YAML 1.1 could read differently from the converter's, such as `yes` or `0755` unquoted;
- an `include` that is relative (`.b`), has `defaults` or `key`, or uses a pattern;
- a pillar target the roster, and the grains file, can't settle, or another environment in the pillar `top.sls`;
- a pillar SLS with more than one YAML document, which Salt refuses, or a mapping or list tagged `!!set`, `!!omap`, `!!pairs`, `!!python/…` or anything else Salt reads in its own way;
- a pillar SLS that isn't a regular file (a FIFO, say), that's a link leading out of the pillar directory or to something other than a regular file, or that's larger than 10 MiB;
- minion IDs that differ only in case, such as `web1` and `Web1`, which would overwrite each other's file on macOS or Windows, or an ID longer than 250 bytes.

A print also sends its file to review when its value isn't text on some minion, when Salt's YAML wouldn't read the text back the same where it's printed (`a: b` unquoted, say), when it sits inside other text or in an ID, or when the step needs the value itself rather than a reference, as `contents` does. Without `-pillar`, any print of pillar sends the file to review.

The `salt-fixtures` job asks Salt's own `Pillar.compile_pillar` for each minion's pillar in a fixture with overlapping top-file matches, includes, list replacement and nested merges. A test checks the host data against it, and that each step and template reads, for each minion, what Salt renders.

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
| `file.managed` | [`file`](/modules/file) with `content` from `contents` or a `salt://` source in the tree; [`download`](/modules/download) for an `http` or `https` source with a SHA-256 `source_hash`; [`template`](/modules/template) for `template: jinja` | No `mode`: the step sets `0644` where Salt leaves an existing file's mode. Without `follow_symlinks: False`, Salt writes through a link at the path and the step replaces it. | Other template engines, `contents_pillar`, `contents_grains`, source lists, sources outside the tree, `skip_verify`, `replace: False`, `create: False`, `backup`, `mode: keep`, `makedirs` with `user`, `group` or a directory mode other than `0755`, a source with a login or other secret in its URL, `contents` with a private key or other secret in them |
| `file.directory` | [`directory`](/modules/directory); `recurse` with `user` and `group` becomes `recurse = true` | No `mode`: the step sets `0755` where Salt leaves an existing directory's mode. | `clean`, `force`, `recurse` with `mode`, `ignore_files` or `ignore_dirs`, `max_depth`, `children_only` |
| `file.absent` | [`file`](/modules/file), `state = "absent"` | Salt removes a whole directory tree; the step removes a file and stops at anything else. | `/` |
| `file.replace` | [`replace`](/modules/replace): `pattern` to `regexp`, `repl` to `replace` | Salt keeps a `.bak` copy of each file it changes (or the `backup` suffix you set); the step keeps none. | `append_if_not_found`, `prepend_if_not_found`, `ignore_if_missing`, `count` other than `0`, `flags` other than MULTILINE, `encoding`, patterns Python and Go would match differently |
| `file.line` | none | | Always: Salt edits differently from a `line` step in every mode, and the reason says how for the mode used. |
| `user.present` | [`user`](/modules/user): `uid`, `gid` (a name) to `group`, `groups`, `home`, `shell`, `system`, `fullname` to `comment`, `createhome: False` to `create_home = false`, `remove_groups: False` to `append = true`, `expire` to `expires` | `uid` or `gid` without `allow_uid_change` or `allow_gid_change`. `createhome` left on, since Salt also makes a missing home for an existing user. `fullname`, since Salt keeps what follows the first comma. A `password`: set `password_hash_wo` (a crypt hash) or `password_wo` (`hash_password: True`) from a sensitive variable. | A `password` that isn't a hash without `hash_password`, a numeric `gid`, `groups` naming the user's own group, `optional_groups`, `empty_password`, password ageing |
| `user.absent`, `group.absent` | none | | Always: neither step removes an account. |
| `group.present` | [`group`](/modules/group): `gid`, `system` | | `members`, `addusers`, `delusers`, `gid: 0` |
| `cron.present` | [`cron`](/modules/cron): `name` to `command`, the time fields or `special` to `schedule`, `user` | The job moves to `/etc/cron.d`: delete the line Salt left in the user's crontab once, or it runs twice. `comment` is dropped. | `%` in the command, `commented: True`, `random` times, `names`, two states writing one `/etc/cron.d` file, a command that looks like it holds a secret, such as a password in a URL |
| `pkgrepo.managed` | [`repository`](/modules/repository). apt: the `deb [signed-by=...]` line and `key_url`. dnf: the ID, `baseurl`, `gpgcheck`, `gpgkey`. | apt: delete the line Salt wrote once, since apt refuses one source named twice with different keys; `refresh: False` and the key Salt adds to `apt-key`'s shared keyring each get a note. dnf: the step writes the `.repo` file Salt wrote, and `refresh` and `humanname` are dropped. Check that a key saved in the tree is the one at the URL the state names, which notes show without any user name or password in it. | `keyid`, `keyserver`, `ppa`, a key over plain `http`, a deb line without `signed-by=`, `enabled: False`, `disabled`, `mirrorlist`, `metalink`, `architectures`, a user name, password or other secret in the deb line, `baseurl` or any setting but the key URL, since the step's `url` is in plans and state |
| `git.latest` | [`git`](/modules/git): `name` to `repo`, `target` to `dest`, `rev` to `ref`, `depth`, `user`, `identity` to `key_file`, `submodules` | The step checks out the commit detached, where Salt keeps a local branch. `force_reset`, `identity` (add a `known_hosts` step), `submodules` and `fetch_tags: False` each say how they differ. | `branch`, `https_user`, `https_pass`, `bare`, `mirror`, a `remote` other than `origin`, more than one `identity`, no `target`, a user name or password in `name` |
| `cmd.run` | [`command`](/modules/command): `name` to `command`, `env` to `environment`, `cwd` as a `cd` before the command and its guards. A lone `creates` path stays `creates`; any other mix of `creates`, `unless` and `onlyif` becomes one `unless`, since Salt skips the command when any one of them says so and a command step only when all its guards hold. `onchanges` becomes `triggers`. Since v0.55.0. | With a guard: where the command ran and the guards still say to run it, Salt runs it again on the next highstate, and the step fails. | No `creates`, `unless`, `onlyif` or `onchanges`, since Salt runs it on every highstate; `onchanges` with a guard; `runas`, `shell`, a relative `cwd` or `creates` path, a `fun:` guard; an empty `onlyif` or `unless`, list or command, which Salt 3008.6 fails the state on, and `creates: []`, which Salt takes as always there; a command line, guard or `cwd` that looks like it holds a secret, or an `env` variable whose name or value does, since all of them are in plans and state: pass the secret in `stdin_wo` instead; an `onlyif` or `unless` command that isn't whole shell text, such as an unclosed quote or a trailing backslash, since joined with the other guards it would break them all |

`hold: True` on `pkg.installed` adds a [`package_hold`](/modules/package_hold) step after the package. A password is never copied into the circuit, its notes or the summary. A state whose ID looks like it holds a secret stays for review, its ID shown with the secret replaced by `…`, and so does that ID wherever another state's requisite names it.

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

Any other Jinja in an SLS sends the whole file to review, every state in it counted: `{% set %}`, `{{ }}` other than the [pillar prints](#pillar), `{# #}`, `{% for %}`, macros, a test on `pillar`, a grain or value outside the table (`os_family == 'Suse'`, or `osmajorrelease == '10'` as text), whitespace control (`{%-`, `-%}`), a tag with text beside it, an if inside a state, `include`, `extend` or `exclude` inside an if, one ID in two branches, and a `#jinja2:` settings line. So does a `#!` renderer line other than `#!yaml`, YAML anchors or aliases, and YAML the converter can't parse.

A requisite or `use` that names a state an if can leave out, where the naming state is there, stays for review: Salt fails it on those hosts. So does `extend` of a state inside an if.

**In a template**, `file.managed` with `template: jinja` and a `salt://` source in the tree becomes a [`template`](/modules/template) step. The template is rewritten for `templatefile` under `templates/`, with `.j2` or `.jinja` dropped and `.tftpl` added, and keeps Salt's line breaks: `trim_blocks` and `lstrip_blocks` off. It converts when it uses only text, comments, whitespace control, `{{ name }}` of a text value from the state's `context` or `defaults`, `{{ grains['os_family'] }}`, the [pillar prints](#pillar), and `{% if %}` on a grain as in the table above. `context` and `defaults` become the step's `vars`, `context` winning.

A template with other `pillar` or `salt[...]` calls, a filter, `{% for %}`, another grain printed, a name neither `context` nor `defaults` sets, Windows line endings or a `#jinja2:` line stays for review.

### States you didn't write

A converted circuit runs on the machine you apply it from, where your keys and files are. So a formula from GitHub, or states from another team, deserve the review you'd give their code before you apply what the converter wrote.

Start with `templates/`. `templatefile` renders each `.tftpl` on your machine, and it runs any `${...}` or `%{...}` in it as code, `file()` included. The converter writes the template's own text with those escaped, as `$${` and `%%{`. So a live directive in a converted template should come from a `{{ }}` or `{% %}` in the Salt template, and nowhere else.

Before v0.58.0 that didn't always hold. A `$` or `%` split from its `{` by a Jinja comment or tag came out as a live directive, and a state written to do it could read a file on your machine and write it to your hosts ([GHSA-474c-cggq-928f](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-474c-cggq-928f)). If you converted states you didn't write with v0.54.0 to v0.57.1, convert them again with v0.58.0 or later and diff the new `templates/` against the old. A template that changed held a directive.

Then look at `files/`. Until v0.59.0 a `salt://` source of a `file.managed`, a template or a `pkgrepo` key could be a link out of the state tree, or sit under a linked directory, and the converter copied whatever it pointed at, an SSH key included ([GHSA-49x9-pjp3-38rh](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-49x9-pjp3-38rh)). Since v0.59.0 a source is read the way an SLS is: through the state tree, with absolute links not followed, and a source over 10 MiB stays for review. If you converted states you didn't write with v0.54.0 to v0.58.0, convert them again with v0.59.0 or later and diff the output against the old.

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
| 1 | An error, such as no `STATE_DIR`, no `top.sls` without `-sls`, `-sls` with `-roster`, `-pillar` without `-roster` or without a `top.sls` in it, `-master-config` or `-grains` without `-roster`, a grains file that isn't the JSON `grains.items` prints, a `top.sls`, pillar `top.sls`, roster, master config or grains file that isn't a regular file, such as a FIFO, or is larger than 10 MiB (64 MiB for grains), a `top.sls` in the state or pillar tree that's a link leading out of it, an SLS that isn't there, an `-sls` SLS that's a link leading out of the tree, isn't a regular file or is larger than 10 MiB, or a file in `files/` or `templates/` with other content. |
| 3 | The output was written, and some states are marked `TODO(convert)`. |

Exit code 3 lets a CI job fail until nothing is left to finish.

## What isn't converted yet

Each of these goes to review today, or isn't read at all:

- **Nodegroup and range targets in `top.sls`**, `compound_pillar_exact`, grain targets without `-grains` and pillar targets without `-pillar`, a pillar target in the pillar `top.sls`, other environments, and Jinja in `top.sls` or the roster.
- **The master config beyond `roster_defaults`**, including `master.d/*.conf` and included files.
- **`cmd.run` with `runas` or `shell`**, with no guard and no `onchanges`, with an empty guard or one that isn't whole shell text, or with a secret in its command, guards or `env`.
- **Pillar beyond the prints above.** `{% if %}` on pillar, `pillar.a`, filters, Jinja in pillar files, and pillar from external pillars or other environments.
- **`{{ grains }}` printed in an SLS.** Only the `{% if %}` tests above convert in an SLS.
- **`require_any`, `watch_any` and `onfail_all`**, which have no Conn3x form.
- **Environments other than the one `STATE_DIR` holds**, other renderers, custom `_states` and `_modules`, and orchestrate and reactor files.
- **Arguments such as `failhard`, `parallel`, `retry` and `check_cmd`**, which stay for review as having no exact equivalent.
