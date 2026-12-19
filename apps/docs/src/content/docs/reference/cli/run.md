---
title: conn3x run
description: Run one command or one module on the hosts in an inventory that a pattern matches, without a circuit and without state.
---

`conn3x run` is for the jobs that don't belong in a circuit: check a service on every web server, restart nginx after a certificate renews, see which hosts still have an old package. It's Ansible's ad-hoc mode, `ansible webservers -m service -a "name=nginx state=restarted"`, reading the same inventory. New in v0.16.0.

This command is Conn3x only.

## Usage

```sh
conn3x run -i <INVENTORY> [options] <PATTERN> -a <COMMAND>
conn3x run -i <INVENTORY> [options] <PATTERN> -m <MODULE> -a <NAME=VALUE ...>
conn3x run -i <INVENTORY> [options] <PATTERN> -task <FILE> [-a <NAME=VALUE ...>]
conn3x run -i <INVENTORY> [options] <PATTERN> -plan <FILE> [-a <NAME=VALUE ...>]
```

## Examples

Check nginx on every web server except `web3`:

```sh
conn3x run -i hosts.ini 'web*:!web3' -a 'systemctl is-active nginx'
```

```text
web1 | changed
  active
web2 | changed
  active
```

Restart it on the web servers in Europe, as root:

```sh
conn3x run -i hosts.ini 'webservers:&eu' -a 'systemctl restart nginx' -become
```

Make sure it's running and starts at boot, which changes only the hosts where it isn't:

```sh
conn3x run -i hosts.ini webservers -m service -a 'name=nginx state=started enabled=true' -become
```

See which hosts are missing a package, without installing it:

```sh
conn3x run -i hosts.ini all -m package -a 'name=htop' -check
```

```text
db1 | ok
web1 | would change
web2 | ok
```

## Hosts

`-i` names an Ansible inventory, INI, YAML or JSON. Since v0.50.0, a JSON file, or a file with no extension that holds a YAML mapping, is read as YAML, as Ansible's yaml plugin reads it; before, both were read as INI. Conn3x reads it as [`provider::conn3x::inventory`](/reference/circuits/hosts#from-an-ansible-inventory) does: each host's address from `ansible_host`, and `ansible_port`, `ansible_user` and `ansible_ssh_private_key_file` where they're set, with the `group_vars/` and `host_vars/` directories beside it. Since v0.28.0 it also reads the older names, `ansible_ssh_host`, `ansible_ssh_port`, `ansible_ssh_user` and `ansible_private_key_file`, which generated inventories still use. When a host sets both names of a pair, the one Ansible's ssh plugin reads last wins: `ansible_ssh_host` over `ansible_host`, for example.

Since v0.50.1, an INI host line ends at a `#` that starts a word, as in Ansible, so `web1 ansible_host=192.0.2.10  # was 192.0.2.99` connects to 192.0.2.10. A quoted `#`, or one inside a value such as `a=b#c`, stays part of the value. A word after the host name without `=` is an error that names the line, and a host written `web2:2222` or `[2001:db8::2]:2222` gets that port as `ansible_port`, unless the line sets `ansible_port` itself. Before, the text after a `#` was read as more host variables, a word without `=` was dropped, and the port stayed part of the name.

Since v0.51.0, `-i` takes a directory too, as `ansible -i inventory/` does: every inventory file in it, and in folders under it, is read into one, as [the inventory function](/reference/circuits/hosts#from-an-ansible-inventory) reads one.

Since v0.50.0, `-i` also takes a comma-separated list of hosts instead of a file, as `ansible -i` does. A trailing comma makes a single host a list, and a port goes after a colon, with an IPv6 address in brackets. `-user`, `-port` and `-private-key-file` give the rest of the connection.

```sh
conn3x run -i 'web1,web2:2222,[2001:db8::1]:2222' all -a uptime
conn3x run -i 'web1,' all -m facts -user deploy
```

Hosts run in the order the inventory lists them, since v0.50.0, so `-batch-size`'s first batch is the first hosts in the file, the way Ansible's `serial` picks them. Before, they ran in name order. A host with no user from the inventory or `-user` stops the run before any host runs, with a message saying to set `ansible_user` or pass `-user`.

Since v0.28.0, `ansible_connection` picks how a host is reached, as in Ansible:
- `local` (or `ansible.builtin.local`) runs on this machine, as you, with no SSH. It can't become root, so a `local` host with `ansible_become`, or a run with `-become`, is refused before anything runs.
- `docker` and `podman` (or `community.docker.docker` and `containers.podman.podman`) run in the container through the engine's exec. The container's name comes from `ansible_docker_host` or `ansible_podman_host`, then `ansible_host`, then the host's inventory name. Become carries over.
- `ssh`, `smart`, or no `ansible_connection` at all, means SSH, as before. Any other value stops the run with a message naming it.

Since v0.51.0, `conn3x run localhost` works with any inventory, as `ansible localhost` does. When the pattern is exactly `localhost`, `127.0.0.1` or `::1` and the inventory has no host by that name, Conn3x runs on a made-up host of that name with `ansible_connection=local`. It isn't part of `all`. An inventory that names `localhost` itself is used as written.

Since v0.27.0, `ansible_become` runs that host's commands as root, as `-become` does for every host. It takes Ansible's true values, such as `true`, `yes` and `1`. Become goes through sudo only, so an `ansible_become_method` other than `sudo` stops the run before anything runs. Since v0.51.0, an `ansible_become_user` other than `root` runs `-a`'s command as that user, as `-become-user` does. Since v0.53.0 it also sets `user` on `-m command`, `pip` and `gem`; with any other module, `-task` or `-plan` it still stops the run.

A host behind AWS Session Manager or Google Cloud IAP takes its proxy the way Ansible's do, since v0.20.0: `-o ProxyCommand=...` in `ansible_ssh_common_args` or `ansible_ssh_extra_args`. It runs without a shell, so a pipe or a `$` in it is refused.

```ini
[private]
i-0abc123 ansible_user=ec2-user ansible_ssh_common_args='-o ProxyCommand="aws ssm start-session --target %h --document-name AWS-StartSSHSession --parameters portNumber=%p"'
```

### From an inventory script

Got an old `ec2.py`, a CMDB export, or twenty lines of Python that ask an internal API for your hosts? Since v0.56.0, point `-i` at it and keep it as it is. Conn3x runs it as `ansible -i` does.

```sh
conn3x run -i inventory/cmdb.py webservers -a uptime
```

The script runs with `--list`, and Conn3x reads the JSON it prints the way ansible-core's script plugin reads it: each key a group, with `hosts`, `vars` and `children`, and each host's variables under `_meta.hostvars`. Leave `_meta` out and the script runs again once a host, with `--host <name>`, as in Ansible. On a few hundred hosts that's a few hundred runs, so print `_meta` if you can. The `group_vars/` and `host_vars/` beside the script still apply, and an executable file inside an inventory directory runs too.

A script is what Ansible calls one: a file with its execute bit set. It runs by its full path, with no shell in between and nothing on standard input. Before each one runs, Conn3x prints `Running inventory script <path>` to standard error. If it exits non-zero, takes more than 60 seconds, prints more than 64 MiB, or prints anything but a JSON object, the run stops before any host, with the script's exit code and the first lines of its standard error. A timeout ends whatever the script started, too. What it never shows is a variable's value, since a script's variables often hold passwords. And a file that has the execute bit but isn't a program at all, such as an INI file somebody ran `chmod +x` on, still reads as INI.

The script runs as you, with your environment, so trust it as you'd trust `ansible -i` with it. That goes double for a directory: `-i inventory/` runs every executable file in it and in the folders under it. Point it only at a directory you trust, and look before you point it at one you've just cloned. Two places don't run scripts at all. Windows has no execute bit to say which files are programs, and Ansible doesn't run there either, so on Windows a script is an error that says so. [`provider::conn3x::inventory`](/reference/circuits/hosts#from-an-ansible-inventory) doesn't run one anywhere, because its path comes from configuration you may not have written.

### From your circuits

Since v0.20.0, `-circuits DIR` takes the hosts from the circuits you already have instead, so there's no inventory to keep beside them. Each circuit is a group named after it, and each host keeps the circuit's `ssh` settings, with its host object's own `user`, `port` or `private_key_file` over them:

```
conn3x run -circuits . web -a 'systemctl status nginx'
conn3x run -circuits . 'web,db' -m package -a 'name=htop'
```

It reads the values as written. A circuit whose `hosts` or `ssh` settings need a variable, a local or a function to work out, such as `hosts = var.hosts`, is an error that says so; keep an inventory with `-i` for those for now. So is a host that two circuits reach in different ways. `ssh` settings past `user`, `port`, `private_key_file`, `known_hosts_file`, `host_key`, `become`, `timeout` and `proxy_command`, such as `jump_hosts`, aren't carried over yet, and naming one is an error.

The pattern is the one [`-limit`](/reference/cli/plan#-limit) takes: names and globs split by `,` or `:`, `!` in front to leave hosts out, `&` to narrow, and `~` for a regular expression. Here it also matches group names, as Ansible's does, so `webservers:&eu` is the hosts in both groups, and `all` is every host. A term with `=` in front, such as `=web1`, matches only the host with that name, never a group. New in v0.25.0.

Since v0.17.0 a group takes a subscript too, to pick hosts by their place in it, counted as current Ansible counts them: from 0, both ends included, negative from the end, in the order the inventory lists them. Before v0.53.0 a range left its end out, so `webservers[0:2]` picked two hosts, not three; check any `-limit` or `hosts` with a range when you upgrade.

| Pattern | Picks |
| --- | --- |
| `webservers[0]` | the first host in `webservers` |
| `webservers[-1]` | the last |
| `webservers[0:2]` | the first three |
| `webservers[1:]` | every host but the first |
| `all[:2]` | the first three hosts in the inventory |

A group's own hosts come before its children's. A name in brackets that isn't a group stays a glob, so `web[0]` is a host called `web0`.

## Commands and modules

Without `-m`, `-a` is a command, run through the host's shell, and its output is printed under the host's line. A command always runs, so it always reports `changed`, or `failed` when it exits nonzero.

With `-m`, it's any module a step can use, such as `service`, `package`, `file` or `windows_service`. `-a` holds its arguments as `NAME=VALUE`, split as a shell would split them, so quote a value with spaces. Values are read as in [`conn3x generate step`](/reference/cli/generate-step): as written for a string argument, and as HCL otherwise, such as `uid=1000` or `groups=["ops"]`. `-m file` also takes `src=PATH`, a text file on this machine to send as the content, as Ansible's `-m copy` does.

Since v0.51.0, `{{ name }}` in `-a`, or in a module's `NAME=VALUE` values, is filled in from each host's variables, as Ansible fills it in: `-a 'rm -rf /srv/{{ app }}/cache'` runs with that host's `app`. `inventory_hostname` and `inventory_hostname_short` work too. A host without the name fails with `app is undefined`, and the others run. Without `-m`, `-a` runs through the host's shell, so a value is spliced in as shell text, as with `ansible -m shell`: write `{{ app | quote }}` to keep a value with spaces or a `;` as one word, as Ansible's `quote` filter does. Apart from `quote`, only plain names are filled in. Another filter such as `{{ app | upper }}`, an expression, or a `{% %}` statement stops the run before any host, rather than being sent as typed. To send braces to the host, as in `docker ps --format '{{.Names}}'`, wrap them as Ansible does: `'{% raw %}{{.Names}}{% endraw %}'`. Before v0.51.0, braces were sent as typed.

`-m facts` reads each host's facts, the ones a [`conn3x_host`](/reference/host-facts) data source reads, as `ansible -m setup` does, and changes nothing: `web1 | os_family=redhat os_id=rocky os_version=10.0 os_codename="" service_manager=systemd arch=x86_64 cpus=2 memory_mb=3952 ipv4=10.0.0.5`. `-a 'filter=os_*,arch'` keeps the facts matching those globs. With `-json`, each host's object has them as `facts`, numbers as numbers. `-m setup` says to use `-m facts`. Since v0.28.0.

A module does exactly what it does in a step. Conn3x reads the host as a refresh would and plans again from what it found. If that plan changes nothing, the host is `ok` and nothing runs. Otherwise the module applies and the host is `changed`. A module's own checks and refusals still apply. A `command` with `creates`, `removes` or `unless` is skipped the same way.

## Tasks

When the same few steps keep coming up together, put them in a task file and run them with `-task`. Each host runs the steps in order. A host that fails a step stops there, and the other hosts carry on.

```hcl title="deploy.task.hcl"
task "deploy" {
  param "version" {}
  param "port" {
    default = 8080
  }

  step "pkg" {
    package {
      name = "myapp-${param.version}"
    }
  }

  step "config" {
    file {
      path    = "/etc/myapp.conf"
      content = "port = ${param.port}\nzone = ${host.vars.zone}\n"
    }
  }

  step "start" {
    service {
      name  = "myapp"
      state = "started"
    }
  }
}
```

```sh
conn3x run -i hosts.ini webservers -task deploy.task.hcl -a 'version=1.4.2' -become
```

```text
web1 | changed
  pkg: changed
  config: changed
  start: ok
web2 | ok
  pkg: ok
  config: ok
  start: ok
```

A host is `changed` when any of its steps changed, and `failed` when one failed. Its lines stop at the failed step, with the module's error.

A file holds one `task` block. Inside it:

- `param "NAME"` declares a param. One without a `default` is required. `-a` gives them as `NAME=VALUE`, and naming a param the task doesn't declare is an error.
- `step "NAME"` holds exactly one module block, the same blocks a circuit's steps use, with the same `ok` and `changed` as `-m`. Step names are unique. Since v0.19.0, a module's nested blocks work too, such as a `crontab` step's `job` blocks. The `ssh` block is the one exception: it comes from the inventory and the flags.

A step's arguments are expressions that can read `param.NAME`, `host.name` (the inventory name), and `host.vars`, the inventory's variables for the host. Vault-encrypted values are left out of `host.vars`. The functions `upper`, `lower`, `join` and `format` are there too.

`-check` runs every step in check mode. With `-json`, each host's object has `host`, `status`, and `steps`, a list with each step's `step`, `status`, `error`, `stdout` and `stderr`.

## Plans

A release is rarely one task on one set of hosts. Migrate the database on one host, then deploy to the web servers: that's a plan. `-plan` runs a plan file's runs in order, each a task on its own hosts, the job a Bolt plan does.

```hcl title="release.plan.hcl"
plan "release" {
  param "version" {}

  run "migrate" {
    task   = "tasks/migrate.task.hcl"
    hosts  = "db[0]"
    params = { version = param.version }
  }

  run "deploy" {
    task   = "tasks/deploy.task.hcl"
    hosts  = "web"
    params = { version = param.version }
  }
}
```

```sh
conn3x run -i hosts.ini all -plan release.plan.hcl -a 'version=1.4.2' -become
```

```text
== migrate: task migrate, 1 host(s)
db1 | changed
  schema: changed
== deploy: task deploy, 2 host(s)
web1 | changed
  pkg: changed
web2 | changed
  pkg: changed
```

Each `run` takes three arguments:

- `task`, the task file, relative to the plan file.
- `hosts`, a host pattern as `run` takes one. It can use `param.*`.
- `params`, an object of the task's params. It can be left out when the task's params all have defaults.

Before anything runs, Conn3x works out every run's hosts and params, so a typo in the last run stops the plan before the first one touches a host. If any host fails in a run, the plan stops there, the runs after it say `skipped`, and the exit code is 2. The command's own PATTERN narrows every run: `web` runs just the runs' web hosts, and `all` leaves each run's pattern as written. With `-json`, every host's object carries its `run`, and a skipped run prints `{"run": "deploy", "status": "skipped"}`.

A run's params can read what the runs before it did, as `run.NAME.HOST.STEP.stdout`, with `stderr` and `status` beside it, so a deploy can take the schema version a migration printed. `trimspace` takes a command's newline off. Params that read `run` are checked for their names before anything runs and evaluated just before their run. `hosts` has to be known from the start, so it can't read `run`. Since v0.19.0.

```hcl
run "deploy" {
  task   = "tasks/deploy.task.hcl"
  hosts  = "web"
  params = { schema = trimspace(run.migrate.db1.schema.stdout) }
}
```

## Options

| Option | Description |
| --- | --- |
| `-i`, `-inventory` | The inventory file, directory or [script](#from-an-inventory-script), or a comma-separated host list such as `web1,web2,`. This or `-circuits`. |
| `-circuits` | A directory whose circuits to take hosts from, instead of an inventory. Since v0.20.0. |
| `-m` | The module to run. Without it, `-a` is a command. |
| `-task` | A task file to run, instead of `-m`. |
| `-plan` | A plan file to run, instead of `-m` or `-task`. |
| `-a` | The command, the module's arguments, or the task's or plan's params. |
| `-become` | Run as root through `sudo`, as `become` in a circuit's ssh block. |
| `-become-user` | Run `-a`'s command as this user, through `runuser`, where the inventory doesn't set `ansible_become_user`, which wins as it does in Ansible. Implies `-become`, since `runuser` needs root. Since v0.53.0 it also sets `user` on `-m command`, [`pip`](/modules/pip) and [`gem`](/modules/gem), unless `-a` gives one; `gem` needs `user_install=true` with it. With other modules, `-task` or `-plan` it's refused, and so is a host's `ansible_become_user`. Since v0.51.0; before, `ansible_become_user` stopped every run. |
| `-become-password-file` | A file holding sudo's password, for hosts where sudo asks for one, as `become_password_file` in a circuit's ssh block. Used only with `-become` or an inventory's `ansible_become`. The password goes to sudo on stdin, never on the command line or in `-json` output. |
| `-vault-password-file` | A file holding the Ansible Vault password. With it, the inventory's vars files encrypted with `ansible-vault`, its inline `!vault` values, and an inventory file encrypted whole are decrypted, as `ansible --vault-password-file` decrypts them. Without it, `$ANSIBLE_VAULT_PASSWORD_FILE` is read; with neither, encrypted values are left unset, with a warning naming each file. The file is read whole, trimmed, and mustn't be empty. An executable file, which Ansible would run as a script, is refused. A wrong password stops the run and names the file. Since v0.51.0. |
| `-vault-id` | A vault password as `LABEL@FILE`, or `FILE`, as `ansible --vault-id`. Repeat it for an inventory encrypted with more than one password, such as `-vault-id dev@dev.pass -vault-id prod@prod.pass`. The passwords from `$ANSIBLE_VAULT_IDENTITY_LIST` come first, then each `-vault-id`, then `-vault-password-file`, and each is tried in that order, as ansible-core does by default; a vault none of them opens names its label. `prompt` is refused, as an executable file is. Since v0.53.0. |
| `-check` | Say what would change, and change nothing. A command reports `would change`. |
| `-e`, `-extra-vars` | A variable for every host, above anything the inventory sets: `NAME=VALUE` pairs, `@FILE` of YAML or JSON, or a JSON object such as `'{"ansible_port": 2222}'`. Repeat it for more; a later one wins. Use it to log in as someone else for one run, `-e ansible_user=bob`, where `-user` loses to the inventory's `ansible_user`, as Ansible's `-u` does. Each value is a single value, not a list or map. Since v0.51.0. |
| `-user` | The user to log in as, where the inventory doesn't set `ansible_user`. |
| `-port` | The SSH port, where the inventory doesn't set `ansible_port`. Since v0.50.1, a port outside 1-65535 stops the run before any host, with exit code 1. |
| `-private-key-file` | The key to log in with, where the inventory doesn't set one. Defaults to the SSH agent. |
| `-password-file` | A file holding the login password, where the inventory doesn't set `ansible_password`, `ansible_ssh_pass` or `ansible_ssh_password`. Keys are tried first, and the password is sent only if a host still asks. The file is checked before any host is reached: outside Windows it must be yours alone and not a symlink. See [Password logins](/reference/circuits/ssh#password-logins). Since v0.61.0. |
| `-task-timeout` | How many seconds each host's command, module or task may run once it's connected, as `ansible --task-timeout`. A host that runs out fails with `timed out after N seconds`, and the command ends with it, over SSH and on a local host alike. `0`, the default, is no limit. Since v0.51.0. |
| `-timeout` | How many seconds to keep trying a host that isn't answering, where the inventory doesn't set `ansible_ssh_timeout`. Defaults to 10, as Ansible's does. With `-circuits`, a circuit's own `timeout` wins, and one with none keeps the ssh block's 3 minutes unless you give `-timeout`. Since v0.51.0; before, every host got the 3 minutes, so one that was down held up the whole report. |
| `-known-hosts-file` | The known_hosts file to check hosts against. Defaults to `~/.ssh/known_hosts`. |
| `-forks` | How many hosts to run on at once. Defaults to 10. Since v0.50.1, a value below 1 stops the run before any host, with exit code 1; before, it ran one host at a time. |
| `-batch-size` | Run on this many hosts at a time, or a percentage of the hosts the pattern matches, such as `20%`, rounded down, as Ansible's `serial` does, starting the next batch once a batch is done. Since v0.19.0. Since v0.54.0, percentages round down, where before they rounded up, and it takes a comma list too, read as [apply's](/reference/cli/apply#batches-that-widen) and as Ansible's `serial: [1, 5, "50%"]`: `-batch-size 1,5,50%` runs on one host first, then five, then half the hosts at a time, the last size repeating until no host is left. A bad item is refused before any host runs, naming its place: `-batch-size: item 2: "0" isn't a number of hosts`. |
| `-max-failures` | With `-batch-size`, how many hosts may fail before no more batches start. Defaults to 0. The hosts never reached say `skipped`, with the reason, and the exit code is 2. Since v0.54.0 it counts as [apply's](/reference/cli/apply#when-a-rollout-stops) does: it takes a percentage too, such as `10%`, of the batch that ran, rounded down, counting the hosts failed in batches before it, and a batch whose every host failed stops the run whatever `-max-failures` says. So a failed canary stops there: `-batch-size 1 -max-failures 1` used to go on to the next host, and now skips the rest with `skipped: every host in batch 1 failed`. |
| `-json` | Print one JSON object per host, with `host`, `status`, `error`, `stdout` and `stderr`, for scripts. `status` is `ok`, `changed`, `would change`, `failed`, `unreachable` or `skipped`. |
| `-list-hosts` | Print the hosts the pattern matches, as `ansible --list-hosts` does, and connect to none of them: `  hosts (2):` and a name per line, or with `-json` an array of names. With `-plan`, each run's hosts. A pattern that matches nothing prints `hosts (0)`. Since v0.28.0. |

Each host is checked against known_hosts, as a plan checks it: an unknown host key fails that host. Nothing is written to state or to the working directory.

## Coming from `ansible`

The ad-hoc flags of `ansible` (ansible-core 2.22) and the `conn3x run` flag that does the same job:

| `ansible` | `conn3x run` |
| --- | --- |
| `-i`, `--inventory` | `-i`, `-inventory`, or `-circuits DIR` to take hosts from your circuits |
| `-i 'web1,web2,'` (a host list) | `-i 'web1,web2,'` (ports too: `web1:2222`) |
| `-m`, `-a` | `-m`, `-a`. Some module names differ: `-m setup` is `-m facts` |
| `-u`, `--user` | `-user` |
| `--private-key` | `-private-key-file` |
| `-b`, `--become` | `-become` (sudo to root only) |
| `--become-password-file` | `-become-password-file` |
| `--connection-password-file`, `--conn-pass-file` | `-password-file` |
| `-c`, `--connection` | `-connection` |
| `-k`, `--ask-pass` | not yet: use `-password-file` |
| `-K`, `--ask-become-pass` | not yet: use `-become-password-file` |
| `--become-user` | `-become-user`, for `-a` commands only, so far |
| `--become-method` | not yet: Conn3x becomes root with sudo |
| `-f`, `--forks` | `-forks` |
| `-C`, `--check` | `-check` |
| `--list-hosts` | `-list-hosts` |
| `-l`, `--limit` | the pattern itself, such as `'webservers:&eu'` |
| `-T`, `--timeout` | `-timeout` |
| `--vault-password-file`, `--vault-pass-file` | `-vault-password-file` |
| `-J`, `--ask-vault-pass` | not yet: use `-vault-password-file` |
| `--vault-id` | `-vault-id` (since v0.53.0) |
| `-e`, `--extra-vars` | `-e`, `-extra-vars` (single values only) |
| `--task-timeout` | `-task-timeout` |
| `-o`, `-t`, `-B`, `-P`, `-D`, `-v`, `-M`, `--playbook-dir`, `--flush-cache`, `--ssh-common-args`, `--ssh-extra-args`, `--scp-extra-args`, `--sftp-extra-args` | not yet |

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | It ran on every host it matched, and none failed. |
| 1 | An error before any host ran, such as a bad pattern, an unknown module, or a pattern that matches nothing. Since v0.50.0, a mistyped `-m` or `-a` argument name gets a did-you-mean, and an Ansible module name such as `ansible.builtin.apt` or `get_url` names the Conn3x module to use. |
| 2 | At least one host failed, and none was unreachable. |
| 4 | At least one host was unreachable: Conn3x couldn't connect to it or log in, and it says `unreachable` rather than `failed`, as Ansible says `UNREACHABLE!`. It wins over 2, as in `ansible`. Since v0.51.0; before, such a host said `failed` and the run exited 2. Unreachable hosts count towards `-max-failures`. |

## Not yet

Arista EOS modules don't run here: their lines wait in a config session for a circuit's commit, and `conn3x run` has no circuit.

Junos and VyOS steps do run, with `-m` or in a task. Each step commits on its own, with the same confirm wait a circuit's commit has, so a task with five router steps commits five times. If you want them in one commit, put them in a circuit.
