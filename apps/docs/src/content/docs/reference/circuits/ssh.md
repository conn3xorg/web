---
title: The ssh block
description: Every argument of a circuit's ssh block and its default, how host objects and SSH config files override it, jump hosts, host key checking, and sudo.
---

Every circuit has exactly one `ssh` block. It says how Conn3x logs in to the circuit's hosts. Each host's address comes from [`hosts`](/reference/circuits/hosts), so the block has no `host` argument; setting one is an error.

```hcl
circuit "web" {
  hosts = {
    web1 = "203.0.113.10"
    web2 = "203.0.113.11"
  }

  ssh {
    user             = "deploy"
    private_key_file = "~/.ssh/id_ed25519"
    become           = true
    timeout          = "5m"
  }
}
```

Conn3x uses SSH and nothing else. By default, it installs nothing on the hosts. Each host needs an SSH server, `/bin/sh`, and `sudo` (or `doas` or `su`, with `become_method`) if you set `become`.

## Arguments

| Argument | Type | Default | Description |
| --- | --- | --- | --- |
| `user` | string | None | The user to log in as. Required, unless `ssh_config_file` sets `User` for the host. |
| `port` | number | `22` | The SSH port, from 1 to 65535. |
| `private_key_file` | string | The SSH agent | Path to a private key file. When unset, Conn3x uses the keys in the agent at `SSH_AUTH_SOCK`. |
| `known_hosts_file` | string | `~/.ssh/known_hosts` | The known_hosts file to check host keys against. |
| `host_key` | string | None | A pinned host public key, in authorized_keys format, such as `"ssh-ed25519 AAAA..."`. When set, Conn3x checks the host against this key instead of `known_hosts_file`. |
| `become` | bool | `false` | Run every command as root through `sudo`. A [`command`](/modules/command) step's `user` runs its command as another user from there, through `runuser`. |
| `become_method` | string | `"sudo"` | How `become` reaches root: `"sudo"`, `"doas"` or `"su"`. doas uses a `nopass` rule where there is one, and otherwise the login user's password from `become_password_file`; su always needs root's. See [doas](#doas) and [su](#su). Since v0.61.0; doas with a password, and su, since v0.73.0. |
| `become_password_file` | string | None | Path to a file holding the become password: sudo's or doas's, which is the login user's, for hosts where they ask for one, root's for su, or the enable secret on Arista EOS and Cisco IOS XE. One line only: since v0.63.0 a file with a second line is refused. Read only when `become` is `true`. |
| `password_file` | string | None | Path to a file holding the login password, for a host or device that takes no key. Read only if the host still asks for a password after the keys. Outside Windows it must be a regular file you own, readable by no one else, and not a symlink. See [Password logins](#password-logins). Since v0.61.0. |
| `timeout` | string | `"3m"` | How long to keep retrying while a host doesn't answer, as a duration such as `"90s"` or `"5m"`. |
| `confirm_after` | string | `"30s"` | Arista EOS steps only, since v0.9.0. How long to wait after committing a change before logging in again to confirm it, from `"5s"` to under `"4m"`. See [Network devices](/network-devices#why-it-waits-before-confirming). |
| `jump_hosts` | list of strings | None | Hosts to connect through first, in order, like `ssh -J`. See [Jump hosts](#jump-hosts). |
| `proxy_command` | list of strings | None | A command whose stdin and stdout carry the SSH connection, like OpenSSH's `ProxyCommand`, given as a list of arguments. `%h` is the host, `%p` the port, `%r` the user and `%%` a percent sign. It runs directly, not through a shell, on the machine running Conn3x. A host or user that starts with `-` or holds whitespace is refused. It can't be combined with `jump_hosts`. See [Hosts behind SSM or IAP](#hosts-behind-ssm-or-iap). Since v0.20.0. |
| `legacy_algorithms` | bool | `false` | Also offers this host the SHA-1 algorithms an old device needs: `ssh-rsa` host key signatures, SHA-1 Diffie-Hellman key exchange and `hmac-sha1`. They go after the modern ones, and only to this host, never to a jump host. Classic Cisco IOS 15 needs it. SHA-1 is weaker, so set it only for devices that can't do better. Since v0.20.0. |
| `ssh_config_file` | string | None | An OpenSSH client config file to read settings from, such as `"~/.ssh/config"`. Conn3x reads no SSH config unless you set this. See [SSH config files](#ssh-config-files). |
| `container` | string | None | Reach the host as this container, with `container_engine`'s exec, instead of SSH. Usually set per host in a host object. See [Containers instead of SSH](#containers-instead-of-ssh). Experimental, since v0.23.0. |
| `container_engine` | string | `"podman"` | With `container`: `"podman"`, `"docker"` or `"kubectl"`. Since v0.23.0. |
| `kube_namespace` | string | The context's | With `container_engine = "kubectl"`: the pod's namespace. Since v0.23.0. |
| `kube_context` | string | The current one | With `container_engine = "kubectl"`: the kubeconfig context. Since v0.23.0. |

Paths that start with `~/` are relative to your home directory. Other relative paths are relative to the working directory, which `-chdir` sets.

There is no argument for an inline private key or password, because resource arguments are stored in state. Point `private_key_file` at a key, use the agent, or, since v0.16.0, give keys from a secret store to the provider block: see [Keys from a secret store](#keys-from-a-secret-store). A key file protected by a passphrase can't be read; load it into the agent instead and leave `private_key_file` unset. For a host or switch that takes only a password, point `password_file` at a file holding it: only the path is stored.

Every argument takes an expression, such as a variable. `conn3x validate` rejects a `timeout` that isn't a valid duration. A missing `user`, a port outside 1 to 65535, and a key file that can't be read are reported when Conn3x first connects, during `plan` or `apply`.

### each in the ssh block

In the `ssh` block, `each.key` and `each.value` always mean the host. That holds in a step with its own `for_each` too: the instance is keyed `"HOST/ITEM"`, but `each.key` in the `ssh` block is still the host's name. So a per-host setting written once in the block reaches the right host in every step:

```hcl
circuit "app" {
  hosts = {
    app1 = "10.0.1.5"
    app2 = "10.0.1.6"
  }

  ssh {
    user             = "deploy"
    private_key_file = "~/.ssh/${each.key}"
  }

  step "tools" {
    for_each = ["git", "jq"]
    package {
      name = item.value
    }
  }
}
```

Both of `app1`'s instances log in with `~/.ssh/app1`. For the five settings a [host object](/reference/circuits/hosts#host-object-fields) can override, a host object is usually easier to read.

## Precedence

Conn3x builds each host's connection settings from up to three places. The first one that sets a value wins:

1. The host's [host object](/reference/circuits/hosts#host-object-fields) in `hosts`, for `user`, `port`, `private_key_file`, `host_key`, `jump_hosts` and `legacy_algorithms`.
2. The circuit's `ssh` block.
3. The file named in `ssh_config_file`, for `User`, `Port`, `IdentityFile`, `UserKnownHostsFile` and `ProxyJump`.

When none of them sets a value, the default in the table above applies.

`become`, `become_method`, `become_password_file`, `password_file`, `known_hosts_file`, `timeout`, `confirm_after` and `ssh_config_file` can't be set per host. They come from the `ssh` block for every host in the circuit, with `known_hosts_file` falling back to the config file's `UserKnownHostsFile`.

## Keys from a secret store

Keep your SSH keys in Vault, OpenBao or a cloud secret manager? Give them to the provider block, and they never touch the disk. New in v0.16.0.

```hcl
terraform {
  required_providers {
    conn3x = { source = "terraform.io/builtin/conn3x" }
  }
}

ephemeral "vault_kv_secret_v2" "deploy_key" {
  mount = "secret"
  name  = "ssh/deploy"
}

provider "conn3x" {
  private_keys = [ephemeral.vault_kv_secret_v2.deploy_key.data["private_key"]]
}
```

Every login tries these keys after the step's `private_key_file` and before the SSH agent. With no agent running, they're enough on their own. A circuit in a module uses them too, since OpenTofu passes the default provider down.

`private_keys` is write-only, so it takes an [ephemeral value](https://opentofu.org/docs/language/ephemeral-values/), and provider configuration isn't kept in state or in plan files. Feed it from an ephemeral resource, as above, or a variable with `ephemeral = true`. A plain variable's value is saved in a plan file, so it would undo the point.

Keys are PEM or OpenSSH format, without a passphrase. A key Conn3x can't read stops the plan, and the error says which entry it is without quoting any of it.

## SSH config files

With `ssh_config_file` set, Conn3x looks each host up in that file, using the host's address from `hosts` as the `Host` alias. It reads these keywords:

| Keyword | Used as |
| --- | --- |
| `HostName` | The address to connect to. |
| `User` | `user`, when no host object or `ssh` block sets it. |
| `Port` | `port`, when no host object or `ssh` block sets it. |
| `IdentityFile` | `private_key_file`, when no host object or `ssh` block sets it. |
| `UserKnownHostsFile` | `known_hosts_file`, when the `ssh` block doesn't set it. Only the first file listed is used. |
| `ProxyJump` | `jump_hosts`, when no host object or `ssh` block sets it. Each hop is looked up in the same file; see [ProxyJump](#proxyjump). `ProxyJump none` is ignored. |

Conn3x ignores every other keyword in the file.

```hcl
circuit "app" {
  hosts = {
    app1 = "app1"
    app2 = "app2"
  }

  ssh {
    ssh_config_file = "~/.ssh/config"
    become          = true
  }
}
```

Conn3x doesn't read `~/.ssh/config` by default, so a `Host *` entry in someone's personal config can't change where a plan connects. For a walkthrough, see [Reach hosts behind a bastion](/guides/bastions).

### ProxyJump

A `ProxyJump` hop can name another `Host` entry in the same file, the way you'd write it for `ssh`:

```ssh-config
Host bastion
  HostName bastion.example.com
  User admin
  IdentityFile ~/.ssh/bastion_ed25519

Host app*
  User deploy
  ProxyJump bastion
```

Conn3x looks each hop up as OpenSSH does. It takes the hop's `HostName`, `User`, `Port` and `IdentityFile` from its entry, and if that entry has a `ProxyJump` of its own, those hops come first. A user or port written in the hop itself, as in `ProxyJump ops@bastion:2222`, wins over the entry. A hop whose entry sets `IdentityFile` logs in with that key; the others use the target's. A `ProxyJump` loop is an error.

`jump_hosts` in the `ssh` block or a host object still wins over `ProxyJump`, and its entries are used as written, without looking them up in the file.

## Jump hosts

`jump_hosts` lists hosts to connect through before reaching the target, in order. Each entry has the form `[user@]host[:port]`, the same as `ssh -J`. Write IPv6 addresses in brackets, such as `"[2001:db8::1]:2222"`.

```hcl
circuit "app" {
  hosts = {
    app1 = "10.0.1.5"
    app2 = "10.0.1.6"
  }

  ssh {
    user       = "deploy"
    jump_hosts = ["deploy@bastion.example.com", "10.0.0.5:2222"]
  }
}
```

- An entry without a user logs in as the target's `user`.
- An entry without a port uses port 22.
- Every hop authenticates with the same key as the target: `private_key_file`, or the SSH agent. The one exception is a `ProxyJump` hop whose entry in `ssh_config_file` sets its own `IdentityFile`; see [ProxyJump](#proxyjump).
- Every hop's host key is checked against `known_hosts_file`. A pinned `host_key` applies only to the target, not to the hops.

A host object's `jump_hosts` replaces the `ssh` block's list for that host. Set it to `[]` to connect to that host directly, without the circuit's jump hosts or a `ProxyJump` from the SSH config file.

## Host keys

Conn3x always verifies the host key, for the target and for every jump host. There is no setting to turn this off.

Without `host_key`, Conn3x checks the host against `known_hosts_file`, or `~/.ssh/known_hosts` by default. For a port other than 22, the entry has to be in OpenSSH's `[host]:port` form. If the host isn't in the file, or its key has changed since it was recorded, Conn3x stops with an error and doesn't connect. Add a new host's key after checking it, for example with `ssh-keyscan`.

With `host_key`, Conn3x accepts only that key and doesn't read the known_hosts file for the host. This suits servers created in the same plan, whose key you generate and install at creation:

```hcl
variable "web1_host_key" {
  type        = string
  description = "web1's SSH host public key, such as ssh-ed25519 AAAA..."
}

circuit "web" {
  hosts = {
    web1 = { address = "203.0.113.10", host_key = var.web1_host_key }
  }

  ssh {
    user = "root"
  }
}
```

The [Provision and configure](/guides/provision-and-configure) guide generates a host key with the `tls` provider and passes it to both the droplet and the circuit.

## become

With `become = true`, every command Conn3x runs on the host runs as root through `sudo`. The user in `user` needs permission to run commands with sudo, and sudo must not require a terminal (`requiretty`).

The first time Conn3x uses a host in a run, it asks whether sudo needs a password, by running `sudo -n true`:

- If sudo needs no password, Conn3x runs commands with `sudo -n`.
- If sudo needs a password, Conn3x reads it from `become_password_file` and runs each command with `sudo -k -S`. It writes the password to standard input only after sudo has printed its prompt, and the command's own input only after the command has started, so the password can't end up as input to the command. A wrong password stops the step at the prompt. A trailing newline in the file is ignored, but since v0.63.0 any other line break is refused (`holds more than one line; put only the password in it`), since a second line would be typed after the password, as a command. Without `become_password_file`, Conn3x stops with an error that says sudo needs a password.

Two things follow that you may notice on the host:

- **Conn3x leaves no cached sudo credentials.** `-k` makes sudo ask every time and remember nothing, so a run never gives the login user's other sessions a passwordless sudo, even on a host that shares sudo's timestamp between sessions (`timestamp_type=global`).
- **sudo's log has one line per command, unless the host agent is on.** Over the shell, every command Conn3x runs is its own `sudo`, so the host's sudo log shows each one. With the [host agent](/reference/maturity) started under `become`, sudo starts the agent once and logs that; what the agent then does as root isn't in sudo's log. If your audit trail relies on sudo's log, leave the agent off for those hosts, or record commands another way, such as auditd.

Root commands get a fixed `PATH`, whatever sudoers or `doas.conf` say: `/usr/local/sbin`, `/usr/local/bin`, `/usr/sbin`, `/usr/bin`, `/sbin`, `/bin`, `/run/wrappers/bin`, `/run/current-system/sw/bin`, `/nix/var/nix/profiles/default/bin`, `/run/current-system/profile/sbin`, `/run/current-system/profile/bin` and `/snap/bin`. Why fix it? A sudoers file with no `secure_path`, or a doas rule with `setenv { PATH }`, hands the login user's `PATH` to root, and a `sed` planted in their `~/bin` would then run as root. A tool that lives anywhere else, under `/opt` say, or in a custom `secure_path`, needs its full path, or a `PATH` set in the step's `environment`. A [`command`](/modules/command) step with `user` goes one further: its command starts from a clean environment with its own fixed `PATH`, and its page lists what passes. Both arrived in [v0.62.0](https://github.com/conn3xorg/conn3x/releases/tag/v0.62.0).

The password goes from the file to the host and is never written to configuration, plans or state. The file's path is stored in state as part of the `ssh` block.

```hcl
circuit "db" {
  hosts = {
    db1 = "10.0.0.5"
  }

  ssh {
    user                 = "admin"
    become               = true
    become_password_file = "~/.config/conn3x/db-sudo-password"
  }
}
```

### doas

Some hosts have no sudo. On an Alpine box set up the way its wiki suggests, or on a fleet that standardised on doas years ago, set `become_method = "doas"`. New in v0.61.0.

```hcl
circuit "edge" {
  hosts = {
    gw1 = "10.0.0.9"
  }

  ssh {
    user          = "deploy"
    become        = true
    become_method = "doas"
  }
}
```

The first time Conn3x uses a host, it runs `doas -n -- /bin/sh -c true`, then `doas -L`. If a rule lets the login run commands as root without a password, in `/etc/doas.conf` (or `/etc/doas.d/*.conf` on Alpine), every command runs with `doas -n`, and nothing is ever typed:

```
permit nopass deploy as root
```

A rule without `nopass` wants the login user's password, and since v0.73.0 Conn3x can give it one: put it in `become_password_file`, as for sudo. doas reads a password only from a terminal, so each command then gets one, as [su](#su) describes below. With a `nopass` rule the file is never read. With neither, the step stops with an error that names both fixes.

doas also resets the environment, so commands get `HOME=/root`. `PATH` is the fixed one [above](#become), not the list built into doas. If a command needs anything else, set it in the step's `environment`.

### su

Where root has a password and nobody set up sudo or doas, set `become_method = "su"` and put root's password in `become_password_file`. New in v0.73.0. A circuit with su and no `become_password_file` is refused when it's validated, before anything connects.

```hcl
circuit "lab" {
  hosts = {
    pi1 = "10.0.0.12"
  }

  ssh {
    user                 = "pi"
    become               = true
    become_method        = "su"
    become_password_file = "~/.config/conn3x/lab-root-password"
  }
}
```

su, and doas with a password, read the password from a terminal and nowhere else. So for each command Conn3x asks the SSH server for one, which `PermitTTY no` in `sshd_config` or `no-pty` in `authorized_keys` would refuse, and types the password at the prompt. What it types, and when, is narrow on purpose:

- **Only the real prompt gets an answer.** The login shell prints a marker just before it starts su or doas, and only what follows counts. The marker carries a random value Conn3x types to the host with echo off, never in a command line, so no other user on the host can read it from the process list. That has to be su's `Password: `, or doas's `doas (user@host) password: `, whole and alone. A login banner, an rc file that prints `Password:`, or any other text where the prompt should be gets no answer, and the step stops with what the host printed.
- **Once, and only before the command starts.** The root shell makes the terminal raw, turns echo off and prints a second marker, with a second random value. From then on nothing is answered, so a command whose output asks for a password just has that in its output. The terminal starts with echo off too, and everything the host prints before the command starts is dropped. An error that quotes what the host printed has the password taken out first, so it can't come back in a step's output or an error.
- **The password goes to a host once, unless it works.** Once it has been sent, a run that ends in any way before the command starts, rejected, timed out after 30 seconds or cancelled, marks the host: the step stops, and no other step sends the password there again in that run, even in parallel. The mark is per address as the circuit names it, so a host reached both by IP and by name gets one try under each. If it's wrong, fix it and run again.
- **No cached credentials.** su caches nothing. A doas `persist` rule records the authentication for the shell that ran doas. The root shell deletes that record before the command starts, so cancelling the command doesn't leave it, and the shell runs `doas -L` once doas exits too: the same promise `-k` makes for sudo. A cancel in the moment between doas accepting the password and the root shell's delete can still leave it, until the record times out. A cancel at the prompt can leave the empty record doas opens before it asks, which vouches for nothing.

The command's input goes through the terminal byte for byte, and its standard error comes back apart from its output, as over sudo. Two things differ. The [host agent](/reference/maturity) can't start through a terminal, so with su, or doas with a password, the steps run in the shell, and `CONN3X_AGENT=require` fails the apply. And a password with a control character in it, such as a tab, is refused rather than typed, because the terminal would act on it.

As with sudo, the login account has to be one you trust: whoever controls it could swap in their own su or doas, and the password typed into it is theirs.

`conn3x run` reads `ansible_become_method: doas` and `su` from an inventory, and `conn3x convert ansible` carries a play's `become_method: doas` or `su` to the circuit's `ssh` block. Other methods, such as `runas`, `pbrun` and `machinectl`, aren't supported.

## Password logins

Plenty of switches and routers check SSH logins against TACACS+ or RADIUS, where there's no key to give, and a fresh Raspberry Pi image has only a password until the first step installs a key. For those, set `password_file`:

```hcl
ssh {
  user          = "netops"
  password_file = "~/.config/conn3x/tacacs-pass"
}
```

Conn3x tries your keys first: `private_key_file`, the agent and the provider's keys. It reads the file and sends the password only if the host still asks for one, so where a key works the password is never read. It offers the `password` method and `keyboard-interactive`. For keyboard-interactive it answers only a round with a single prompt that hides what's typed and reads like `Password:`; an echoed prompt, two questions, or anything that looks like a second factor (a code, an OTP, a token, Duo) stops the login with an error instead of being answered. The host key is checked before the password goes anywhere, exactly as for a key login, and a jump host never gets it: give jump hosts a key.

**Locked accounts.** A shared TACACS+ or RADIUS account that locks after a few failures shouldn't be locked by a tool. So within one run:

- The password goes out at most once per connection.
- Until some host has accepted it, logins with the same user and password go to one host at a time, and the first refusal stops the rest. Twenty switches that answer a wrong password cost the account one failed login.
- A host that hangs up or doesn't answer, instead of refusing, gets up to 3 tries, counted across all hosts until one accepts.
- A host that asks for a code after the password, as PAM does with a second factor, is stopped on its own, since its answer doesn't say whether the password was right. Each such host can cost one failed login.
- Once a host has accepted the password, logins go to all hosts at once, and a host that refuses it is stopped on its own.
- A host that has itself accepted the password earlier in the run is treated more gently: its hang-ups don't count, so it gets back in after `reboot`, while its refusals still count, and three in a row stop it, so a password changed partway through a run isn't sent again and again.

Which host is tried first decides what a refusal stops. If hosts have different local passwords, give them separate circuits, or set `ansible_password` per host with `conn3x run`. A host whose PAM stack runs `pam_nologin` while checking passwords, as Ubuntu's may, can answer that a right password is wrong while it's starting up or shutting down; use a key for hosts you reboot.

**The file.** Outside Windows, it must be a regular file you own, with no group or other permissions, and not a symlink: `chmod 600` it. Conn3x refuses anything else. On Windows only its size is checked, so restrict the file with its ACL. Everywhere it must be at most 4096 bytes. Only the path is in state; the password never is, nor in plans, logs or errors.

`conn3x run` takes the same file with `-password-file`, or reads `ansible_password`, `ansible_ssh_pass` or `ansible_ssh_password` from the inventory, vault-encrypted values included.

## Tunnels to what only the host reaches

New in v0.18.0. A circuit installs PostgreSQL on a private host, and then the `postgresql` provider has to create its databases, but it can't reach the private address. `ephemeral "conn3x_ssh_tunnel"` opens a port on the machine Conn3x runs on, for the length of the run, and forwards it over SSH to an address the host can reach, the way `ssh -L` does:

```hcl
ephemeral "conn3x_ssh_tunnel" "db" {
  remote = "127.0.0.1:5432"

  ssh {
    host = "10.0.1.5"
    user = "ops"
  }
}

provider "postgresql" {
  host = ephemeral.conn3x_ssh_tunnel.db.local_host
  port = ephemeral.conn3x_ssh_tunnel.db.local_port
}
```

- `remote` is what to reach, as the host sees it: `127.0.0.1:5432` for a database on its loopback, or `10.0.2.7:6379` for a cache beside it.
- The `ssh` block is the same as anywhere else, so jump hosts, host keys and keys all work as they do for steps.
- `local_host` is always `127.0.0.1`, and `local_port` is a free port, chosen each run, so nothing else on the machine has to give one up.
- It's ephemeral: none of it lands in state or in a saved plan, and the tunnel closes when the run is done with it. Pass `local_host` and `local_port` to a provider block, a provisioner or another ephemeral resource. An ordinary resource argument refuses them, because a port chosen for one run would be stored in state.
- As with `ssh -L`, any user on the machine can connect to the port while the run lasts, and reach `remote` as the SSH user. On a shared CI runner, keep that in mind.

A provider that uses it opens the tunnel at plan and again at apply, so the host has to answer at both. If the same configuration creates the host, apply that first, with `-target`, or from a configuration of its own.

## Connecting and retries

When a host doesn't answer, because it refuses or resets the connection, is unreachable, or times out, Conn3x keeps trying until `timeout` has passed. This covers servers that are still booting. Each attempt waits up to 15 seconds. A host key that doesn't match and a login that the server rejects fail at once, without retrying. So does a name that DNS says doesn't exist, for the target or a jump host, so a typo costs you seconds rather than the whole `timeout`. A DNS lookup that times out is still retried.

Conn3x opens one SSH connection per host and login, and every step in the run shares it. Hosts reached through different jump hosts get separate connections.

Each command opens a session on that connection, and Conn3x runs up to 10 resources at once. OpenSSH allows 10 sessions per connection by default, so commands queue for a session, at most 8 at a time per connection. If the server allows fewer, through `MaxSessions` in `sshd_config`, Conn3x notices and lowers its limit to match. To set the limit yourself, use [`CONN3X_SSH_MAX_SESSIONS`](/reference/cli#environment-variables), from 1 to 1000. If an apply fails with `ssh: rejected: connect failed ("open failed")`, lower it.

Package installs on one host run one at a time, and so do service changes, because the package manager and systemd don't take kindly to two changes at once. Other kinds of step, and other hosts, still run in parallel.

Commands run with `/bin/sh` in the C locale (`LC_ALL=C`), so the output Conn3x reads is the same on every host.

## Where the ssh settings are stored

Each step instance records the `ssh` settings it used in state, and `conn3x state show` displays them. When a plan refreshes an instance, it connects with the settings in state. Changes are applied with the settings in the configuration. When you remove a step or a host, Conn3x uses the settings in state to reach the host and carry out [`on_remove`](/reference/circuits/removal).

Changing how Conn3x logs in isn't a change on the host. When only `user`, `private_key_file`, `host_key`, `known_hosts_file`, `jump_hosts`, `become`, `become_password_file`, `password_file` or `timeout` changes, each step keeps its [`revision`](/reference/circuits/handlers#the-revision-attribute), so handlers don't run. The host's address, `port` and `ssh_config_file` decide which machine Conn3x reaches, so changing one of those does count.

### Moving a host to another address or port

Changing a host's address replaces its steps: Conn3x removes each one from the old machine, following its [`on_remove`](/reference/circuits/removal), and applies it on the new one.

A new `port`, or an `ssh_config_file` that gives the host a new port or `HostName`, might reach the same machine or a different one. To tell which, Conn3x compares the host keys recorded for the old and new addresses, in `host_key` or the known_hosts file:

- **They share a key.** It's the same machine, such as sshd moving to another port, so the steps stay as they are.
- **They share none.** It's another machine behind the same address, so the plan replaces the steps, and `on_remove` runs on the old one.
- **Either address has no recorded key.** Conn3x can't tell, so the steps stay as they are. Connecting still checks the new address's key.

A plan refreshes each step with the settings in state, so it tries the old port first. If sshd no longer listens there, the refresh gives up after 10 seconds with a `Host not reachable during refresh` warning, the steps keep what the last apply recorded, and the plan moves them to the new port.

## Hosts behind SSM or IAP

When port 22 is closed to the network, `proxy_command` can reach a host through its cloud's own tunnel instead. The SSH session still runs end to end, so host keys are checked as usual, and the agent, tunnels and network devices work as they do over TCP. The command uses its own credentials, the AWS or gcloud profile on the machine running Conn3x, and Conn3x never sees them.

AWS Session Manager, with the host's instance ID as its address (it needs the AWS CLI and its Session Manager plugin):

```hcl
ssh {
  user          = "ec2-user"
  proxy_command = ["aws", "ssm", "start-session", "--target", "%h",
    "--document-name", "AWS-StartSSHSession", "--parameters", "portNumber=%p"]
}
```

Google Cloud IAP, with the instance name as its address:

```hcl
ssh {
  user          = "deploy"
  proxy_command = ["gcloud", "compute", "start-iap-tunnel", "%h", "%p",
    "--listen-on-stdin", "--zone", "us-central1-a"]
}
```

`ssh_config_file` reads `ProxyCommand` too, split into plain words and quotes. A line that needs a shell, with a pipe, `$` or a redirection, is refused, and so is a host that sets both `ProxyCommand` and `ProxyJump`. Closing the connection ends the command and anything it started, such as the Session Manager plugin.

Both have been tested end to end: Amazon Linux 2023 behind Session Manager with no inbound rules, and Debian 12 behind IAP with no external IP. Record the host key first, as you would for any host: `ssh -o ProxyCommand="..." user@i-0abc123 true` with the same command adds it to your known_hosts under the instance ID or name.

[`conn3x run`](/reference/cli/run#hosts) reaches these hosts too, from `-circuits` or from `ansible_ssh_common_args` in an inventory.

## Containers instead of SSH

A host that's a container doesn't need sshd. Name the container, and Conn3x runs each command with `podman exec -i`, `docker exec -i` or `kubectl exec -i` on the machine Conn3x runs on, so there are no keys and no known_hosts file to set up. It suits testing a circuit against throwaway containers, and configuring containers you already run. Experimental, since v0.23.0.

```hcl
circuit "web" {
  hosts = {
    web1 = { address = "web1", container = "web1" }
    web2 = { address = "web2", container = "web2" }
  }

  ssh {
    container_engine = "podman"
  }

  step "motd" {
    file {
      path    = "/etc/motd"
      content = "Hello from ${each.key}\n"
    }
  }
}
```

`address` names the host in plans and messages; Conn3x doesn't connect to it.

- **User.** With podman and docker, `user` runs commands as that user (`--user`), and `become = true` runs them as root. Otherwise they run as the container's default user. `kubectl exec` can't choose a user, so setting either one with `kubectl` is an error.
- **kubectl.** `container` is the pod's name, and the command runs in the pod's default container. Set `kube_namespace` and `kube_context` as needed. Conn3x uses whatever kubeconfig `kubectl` finds.
- **What needs SSH.** Windows and network device steps, `ssh_tunnel`, `confirm_after` and the [agent](/reference/glossary#agent) need an SSH connection, and say so when the host is a container. Everything else, packages, files, users and services included, works the same.
- **Failures.** A container that isn't running, a user it doesn't have, or a pod that isn't there is an error naming the container, never read as a command's exit status.

The other SSH settings, such as `port`, `private_key_file` and `jump_hosts`, aren't read for a container.
