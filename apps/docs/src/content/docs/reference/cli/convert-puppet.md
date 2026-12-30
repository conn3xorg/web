---
title: conn3x convert puppet
description: Convert a Puppet class into a circuit, in the order Puppet applies it, or a control repo's Hiera data into host data that provider::conn3x::hostdata reads layer by layer, as Hiera does.
---

`conn3x convert puppet` reads a Puppet control repo without running Puppet. It does two jobs:

- **`-class`** builds the catalog of one class the way Puppet would, sorts it into the order Puppet applies it, and writes the resources it can prove as steps of a circuit. Today that's `package`, `service` and `file`. Every other resource stays in the circuit under a `TODO(convert)` line that says why, for you to finish by hand. New in v0.72.0.
- **`-hiera`** copies the control repo's Hiera 5 data into a [host data](/reference/circuits/hosts#layered-host-data) directory. What comes across is the layers, not one flattened answer per node, so the lookup still happens at plan time and each value comes from the level Puppet would take it from. A key the converter can't carry over exactly stays out of the output, with a `TODO(convert)` line that says why.

No Puppet code runs, and you don't need Puppet, OpenVox or Ruby on the machine.

This command is Conn3x only, and new in v0.56.0, with `-hiera`. `-class` is new in v0.72.0.

## Usage

```sh
conn3x convert puppet -class NAME [-out FILE] CONTROL_REPO
conn3x convert puppet -hiera -out DIR CONTROL_REPO
```

`CONTROL_REPO` is an environment directory, the one with `environment.conf`, `manifests/`, `hiera.yaml` and `data/` in it. Options can come before or after it. Give one of `-class` or `-hiera`: both, or neither, is an error.

With `-class`, the circuit goes to standard output, or to the file `-out` names. With `-out`, the files a `file` resource copies from a module go to a `files/` directory beside the circuit. With `-hiera`, the host data goes to the directory `-out` names, and nothing goes to standard output. The summary goes to standard error either way.

## Options

| Option | Description |
| --- | --- |
| `-class=NAME` | The class to convert into a circuit, such as `profile::web`. New in v0.72.0. |
| `-hiera` | Convert the control repo's Hiera data only, into a host data directory. Needs `-out`. |
| `-out=FILE` or `-out=DIR` | With `-class`, the file to write the circuit to instead of standard output. The files a `file` resource copies from a module's `files/` go to `files/MODULE/` beside it. With `-hiera`, the directory to write the host data to, which has to be new or empty, so nothing already in it gets replaced. |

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

```text
Converted 4 resources. 2 things need you; each is marked TODO(convert):
  site/profile/manifests/web.pp line 22, Package[policycoreutils-python-utils]: is in a case on line 21 whose subject reads $facts, which comes from the host, and convert puppet -class doesn't read facts yet
  site/profile/manifests/web.pp line 11, Service[nginx]: is refreshed by a relationship at site/profile/manifests/web.pp line 28, and refresh events don't convert yet
3 notes on converted steps to act on once, also marked TODO(convert):
  site/profile/manifests/web.pp line 7, Package[nginx]: takes $profile::web::version from the class's default; Puppet looks it up in Hiera first, which convert puppet -class doesn't read yet
  site/profile/manifests/web.pp line 26, File[/etc/nginx/conf.d/site.conf]: Set mode if this file isn't meant to be 0644. The resource sets none, so Puppet leaves the mode of one that's already there, and OpenVox created a new one 0644 under the umask 022 it ran with; this step sets 0644.
  site/profile/manifests/web.pp line 26, File[/etc/nginx/conf.d/site.conf]: Puppet fails when the parent directory is missing, as OpenVox did; this step creates it, and any missing above it, with mode 0755.
```

It exits 3. `web.circuit.hcl`, without the variables at the top:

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
  # TODO(convert): takes $profile::web::version from the class's default; Puppet looks it up in Hiera first, which convert puppet -class doesn't read yet
  step "package_nginx" {
    package {
      name  = "nginx"
      state = "latest"
    }
  }

  # TODO(convert): Resource Package[policycoreutils-python-utils] (site/profile/manifests/web.pp line 22) is in a case on line 21 whose subject reads $facts, which comes from the host, and convert puppet -class doesn't read facts yet.

  # Puppet: site/profile/manifests/web.pp line 26, File[/etc/nginx/conf.d/site.conf]
  # TODO(convert): Set mode if this file isn't meant to be 0644. The resource sets none, so Puppet leaves the mode of one that's already there, and OpenVox created a new one 0644 under the umask 022 it ran with; this step sets 0644.
  # TODO(convert): Puppet fails when the parent directory is missing, as OpenVox did; this step creates it, and any missing above it, with mode 0755.
  step "file_etc_nginx_conf_d_site_conf" {
    file {
      path    = "/etc/nginx/conf.d/site.conf"
      content = "server { listen 80; }\n"
    }
  }

  # TODO(convert): Resource Service[nginx] (site/profile/manifests/web.pp line 11) is refreshed by a relationship at site/profile/manifests/web.pp line 28, and refresh events don't convert yet.
}
```

`ntp` comes first because `include ntp` is the first thing the class declares. `nftables` isn't there at all: `$manage_firewall` is `false`, so the `if` was settled when the converter ran, as Puppet settles it when it compiles. The file converts, with two notes on where the step and Puppet differ: the resource sets no `mode`, and `/etc/nginx/conf.d` may not exist yet. `Service[nginx]` waits for the file that notifies it, so it lands last, as a review line, because Puppet would restart it when the file changes.

### What converts

| Puppet resource | Step | Stays for review |
| --- | --- | --- |
| `package` | [`package`](/modules/package), with `name`, and `ensure` of `present` or `installed`, `latest`, `absent`, or a version string such as `'1.2.3'`, which becomes `version` | `ensure` of `purged`, `held`, `disabled`, `true` or `false`; any other attribute or metaparameter, such as `provider` or `install_options` |
| `service` | [`service`](/modules/service), on systemd hosts, with `name`, `ensure` of `running` or `true` (`state = "started"`), `stopped` or `false` (`state = "stopped"`), and `enable` of `true`, `false` or `mask` (`masked = true`) | `enable => manual`; `enable => mask` with `ensure => running`, since a masked unit can't run; neither `ensure` nor `enable`, since Puppet then only restarts it when something refreshes it; a service something refreshes with `~>`, `notify` or `subscribe`; any other attribute, such as `hasrestart` |
| `file` | `ensure => file` or `present`, with `content` or a `source`, becomes [`file`](/modules/file); `ensure => directory` becomes [`directory`](/modules/directory), its mode with search bits added wherever it has read bits, as Puppet sets it, so `'0640'` becomes `0750`; `ensure => link` with a `target` becomes [`link`](/modules/link); `ensure => absent` becomes `file` with `state = "absent"`. A `source` of `puppet:///modules/MODULE/PATH` is read from `files/PATH` in the first module of that name on the modulepath, copied to `files/MODULE/PATH` beside the circuit with `-out`, and read back with `file()`. `owner`, `group` and a quoted numeric `mode` carry over, and `validate_cmd` becomes `validate`, each `%` as `%s` | Any other source, several sources, or a module that isn't on the modulepath; a source path with `..` or a backslash, or one that leads out of the module's `files/`; a source that isn't UTF-8 text, is over 1 MiB, or looks like it holds a secret, and `content` that looks like one; `content` and `source` together, or neither with `ensure => file` or `present`; `content` from `epp()` or `template()`; a symbolic or unquoted `mode`; a `validate_cmd` with no `%`, or with quotes or shell syntax; a link with no `target`, or with `owner`, `group` or `mode`; `force` with `absent`; any other attribute, such as `recurse`, `purge`, `replace`, `backup` or `links` |

A `file` step that converts can still differ from Puppet, and then it carries a `TODO(convert)` note, as the [example](#an-example-class) shows. Each of these was recorded with OpenVox 9.5.0 on Debian 13 and Rocky Linux 10:

- With no `mode`, Puppet keeps the mode of a file or directory that's already there. The step sets `0644`, or `0755` for a directory.
- Puppet fails when the parent directory is missing. A `file` or `directory` step creates it. There's no note when the catalog manages the parent.
- With `ensure => link`, Puppet replaces a regular file at the path. A `link` step stops there.
- With `ensure => absent`, Puppet removes a link and leaves a directory alone. A `file` step stops at either.

Without `-out`, a warning names how many files the circuit reads from `files/`, and tells you to convert with `-out` to write them there.

`before`, `require`, `notify` and `subscribe` don't count as other attributes: they order the steps, as below. Any other resource type stays for review with its title and the reason. So does a resource of a custom type in a module's `lib/puppet/type`, which the converter doesn't read.

### Building the catalog

The converter builds the catalog as Puppet compiles it:

- **Declaring classes.** `include`, `contain` and `require` declare a class once, where it's first declared. `class { 'x': ... }` declares it with parameters. Doing that after the class is already declared, or setting a parameter the class doesn't have, is a catalog Puppet refuses.
- **Parameters.** A parameter takes the value it's given, else its default. A class parameter with neither leaves whatever reads it for review, since Puppet would take it from Hiera. A defined type's instance without one is a catalog Puppet refuses.
- **Defined types.** An instance gets `$title` and `$name`. Defined types are evaluated after every class, so their resources come after the classes' in the catalog, as Puppet adds them.
- **Conditionals.** `if`, `unless`, `case` and selectors on parameters and literals are settled when the converter runs. `==`, `!=`, `in`, case options and selector cases compare text without regard to case, as Puppet does. Numbers compare by value, and text never equals a number, so `'1' != 1`. Only `false` and `undef` are false; an empty string is true.
- **Facts.** A conditional on a fact, such as `$facts['os']['family']`, or on `=~`, isn't settled. The resources inside it stay for review, and so do classes it includes.

A class whose body has anything the reader doesn't take, at any depth, such as `each`, a collector or a virtual resource, goes to review whole, with a count of the resources the reader could see in it. So does a class that `inherits` another, and an instance of a defined type whose definition has such code. Nothing that class declares is followed. A relationship with something only it could have declared leaves the resource on the other end for review, instead of refusing the catalog.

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
- the same resource declared twice;
- a class it can't find, declared from inside the catalog;
- a relationship with a resource that isn't there;
- a variable set twice;
- a defined type's instance declared without a parameter that has no default;
- a `fail()` the converter reaches.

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
  modules/ntp/manifests/init.pp line 4, Class[profile::web]: calls fail in a case on line 2 whose subject reads $facts, which comes from the host, and convert puppet -class doesn't read facts yet, so on the hosts that take that branch Puppet refuses the whole catalog
```

That might look heavy-handed for one branch. But `fail()` doesn't skip a class: it stops the whole catalog, so on those hosts Puppet applies nothing at all. Guarding the steps with a `when` would apply everything else on exactly the hosts where Puppet applies nothing, so the converter refuses rather than guess.

### Parameters and Hiera

Puppet looks a class parameter up in Hiera before it falls back to the default. `-class` doesn't do that lookup yet, so a step that reads a parameter's default gets a note:

```text
takes $profile::web::version from the class's default; Puppet looks it up in Hiera first, which convert puppet -class doesn't read yet
```

If your Hiera data sets `profile::web::version`, change the step to the value Hiera gives, or read it from the host data [`-hiera`](#hiera-data) writes. A parameter with no default reads from Hiera only, so whatever uses it stays for review.

### Resource defaults

Resource defaults, such as `Package { ensure => latest }`, change resources the converter can't see change. So any resource whose type has resource defaults, set in a class the catalog evaluates or in the main manifest, stays for review, and the reason says where they're set.

The main manifest is `environment.conf`'s `manifest`, or `manifests/` when it sets none: one file, or every `.pp` file in the directory and those below it. More than 1,000 files there is an error.

Code at top scope in the main manifest can change any class's resources, so the converter trusts it only for what's on a short list. These pass, at top scope or inside a `node` block, or an `if`, `unless` or `case` made of them:

- `include`, `contain` and `require`;
- assignments, tests and cases on values that name no type but a data type, such as `Array[String]`, and render no template or `epp`;
- resource defaults, such as `Package { ensure => latest }`, which send only their own type to review, and everything a defined type of that name declares. `Class { }` sends every resource;
- calls to functions known to declare nothing: `lookup`, `hiera`, `hiera_array`, `hiera_hash`, `hiera_include`, `versioncmp`, `each`, `map`, `filter`, `reduce`, `with`, `include`, `contain`, `require`, `notice`, `warning`, `info`, `debug`, `err`, `split`, `join`, `upcase`, `downcase`, `strip`, `regsubst`, `sprintf`, `size`, `length`, `empty`, `keys`, `values`, `merge`, `flatten`, `unique`, `sort`, `pick`, `fqdn_rand` and `defined`, with `=>` only in their arguments.

So the usual layouts convert:

```puppet
node default {
  lookup('classes', Array[String], 'unique').include
}
```

`$classes.each |$c| { include $c }` and `hiera_include('classes')` pass too. A resource default names where it's set:

```text
  modules/ntp/manifests/init.pp line 2, Package[chrony]: may be changed by the resource defaults for Package at manifests/site.pp line 2; convert puppet -class doesn't apply those yet
```

Anything else in the main manifest leaves every resource for review: a resource declaration, `class { }`, a relationship, a collector, an override, `fail()`, a heredoc, and any function not on the list, `create_resources`, `call` and every namespaced function among them. The reason names the statement:

```text
  modules/ntp/manifests/init.pp line 2, Package[chrony]: may be changed by what the converter can't follow: the main manifest's manifests/site.pp line 4 calls mymod::setup, a function the reader doesn't take, in a statement that can declare, override, collect or relate resources
```

A main manifest outside the control repo, or a link out of it, counts as one the converter can't read.

### Secrets in a class

A value read from a variable or a hash key named like a secret, such as `$db_password`, or text that looks like one, such as a URL with a password in it, is marked, and so is anything built from it. A resource that uses a marked value stays for review, and the value never reaches the circuit or the summary. When the secret is in a title, the title shows as `(a title that holds a secret)` in the circuit, the summary and every reason:

```text
  modules/app/manifests/init.pp line 2, Package[(a title that holds a secret)]: has a title that holds a secret, which isn't shown
```

A `fail()` message built from a secret isn't quoted.

### Limits

A control repo is someone else's code, so the converter stops at fixed sizes rather than run out of memory. Past any of these, the catalog converts to nothing, with the reason:

| What | Limit |
| --- | --- |
| Resources and defined type instances | 20,000 |
| Titles, all together | 16 MiB |
| Relationships | 1,000,000 |
| Text built, all together | 16 MiB |

A value past 1 MiB of text, or an array or hash past 100,000 items, leaves what reads it for review. An `environment.conf` larger than 64 KiB is an error.

### What a class leaves for review

Each of these is a `TODO(convert)` line in the circuit and in the summary, with the file, line and reason:

- Every resource type but `package`, `service` and `file`, including `exec`, `user` and `group`, and the `file` attributes and sources the [table](#what-converts) lists.
- Refresh events: a service that `~>`, `notify` or `subscribe` reaches.
- Resources inside a branch on a fact, or on `=~`.
- Resources whose type has resource defaults.
- Every resource, when the main manifest has a statement that isn't on the [list](#resource-defaults).
- A class that `inherits`, or whose body the reader doesn't take, and an instance of a defined type whose definition the reader doesn't take.
- A parameter with no default, which Puppet takes from Hiera.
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

## Placeholders

Hiera picks a node's files with interpolations such as `%{trusted.certname}`. Host data picks a host's files with placeholders such as `{certname}`, filled from the variables you pass to `provider::conn3x::hostdata`. The converter turns these into placeholders and leaves every other interpolation in a path for review:

| In `hiera.yaml` | Placeholder | Filled from [`conn3x_host`](/reference/host-facts) | Fails the plan on |
| --- | --- | --- | --- |
| `%{trusted.certname}` | `{certname}` | Nothing: you pass it, usually `each.key` | |
| `%{facts.os.family}` | `{facts_os_family}` | `os_family`, as `RedHat` or `Debian` | Windows |
| `%{facts.os.name}` | `{facts_os_name}` | `os_id`, as `Debian`, `Ubuntu`, `Rocky`, `AlmaLinux`, `RedHat` or `Fedora` | Any other OS, such as CentOS Stream or Windows |
| `%{facts.os.release.full}` | `{facts_os_release_full}` | `os_version`, on Ubuntu, Rocky Linux, AlmaLinux, RHEL and Fedora | Debian, and any OS not named |
| `%{facts.os.release.major}` | `{facts_os_release_major}` | `os_version`: all of it on Ubuntu, so `24.04`, and the part before the first dot on Debian and the Red Hat family, so `13` or `10` | A host with no `os_version`, such as Debian testing, and any OS not named |
| `%{facts.os.distro.codename}` | `{facts_os_distro_codename}` | `os_codename`, on Debian and Ubuntu | Rocky Linux, AlmaLinux, RHEL, Fedora, and any OS not named |
| `%{facts.os.architecture}` | `{facts_os_architecture}` | `arch`: `amd64` for `x86_64` on Debian and Ubuntu, `x86_64` on the Red Hat family, `aarch64` on both | Any other architecture, such as `i686`, and Windows |
| `%{facts.processors.count}` | `{facts_processors_count}` | `cpus`, as a string | |
| `%{facts.networking.ip}` | `{facts_networking_ip}` | `ipv4` | A host with no default IPv4 route, where `ipv4` is empty and `hostdata` refuses the empty value |

`%{::trusted.certname}`, with the leading colons, reads the same.

Your data files are named the way Puppet spells each fact, so `os/RedHat.yaml`, not `os/redhat.yaml`. `conn3x_host` spells them its own way, which is why each placeholder has an expression to fill it. The comment at the top of `hierarchy.yaml` lists the placeholders your hierarchy uses, each with its expression. Copy them into the `vars` you pass to `provider::conn3x::hostdata`, and change `data.conn3x_host.facts[each.key]` to however your configuration reads the host's facts. Every one has to be set: a placeholder left unset is an error at plan, not a skipped layer.

These are the expressions, as `hierarchy.yaml` writes them:

```hcl
facts_os_family          = { redhat = "RedHat", debian = "Debian" }[data.conn3x_host.facts[each.key].os_family]
facts_os_name            = { almalinux = "AlmaLinux", debian = "Debian", fedora = "Fedora", rhel = "RedHat", rocky = "Rocky", ubuntu = "Ubuntu" }[data.conn3x_host.facts[each.key].os_id]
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

A placeholder's value can hold letters, digits and `_ . @ -` only, which covers certnames such as `web1.example.com`.

:::note[Converted with v0.56.0?]
v0.56.0 named these placeholders `{os_family}`, `{os_id}`, `{os_version}`, `{os_codename}`, `{arch}`, `{cpus}` and `{ipv4}`, the same names as `conn3x_host`'s attributes, and left you to fill them in Puppet's spelling. Pass `conn3x_host`'s values straight through and a host reads `os/redhat.yaml`, misses `os/RedHat.yaml` on a case-sensitive filesystem, and says nothing. Convert again into a new or empty directory to get the `{facts_*}` placeholders and their expressions. A `hierarchy.yaml` you keep from v0.56.0 still works if every value you pass is spelled as Puppet spells it.
:::

## Merges

`lookup_options` comes across as it is when every option it sets is a `merge` of `first`, `unique`, `hash` or `deep`, in the short form (`merge: unique`) or the long one (`merge: { strategy: unique }`). Host data reads these [the way Hiera does](/reference/circuits/hosts#merging-lists-and-maps-across-layers).

These stay for review, and the key merges as `first` until you finish it:

- a key pattern, one that starts with `^`;
- any other option, such as `convert_to`, or a `deep` merge option such as `knockout_prefix`;
- any other merge.

## Secrets

A key whose name or value looks like a secret is never written, and its value never appears in `hierarchy.yaml`, a note or the summary. The checks are the ones [`convert salt -pillar`](/reference/cli/convert-salt#pillar) uses: names such as `root_password`, `api_key` or `db_pass`, and values such as a PEM private key, a URL with a password in it, a crypt hash, or an AWS, GitHub, GitLab or Slack token. A secret nested inside a key leaves out only that part, and a list holding one is left out whole. Each one gets a note that names where it was, so you know what to put back.

Put those in a SOPS-encrypted layer and read them with the ephemeral [`conn3x_hostdata`](/reference/circuits/hosts#encrypted-layers) into a write-only argument. A level that reads hiera-eyaml stays for review for the same reason: the converter can't decrypt it, so the values never come across.

:::caution
Everything else in your Hiera data is written in plain text. That includes any secret whose name and value both slipped past the checks, such as a `seed`, a `pin` or a `license` key. The header of `hierarchy.yaml` says so on every run. Read the data files before you commit them, and move anything sensitive the converter missed into a SOPS layer. New directories under `DIR`, and `DIR` itself when the converter creates it, are readable by you only (`0700`), and every file in them is written as `0600`. If you hand it an empty directory that already exists, that directory keeps the mode it has.
:::

## What stays for review

Each item below goes in `hierarchy.yaml` as a `TODO(convert)` comment and in the summary, with its file, line and reason. Search for `TODO(convert)` to find them all.

- A `hiera.yaml` that isn't version 5, such as a Hiera 3 one.
- A level with hiera-eyaml, or any backend other than `yaml_data` and `json_data`, such as a custom `lookup_key` function.
- A level that names its files with `glob`, `globs`, `uri`, `uris` or `mapped_paths`.
- A level whose path interpolates anything not in the [placeholder table](#placeholders), or whose `datadir` interpolates or points outside the control repo.
- `default_hierarchy`. Hiera reads it only when no other level has the key, and never merges it, and host data has no way to say that.
- A value that interpolates with `%{...}`, such as `"Welcome to %{trusted.certname}"`. The key is left out.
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
  data/common.yaml line 9, key profile::base::banner: interpolates with %{...}, which host data doesn't; the key is left out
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
#   facts_os_family: { redhat = "RedHat", debian = "Debian" }[data.conn3x_host.facts[each.key].os_family]
# TODO(convert): data/common.yaml line 9, key profile::base::banner: interpolates with %{...}, which host data doesn't; the key is left out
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
          facts_os_family = { redhat = "RedHat", debian = "Debian" }[data.conn3x_host.facts[each.key].os_family]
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

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Every resource, or every Hiera key, converted. Notes don't change it. |
| 1 | An error, such as no `CONTROL_REPO`, neither or both of `-class` and `-hiera`, a `-class` name that isn't a class name or isn't in any module on the modulepath, an `environment.conf` over 64 KiB, `-hiera` with no `-out`, an `-out` directory with files in it, a `CONTROL_REPO` that isn't a directory, a control repo with no `hiera.yaml` in it or in any module on its modulepath, or a `hiera.yaml` that isn't valid YAML. |
| 3 | The circuit or the host data was written, and some things are marked `TODO(convert)`. A catalog Puppet refuses exits 3 too, with a circuit that has no steps. |

Exit code 3 lets a CI job fail until nothing is left to finish.
