---
title: conn3x convert puppet
description: Convert a Puppet control repo's Hiera data into host data that provider::conn3x::hostdata reads layer by layer, as Hiera does.
---

`conn3x convert puppet -hiera` copies a control repo's Hiera 5 data into a [host data](/reference/circuits/hosts#layered-host-data) directory. What comes across is the layers, not one flattened answer per node, so the lookup still happens at plan time and each value comes from the level Puppet would take it from. A key the converter can't carry over exactly stays out of the output, with a `TODO(convert)` line that says why, for you to finish by hand.

It reads no Puppet code. Classes, resources and manifests don't convert yet; until they do, your own modules run as `script` steps.

This command is Conn3x only, and new in v0.56.0.

## Usage

```sh
conn3x convert puppet -hiera -out DIR CONTROL_REPO
```

`CONTROL_REPO` is an environment directory, the one with `hiera.yaml`, `data/` and usually `environment.conf` in it. Options can come before or after it.

The converter reads Hiera's layers in the order Hiera does:

1. The environment's `hiera.yaml`.
2. The `hiera.yaml` of each module on the environment's modulepath. That's the `modulepath` in `environment.conf`, or `modules:$basemodulepath` when it sets none. A module without its own `hiera.yaml` adds no layer, and where two modulepath directories hold a module of the same name, the first one wins, as in Puppet.

Each level's `path`, or each of its `paths`, becomes one line of `hierarchy.yaml` in `DIR`, highest priority first. Every data file that level would read is written at its path in the control repo, so `data/nodes/web1.example.com.yaml` lands at `DIR/data/nodes/web1.example.com.yaml`. A `hiera.yaml` with no `hierarchy` gets Hiera's own default, one level reading `common.yaml` in the datadir. A `json_data` level's files stay JSON, at the same paths, and host data reads them as it reads YAML.

The summary goes to standard error, and nothing goes to standard output.

## Options

| Option | Description |
| --- | --- |
| `-hiera` | Convert the control repo's Hiera data only. Required: it's the only part of Puppet the command converts today. |
| `-out=DIR` | The directory to write the host data to. Required. It has to be new or empty, so nothing already in it gets replaced. |

## Placeholders

Hiera picks a node's files with interpolations such as `%{trusted.certname}`. Host data picks a host's files with placeholders such as `{certname}`, filled from the variables you pass to `provider::conn3x::hostdata`. The converter turns these into placeholders and leaves every other interpolation in a path for review:

| In `hiera.yaml` | Placeholder |
| --- | --- |
| `%{trusted.certname}` | `{certname}` |
| `%{facts.os.family}` | `{os_family}` |
| `%{facts.os.name}` | `{os_id}` |
| `%{facts.os.release.full}` | `{os_version}` |
| `%{facts.os.distro.codename}` | `{os_codename}` |
| `%{facts.os.architecture}` | `{arch}` |
| `%{facts.processors.count}` | `{cpus}` |
| `%{facts.networking.ip}` | `{ipv4}` |

`%{::trusted.certname}`, with the leading colons, reads the same. The comment at the top of `hierarchy.yaml` lists the placeholders your hierarchy uses, and you pass every one of them: a placeholder left unset is an error at plan, not a skipped layer.

Pass each fact the way Puppet spells it, because that's how your data files are named. A file named `os/RedHat.yaml` needs `os_family = "RedHat"`. The placeholder names match [`conn3x_host`](/reference/host-facts)'s attributes, but the values don't always: `conn3x_host` gives `os_family` as `redhat`, for one. Hand that straight to the function and, on a filesystem that cares about case, the layer's file isn't found and the layer is skipped without an error. Check each value against what Puppet reports for the fact before you wire one to the other.

A placeholder's value can hold letters, digits and `_ . @ -` only, which covers certnames such as `web1.example.com`.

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
# Pass these to provider::conn3x::hostdata:
#   certname: the node's certname, %{trusted.certname}
#   os_family: the fact os.family, as Puppet spells it
# TODO(convert): data/common.yaml line 9, key profile::base::banner: interpolates with %{...}, which host data doesn't; the key is left out
# TODO(convert): hiera.yaml, global layer: Hiera's global layer, /etc/puppetlabs/puppet/hiera.yaml on the server, isn't in the control repo and isn't read; it comes before the environment's data, so copy any level of it you rely on into the environment's hiera.yaml and convert again
# TODO(convert): environment.conf, modulepath: the modules in $basemodulepath, such as /etc/puppetlabs/code/modules, aren't in the control repo, so their Hiera data isn't read
# TODO(convert): data/common.yaml line 8, key profile::base::root_password: looks like a secret, so it's left out; put it in a SOPS-encrypted layer and read it through the ephemeral conn3x_hostdata into a write-only argument
# TODO(convert): modules/ntp/data/common.yaml line 5, key profile::base::timezone: is left out: Hiera reads module ntp's data only for keys that start with ntp::
hierarchy:
  - "data/nodes/{certname}.yaml"
  - "data/os/{os_family}.yaml"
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

A circuit reads it with `provider::conn3x::hostdata`, passing the certname and Puppet's spelling of the OS family. Provider functions need `conn3x` in `required_providers`:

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
  # Each host's os.family, spelled as Puppet spells it.
  os_family = {
    "web1.example.com" = "RedHat"
  }
}

circuit "base" {
  hosts = {
    "web1.example.com" = "10.0.0.11"
  }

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
          certname  = each.key
          os_family = local.os_family[each.key]
        }).values["ntp::servers"] : "server ${s} iburst\n"
      ])
    }
  }
}
```

For `web1.example.com`, the function gives:

| Key | Value | From |
| --- | --- | --- |
| `profile::base::timezone` | `"Europe/London"` | `data/nodes/web1.example.com.yaml` |
| `profile::base::admins` | `["bob", "alice"]` | `data/nodes/web1.example.com.yaml`, `data/common.yaml` |
| `profile::base::packages` | `["chrony", "policycoreutils-python-utils"]` | `data/os/RedHat.yaml` |
| `ntp::servers` | `["0.pool.ntp.org", "1.pool.ntp.org"]` | `modules/ntp/data/common.yaml` |

The timezone comes from the node file, not the module's stray one, and `admins` builds up across layers because `lookup_options` came across.

## How it's checked

A test fixture with three nodes, two modules and every merge kind is put to OpenVox 9.5.0's own `puppet lookup`, key by key, on Debian 13 and on Rocky Linux 10. The host data the converter writes from the same fixture has to give the same answer for every key, apart from the ones it leaves out and says so.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Every Hiera key converted. Notes don't change it. |
| 1 | An error, such as no `CONTROL_REPO`, no `-hiera`, no `-out`, an `-out` directory with files in it, a `CONTROL_REPO` that isn't a directory, a control repo with no `hiera.yaml` in it or in any module on its modulepath, or a `hiera.yaml` that isn't valid YAML. |
| 3 | The host data was written, and some things are marked `TODO(convert)`. |

Exit code 3 lets a CI job fail until nothing is left to finish.
