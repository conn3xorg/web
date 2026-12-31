---
title: conn3x convert puppet
description: Convert a Puppet control repo into circuits, one per list of classes its nodes get, or one class into a circuit, in the order Puppet applies it, or a control repo's Hiera data into host data that provider::conn3x::hostdata reads layer by layer, as Hiera does.
---

`conn3x convert puppet` reads a Puppet control repo without running Puppet. It does three jobs:

- **A whole control repo**, with no `-class` or `-hiera`, gives each node the classes Puppet would, from the main manifest's node definitions and from Hiera, and writes one circuit for each distinct list of classes. An [OpenBolt inventory](#the-inventory) gives each circuit its hosts and how to log in to them. New in v0.73.0.
- **`-class`** builds the catalog of one class the way Puppet would, sorts it into the order Puppet applies it, and writes the resources it can prove as steps of a circuit. Since v0.72.0 that's `package`, `service` and `file`. New in v0.73.0, it's also `exec`, `cron`, `host`, `user`, `group`, `yumrepo`, `apt::source` and `vcsrepo`, files rendered from EPP and ERB templates, and the refresh events between them. Every other resource stays in the circuit under a `TODO(convert)` line that says why, for you to finish by hand. New in v0.72.0.
- **`-hiera`** copies the control repo's Hiera 5 data into a [host data](/reference/circuits/hosts#layered-host-data) directory. What comes across is the layers, not one flattened answer per node, so the lookup still happens at plan time and each value comes from the level Puppet would take it from. A key the converter can't carry over exactly stays out of the output, with a `TODO(convert)` line that says why.

No Puppet code runs, and you don't need Puppet, OpenVox or Ruby on the machine.

This command is Conn3x only, and new in v0.56.0, with `-hiera`. `-class` is new in v0.72.0, and converting a whole control repo in v0.73.0. For a walkthrough from Hiera data to a clean second plan, see [Migrate from Puppet](/guides/migrate-from-puppet).

## Usage

```sh
conn3x convert puppet [-inventory FILE] [-facts FILE] [-out FILE] CONTROL_REPO
conn3x convert puppet -class NAME [-facts FILE] [-out FILE] CONTROL_REPO
conn3x convert puppet -hiera -out DIR CONTROL_REPO
```

`CONTROL_REPO` is an environment directory, the one with `environment.conf`, `manifests/`, `hiera.yaml` and `data/` in it. Options can come before or after it. `-class` and `-hiera` together is an error. With neither, the whole control repo converts. Before v0.73.0, one of them was required.

Without `-hiera`, the circuits go to standard output, or to the file `-out` names. With `-out`, the files a `file` resource copies from a module go to a `files/` directory beside the circuit, and the templates it renders to `templates/`. With `-hiera`, the host data goes to the directory `-out` names, and nothing goes to standard output. The summary goes to standard error either way.

## Options

| Option | Description |
| --- | --- |
| `-class=NAME` | The class to convert into a circuit, such as `profile::web`. New in v0.72.0. |
| `-facts=FILE` | Each host's facts, as a JSON object of what `puppet facts show --render-as json` prints on each, by certname, to settle facts and Hiera at convert time. See [Facts](#facts). For a whole control repo, it needs `-inventory`. Can't go with `-hiera`. New in v0.73.0. |
| `-hiera` | Convert the control repo's Hiera data only, into a host data directory. Needs `-out`. |
| `-inventory=FILE` | An OpenBolt `inventory.yaml` whose targets, by certname, are matched against the node definitions, to give each circuit its hosts and how to log in to them. See [The inventory](#the-inventory). For a whole control repo only: it can't go with `-class` or `-hiera`. New in v0.73.0. |
| `-out=FILE` or `-out=DIR` | Without `-hiera`, the file to write the circuits to instead of standard output. The files a `file` resource copies from a module's `files/` go to `files/MODULE/` beside it, and the templates it renders to `templates/MODULE/`. With `-hiera`, the directory to write the host data to, which has to be new or empty, so nothing already in it gets replaced. |

## Converting a control repo

New in v0.73.0. Without `-class` or `-hiera`, the converter reads the main manifest, works out which classes each node gets, and writes one circuit for each distinct list of classes. Nodes that get the same list share a circuit. Each class in a list is converted as [`-class`](#converting-a-class) converts it, one after the other, in the list's order.

```sh
conn3x convert puppet -inventory inventory.yaml -facts facts.json -out site.tf control-repo
```

The main manifest is `environment.conf`'s `manifest`, or `manifests/` when it sets none: one file, or every `.pp` file in the directory and below it. They're read in the order of their paths, as Puppet reads them, so `a.pp` comes before `a/z.pp`, and dotfiles and dot directories are skipped, as OpenVox skips them.

### Which classes a node gets

A node gets the classes that `include`, `contain` and `require` declare at top scope, in that order. Then it gets the classes of the node definition Puppet matches its certname to: its `include`, `contain` and `require`, and `class { 'x': }` with no parameters. With no node definitions at all, every node gets the top-scope classes.

A certname matches a node definition as Puppet matches it: a name, in any case, first, then a regex, then `default`, with strict hostname checking, which is Puppet's default.

Each circuit is named after its classes, so `profile::web` then `profile::base` gives `profile_web_profile_base`, and a comment above it names the hosts or node definitions that get it:

```hcl
# The classes profile::web and profile::base, in that order, which the main manifest gives web1.example.com and web2.example.com.
circuit "profile_web_profile_base" {
```

### Classes from Hiera

Many control repos list no classes in `site.pp`. The node definition looks them up, and Hiera does the rest. These forms work, at top scope or in a node definition:

```puppet
lookup('classes', Array[String], 'unique', []).include
include lookup('classes')
lookup('classes').each |$c| { include $c }
hiera_include('classes')
```

Each gives the node the classes Hiera's levels give its certname, and with `-facts` its facts, at the place the statement stands. So `include a`, then the lookup, then `include b` keeps that order, and a class Hiera repeats is declared once. The merge is the one the lookup names, else the key's `lookup_options`, else `first`. `hiera_include` always merges `unique`, as OpenVox does, and ignores `lookup_options`.

- `first` takes the highest level's value.
- `unique` takes every level's value, from the highest down, with lists flattened and repeats dropped.
- `deep` folds from the lowest level up: a list onto a list adds what it lacks, and anything else takes the higher level's value. OpenVox gives `common, shared, debian, node` where `unique` gives `node, shared, debian, common`.
- `hash` takes a value only one level sets.

A nested list flattens, so `[[m::a, m::b], m::c]` is three classes. A dotted key, such as `cfg.classes`, reads into the first level's `cfg`. A list that only `common.yaml` sets needs neither an inventory nor facts.

The circuit file carries a note that the lists were worked out at convert time. Convert again when the Hiera data, a host's facts, or the hosts change.

These stay for review, and the node gets no circuit:

- a node whose classes a level sets by certname, without `-inventory`;
- a node whose classes a level sets by a fact, without `-facts`;
- a classes key that looks like a secret, holds one, or interpolates what the converter can't fill;
- a key a level left for review may set;
- an options hash as `lookup`'s second argument, `.include()` with parentheses, `hiera_include` with a default, a lookup inside an `if`, or the list read through a variable first.

These catalogs Puppet refuses, and the converter refuses them too, with the reason: no value and no default; a `hash` merge of values from two levels; one class name where the lookup's type is an `Array` and the merge isn't `unique`; `each` over one name, which walks its characters; a default that isn't the `Array` its type asks for; and `undef` as the data type or the merge in a lookup with fewer than 4 arguments.

### The inventory

Puppet has no inventory: agents check in by certname. `-inventory` reads an OpenBolt `inventory.yaml`, version 2, the nearest thing a Puppet shop keeps. A target's name is its certname, since OpenBolt compiles a target's catalog with its name as the certname.

```yaml
version: 2
config:
  ssh:
    user: deploy
    private-key: ~/.ssh/deploy_ed25519
groups:
  - name: web
    targets:
      - name: web1.example.com
        uri: 10.0.0.11
      - name: web2.example.com
        uri: 10.0.0.12
  - name: db
    targets:
      - name: db1.example.com
        uri: 10.0.0.21
```

The converter reads OpenBolt's own key names, as OpenBolt's source defines them:

| Key | Where | What it gives the circuit |
| --- | --- | --- |
| `version` | Top level | `2`, or left out. Any other value is an error. |
| `targets`, `groups`, `config` | Top level, which is the `all` group, and each group | The targets, the groups inside, and their settings. |
| `name`, `uri`, `alias` | A target | The certname, the address, and other names the inventory refers to it by. A target can also be only its name, as a string. |
| `transport` | `config` | Must be `ssh`, the default. |
| `ssh.host` | `config` | The address, when there's no `uri`. |
| `ssh.user` | `config` | The `ssh` block's `user`. |
| `ssh.port` | `config` | The `ssh` block's `port`. |
| `ssh.private-key` | `config` | The `ssh` block's `private_key_file`, when it's a path. |

Each setting comes from the `uri` first, then the target's own `config`, then its groups', with a child group over its parent and an earlier group over a later one, as OpenBolt merges them. Every circuit sets `become = true`, since the Puppet agent runs as root.

A circuit runs on the targets that get exactly its classes. Its hosts all log in the same way, so targets with different users, ports or keys in one circuit stay for review, with a reason that says to split them. When the inventory sets no `user` or no `private-key`, the circuit reads `var.ssh_user` or `var.ssh_private_key_file`, with a note: OpenBolt would take them from your SSH config.

Without `-inventory`, each node definition gets a circuit, with a variable named after its classes for its hosts, such as `profile_base_hosts`, and `ssh_user` and `ssh_private_key_file` for the `ssh` block.

These targets stay for review, and are in no circuit:

- a certname with capitals, which Puppet refuses;
- one that matches no node definition when there's no `default`;
- one two regexes match, since Puppet doesn't promise which it takes;
- one a regex may match that Ruby and the converter could read differently, such as one with `(?i)`, `\h`, a possessive quantifier or a class within a class;
- a name with characters other than lower-case letters, digits, `_`, `-` and `.`;
- a target with a password, key data, a `run-as` other than root, a setting with no value, a port that isn't a number from 1 to 65535, an OpenBolt plugin, a transport other than `ssh`, such as `remote`, or settings in more than one group.

Settings that only tune OpenBolt's own connection, such as `host-key-check` or `connect-timeout`, get a note and aren't carried over. `proxyjump`, `native-ssh`, `ssh-command` and `copy-command` change how OpenBolt reaches the host, so a target that sets one stays for review.

A node definition with node-scope variables, resource defaults, resources, `class { }` with parameters or other code stays for review. So does top-scope code that may declare classes, such as an `include` inside an `if`; every circuit then carries a `TODO(convert)` note.

Two node definitions Puppet reads as one name, such as `'web1'` and `'WEB1'`, or `/^db\d/` and `/db\d+$/`, refuse every catalog, as does a node name with characters other than letters, digits, `_`, `-` and `.`. Then nothing converts.

#### Passwords and keys in the inventory

A password, `sudo-password` or `private-key` with `key-data` is never copied into a circuit, and never shown. A target that has one stays for review and isn't in any circuit:

```text
  inventory.yaml line 12, target db1.example.com: has a password in its uri, which the converter never copies into a circuit; log in with a key; it isn't in any circuit
```

A `uri` is read as OpenBolt reads it, so `admin:s3cret@10.0.0.21` holds a password even with no scheme. Anything in a target's name, or a host in `-facts`, shaped like `user:secret@` shows as `user:(hidden)@` wherever the converter prints it. Matching still uses the real name.

## Converting a class

New in v0.72.0. `-class` reads the class from where Puppet's autoloader finds it: on the `modulepath` that `environment.conf` sets, or `modules/` when it sets none. `ntp` is in `ntp/manifests/init.pp`, and `ntp::config` in `ntp/manifests/config.pp`. A class that isn't in any module on the modulepath is an error, and the message names the files Puppet would look in.

The circuit declares a `<class>_hosts` variable for you to set, `profile_web_hosts` for `profile::web`, and the `ssh_user` and `ssh_private_key_file` variables for its `ssh` block, which sets `become = true`. Each step sits under a `# Puppet: FILE line N, Type[title]` comment that points back at the resource.

### An example class

A control repo whose `environment.conf` sets `modulepath = site:modules:$basemodulepath`. `site/profile/manifests/web.pp`:

```puppet
class profile::web (
  String $version = 'latest',
  Boolean $manage_firewall = false,
) {
  include ntp

  package { 'nginx':
    ensure => $version,
  }

  service { 'nginx':
    ensure  => running,
    enable  => true,
    require => Package['nginx'],
  }

  if $manage_firewall {
    package { 'nftables': }
  }

  case $facts['os']['family'] {
    'RedHat': { package { 'policycoreutils-python-utils': } }
    default:  { }
  }

  file { '/etc/nginx/conf.d/site.conf':
    content => "server { listen 80; }\n",
    notify  => Service['nginx'],
  }
}
```

`modules/ntp/manifests/init.pp`:

```puppet
class ntp {
  package { 'chrony': }
  service { 'chronyd':
    ensure  => running,
    enable  => true,
    require => Package['chrony'],
  }
}
```

```sh
conn3x convert puppet -class profile::web -out web.circuit.hcl control-repo
```

With v0.73.0:

```text
Converted all 6 resources.
5 notes on converted steps to act on once, also marked TODO(convert):
  site/profile/manifests/web.pp line 7, Package[nginx]: takes $profile::web::version from the class's default; Puppet looks it up in Hiera first, and the control repo has no hiera.yaml for the converter to read
  site/profile/manifests/web.pp line 26, File[/etc/nginx/conf.d/site.conf]: Set mode if this file isn't meant to be 0644. The resource sets none, so Puppet leaves the mode of one that's already there, and OpenVox created a new one 0644 under the umask 022 it ran with; this step sets 0644.
  site/profile/manifests/web.pp line 26, File[/etc/nginx/conf.d/site.conf]: Puppet fails when the parent directory is missing, as OpenVox did; this step creates it, and any missing above it, with mode 0755.
  site/profile/manifests/web.pp line 11, Service[nginx]: On the first apply the steps that notify this handler are new to Conn3x, so it runs once even where Puppet would find nothing changed.
  site/profile/manifests/web.pp line 11, Service[nginx]: Puppet doesn't restart the service when the same run started it, as OpenVox did; the handler still runs then, so that apply restarts it once more.
```

It exits 0: notes don't change the exit code. `web.circuit.hcl`, without the variables at the top:

```hcl
circuit "profile_web" {
  hosts = var.profile_web_hosts

  ssh {
    user             = var.ssh_user
    private_key_file = var.ssh_private_key_file
    become           = true
  }

  # Puppet carries on past a failed resource with every resource that doesn't depend on it; this circuit stops a host at its first failed step.

  # Puppet: modules/ntp/manifests/init.pp line 2, Package[chrony]
  step "package_chrony" {
    package {
      name = "chrony"
    }
  }

  # Puppet: modules/ntp/manifests/init.pp line 3, Service[chronyd]
  step "service_chronyd" {
    service {
      name    = "chronyd"
      state   = "started"
      enabled = true
    }
  }

  # Puppet: site/profile/manifests/web.pp line 7, Package[nginx]
  # TODO(convert): takes $profile::web::version from the class's default; Puppet looks it up in Hiera first, and the control repo has no hiera.yaml for the converter to read
  step "package_nginx" {
    package {
      name  = "nginx"
      state = "latest"
    }
  }

  # Puppet: site/profile/manifests/web.pp line 22, Package[policycoreutils-python-utils]
  step "package_policycoreutils_python_utils" {
    when = lower({ redhat = "RedHat", debian = "Debian", suse = "Suse", alpine = "Alpine", arch = "Archlinux" }[data.conn3x_host.facts[each.key].os_family]) == "redhat"
    package {
      name = "policycoreutils-python-utils"
    }
  }

  # Puppet: site/profile/manifests/web.pp line 26, File[/etc/nginx/conf.d/site.conf]
  # TODO(convert): Set mode if this file isn't meant to be 0644. The resource sets none, so Puppet leaves the mode of one that's already there, and OpenVox created a new one 0644 under the umask 022 it ran with; this step sets 0644.
  # TODO(convert): Puppet fails when the parent directory is missing, as OpenVox did; this step creates it, and any missing above it, with mode 0755.
  step "file_etc_nginx_conf_d_site_conf" {
    file {
      path    = "/etc/nginx/conf.d/site.conf"
      content = "server { listen 80; }\n"
    }
    notify = [handler.service_nginx]
  }

  # Puppet: site/profile/manifests/web.pp line 11, Service[nginx]
  # TODO(convert): On the first apply the steps that notify this handler are new to Conn3x, so it runs once even where Puppet would find nothing changed.
  # TODO(convert): Puppet doesn't restart the service when the same run started it, as OpenVox did; the handler still runs then, so that apply restarts it once more.
  step "service_nginx" {
    service {
      name    = "nginx"
      state   = "started"
      enabled = true
    }
  }

  handler "service_nginx" {
    service {
      name   = "nginx"
      action = "restart"
    }
  }
}

# Each host's facts, for the steps in branches on facts.
# A when reads them in Puppet's spelling, and fails the plan on a host it doesn't name.
data "conn3x_host" "facts" {
  for_each = var.profile_web_hosts

  ssh {
    host             = each.value
    user             = var.ssh_user
    private_key_file = var.ssh_private_key_file
  }
}
```

`ntp` comes first because `include ntp` is the first thing the class declares. `nftables` isn't there at all: `$manage_firewall` is `false`, so the `if` was settled when the converter ran, as Puppet settles it when it compiles. The `case` on `os.family` became a `when` on each host's facts, read by a `conn3x_host` data source. The file converts, with two notes on where the step and Puppet differ: the resource sets no `mode`, and `/etc/nginx/conf.d` may not exist yet. `Service[nginx]` waits for the file that notifies it, so it lands last, and Puppet's refresh became a handler the file's step notifies.

v0.72.0 left the `case` and the refresh for review. There the summary read `2 things need you`, and the command exited 3.

### What converts

| Puppet resource | Step | Stays for review |
| --- | --- | --- |
| `package` | [`package`](/modules/package), with `name`, and `ensure` of `present` or `installed`, `latest`, `absent`, or a version string such as `'1.2.3'`, which becomes `version` | `ensure` of `purged`, `held`, `disabled`, `true` or `false`; any other attribute or metaparameter, such as `provider` or `install_options` |
| `service` | [`service`](/modules/service), on systemd hosts, with `name`, `ensure` of `running` or `true` (`state = "started"`), `stopped` or `false` (`state = "stopped"`), and `enable` of `true`, `false` or `mask` (`masked = true`). A refreshed service also gets a handler, as [Refresh events](#refresh-events) says | `enable => manual`; `enable => mask` with `ensure => running`, since a masked unit can't run; neither `ensure` nor `enable` when nothing refreshes it; a `restart` command other than `systemctl reload` of the service; any other attribute, such as `hasrestart` |
| `file` | `ensure => file` or `present`, with `content` or a `source`, becomes [`file`](/modules/file); `ensure => directory` becomes [`directory`](/modules/directory), its mode with search bits added wherever it has read bits, as Puppet sets it, so `'0640'` becomes `0750`; `ensure => link` with a `target` becomes [`link`](/modules/link); `ensure => absent` becomes `file` with `state = "absent"`. A `source` of `puppet:///modules/MODULE/PATH` is read from `files/PATH` in the first module of that name on the modulepath, copied to `files/MODULE/PATH` beside the circuit with `-out`, and read back with `file()`. `content` from `epp()` or `template()` becomes a [`template`](/modules/template) step, as [Templates](#templates) says. `owner`, `group` and a quoted numeric `mode` carry over, and `validate_cmd` becomes `validate`, each `%` as `%s` | Any other source, several sources, or a module that isn't on the modulepath; a source path with `..` or a backslash, or one that leads out of the module's `files/`; a source that isn't UTF-8 text, is over 1 MiB, or looks like it holds a secret, and `content` that looks like one; `content` and `source` together, or neither with `ensure => file` or `present`; a template the converter can't render; a symbolic or unquoted `mode`; a `validate_cmd` with no `%`, or with quotes or shell syntax; a link with no `target`, or with `owner`, `group` or `mode`; `force` with `absent`; any other attribute, such as `recurse`, `purge`, `replace`, `backup` or `links` |
| `exec` | [`command`](/modules/command), run with `sh` from `/`, or from `cwd`, which goes in front of the command and its guards as `cd`. A command written as a list of words runs with `exec`, each word quoted, so the program gets the same words. `path` becomes `PATH` in `environment`, which a `PATH` in `environment` overrides, as in Puppet. `user`, `environment` and one `creates` path carry over. `unless` and `onlyif` join into the step's `unless`, each guard in a `sh` of its own, checked in Puppet's order: `creates`, then each `unless`, then each `onlyif`. `tries` and `try_sleep` become a [`retry`](/reference/circuits/steps#retry) block. A `refreshonly` exec becomes a handler. New in v0.73.0 | No `unless`, `onlyif` or `creates`, since Puppet runs it on every run and a step only once; only `onlyif`; refreshed by another resource without `refreshonly`, since Puppet runs it again on each refresh; `refreshonly` with nothing to refresh it; `returns` other than 0, `refresh`, `umask`, `group`, `timeout`, or a `provider` other than `posix` or `shell`; `unless` or `onlyif` with `user`, since Puppet runs the guards as that user; with `path`, a command that starts with a shell builtin, such as `cd`; an `environment` name that looks like a secret's; a command, guard or title that may pass a secret on its command line, whose title isn't shown |
| `cron` | [`cron`](/modules/cron), in `/etc/cron.d`, mode `0600`. `minute`, `hour`, `monthday`, `month` and `weekday` become `schedule`, with `*` where one is unset and a list joined with commas; `special` becomes a macro such as `@daily`; `user` and `command` carry over. A name with characters other than letters, digits, `-` and `_` becomes the file's name with `-` in their place. New in v0.73.0 | `ensure => absent`, `environment` or `target`; a `%` in the command, which cron reads as a line break; a command that may pass a secret |
| `host` | [`line`](/modules/line) on `/etc/hosts`, found by its name as the second field, with `ip`, the name, `host_aliases` and `comment`, separated by tabs as Puppet writes them; `ensure => absent` becomes `state = "absent"`. New in v0.73.0 | `target` |
| `user` | [`user`](/modules/user), with `uid`, `gid` as the group's name to `group`, `groups`, `home`, `shell`, `comment` and `system`. `managehome` becomes `create_home`, always written, since Puppet's default is `false` and a `user` step's is `true`. `membership => minimum`, Puppet's default, becomes `append = true`, and `inclusive` sets the whole list. A user with a `password` converts with a note to set `password_hash_wo`; the hash isn't copied. New in v0.73.0 | `ensure => absent`, a numeric `gid`, `purge_ssh_keys`, `expiry`, `roles` and `attributes` |
| `group` | [`group`](/modules/group), with `gid` and `system`. New in v0.73.0 | `ensure => absent`, `members` and `auth_membership` |
| `yumrepo` | [`repository`](/modules/repository) for dnf, with `name`, `baseurl` as `url` and `priority`, when `gpgkey` is a `file://` path that a `file` resource fills from a module's `files/`, which becomes `key`. New in v0.73.0 | `gpgcheck` or `enabled` of `0`; a `gpgkey` URL; `mirrorlist` or `metalink`; a key file left for review; a URL with a login, a token or a signed URL's signature |
| `apt::source`, from puppetlabs-apt | [`repository`](/modules/repository) for apt, with `location` as `url`, `release` as `suites` and `repos` as `components`, when `key` is a hash with `name` and a `source` from a module's `files/`, or the armored key as `content`. New in v0.73.0 | No `release`; a key ID, a `keyserver` or a key URL; `pin`, `architecture`, `include`, `allow_unsigned` or `source_format`; a URL with a login or a token |
| `vcsrepo`, from puppetlabs-vcsrepo | [`git`](/modules/git), with `provider => git` and `ensure => latest`, or `present` with a `revision`: `source` as `repo`, the path as `dest`, `revision` as `ref`, `depth`, `identity` as `key_file`, and `submodules = true` unless `submodules` is `false`. New in v0.73.0 | No `ensure`, or `present` with no `revision`, which Puppet clones once and never moves; `keep_local_changes`, `user`, `remote`, `force`, `bare` or `mirror`; a URL with a login or a token |

`apt::source` and `vcsrepo` are mapped by the parameters their modules document; the converter doesn't read the modules' code. So either stays for review when the control repo may define a class or defined type of that name itself: in a file the converter reads, or follows from one through `include`, `contain`, `require` and `inherits`, in a module on the modulepath with a file that may define it, or in a class left for review. Otherwise each step carries a note to check that your hosts got it from the Forge module.

A step that converts can still differ from Puppet, and then it carries a `TODO(convert)` note, as the [example](#an-example-class) shows. Each of these was recorded with OpenVox 9.5.0 on Debian 13 and Rocky Linux 10:

- With no `mode`, Puppet keeps the mode of a file or directory that's already there. The step sets `0644`, or `0755` for a directory.
- Puppet fails when the parent directory is missing. A `file` or `directory` step creates it. There's no note when the catalog manages the parent.
- With `ensure => link`, Puppet replaces a regular file at the path. A `link` step stops there.
- With `ensure => absent`, Puppet removes a link and leaves a directory alone. A `file` step stops at either.
- A `cron` job lives in the user's crontab under Puppet, below a `# Puppet Name:` line, and in `/etc/cron.d` in the circuit. The note says to delete both lines from the crontab, or the job runs twice. The step's file also sets `PATH`.
- Puppet rewrites every line of `/etc/hosts` with tabs and keeps the comment an entry already has. A `host` step changes its own line only.
- An `exec` step's note covers Puppet's 300-second timeout and the `HOME`, `USER` and `LOGNAME` it unsets. A `command` or `cron` step's note says the command is kept in plans and state, so check it holds no secret a tool takes as a plain argument.

Without `-out`, a warning names how many files the circuit reads from `files/` and `templates/`, and tells you to convert with `-out` to write them there.

`before`, `require`, `notify` and `subscribe` don't count as other attributes: they order the steps, as below. Any other resource type stays for review with its title and the reason. So does a resource of a custom type in a module's `lib/puppet/type`, which the converter doesn't read.

### Building the catalog

The converter builds the catalog as Puppet compiles it:

- **Declaring classes.** `include`, `contain` and `require` declare a class once, where it's first declared. `class { 'x': ... }` declares it with parameters. Doing that after the class is already declared, or setting a parameter the class doesn't have, is a catalog Puppet refuses.
- **Parameters.** A parameter takes the value `class { }` gives it, else Hiera's, else its default, as [Parameters and Hiera](#parameters-and-hiera) says. A defined type's instance without one is a catalog Puppet refuses.
- **Defined types.** An instance gets `$title` and `$name`. Defined types are evaluated after every class, so their resources come after the classes' in the catalog, as Puppet adds them.
- **Conditionals.** `if`, `unless`, `case` and selectors on parameters and literals are settled when the converter runs. `==`, `!=`, `in`, case options and selector cases compare text without regard to case, as Puppet does. Numbers compare by value, and text never equals a number, so `'1' != 1`. Only `false` and `undef` are false; an empty string is true.
- **Facts.** New in v0.73.0, a branch on a fact becomes a `when`, and `-facts` settles facts at convert time. See [Facts](#facts).
- **Loops.** New in v0.73.0, `each` runs at convert time. See [each](#each).
- **Inheritance.** New in v0.73.0, a class that `inherits` a params class sees its variables as its own. See [Resource defaults and inherits](#resource-defaults-and-inherits).

A class whose body has anything the reader doesn't take, at any depth, such as `map`, an operator such as `>`, a collector or a virtual resource, goes to review whole, with a count of the resources the reader could see in it. So does a class that inherits anything but a params class, and an instance of a defined type whose definition has such code. Nothing that class declares is followed. A relationship with something only it could have declared leaves the resource on the other end for review, instead of refusing the catalog.

### Facts

New in v0.73.0. An `if`, `unless` or `case` whose tests are `==`, `!=` or `in` of text against one of these facts gives the resources inside it a `when` on each host's facts:

- `$facts['os']['family']`
- `$facts['os']['name']`
- `$facts['os']['release']['full']` and `['major']`
- `$facts['os']['distro']['codename']`
- `$facts['os']['architecture']`
- `$facts['networking']['ip']`

`$::facts` works too, and tests combine with `!`, `and` and `or`. Nested branches combine their `when`s. The circuit gets a `conn3x_host` data source that reads each host's facts, and the `when` reads them in Puppet's spelling, through the same expressions as the [Hiera placeholders](#placeholders), comparing text without regard to case. A host whose facts the spelling doesn't name fails the plan, rather than take a branch Puppet wouldn't.

Anything else in such a branch, such as a class, a defined type, an assignment, or a relationship with a resource outside it, stays for review. So does any other test on facts, such as `=~`, or a fact not in the list, and two resources with the same title, name or path in different branches. An operator the reader doesn't take, such as `>`, sends the whole class to review instead, as [Building the catalog](#building-the-catalog) says.

The circuit has one order for every host, where Puppet orders only what each host declares. So the converter sorts the catalog again for each set of `when`s a host could take, up to 8, and any resource Puppet would apply before one the circuit puts ahead of it stays for review. A class with more than 8 distinct `when`s says so as its reason.

#### -facts

`-facts` names a JSON file of each host's facts, by certname, each as `puppet facts show --render-as json` prints them on the host:

```json
{
  "web1.example.com": {
    "os": { "family": "RedHat", "name": "Rocky", "release": { "full": "10.1", "major": "10" } },
    "networking": { "ip": "10.0.0.11" }
  },
  "web2.example.com": {
    "os": { "family": "Debian", "name": "Debian", "release": { "full": "13.2", "major": "13" } },
    "networking": { "ip": "10.0.0.12" }
  }
}
```

A fact read, test or selector that comes to the same on every host in the file is settled at convert time, with a note to convert again when the facts change or a host joins:

```text
  f.json, $facts["os"]["family"]: is settled from these facts, the same on every host in them; if a host's facts change, such as after an OS upgrade, or a host that isn't in them joins, convert again
```

One that differs takes a `when`, as above, or stays for review. A class parameter or `lookup()` that Hiera, its hierarchy filled with each host's certname and facts, gives every host in the file the same is settled too. One that differs is read at plan time from host data. With `-facts`, an interpolation of the host's facts or certname in a Hiera value is filled for each host, and so is Hiera classification.

For a whole control repo, `-facts` needs `-inventory`, and each circuit takes its own hosts' facts. A file that isn't a JSON object of objects by certname, names no host, or is larger than 64 MiB is an error.

### each

New in v0.73.0. `$list.each |$x| { }` and `each($list) |$i, $x| { }` run the lambda once for each item, in order, as OpenVox does, so what it declares becomes steps one after another:

```puppet
$pkgs = ['git', 'curl']
$pkgs.each |$p| { package { $p: } }
```

gives `package_git`, then `package_curl`. The lambda gets the item, or its index and the item, or a hash's key and value, or a `[key, value]` pair, each checked against a data type the lambda names. Its variables are its own, so it can hide a class variable of the same name, and they're gone after the loop. A qualified name, such as `$class::x`, finds the class's own variable, as in OpenVox. `each` isn't a `for_each`: OpenVox applied the items one after another, and a step's `for_each` makes instances that run in no order.

The list can be a literal, a variable holding one, a `lookup()` every host gets the same, or a fact `-facts` settles. These leave what the lambda declares for review, in no `when`:

- an `each` over anything else, such as a fact without `-facts`, Hiera that differs by host, or a value that isn't a list or a hash;
- an `each` over a hash from Hiera or facts, whose key order the converter doesn't keep;
- a lambda that sets resource defaults, or renders `template()`;
- a parameter type the converter doesn't check, such as `String[1]`, or a lambda parameter with a default.

Puppet refuses the catalog for a duplicate title across iterations, an item that doesn't match its parameter's type, a lambda with no parameters or more than 2, reassigning the lambda's own variable, and a parameter named `$trusted`, `$facts` or `$server_facts`, and so does the converter. `map`, `filter`, `reduce` and the rest still send the class to review.

### Parameters and Hiera

Puppet looks a class parameter up in Hiera before it falls back to the default. Since v0.73.0, `-class` does that lookup too. A class parameter takes the value `class { }` gives it, else `CLASS::PARAM` from the control repo's Hiera, read as [`-hiera`](#hiera-data) reads it, else its default. `lookup('key')` with no data type or `String`, a merge of `first` or `undef`, and a default or none, reads Hiera the same way.

How the value lands in the circuit depends on which levels set it:

| Hiera sets the key | The circuit gets |
| --- | --- |
| On one level with no placeholder, such as `common.yaml` | A literal, every host's, so titles, tests and text can use it. |
| Per host, such as in `nodes/%{trusted.certname}.yaml` | A plan-time read from the host data that `-hiera -out hieradata` writes beside the circuit, falling back to the default where a host has none, with a note. |
| To `~` | The parameter's default, as in Puppet. `lookup()` gives `undef`. |
| Nowhere | The default, with no note. With no default, the resource stays for review. |

A per-host value reads at plan time only when it's text and the whole value of a file's `content` or `mode`, not a directory's, a user's `comment` or `shell`, or of a class or defined type's parameter that passes it on. A service's `ensure` or `enable`, a cron's schedule fields, or a host's `comment` convert only when every value a host may get makes the same step. Nothing else takes a value that differs by host, such as a name, a path, an owner, a URL, a revision, a link target, a user's `uid`, `gid`, `groups`, `home` or `password`, or anything of an `exec`. The circuit then names `conn3x` in `required_providers`, and reads each host's facts with a `conn3x_host` data source when the hierarchy names facts:

```hcl
  # Puppet: site/profile/manifests/base.pp line 11, File[/etc/motd]
  # TODO(convert): reads content from profile::base::motd in the host data in hieradata/ beside the circuit, as Puppet looks it up in Hiera on each host: write that with conn3x convert puppet -hiera -out hieradata CONTROL_REPO
  step "file_etc_motd" {
    file {
      path    = "/etc/motd"
      content = provider::conn3x::hostdata("${path.module}/hieradata", { certname = each.key, facts_os_family = { redhat = "RedHat", debian = "Debian", suse = "Suse", alpine = "Alpine", arch = "Archlinux" }[data.conn3x_host.facts[each.key].os_family] }).values["profile::base::motd"]
```

These leave what reads them for review: a per-host value read any other way, such as in a title, a test or text; a key that looks like a secret or holds one; one that interpolates what differs by host, without `-facts`; one merged by `lookup_options`; a dotted key with a space, or with a part of digits on a hash, which Puppet reads differently; a key set in more than 5,000 data files; a parameter with no default that no level sets; and `lookup()` of a key no level sets, with no default. So does any lookup when the converter left a level of Hiera for review, since that level may set the key.

Without a `hiera.yaml` in the control repo, a step that reads a default carries a note, as in the [example](#an-example-class), since Puppet looks it up in Hiera first.

### Templates

New in v0.73.0. A file whose `content` is `epp('MODULE/PATH')` or `template('MODULE/PATH')` becomes a [`template`](/modules/template) step. The template is written as a `.tftpl` file under `templates/MODULE/` beside the circuit with `-out`, and the step takes the file's `owner`, `group`, `mode` and `validate_cmd`.

From EPP, these come across: text; `<%= %>` of text, a number, a boolean or `undef`; `if`, `elsif`, `else` and `unless`, settled at convert time; `each |$item| { }` as a `for`; comments; and the trimming of `<%-` and `-%>`. The template reads its parameter tag's parameters, a class's variables by qualified name, such as `$ntp::servers`, and Hiera, as above. A per-host value is only printed whole.

From ERB, one file, read with Ruby's ERB trimming as Puppet renders it: `<%= %>` of `@x`, `scope['x']` or `scope.lookupvar('x')`, with `[]` reads, which see the calling class's own variables too; `if`, `elsif`, `else` and `unless`, alone or with `==` or `!=` a literal, as Ruby compares them; `each do |item|` as a `for`; comments; `<%%`; and `-%>` and `<%-` trimming.

Puppet refuses the catalog for a parameter missing, undeclared or of another type, or an empty `if`, and so does the converter. These stay for review: a function call, a loop's item tested, a list printed, a fact, a sized type, recursion, a computed path, a secret and `inline_epp`; and in ERB, a method call, `scope.function_*`, several files, `inline_template` and an unset `@x`.

### Refresh events

New in v0.73.0. `notify`, `subscribe`, `~>` and `<~` make the refreshed resource's refresh a [handler](/guides/handlers-and-flush), which its notifiers' steps notify. A refresh of a class or a defined type's instance reaches every resource it contains.

- A service with `ensure => running` gets a `restart` handler, or `reload` when its `restart` is `systemctl reload` of the service. A note says Puppet doesn't restart a service the same run started, where the handler does.
- A service with no `ensure` gets `try-restart`, since Puppet restarts it only while it's running.
- A service with `ensure => stopped` needs no handler, since Puppet doesn't restart it.
- A `refreshonly` exec becomes a `command` handler, after the same checks as a step, with its guards in front of its command, since a handler takes none.

A [flush](/guides/handlers-and-flush) goes right after the resource, where Puppet refreshes it, unless one there would run another handler early. Then the handler runs once every step is done, with a note.

A refreshed `package`, `exec` or `service` that refreshes another stays for review, since Puppet passes the refresh on through it, as OpenVox did, and neither a step nor a handler can. A `file` doesn't pass one on, so its step notifies as any other. A resource refreshed by one left for review stays for review too. A `refreshonly` exec refreshed only through a class with no resources, which Puppet never runs, converts to nothing, with a note.

### Order

Resources go into the circuit in the order Puppet applies them: of the resources whose dependencies are done, the one added to the catalog first. The dependencies are:

- `before`, `require`, `notify` and `subscribe`, and the arrows `->`, `~>`, `<-` and `<~`. The reverse arrows are read the other way round.
- The `require` function, which orders the class it names before the class that calls it.
- A relationship with `Class['x']` or a defined type's instance, which reaches every resource inside it, and the classes it declares with `contain`, but not ones it only `include`s.
- Autorequires: a file on its parent directories, owner and group; a user on its groups; an exec on its `cwd`, `user`, `group` and command; a package on its `source`.

A reference finds its resource by title or by namevar, `name`, or `path` for a file.

This is the order OpenVox 9.5.0 applied every class of the converter's test fixtures in. The fixtures cover unrelated resources in the order they're declared, `include` and `contain`, arrows each way, defined types, autorequires, a cycle and a failed resource.

One thing differs, and the circuit says so on its first line. When a resource fails, Puppet carries on with every resource that doesn't depend on it. A circuit stops the host at its first failed step.

### A catalog Puppet refuses

Some catalogs Puppet won't apply at all. The converter writes no steps for those, only the reason, and exits 3:

- a dependency cycle, named as Puppet names it;
- the same resource declared twice, or two resources of one type with the same name, such as two `user`s named `deploy`, or two `package`s with the same name, provider and command;
- a class it can't find, declared from inside the catalog;
- a relationship with a resource that isn't there;
- a variable set twice;
- a resource default set twice in one class, outside branches;
- a defined type's instance declared without a parameter that has no default;
- a `fail()` the converter reaches.

The reader refuses a whole file that Puppet's parser refuses, at the line it refuses it. Since v0.73.0 that includes a hash literal with a key written twice, compared as OpenVox compares keys: `type` and `'type'` are one key, and so are `1` and `0x1`, or `1.0` and `1e0`. Twelve reserved words, such as `type`, `function` and `site`, read as text when `=>` follows them, as in OpenVox; `attr`, `private` and the control words, such as `if` or `class`, don't.

#### `fail()`

A `fail()` the converter reaches refuses the catalog, as Puppet does, and the reason quotes its message:

```text
  modules/ntp/manifests/init.pp line 2, Class[profile::web]: calls fail: "ntp is retired", so Puppet refuses the catalog
```

A `fail()` in a branch the converter can't settle also converts to nothing. The usual case is a guard on an operating system the module doesn't support:

```puppet
case $facts['os']['family'] {
  'RedHat', 'Debian': { }
  default: { fail("ntp: ${facts['os']['family']} isn't supported") }
}
```

```text
  modules/ntp/manifests/init.pp line 4, Class[ntp]: calls fail in a case on line 2 whose subject reads $facts, which comes from the host, and only -facts settles it at convert time, so on the hosts that take that branch Puppet refuses the whole catalog
```

That might look heavy-handed for one branch. But `fail()` doesn't skip a class: it stops the whole catalog, so on those hosts Puppet applies nothing at all. Guarding the steps with a `when` would apply everything else on exactly the hosts where Puppet applies nothing, so the converter refuses rather than guess. With `-facts`, when every host in the file takes the `RedHat` or `Debian` branch, the `case` is settled and the class converts.

### Resource defaults and inherits

New in v0.73.0, a class's resource defaults, such as `File { mode => '0644' }`, and a declaration's `default:` body apply as Puppet applies them. A default reaches the resources of its type that the class declares after it, and every resource of the defined types' instances the class declares, before or after the default, since Puppet evaluates instances last. It fills each attribute a resource doesn't set itself, even to `undef`. A default `require`, `before`, `notify` or `subscribe` orders and refreshes as the resource's own would, and a resource's own `require` replaces it rather than adding to it, as in OpenVox.

These stay for review:

- a resource the defaults would reach by dynamic scope, from the class that declares its class, or its params class;
- one that a class left for review, a template, or a function call the converter can't read may have declared first;
- one the defaults reach only on the hosts that take a branch on facts;
- one that takes a default for an attribute Puppet holds unique, such as a package's `provider`;
- whatever the main manifest's defaults, or defaults for `Class` or a defined type, may change.

The main manifest's defaults still send their type to review:

```text
  modules/ntp/manifests/init.pp line 2, Package[chrony]: may be changed by the resource defaults for Package at manifests/site.pp line 1; convert puppet -class doesn't apply those yet
```

A class that `inherits` a params class, one whose body is only assignments and branches of them on facts, sees the parent's variables as its own, unqualified or qualified by either class's name, and its parameters can default to them, through any number of levels. A parent class with resources, or any other parent, still sends the class to review. Before v0.73.0, every resource of a type with resource defaults, and every class that inherits, went to review.

### The main manifest

The main manifest is `environment.conf`'s `manifest`, or `manifests/` when it sets none: one file, or every `.pp` file in the directory and those below it. More than 1,000 files there is an error.

Code at top scope in the main manifest can change any class's resources, so the converter trusts it only for what's on a short list. These pass, at top scope or inside a `node` block, or an `if`, `unless` or `case` made of them:

- `include`, `contain` and `require`;
- assignments, tests and cases on values that name no type but a data type, such as `Array[String]`, and render no template or `epp`;
- resource defaults, such as `Package { ensure => latest }`, which send only their own type to review, and everything a defined type of that name declares. `Class { }` sends every resource;
- calls to functions known to declare nothing: `lookup`, `hiera`, `hiera_array`, `hiera_hash`, `hiera_include`, `versioncmp`, `each`, `map`, `filter`, `reduce`, `with`, `include`, `contain`, `require`, `notice`, `warning`, `info`, `debug`, `err`, `split`, `join`, `upcase`, `downcase`, `strip`, `regsubst`, `sprintf`, `size`, `length`, `empty`, `keys`, `values`, `merge`, `flatten`, `unique`, `sort`, `pick`, `fqdn_rand` and `defined`, with `=>` only in their arguments.

So the usual layouts convert:

```puppet
node default {
  lookup('classes', Array[String], 'unique', []).include
}
```

`$classes.each |$c| { include $c }` and `hiera_include('classes')` pass too.

Anything else in the main manifest leaves every resource for review: a resource declaration, `class { }`, a relationship, a collector, an override, `fail()`, a heredoc, and any function not on the list, `create_resources`, `call` and every namespaced function among them. The reason names the statement:

```text
  modules/ntp/manifests/init.pp line 2, Package[chrony]: may be changed by what the converter can't follow: the main manifest's manifests/site.pp line 1 calls mymod::setup, a function the reader doesn't take, in a statement that can declare, override, collect or relate resources
```

A main manifest outside the control repo, or a link out of it, counts as one the converter can't read.

### Secrets in a class

A value read from a variable or a hash key named like a secret, such as `$db_password`, or text that looks like one, such as a URL with a password in it, is marked, and so is anything built from it. A resource that uses a marked value stays for review, and the value never reaches the circuit or the summary. When the secret is in a title, the title shows as `(a title that holds a secret)` in the circuit, the summary and every reason:

```text
  modules/app/manifests/init.pp line 2, Package[(a title that holds a secret)]: has a title that holds a secret, which isn't shown
```

A `fail()` message built from a secret isn't quoted. Since v0.73.0, the same marking covers:

- each item, key and value of a list or hash `each` walks, when the list is named like a secret, such as `$db_secrets`, or the lambda's parameter is, such as `|$password|`;
- a fact named like a secret, or nested under one, as a Hiera key is;
- an `exec` or `cron` command that may pass a secret on its command line, such as a flag named like a password or a token, `-p` for most programs, a user with a `:`, `NAME=value` named like a secret, an `Authorization` header, `htpasswd -b` or `IDENTIFIED BY`. The resource stays for review, and its title isn't shown.

A `user`'s password hash is never copied. The step carries a note to set `password_hash_wo` from an ephemeral variable.

### Limits

A control repo is someone else's code, so the converter stops at fixed sizes rather than run out of memory. Past any of these, the catalog converts to nothing, with the reason:

| What | Limit |
| --- | --- |
| Resources and defined type instances | 20,000 |
| Titles, all together | 16 MiB |
| Relationships | 1,000,000 |
| Text built, all together | 16 MiB |
| Work in `each` lambdas, by the statements and bytes each run evaluates. New in v0.73.0 | 4 MiB |

A value past 1 MiB of text, or an array or hash past 100,000 items, leaves what reads it for review. An `environment.conf` larger than 64 KiB is an error, and so is an `-inventory` file over 16 MiB, a `-facts` file over 64 MiB, and circuits that would be over 64 MiB, which aren't written.

Inside a lambda, each comparison is charged the bytes it walks, so `$u in $admins` costs the bytes of `$admins` on every item. Roughly, the items times the bytes of the list each one is compared with has to stay under the 4 MiB cap, with the rest of the lambda's work.

### What a class leaves for review

Each of these is a `TODO(convert)` line in the circuit and in the summary, with the file, line and reason:

- Every resource type the [table](#what-converts) doesn't list, and the attributes and sources it lists for review.
- A refreshed resource that passes the refresh on, as [Refresh events](#refresh-events) says.
- Resources in a branch on a fact the converter can't turn into a `when`, or on `=~`. A class that uses an operator the reader doesn't take, such as `>`, goes to review whole.
- Resources the main manifest's defaults, or defaults the converter can't place, may change.
- Every resource, when the main manifest has a statement that isn't on the [list](#the-main-manifest).
- A class that inherits anything but a params class, or whose body the reader doesn't take, and an instance of a defined type whose definition the reader doesn't take.
- A parameter with no default that no Hiera level sets, and a per-host Hiera value read where host data can't fill it.
- Anything that holds a secret.

A `modulepath` entry the converter can't use, such as a directory that isn't in the control repo, gets a note instead, in the circuit as well as the summary.

Puppet's data type checks on parameters, such as `String $version`, aren't enforced. Where an autorequire runs against an explicit relationship the other way, OpenVox's behaviour isn't recorded, so the converter can report a cycle there that Puppet might not.

## Hiera data

`-hiera -out DIR` copies the control repo's Hiera 5 data into a host data directory:

```sh
conn3x convert puppet -hiera -out DIR CONTROL_REPO
```

The converter reads Hiera's layers in the order Hiera does:

1. The environment's `hiera.yaml`.
2. The `hiera.yaml` of each module on the environment's modulepath. That's the `modulepath` in `environment.conf`, or `modules:$basemodulepath` when it sets none. A module without its own `hiera.yaml` adds no layer, and where two modulepath directories hold a module of the same name, the first one wins, as in Puppet.

Each level's `path`, or each of its `paths`, becomes one line of `hierarchy.yaml` in `DIR`, highest priority first. Every data file that level would read is written at its path in the control repo, so `data/nodes/web1.example.com.yaml` lands at `DIR/data/nodes/web1.example.com.yaml`. A `hiera.yaml` with no `hierarchy` gets Hiera's own default, one level reading `common.yaml` in the datadir. A `json_data` level's files stay JSON, at the same paths, and host data reads them as it reads YAML.

`-class` and a whole control repo read the same layers for class parameters, `lookup()` and classification. To read per-host values at plan time, write the host data to `hieradata/` beside the circuit.

## Placeholders

Hiera picks a node's files with interpolations such as `%{trusted.certname}`. Host data picks a host's files with placeholders such as `{certname}`, filled from the variables you pass to `provider::conn3x::hostdata`. The converter turns these into placeholders and leaves every other interpolation in a path for review:

| In `hiera.yaml` | Placeholder | Filled from [`conn3x_host`](/reference/host-facts) | Fails the plan on |
| --- | --- | --- | --- |
| `%{trusted.certname}` | `{certname}` | Nothing: you pass it, usually `each.key` | |
| `%{facts.os.family}` | `{facts_os_family}` | `os_family`, as `RedHat`, `Debian`, `Suse`, `Alpine` or `Archlinux` | Windows, and any other family |
| `%{facts.os.name}` | `{facts_os_name}` | `os_id`, as `Debian`, `Ubuntu`, `Rocky`, `AlmaLinux`, `RedHat`, `Fedora`, `openSUSE`, `SLES`, `Alpine` or `Archlinux` | Any other OS, such as CentOS Stream or Windows |
| `%{facts.os.release.full}` | `{facts_os_release_full}` | `os_version`, on Ubuntu, Rocky Linux, AlmaLinux, RHEL and Fedora | Debian, and any OS not named |
| `%{facts.os.release.major}` | `{facts_os_release_major}` | `os_version`: all of it on Ubuntu, so `24.04`, and the part before the first dot on Debian and the Red Hat family, so `13` or `10` | A host with no `os_version`, such as Debian testing, and any OS not named |
| `%{facts.os.distro.codename}` | `{facts_os_distro_codename}` | `os_codename`, on Debian and Ubuntu | Rocky Linux, AlmaLinux, RHEL, Fedora, and any OS not named |
| `%{facts.os.architecture}` | `{facts_os_architecture}` | `arch`: `amd64` for `x86_64` on Debian and Ubuntu, `x86_64` on the Red Hat family, `aarch64` on both. Only the Debian and Red Hat families are mapped | Any other architecture, such as `i686`, any other family, such as SUSE, Alpine or Arch, and Windows |
| `%{facts.processors.count}` | `{facts_processors_count}` | `cpus`, as a string | |
| `%{facts.networking.ip}` | `{facts_networking_ip}` | `ipv4` | A host with no default IPv4 route, where `ipv4` is empty and `hostdata` refuses the empty value |

`%{::trusted.certname}`, with the leading colons, reads the same.

Your data files are named the way Puppet spells each fact, so `os/RedHat.yaml`, not `os/redhat.yaml`. `conn3x_host` spells them its own way, which is why each placeholder has an expression to fill it. The comment at the top of `hierarchy.yaml` lists the placeholders your hierarchy uses, each with its expression. Copy them into the `vars` you pass to `provider::conn3x::hostdata`, and change `data.conn3x_host.facts[each.key]` to however your configuration reads the host's facts. Every one has to be set: a placeholder left unset is an error at plan, not a skipped layer.

These are the expressions, as `hierarchy.yaml` writes them:

```hcl
facts_os_family          = { redhat = "RedHat", debian = "Debian", suse = "Suse", alpine = "Alpine", arch = "Archlinux" }[data.conn3x_host.facts[each.key].os_family]
facts_os_name            = { almalinux = "AlmaLinux", alpine = "Alpine", arch = "Archlinux", debian = "Debian", fedora = "Fedora", opensuse-leap = "openSUSE", opensuse-tumbleweed = "openSUSE", rhel = "RedHat", rocky = "Rocky", sles = "SLES", ubuntu = "Ubuntu" }[data.conn3x_host.facts[each.key].os_id]
facts_os_release_full    = { almalinux = data.conn3x_host.facts[each.key].os_version, fedora = data.conn3x_host.facts[each.key].os_version, rhel = data.conn3x_host.facts[each.key].os_version, rocky = data.conn3x_host.facts[each.key].os_version, ubuntu = data.conn3x_host.facts[each.key].os_version }[data.conn3x_host.facts[each.key].os_id]
facts_os_release_major   = { almalinux = split(".", data.conn3x_host.facts[each.key].os_version)[0], debian = data.conn3x_host.facts[each.key].os_version, fedora = split(".", data.conn3x_host.facts[each.key].os_version)[0], rhel = split(".", data.conn3x_host.facts[each.key].os_version)[0], rocky = split(".", data.conn3x_host.facts[each.key].os_version)[0], ubuntu = data.conn3x_host.facts[each.key].os_version }[data.conn3x_host.facts[each.key].os_version == "" ? "" : data.conn3x_host.facts[each.key].os_id]
facts_os_distro_codename = { debian = data.conn3x_host.facts[each.key].os_codename, ubuntu = data.conn3x_host.facts[each.key].os_codename }[data.conn3x_host.facts[each.key].os_id]
facts_os_architecture    = { debian = { x86_64 = "amd64", aarch64 = "aarch64" }, redhat = { x86_64 = "x86_64", aarch64 = "aarch64" } }[data.conn3x_host.facts[each.key].os_family][data.conn3x_host.facts[each.key].arch]
facts_processors_count   = tostring(data.conn3x_host.facts[each.key].cpus)
facts_networking_ip      = data.conn3x_host.facts[each.key].ipv4
```

Each one looks the host up in an object that names only the hosts where `conn3x_host` gives what Facter gives. Any other host has no key there, so the plan stops with an error instead of reading a file Puppet wouldn't. That's what the last column of the table means. Three cells fail because Facter reads somewhere `conn3x_host` doesn't:

- **`os.release.full` on Debian.** Facter reads `/etc/debian_version`, such as `13.1`, where `os_version` is os-release's `13`.
- **`os.release.major` with no `os_version`.** Debian testing has no `VERSION_ID`, and Facter reads `trixie/sid` from `/etc/debian_version`.
- **`os.distro.codename` on the Red Hat family.** Facter reads the name in brackets in `/etc/redhat-release`, and `os_codename` is empty there.

If your hierarchy uses one of those on hosts it fails for, set that variable yourself, from a map you keep or a local fact, and check it against what `facter` prints on the host.

The spellings come from OpenVox Facter's source. Rocky Linux and AlmaLinux take Red Hat's `os.family` through `ID_LIKE`. A derivative that `conn3x_host` reads into a family by `ID_LIKE` and Facter doesn't can still differ, and so can `cpus` and `ipv4` on a host with a restricted CPU affinity, or a default route whose source isn't the interface's first address.

A placeholder's value can hold letters, digits and `_ . @ -` only, which covers certnames such as `web1.example.com`. Since v0.73.0, `.` and `..` on their own are refused too, since they'd name another directory's file.

:::note[Converted with v0.56.0?]
v0.56.0 named these placeholders `{os_family}`, `{os_id}`, `{os_version}`, `{os_codename}`, `{arch}`, `{cpus}` and `{ipv4}`, the same names as `conn3x_host`'s attributes, and left you to fill them in Puppet's spelling. Pass `conn3x_host`'s values straight through and a host reads `os/redhat.yaml`, misses `os/RedHat.yaml` on a case-sensitive filesystem, and says nothing. Convert again into a new or empty directory to get the `{facts_*}` placeholders and their expressions. A `hierarchy.yaml` you keep from v0.56.0 still works if every value you pass is spelled as Puppet spells it.
:::

### mapped_paths

New in v0.73.0. A level that names its files from a list fact with `mapped_paths` becomes a layer with a list placeholder:

```yaml
hierarchy:
  - name: "Per service"
    mapped_paths: [facts.services, svc, "svc/%{svc}.yaml"]
```

becomes `data/svc/{list_facts_services}.yaml` in `hierarchy.yaml`. Host data makes one layer for each item of a list you pass it, in order, all ahead of the next level, which is how OpenVox read the files. The `list_` prefix keeps a mapped fact apart from a level that reads the same fact as one value. Other facts in the template work too, so `svcos/%{facts.os.family}/%{svc}.yaml` becomes `svcos/{facts_os_family}/{list_facts_services}.yaml`. So does an indexed fact, such as `facts.nested.roles.0`.

`conn3x_host` doesn't read a fact like `services`, so you pass the list yourself. `hierarchy.yaml` says so:

```yaml
#   list_facts_services: the host's facts.services, a list, one layer for each item, in order, which conn3x_host doesn't read: pass it yourself, [] for none, and numbers and booleans as their text, with tostring
```

Pass it in `vars` as a list, even for one item, and `[]` for a host with none. Items that are numbers or booleans name files by their text, as in OpenVox, so `80` reads `svc/80.yaml`: give them as `tostring(...)`. An empty map is still an error, since it isn't a list.

```hcl
provider::conn3x::hostdata("${path.module}/hieradata", {
  certname            = each.key
  list_facts_services = local.services[each.key] # such as ["web", "db"], or [] for none
})
```

`-class`, interpolation lookups and Hiera classification read a mapped level only with `-facts`, from each host's list. Without `-facts`, the converter can't see a host's items, and an item such as `..` could name any data file, so a mapped level could set any key. The only values that settle are ones a level above the first mapped one sets for every host. Everything else stays for review, with a reason that says `-facts` settles it.

A host whose list holds an item the converter can't read the same way puts every lookup that item may reach into review: `undef` or `""`, a nested list or a hash, text with a character host data can't name a file by, such as `my svc` or `app:web`, or a path that cleans to something else, such as `.`, `..` or `../svc/db`. With `-hiera`, a data file only such an item could name isn't copied and is reviewed, unless another level names it exactly. A list longer than 1,000 items stays for review.

## Interpolation

New in v0.73.0. A Hiera value that interpolates is filled once, as Hiera fills it, where every host gets the same:

- `%{}` writes nothing, and `%{literal('x')}` writes `x`.
- `%{lookup('k')}` and `%{hiera('k')}` write k's value as text, filled again, or nothing where no level sets it.
- `%{alias('k')}`, as the whole value, is k's value of any type, not filled again, or nothing where no level sets it.

This works in text, lists and hash keys alike. A value that interpolates what differs by host, such as `%{facts.x}`, `%{::x}`, `%{x}` or `%{trusted.certname}`, is left out of the host data, since host data doesn't interpolate:

```text
  data/nodes/web1.example.com.yaml line 2, key motd: interpolates %{facts.networking.hostname}, which differs by host, and host data doesn't interpolate; the key is left out of the host data
```

With `-facts`, `-class` lookups and Hiera classification fill those for each host, and settle them when every host comes out the same. A fact a host doesn't have comes out empty, as in OpenVox.

Puppet refuses an alias in longer text, a lookup that reaches itself, and an expression with `(` or `{` that isn't one call with a quoted argument, such as `%{literal('')}`, and so does the converter. Interpolation in `lookup_options` makes OpenVox refuse every lookup in the environment, so the converter reads none. `%{scope('x')}` stays for review, since it reads the variables of the class doing the lookup. Filling stops past 16 MiB of text and values for the whole run, and every key still to be filled then stays for review.

## Merges

`lookup_options` comes across as it is when every option it sets is a `merge` of `first`, `unique`, `hash` or `deep`, in the short form (`merge: unique`) or the long one (`merge: { strategy: unique }`). Host data reads these [the way Hiera does](/reference/circuits/hosts#merging-lists-and-maps-across-layers).

These stay for review, and the key merges as `first` until you finish it:

- a key pattern, one that starts with `^`;
- any other option, such as `convert_to`, or a `deep` merge option such as `knockout_prefix`;
- any other merge.

## Secrets

A key whose name or value looks like a secret is never written, and its value never appears in `hierarchy.yaml`, a note or the summary. The checks are the ones [`convert salt -pillar`](/reference/cli/convert-salt#pillar) uses: names such as `root_password`, `api_key` or `db_pass`, and values such as a PEM private key, a URL with a password in it, a crypt hash, or an AWS, GitHub, GitLab or Slack token. A secret nested inside a key leaves out only that part, and a list holding one is left out whole. Each one gets a note that names where it was, so you know what to put back.

A secret key is left out before anything is filled, so it's never interpolated into another key, and a lookup of one inside an interpolation stays for review. A filled value passes the same checks before it's written. A secret in a data file that a `mapped_paths` level reads appears in no output.

Put those in a SOPS-encrypted layer and read them with the ephemeral [`conn3x_hostdata`](/reference/circuits/hosts#encrypted-layers) into a write-only argument. A level that reads hiera-eyaml stays for review for the same reason: the converter can't decrypt it, so the values never come across.

:::caution
Everything else in your Hiera data is written in plain text. That includes any secret whose name and value both slipped past the checks, such as a `seed`, a `pin` or a `license` key. The header of `hierarchy.yaml` says so on every run. Read the data files before you commit them, and move anything sensitive the converter missed into a SOPS layer. New directories under `DIR`, and `DIR` itself when the converter creates it, are readable by you only (`0700`), and every file in them is written as `0600`. If you hand it an empty directory that already exists, that directory keeps the mode it has.
:::

## What stays for review

Each item below goes in `hierarchy.yaml` as a `TODO(convert)` comment and in the summary, with its file, line and reason. Search for `TODO(convert)` to find them all.

- A `hiera.yaml` that isn't version 5, such as a Hiera 3 one.
- A level with hiera-eyaml, or any backend other than `yaml_data` and `json_data`, such as a custom `lookup_key` function.
- A level that names its files with `glob`, `globs`, `uri` or `uris`, or with `mapped_paths` of anything but a fact. Before v0.73.0, every `mapped_paths` level.
- A level whose path interpolates anything not in the [placeholder table](#placeholders), or whose `datadir` interpolates or points outside the control repo.
- A `mapped_paths` key named `facts`, `trusted` or `server_facts`, where OpenVox refuses every lookup, and a template that doesn't use its key.
- `default_hierarchy`. Hiera reads it only when no other level has the key, and never merges it, and host data has no way to say that.
- A value that interpolates what differs by host, as [Interpolation](#interpolation) says, or that Puppet refuses. The key is left out. Before v0.73.0, every value that interpolated.
- An unquoted value Hiera's YAML 1.1 could read differently from host data's YAML, such as `yes`, `0755` or a date. Quote it if it's text, and convert again.
- An alias (`*name`), a key set twice in one file, or a data file that can't be read as a mapping of keys to values.
- A data file that's a link, or anything else that isn't a regular file. Links aren't followed.
- A `hiera.yaml`, a modulepath directory, or a directory on the way to a datadir, that links out of the control repo. Since v0.59.0; before, the converter followed it wherever it went ([GHSA-49x9-pjp3-38rh](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-49x9-pjp3-38rh)).
- A modulepath entry that isn't a directory in the control repo, such as an absolute path.

These get a note, and don't change the exit code:

- **Hiera's global layer.** `/etc/puppetlabs/puppet/hiera.yaml` lives on the Puppet server, not in the control repo, so it isn't read. Hiera reads it before the environment's data, so if you rely on any level of it, copy that level into the environment's `hiera.yaml` and convert again. Every run says this.
- **`$basemodulepath`.** The modules there, such as `/etc/puppetlabs/code/modules`, aren't in the control repo either.
- **Keys outside a module's namespace.** Hiera reads module `ntp`'s data only for keys that start with `ntp::`, and ignores the rest. The converter leaves those keys out too, so `profile::base::timezone` in `modules/ntp/data/common.yaml` doesn't come across.
- **A secret left out**, as above.
- **No environment `hiera.yaml`** when a module has one. Hiera then reads no environment data at all, not even `data/common.yaml`, and the host data matches it.
- **A `mapped_paths` level**, which says which list variable to pass.

## Example

A control repo with a node level, an OS family level and a common level, plus one module with data of its own. `hiera.yaml`:

```yaml
---
version: 5
defaults:
  datadir: data
  data_hash: yaml_data
hierarchy:
  - name: "Per node"
    path: "nodes/%{trusted.certname}.yaml"
  - name: "Per OS family"
    path: "os/%{facts.os.family}.yaml"
  - name: "Common"
    path: "common.yaml"
```

`data/common.yaml`:

```yaml
---
lookup_options:
  profile::base::admins:
    merge: unique
profile::base::admins:
  - alice
profile::base::timezone: UTC
profile::base::root_password: hunter2
profile::base::banner: "Welcome to %{trusted.certname}"
```

`data/nodes/web1.example.com.yaml` sets `profile::base::admins` to `[bob]` and `profile::base::timezone` to `Europe/London`. `data/os/RedHat.yaml` sets `profile::base::packages`. `modules/ntp/hiera.yaml` has one `common.yaml` level, and `modules/ntp/data/common.yaml` sets `ntp::servers` and, by mistake, `profile::base::timezone`.

```sh
conn3x convert puppet -hiera -out hieradata control-repo
```

```text
Converted 6 Hiera keys. 1 thing needs you; each is marked TODO(convert):
  data/common.yaml line 9, key profile::base::banner: interpolates %{trusted.certname}, which differs by host, and host data doesn't interpolate; the key is left out of the host data
4 notes on converted steps to act on once, also marked TODO(convert):
  hiera.yaml, global layer: Hiera's global layer, /etc/puppetlabs/puppet/hiera.yaml on the server, isn't in the control repo and isn't read; it comes before the environment's data, so copy any level of it you rely on into the environment's hiera.yaml and convert again
  environment.conf, modulepath: the modules in $basemodulepath, such as /etc/puppetlabs/code/modules, aren't in the control repo, so their Hiera data isn't read
  data/common.yaml line 8, key profile::base::root_password: looks like a secret, so it's left out; put it in a SOPS-encrypted layer and read it through the ephemeral conn3x_hostdata into a write-only argument
  modules/ntp/data/common.yaml line 5, key profile::base::timezone: is left out: Hiera reads module ntp's data only for keys that start with ntp::
```

It exits 3, because the banner needs you. `hieradata/hierarchy.yaml`:

```yaml
# Hiera's environment and module layers, converted by conn3x convert puppet -hiera.
# The data files here hold every Hiera value the converter didn't take for a secret, in plain text: check them before you commit them, and move any secret it missed to a SOPS-encrypted layer.
# Pass these to provider::conn3x::hostdata as vars, with data.conn3x_host.facts[each.key] changed to the host's conn3x_host data source:
#   certname: each.key, or what else gives the node's certname, %{trusted.certname}
#   facts_os_family: { redhat = "RedHat", debian = "Debian", suse = "Suse", alpine = "Alpine", arch = "Archlinux" }[data.conn3x_host.facts[each.key].os_family]
# TODO(convert): data/common.yaml line 9, key profile::base::banner: interpolates %{trusted.certname}, which differs by host, and host data doesn't interpolate; the key is left out of the host data
# TODO(convert): hiera.yaml, global layer: Hiera's global layer, /etc/puppetlabs/puppet/hiera.yaml on the server, isn't in the control repo and isn't read; it comes before the environment's data, so copy any level of it you rely on into the environment's hiera.yaml and convert again
# TODO(convert): environment.conf, modulepath: the modules in $basemodulepath, such as /etc/puppetlabs/code/modules, aren't in the control repo, so their Hiera data isn't read
# TODO(convert): data/common.yaml line 8, key profile::base::root_password: looks like a secret, so it's left out; put it in a SOPS-encrypted layer and read it through the ephemeral conn3x_hostdata into a write-only argument
# TODO(convert): modules/ntp/data/common.yaml line 5, key profile::base::timezone: is left out: Hiera reads module ntp's data only for keys that start with ntp::
hierarchy:
  - "data/nodes/{certname}.yaml"
  - "data/os/{facts_os_family}.yaml"
  - "data/common.yaml"
  - "modules/ntp/data/common.yaml"
```

`hieradata/data/common.yaml`, without the password or the banner:

```yaml
"lookup_options":
  "profile::base::admins":
    "merge": "unique"
"profile::base::admins":
  - "alice"
"profile::base::timezone": "UTC"
```

A circuit reads it with `provider::conn3x::hostdata`. It reads each host's facts with `conn3x_host`, and passes the two `vars` from the top of `hierarchy.yaml` as they are. Provider functions need `conn3x` in `required_providers`:

```hcl
terraform {
  required_providers {
    conn3x = {
      source = "terraform.io/builtin/conn3x"
    }
  }
}

variable "ssh_private_key_file" {
  type = string
}

locals {
  hosts = {
    "web1.example.com" = "10.0.0.11"
  }
}

data "conn3x_host" "facts" {
  for_each = local.hosts

  ssh {
    host             = each.value
    user             = "deploy"
    private_key_file = var.ssh_private_key_file
  }
}

circuit "base" {
  hosts = local.hosts

  ssh {
    user             = "deploy"
    private_key_file = var.ssh_private_key_file
    become           = true
  }

  step "chrony" {
    file {
      path = "/etc/chrony.d/servers.conf"
      content = join("", [
        for s in provider::conn3x::hostdata("${path.module}/hieradata", {
          certname        = each.key
          facts_os_family = { redhat = "RedHat", debian = "Debian", suse = "Suse", alpine = "Alpine", arch = "Archlinux" }[data.conn3x_host.facts[each.key].os_family]
        }).values["ntp::servers"] : "server ${s} iburst\n"
      ])
    }
  }
}
```

For `web1.example.com`, a Rocky Linux host, the function gives:

| Key | Value | From |
| --- | --- | --- |
| `profile::base::timezone` | `"Europe/London"` | `data/nodes/web1.example.com.yaml` |
| `profile::base::admins` | `["bob", "alice"]` | `data/nodes/web1.example.com.yaml`, `data/common.yaml` |
| `profile::base::packages` | `["chrony", "policycoreutils-python-utils"]` | `data/os/RedHat.yaml` |
| `ntp::servers` | `["0.pool.ntp.org", "1.pool.ntp.org"]` | `modules/ntp/data/common.yaml` |

The timezone comes from the node file, not the module's stray one, and `admins` builds up across layers because `lookup_options` came across.

## How it's checked

A test fixture with three nodes, two modules and every merge kind is put to OpenVox 9.5.0's own `puppet lookup`, key by key, on Debian 13 and on Rocky Linux 10. The host data the converter writes from the same fixture has to give the same answer for every key, apart from the ones it leaves out and says so.

For `-class`, every change runs `puppet apply --evaltrace` with OpenVox 9.5.0, on Debian 13 and on Rocky Linux 10, over each class of a second fixture, and diffs the order it applied the resources in against a checked-in recording. The converter's order has to match it for every class. The recording also holds which resources OpenVox skipped after a failed exec, which have to be the ones that depend on it, and the text of the cycle Puppet names. Since v0.72.0.

Since v0.73.0, the converter is also held to these recordings of OpenVox 9.5.0 on Debian 13, and CI records most of them again on every change and diffs them against the checked-in copy:

- **Facts and branches.** OpenVox's `os` facts on Debian 13 and Rocky Linux 10, and what each class of a branches fixture wrote there, with and without `-facts`. The converted circuits are also applied on both test images, and have to write what OpenVox wrote.
- **Resource defaults and inherits.** 45 classes, each held to the files, modes, owners, content and order OpenVox left.
- **A whole control repo.** 29 certnames across eleven control repos, for which classes each node gets, in which order, and which catalogs Puppet refuses.
- **each.** 49 classes applied, from a fixture of 54 classes and a defined type, for what each loop wrote, in what order, and what Puppet refused.
- **Hiera classification.** 107 certnames over four control repos, for every merge, type, default and `lookup_options` case.
- **Interpolation.** `puppet lookup` of 214 keys over five control repos, for two hosts.
- **mapped_paths.** `puppet lookup` of each key for 44 hosts over 13 control repos.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Every resource, or every Hiera key, converted. Notes don't change it. |
| 1 | An error, such as no `CONTROL_REPO`; both `-class` and `-hiera`; `-inventory` with `-class` or `-hiera`; `-facts` with `-hiera`, or for a whole control repo without `-inventory`; a `-class` name that isn't a class name or isn't in any module on the modulepath; an `environment.conf` over 64 KiB; `-hiera` with no `-out`; an `-out` directory with files in it; a `CONTROL_REPO` that isn't a directory; a control repo with no `hiera.yaml` in it or in any module on its modulepath, with `-hiera`; a `hiera.yaml` that isn't valid YAML; an `-inventory` file that isn't YAML, isn't a mapping, uses YAML anchors or aliases, isn't version 2, or is over 16 MiB; a `-facts` file that isn't a JSON object of each host's facts by certname, or is over 64 MiB; or circuits that would be over 64 MiB. |
| 3 | The circuits or the host data were written, and some things are marked `TODO(convert)`. A catalog Puppet refuses exits 3 too, with a circuit that has no steps, and so does a node that's in no circuit. |

Exit code 3 lets a CI job fail until nothing is left to finish.
