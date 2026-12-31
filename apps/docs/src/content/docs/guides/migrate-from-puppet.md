---
title: Migrate from Puppet
description: Convert a Puppet control repo into circuits with conn3x convert puppet, from the Hiera data to a second plan with no changes.
---

`conn3x convert puppet` reads a Puppet control repo and writes circuits. It works out each node's classes the way Puppet would, builds each class's catalog, and writes the resources it can prove mean the same thing as steps, in the order Puppet applies them. Everything else stays in the output under a `TODO(convert)` line with the reason, so nothing is lost on the way.

```sh
conn3x convert puppet -inventory inventory.yaml -facts facts.json -out converted/site.tf control-repo
```

```text
Converted 17 resources. 1 thing needs you; each is marked TODO(convert):
  site/profile/manifests/web.pp line 42, circuit profile_web_profile_base, Exec[nginx-ticket-key]: has no unless, onlyif, creates or refreshonly; Puppet runs it on every run, a command step only once
```

No Puppet code runs, and you don't need Puppet, OpenVox or Ruby on the machine. The [command reference](/reference/cli/convert-puppet) has every option and every rule. This page walks one small control repo from its Hiera data to a second plan with nothing left to change.

Converting a whole control repo, and most of what this page shows beyond `package`, `service` and `file`, is new in v0.73.0.

## What you get

- One circuit for each distinct list of classes your nodes get, from the main manifest's node definitions and from Hiera. Nodes with the same list share a circuit.
- Each circuit's `hosts` and `ssh` block, from an OpenBolt `inventory.yaml`, with `become = true`, since the Puppet agent runs as root.
- A step for each resource it can prove, under a `# Puppet: FILE line N, Type[title]` comment, in Puppet's order.
- Handlers for Puppet's refresh events, so a config file that notifies a service restarts it.
- A `when` on each host's facts for a branch on `os.family` and the like, read by a `conn3x_host` data source.
- Hiera values in place: a value every host gets becomes a literal, and one that differs by host is read at plan time from host data.

## The example control repo

The rest of the page uses a small control repo with two profiles, three nodes and three Hiera levels. `environment.conf` sets `modulepath = site:modules:$basemodulepath`, and the main manifest leaves classification to Hiera:

```puppet
# manifests/site.pp
node default {
  lookup('classes', Array[String], 'unique', []).include
}
```

`hiera.yaml` has a level per node, a level per OS family, and a common level:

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

```yaml
# data/common.yaml
---
classes:
  - profile::base
profile::base::admin_packages:
  - git
  - curl
profile::base::motd: "Managed by Puppet. Changes here are overwritten.\n"
profile::web::client_max_body_size: "16m"
```

`data/nodes/web1.example.com.yaml` and `web2.example.com.yaml` each add `profile::web` to `classes`. `data/os/Debian.yaml` sets a different `profile::base::motd`.

`profile::base` installs a few packages, writes `/etc/motd`, and starts chrony, whose unit is `chronyd` on the Red Hat family and `chrony` on Debian:

```puppet
class profile::base (
  Array[String] $admin_packages,
  String $motd,
) {
  $admin_packages.each |$p| {
    package { $p:
      ensure => installed,
    }
  }

  file { '/etc/motd':
    ensure  => file,
    content => $motd,
    owner   => 'root',
    group   => 'root',
    mode    => '0644',
  }

  package { 'chrony':
    ensure => installed,
  }

  if $facts['os']['family'] == 'RedHat' {
    service { 'chronyd':
      ensure => running,
      enable => true,
    }
  } else {
    service { 'chrony':
      ensure => running,
      enable => true,
    }
  }
}
```

`profile::web` sets file defaults, installs nginx, renders a config file from an EPP template that notifies nginx, copies a page from the module's `files/`, adds a `deploy` user with a password hash, and runs an `exec`:

```puppet
class profile::web (
  String $client_max_body_size = '1m',
) {
  File {
    owner => 'root',
    group => 'root',
    mode  => '0644',
  }

  package { 'nginx':
    ensure => installed,
  }

  file { '/etc/nginx/conf.d/tuning.conf':
    ensure  => file,
    content => epp('profile/tuning.conf.epp', { 'client_max_body_size' => $client_max_body_size }),
    require => Package['nginx'],
    notify  => Service['nginx'],
  }

  file { '/var/www/html/index.html':
    ensure => file,
    source => 'puppet:///modules/profile/index.html',
  }

  service { 'nginx':
    ensure => running,
    enable => true,
  }

  user { 'deploy':
    ensure     => present,
    shell      => '/bin/bash',
    managehome => true,
    password   => '$6$rounds=4096$examplesalt$notarealhash',
  }

  package { 'openssl':
    ensure => installed,
  }

  exec { 'nginx-ticket-key':
    command => '/usr/bin/openssl rand -out /etc/nginx/ticket.key 80',
    require => [Package['nginx'], Package['openssl']],
  }
}
```

## Convert the Hiera data

Start with the data, since the classes read it. `-hiera` copies Hiera's layers into a [host data](/reference/circuits/hosts#layered-host-data) directory, which `provider::conn3x::hostdata` reads layer by layer at plan time, as Hiera does. Write it to `hieradata/` beside where the circuits will go, because that's where they look for it:

```sh
conn3x convert puppet -hiera -out converted/hieradata control-repo
```

```text
Converted all 7 Hiera keys.
2 notes on converted steps to act on once, also marked TODO(convert):
  hiera.yaml, global layer: Hiera's global layer, /etc/puppetlabs/puppet/hiera.yaml on the server, isn't in the control repo and isn't read; it comes before the environment's data, so copy any level of it you rely on into the environment's hiera.yaml and convert again
  environment.conf, modulepath: the modules in $basemodulepath, such as /etc/puppetlabs/code/modules, aren't in the control repo, so their Hiera data isn't read
```

Both notes come on every run. If your Puppet server has levels in its global `hiera.yaml` or data in `$basemodulepath`, copy them into the control repo first.

`converted/hieradata/hierarchy.yaml` keeps the levels, highest first, with Hiera's interpolations turned into placeholders. The comment at the top says what to pass for each one:

```yaml
# Pass these to provider::conn3x::hostdata as vars, with data.conn3x_host.facts[each.key] changed to the host's conn3x_host data source:
#   certname: each.key, or what else gives the node's certname, %{trusted.certname}
#   facts_os_family: { redhat = "RedHat", debian = "Debian", suse = "Suse", alpine = "Alpine", arch = "Archlinux" }[data.conn3x_host.facts[each.key].os_family]
hierarchy:
  - "data/nodes/{certname}.yaml"
  - "data/os/{facts_os_family}.yaml"
  - "data/common.yaml"
```

The expression for `facts_os_family` turns `conn3x_host`'s `redhat` into Puppet's `RedHat`, so a host still reads `os/RedHat.yaml`. You won't type these by hand here: the circuits the next steps write already pass them.

A key that looks like a secret, such as `db_password`, never comes across. Put those in a SOPS-encrypted layer, as [Secrets](/reference/cli/convert-puppet#secrets) says. The data files hold everything else in plain text, so read them before you commit them.

## Convert one class

To see what a class turns into before you take on the whole repo, convert it on its own:

```sh
conn3x convert puppet -class profile::base -out converted/base.tf control-repo
```

```text
Converted all 6 resources.
2 notes on converted steps to act on once, also marked TODO(convert):
  hiera.yaml, global layer: Hiera's global layer, /etc/puppetlabs/puppet/hiera.yaml on the server, isn't in the control repo and isn't read; it comes before the environment's data, so copy any level of it you rely on into the environment's hiera.yaml and convert again
  site/profile/manifests/base.pp line 11, File[/etc/motd]: reads content from profile::base::motd in the host data in hieradata/ beside the circuit, as Puppet looks it up in Hiera on each host: write that with conn3x convert puppet -hiera -out hieradata CONTROL_REPO
```

It exits 0, since notes don't count against it. Three things happened that Puppet would do too:

- `$admin_packages` came from `common.yaml`, the same for every host, so the `each` ran at convert time and gave `package_git`, then `package_curl`.
- `$motd` differs by OS family, so the step reads it at plan time from the host data you wrote in the last step.
- The branch on `os.family` became a `when` on each host's facts.

```hcl
  # Puppet: site/profile/manifests/base.pp line 24, Service[chronyd]
  step "service_chronyd" {
    when = lower({ redhat = "RedHat", debian = "Debian", suse = "Suse", alpine = "Alpine", arch = "Archlinux" }[data.conn3x_host.facts[each.key].os_family]) == "redhat"
    service {
      name    = "chronyd"
      state   = "started"
      enabled = true
    }
  }
```

The circuit declares `profile_base_hosts`, `ssh_user` and `ssh_private_key_file` for you to set. Converting the whole repo, next, fills those in from an inventory and covers this class too, so delete `converted/base.tf` before you go on.

## Convert the whole control repo

Puppet has no inventory file: agents check in by certname. The converter reads an [OpenBolt inventory](/reference/cli/convert-puppet#the-inventory), version 2, the nearest thing most Puppet shops keep. A target's name is its certname:

```yaml
# inventory.yaml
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

Hiera here picks levels by certname, which the inventory gives, and by `os.family`, which only the hosts know. `-facts` tells the converter what each host would say. Collect it with `puppet facts show --render-as json` on each host, and put the results in one JSON object by certname:

```json
{
  "web1.example.com": {
    "os": { "family": "RedHat", "name": "Rocky", "release": { "full": "10.1", "major": "10" }, "architecture": "x86_64" },
    "networking": { "ip": "10.0.0.11" }
  },
  "web2.example.com": {
    "os": { "family": "Debian", "name": "Debian", "release": { "full": "13.2", "major": "13" }, "architecture": "amd64" },
    "networking": { "ip": "10.0.0.12" }
  },
  "db1.example.com": {
    "os": { "family": "RedHat", "name": "Rocky", "release": { "full": "10.1", "major": "10" }, "architecture": "x86_64" },
    "networking": { "ip": "10.0.0.21" }
  }
}
```

Then convert:

```sh
conn3x convert puppet -inventory inventory.yaml -facts facts.json -out converted/site.tf control-repo
```

```text
Converted 17 resources. 1 thing needs you; each is marked TODO(convert):
  site/profile/manifests/web.pp line 42, circuit profile_web_profile_base, Exec[nginx-ticket-key]: has no unless, onlyif, creates or refreshonly; Puppet runs it on every run, a command step only once
8 notes on converted steps to act on once, also marked TODO(convert):
  hiera.yaml, Hiera key classes: gave each node its classes when the control repo was converted, from the Hiera levels its certname and facts pick; convert again when the data or a host's facts change, or a host joins
  On 2 resources: Hiera's global layer, /etc/puppetlabs/puppet/hiera.yaml on the server, isn't in the control repo and isn't read; it comes before the environment's data, so copy any level of it you rely on into the environment's hiera.yaml and convert again
    hiera.yaml, circuit profile_base, global layer
    hiera.yaml, circuit profile_web_profile_base, global layer
  On 5 resources: is settled from these facts, the same on every host in them; if a host's facts change, such as after an OS upgrade, or a host that isn't in them joins, convert again
    facts.json, circuit profile_base, Hiera key profile::base::admin_packages
    facts.json, circuit profile_base, Hiera key profile::base::motd
    facts.json, circuit profile_base, $facts["os"]["family"]
    facts.json, circuit profile_web_profile_base, Hiera key profile::web::client_max_body_size
    facts.json, circuit profile_web_profile_base, Hiera key profile::base::admin_packages
  On 2 resources: Puppet fails when the parent directory is missing, as OpenVox did; this step creates it, and any missing above it, with mode 0755.
    site/profile/manifests/web.pp line 14, circuit profile_web_profile_base, File[/etc/nginx/conf.d/tuning.conf]
    site/profile/manifests/web.pp line 21, circuit profile_web_profile_base, File[/var/www/html/index.html]
  site/profile/manifests/web.pp line 26, circuit profile_web_profile_base, Service[nginx]: On the first apply the steps that notify this handler are new to Conn3x, so it runs once even where Puppet would find nothing changed.
  site/profile/manifests/web.pp line 26, circuit profile_web_profile_base, Service[nginx]: Puppet doesn't restart the service when the same run started it, as OpenVox did; the handler still runs then, so that apply restarts it once more.
  site/profile/manifests/web.pp line 31, circuit profile_web_profile_base, User[deploy]: Set password_hash_wo from an ephemeral variable holding the resource's password, which is a crypt hash. It isn't copied here.
  site/profile/manifests/base.pp line 11, circuit profile_web_profile_base, File[/etc/motd]: reads content from profile::base::motd in the host data in hieradata/ beside the circuit, as Puppet looks it up in Hiera on each host: write that with conn3x convert puppet -hiera -out hieradata CONTROL_REPO
```

It exits 3, because the `exec` needs you. `converted/` now holds `site.tf`, the `hieradata/` from before, `files/profile/index.html`, and `templates/profile/tuning.conf.tftpl`, the EPP template rewritten for a [`template`](/modules/template) step.

### How the hosts were grouped

Hiera gave `web1` and `web2` the classes `profile::web` and `profile::base`, in that order, since a `unique` merge takes the highest level first. It gave `db1` only `profile::base`. So there are two circuits:

```hcl
# The class profile::base, which the main manifest gives db1.example.com.
circuit "profile_base" {
  hosts = {
    "db1.example.com" = "10.0.0.21"
  }

  ssh {
    user             = "deploy"
    private_key_file = "~/.ssh/deploy_ed25519"
    become           = true
  }
```

```hcl
# The classes profile::web and profile::base, in that order, which the main manifest gives web1.example.com and web2.example.com.
circuit "profile_web_profile_base" {
  hosts = {
    "web1.example.com" = "10.0.0.11"
    "web2.example.com" = "10.0.0.12"
  }
```

The facts did different work in each. `db1` is the only host in `profile_base`, and it's Rocky Linux, so the branch on `os.family` settled at convert time: that circuit has `service_chronyd` and no `when`, and its `/etc/motd` is the `common.yaml` text, written in. In `profile_web_profile_base`, one host is Rocky Linux and one is Debian, so both services keep their `when`, and `/etc/motd` is read from host data at plan time:

```hcl
  step "file_etc_motd" {
    file {
      path    = "/etc/motd"
      content = provider::conn3x::hostdata("${path.module}/hieradata", { certname = each.key, facts_os_family = { redhat = "RedHat", debian = "Debian", suse = "Suse", alpine = "Alpine", arch = "Archlinux" }[data.conn3x_host.facts[each.key].os_family] }).values["profile::base::motd"]
      owner   = "root"
      group   = "root"
      mode    = "0644"
    }
  }
```

The file's `owner`, `group` and `mode` came from `profile::web`'s `File { }` defaults, applied as Puppet applies them. The template step notifies a handler, and a flush right after `service_nginx` runs it where Puppet would refresh nginx:

```hcl
  step "file_etc_nginx_conf_d_tuning_conf" {
    template {
      destination = "/etc/nginx/conf.d/tuning.conf"
      source      = "${path.module}/templates/profile/tuning.conf.tftpl"
      vars = {
        client_max_body_size = "16m"
      }
      owner = "root"
      group = "root"
      mode  = "0644"
    }
    notify = [handler.service_nginx]
  }
```

Leave out `-facts` and the conversion still works, with two differences in `db1`'s circuit. It keeps both services, each with its `when`. And its `/etc/motd` becomes a plan-time `provider::conn3x::hostdata` read, with its own note, as in the web circuit. Both read the host's facts at plan time. Leave out `-inventory` too, and a node whose classes come from a level picked by certname gets no circuit:

```text
Converted 0 resources. 1 thing needs you; each is marked TODO(convert):
  manifests/site.pp line 1, node default: gets its classes from Hiera's classes, which the level data/nodes/{certname}.yaml sets by the certname of each host, which -inventory names; its nodes aren't in any circuit
```

## Read the review list

The summary has two headings, and only the first changes the exit code.

**Things that need you** are resources the converter didn't write as steps, each with the reason. They're in the circuit too, as a `TODO(convert)` comment in the step's place, so you can find them with a search. Here there's one: an `exec` with no guard. Puppet runs it on every run. A [`command`](/modules/command) step runs once and then only when its guard says so, so the converter won't guess which you meant.

**Notes on converted steps** are steps that converted, where Conn3x and Puppet differ in a way you should know about once. They come on every run, so they don't change the exit code. Here they say:

- Two files' parent directories are created if missing, where Puppet fails.
- nginx's handler runs on the first apply even where Puppet would find nothing changed, and it restarts nginx in the same run that started it, which Puppet doesn't.
- `deploy`'s password hash wasn't copied.
- The class lists, and the values settled from `facts.json`, hold until the data, the facts or the hosts change. Convert again when they do.

The [command reference](/reference/cli/convert-puppet#what-a-class-leaves-for-review) lists every reason a resource can stay for review, with the real reason text for the common ones.

## Finish the TODOs

Work through `TODO(convert)` lines in `site.tf` until the converter would have nothing left to say.

The `exec` makes `/etc/nginx/ticket.key` once, so replace its line with a `command` step guarded by `creates`, under the same `# Puppet:` comment the converter uses:

```hcl
  # Puppet: site/profile/manifests/web.pp line 42, Exec[nginx-ticket-key]
  step "exec_nginx_ticket_key" {
    command {
      command = "/usr/bin/openssl rand -out /etc/nginx/ticket.key 80"
      creates = "/etc/nginx/ticket.key"
    }
  }
```

You could add `creates => '/etc/nginx/ticket.key'` to the `exec` in Puppet instead, and convert again. The converter then writes the step itself, with notes on where it runs differently, such as Puppet's 300-second timeout, and the summary reads `Converted all 18 resources.`

For `deploy`'s password, declare an [ephemeral variable](/reference/circuits/secrets#ephemeral-variables), so the hash is never kept in state, and pass it to [`password_hash_wo`](/modules/user):

```hcl
variable "deploy_password_hash" {
  type      = string
  sensitive = true
  ephemeral = true
}
```

```hcl
  step "user_deploy" {
    user {
      name        = "deploy"
      shell       = "/bin/bash"
      create_home = true

      password_hash_wo = var.deploy_password_hash
    }
  }
```

Give it the hash at plan and apply time, for example as `TF_VAR_deploy_password_hash`. The converter left it out of the circuit on purpose, so it never lands in a file you commit.

Then the notes. The nginx package creates `/etc/nginx/conf.d` on both families. It creates `/var/www/html` on Debian, but not on Rocky Linux, where its pages live in `/usr/share/nginx/html`. So on `web1` the step creates `/var/www/html`, with mode `0755`, where Puppet's `file` resource would fail. If you'd rather it failed, as Puppet does, give the path a [`directory`](/modules/directory) step of its own or change the page's path. Read each note, and delete its `TODO(convert)` line once you've dealt with it, so the next person knows.

## Apply, and check the second plan is empty

Stop the Puppet agent on the hosts before Conn3x takes them over, so the two don't take turns putting things back. Then initialise and plan as with any circuit:

```sh
cd converted
conn3x init
conn3x plan -out tfplan
```

The plan reads each web host's facts first, through `data.conn3x_host.facts`, for the `when`s and the Hiera levels. Then it ends with:

```text
Plan: 31 to add, 0 to change, 0 to destroy.
```

That's 5 for `db1` and 13 for each web host, where `service_chronyd` is planned for `web1` and `service_chrony` only for `web2`, and the nginx restart is a resource of its own. Apply it:

```sh
conn3x apply tfplan
```

```text
Apply complete! Resources: 31 added, 0 changed, 0 destroyed.
```

Now plan again. This is the check that matters: a second plan with changes means a step and the host disagree about what's there, and every apply would fight it.

```sh
conn3x plan -detailed-exitcode
```

```text
No changes. Your infrastructure matches the configuration.
```

It exits 0. On `web2` the `/etc/motd` says `Managed by Puppet on Debian`, from `data/os/Debian.yaml`, and on `web1` and `db1` it's the common text, the files Hiera would have picked.

These hosts were new. Yours already look the way Puppet left them, so to take them over without setting everything up again, add `import = true` to the steps first: see [Adopt servers you already run](/guides/adopt-servers).

## Where Puppet's pieces went

| Puppet | Conn3x |
| --- | --- |
| A node definition, or `lookup('classes')` in one | A circuit for each distinct list of classes, with the hosts that get it. |
| An OpenBolt `inventory.yaml` | Each circuit's `hosts`, and its `ssh` block's `user`, `port` and `private_key_file`. |
| `hiera.yaml` and `data/` | A [host data](/reference/circuits/hosts#layered-host-data) directory that [`provider::conn3x::hostdata`](/reference/circuits/hosts#layered-host-data) reads layer by layer. |
| `%{trusted.certname}`, `%{facts.os.family}` in a level's path | The placeholders `{certname}` and `{facts_os_family}`, filled from `each.key` and `conn3x_host`. |
| `mapped_paths` | A list placeholder such as `{list_facts_services}`, one layer per item of a list you pass. See [mapped_paths](/reference/cli/convert-puppet#mapped_paths). |
| A class parameter Hiera sets | A literal where every host gets the same, else a plan-time read from host data. |
| `if $facts['os']['family'] == 'RedHat'` | A step [`when`](/reference/circuits/steps#when) on the host's facts. |
| `notify`, `subscribe`, `~>` | `notify` on the step, a [handler](/guides/handlers-and-flush), and a flush where Puppet refreshes. |
| `epp()` and `template()` | A [`template`](/modules/template) step and a `.tftpl` file. |
| `exec` with `unless` or `creates`, and `onlyif` alongside one of them | A [`command`](/modules/command) step with `unless` or `creates`. An `exec` with only `onlyif` stays for review. |
| A failed resource | A failed step stops that host. Puppet carries on with whatever doesn't depend on it, and every circuit says so at the top. |

## What it leaves for you

Each of these stays under a `TODO(convert)` line with the reason. The [command reference](/reference/cli/convert-puppet) has the full rules.

- **Resource types it doesn't convert yet,** and attributes it doesn't carry, such as `recurse` on a `file` or `provider` on a `package`.
- **An `exec` with no guard,** or one Puppet would run again on each refresh.
- **A branch on a fact it can't turn into a `when`,** such as `=~`, or one with a class or a relationship inside it, and a per-host Hiera value used anywhere but a file's content or mode and a few attributes like it.
- **Code the reader doesn't take,** such as `map`, a collector or a virtual resource, which sends the whole class to review.
- **Targets it won't log in to:** one with a password or key data in the inventory, which is never copied, or targets in one circuit that log in differently.
- **Anything that holds a secret.** It's never written, and its title isn't shown.
- **A catalog Puppet refuses,** such as a dependency cycle or a `fail()` it reaches, which converts to no steps at all.

The command exits 3 while anything is left, so you can run it in CI until the count reaches zero. Coming from Ansible instead? See [Migrate from Ansible](/guides/migrate-from-ansible).
