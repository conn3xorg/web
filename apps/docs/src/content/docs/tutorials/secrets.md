---
title: Keep secrets out of state
description: Write a password to a host with content_wo and a write-only template, pass it in through an ephemeral variable, and see what state keeps instead.
---

In this tutorial you'll put a database password on a host without it appearing in the plan, the state file or a saved plan. You'll pass it in through an ephemeral variable, write it with `content_wo` and a write-only template, and look at the HMAC that state keeps instead. Then you'll change the file by hand and see how Conn3x notices without showing either value.

**Time:** 10 minutes.

The output on this page comes from a real run of Conn3x v0.57.1 on macOS, with Podman. Yours will differ in timings, in the `revision` value and in every HMAC, because your key is your own.

## Prerequisites

- Conn3x v0.57.1 [installed](/install).
- The container from [Try Conn3x locally](/tutorials/try-locally), running. If you've removed it, start it again from `conn3x/examples/try-it-locally` with `./up.sh`.

## The configuration

The example is in the same repository, next to `try-it-locally`. From the `try-it-locally` directory:

```sh
cd ../secrets
```

`main.circuit.hcl` declares the password as a variable and writes it twice:

```hcl
# Writes a password to the try-it-locally container without storing it in
# state. Start the container with ../try-it-locally/up.sh first.

variable "db_password" {
  type      = string
  ephemeral = true
}

circuit "db" {
  hosts = { box = "127.0.0.1" }

  ssh {
    port             = 2222
    user             = "root"
    private_key_file = "../try-it-locally/id_ed25519"
    known_hosts_file = "../try-it-locally/known_hosts"
  }

  step "password" {
    file {
      path       = "/root/db-password"
      content_wo = var.db_password
    }
  }

  step "pgpass" {
    template {
      source      = "${path.module}/pgpass.tftpl"
      destination = "/root/.pgpass"
      vars        = { password = var.db_password }
      write_only  = true
    }
  }
}
```

`pgpass.tftpl` is a one-line template:

```text
localhost:5432:*:app:${password}
```

Three settings keep the password out:

- **`ephemeral = true`** on the variable. OpenTofu keeps an ephemeral value out of state and saved plan files, and only lets it go into write-only arguments.
- **`content_wo`** on the `file` step, in place of `content`. The content goes to the host but isn't recorded.
- **`write_only = true`** on the `template` step. The rendered template is sent as `content_wo`.

The variable has no `default`. A default, or a literal password in the file, is part of the configuration, and ends up in saved plan files even with `content_wo`.

## Pass the password in

Set the variable in the environment, so it isn't written to a file:

```sh
export TF_VAR_db_password='correct-horse-battery-staple'
```

Without it, Conn3x asks for the value, or stops with `No value for required variable` when it can't prompt, as with `-input=false`.

## Plan

```sh
conn3x init
conn3x plan
```

```text
  # conn3x_file.db__password["box"] will be created
  + resource "conn3x_file" "db__password" {
      + content_hmac = "hmac-sha256:b1ea77bc:b8d564a30d5fc5dcf7f3a959bce4de660a5743e8d689ccbb8f9dfa98421c0a27"
      + content_wo   = (write-only attribute)
      + id           = "127.0.0.1:2222:/root/db-password"
      + mode         = "0600"
      + on_remove    = "forget"
      + only_if      = (write-only attribute)
      + path         = "/root/db-password"
      + revision     = (known after apply)
      + validate     = (write-only attribute)
```

Look for `content` and you won't find it. What the plan shows instead is `content_hmac`, an HMAC-SHA256 of the file's path and content, and `b1ea77bc` names the key it was made with. Write-only files get mode `0600` unless you say otherwise. The `.pgpass` file plans the same way, with its own HMAC.

`conn3x init` also warns that this configuration's state isn't encrypted. The password stays out either way, but state still records paths and whatever Conn3x reads from your hosts, so a real project should turn on [OpenTofu state encryption](https://opentofu.org/docs/language/state/encryption/).

## Apply

```sh
conn3x apply
```

Type `yes`:

```text
conn3x_file.db__password["box"]: Creating...
conn3x_file.db__password["box"]: Creation complete after 0s [id=127.0.0.1:2222:/root/db-password]
conn3x_file.db__pgpass["box"]: Creating...
conn3x_file.db__pgpass["box"]: Creation complete after 0s [id=127.0.0.1:2222:/root/.pgpass]

Apply complete! Resources: 2 added, 0 changed, 0 destroyed.
```

The password is on the host:

```sh
ssh -p 2222 -i ../try-it-locally/id_ed25519 -o UserKnownHostsFile=../try-it-locally/known_hosts root@127.0.0.1 cat /root/.pgpass
```

```text
localhost:5432:*:app:correct-horse-battery-staple
```

And it isn't in state:

```sh
grep -c correct-horse terraform.tfstate
grep content_hmac terraform.tfstate
```

```text
0
            "content_hmac": "hmac-sha256:b1ea77bc:b8d564a30d5fc5dcf7f3a959bce4de660a5743e8d689ccbb8f9dfa98421c0a27",
            "content_hmac": "hmac-sha256:b1ea77bc:421efcdb957ac96571da92817d7723b19f9275bac2615153e22c30aa81a09f6f",
```

## Change the file by hand

Overwrite the password on the host:

```sh
ssh -p 2222 -i ../try-it-locally/id_ed25519 -o UserKnownHostsFile=../try-it-locally/known_hosts root@127.0.0.1 'echo hunter2 > /root/db-password'
conn3x plan
```

```text
  # conn3x_file.db__password["box"] will be updated in-place
  ~ resource "conn3x_file" "db__password" {
      ~ content_hmac = "hmac-sha256:b1ea77bc:de239562d428522d373195acd85287c4ddc2ff9d949dc61886ba479c8b43b039" -> "hmac-sha256:b1ea77bc:b8d564a30d5fc5dcf7f3a959bce4de660a5743e8d689ccbb8f9dfa98421c0a27"
        id           = "127.0.0.1:2222:/root/db-password"
      ~ revision     = "9d6227f8948da96a" -> (known after apply)
        # (3 unchanged attributes hidden)

        # (1 unchanged block hidden)
    }

Plan: 0 to add, 1 to change, 0 to destroy.
```

Conn3x read the file, hashed what it found, and compared that with the HMAC of your password. They don't match, so the plan writes the file back. Neither value gets printed. `conn3x drift` says the same thing, more briefly:

```sh
conn3x drift
```

```text
Drift found in 1 resource.

Hosts
  ~ conn3x_file.db__password["box"]  changed

Run conn3x plan to see what Conn3x would change to put them back.
```

Run `conn3x apply` to put the password back.

## The HMAC key

The HMAC needs a key, and the key is never stored in state. The first time Conn3x needs one, it creates `~/.config/conn3x/hmac.key` (under `$XDG_CONFIG_HOME` if that's set). You can also set the key in `CONN3X_HMAC_KEY`, for example in CI:

```sh
openssl rand -hex 32
```

Everything that runs `conn3x` against this state needs the same key. With a different one, Conn3x stops and tells you which key the state expects. The message gives the full path of your key file:

```text
Error: Invalid content_wo

  with conn3x_file.db__password["box"],
  on main.circuit.hcl line 22, in circuit "db":
  22:       content_wo = var.db_password

this state's write-only content was hashed with key b1ea77bc, but the key
here is 91ce8751. Use the same key everywhere you run Conn3x: set
CONN3X_HMAC_KEY, or copy
/home/you/.config/conn3x/hmac.key
from the machine that applied it. If that key is lost, run conn3x state rm on
this resource and apply again to rewrite the file with the key here
```

With no key at all, the message starts `no HMAC key here` instead, and points at the same two fixes. Copy the key file's content into `CONN3X_HMAC_KEY` wherever else you run Conn3x. [Secrets in files](/concepts#secrets-in-files) covers sharing and replacing the key.

## Ephemeral values only go to write-only arguments

An ephemeral value can't go into an ordinary argument. In a circuit that sets `content = var.db_password` instead of `content_wo`, `conn3x validate` fails:

```text
Error: Ephemeral value used in non-ephemeral context

  with conn3x_file.db__password,
  on main.circuit.hcl line 22, in circuit "db":
  22:       content = var.db_password

Attribute ".content" is referencing an ephemeral value but ephemeral values
can be referenced only by other ephemeral attributes or by write-only ones.
```

That's the guard that keeps the secret from slipping into state through a typo.

## Clean up

Remove the state from the `secrets` directory, then the container:

```sh
rm -f terraform.tfstate terraform.tfstate.backup
../try-it-locally/down.sh
unset TF_VAR_db_password
```

`down.sh` prints `Removed.`. The HMAC key stays in `~/.config/conn3x/hmac.key` for the next time. Delete it if you don't need it.

## Next steps

- [Catch drift in CI](/tutorials/drift-in-ci), which needs this key in CI if your state holds write-only content.
- [Secrets](/reference/circuits/secrets) in the circuit language reference.
- The [file](/modules/file) and [template](/modules/template) module pages.
