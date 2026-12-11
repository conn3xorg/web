---
title: Provision and configure on DigitalOcean
description: Create three DigitalOcean droplets and configure them in the same plan, with host keys checked from the first connection, then destroy them.
---

In this tutorial one configuration creates three DigitalOcean droplets, closes them to everyone but you, and sets each one up: a `deploy` account with your public key. The droplets, their firewall, their SSH host keys and the steps on each droplet are planned and applied together, and live in one encrypted state file.

**Time:** 15 minutes.

The output on this page comes from a real run of Conn3x v0.57.1 on macOS, against three Rocky Linux 10 droplets in `nyc3`. Yours will differ in timings, IDs and addresses.

:::caution[This tutorial costs money]
It creates three real droplets. Each `s-1vcpu-1gb` droplet costs $0.00893 an hour ($6 a month) at [DigitalOcean's prices](https://www.digitalocean.com/pricing/droplets), and DigitalOcean bills by the second. Three droplets for an hour cost about 3 cents. They keep costing money until you destroy them, so finish with [Destroy the droplets](#destroy-the-droplets).
:::

## Prerequisites

- Conn3x v0.57.1 [installed](/install).
- A DigitalOcean account and a [personal access token](https://docs.digitalocean.com/reference/api/create-personal-access-token/) with write access.
- An SSH key added to your DigitalOcean account, with its private half at `~/.ssh/id_ed25519`. Conn3x logs in to the droplets as `root` with it.
- Its ID or fingerprint, from **Settings > Security** in the DigitalOcean control panel, or from `doctl compute ssh-key list`.
- `git`, `openssl` and `curl`.

## Get the example

The configuration is the `digitalocean` example in the Conn3x repository:

```sh
git clone --depth 1 --branch v0.57.1 https://github.com/conn3xorg/conn3x
cd conn3x/examples/digitalocean
```

`main.tf` holds the whole configuration:

```hcl
terraform {
  required_providers {
    digitalocean = { source = "digitalocean/digitalocean" }
  }

  # State holds each droplet's SSH host private key, and whoever has one can
  # pass for that host. Keep state encrypted.
  encryption {
    key_provider "pbkdf2" "state" {
      passphrase = var.state_passphrase
    }
    method "aes_gcm" "state" {
      keys = key_provider.pbkdf2.state
    }
    state {
      method = method.aes_gcm.state
    }
    plan {
      method = method.aes_gcm.state
    }
  }
}

variable "state_passphrase" {
  type        = string
  sensitive   = true
  description = "Encrypts state and saved plans. At least 16 characters."
}

variable "ssh_key_id" {
  type        = string
  description = "ID or fingerprint of an SSH key already in your DigitalOcean account."
}

variable "admin_cidrs" {
  type        = list(string)
  description = "Who may reach SSH, such as [\"203.0.113.7/32\"]. Nothing else gets in."
}

variable "tags" {
  type    = list(string)
  default = []
}

locals {
  servers = toset(["app-1", "app-2", "app-3"])
}

# Each server's SSH host key, made here and installed by cloud-init,
# so Conn3x can check it on the very first connection.
#
# DigitalOcean has one way to hand a new droplet anything: user data. The
# droplet's metadata service serves it back, without a login, to any process
# on the droplet that asks, for as long as the droplet lives. So the private
# key below is readable by every local user until the "metadata" steps in the
# circuit close that off.
resource "tls_private_key" "host" {
  for_each  = local.servers
  algorithm = "ED25519"
}

resource "digitalocean_droplet" "app" {
  for_each = local.servers
  name     = each.key
  image    = "rockylinux-10-x64"
  region   = "nyc3"
  size     = "s-1vcpu-1gb"
  ssh_keys = [var.ssh_key_id]
  tags     = var.tags

  user_data = "#cloud-config\n${yamlencode({
    ssh_deletekeys = true
    ssh_keys = {
      ed25519_private = tls_private_key.host[each.key].private_key_openssh
      ed25519_public  = tls_private_key.host[each.key].public_key_openssh
    }
  })}"
}

# SSH from you and nobody else. Without this the droplets take root logins
# from the whole internet. Outbound stays open, for packages.
resource "digitalocean_firewall" "app" {
  name        = "conn3x-example-app"
  droplet_ids = [for d in digitalocean_droplet.app : d.id]
  tags        = var.tags

  inbound_rule {
    protocol         = "tcp"
    port_range       = "22"
    source_addresses = var.admin_cidrs
  }

  outbound_rule {
    protocol              = "tcp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }

  outbound_rule {
    protocol              = "udp"
    port_range            = "1-65535"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }

  outbound_rule {
    protocol              = "icmp"
    destination_addresses = ["0.0.0.0/0", "::/0"]
  }
}

circuit "app" {
  hosts = {
    for name, d in digitalocean_droplet.app : name => {
      address  = d.ipv4_address
      host_key = tls_private_key.host[name].public_key_openssh
    }
  }

  ssh {
    user             = "root"
    private_key_file = "~/.ssh/id_ed25519"
    timeout          = "5m"
  }

  # Only root may ask the metadata service for anything from here on, so the
  # deploy user can't read the host key out of the user data. These come
  # before the first account that isn't root. Leave them out if you run
  # DigitalOcean's monitoring agent, which asks as its own user.
  step "nftables" {
    package {
      name = "nftables"
    }
  }

  step "metadata_rule" {
    file {
      path     = "/etc/nftables/conn3x-metadata.nft"
      validate = "nft -c -f %s"
      content  = <<-NFT
        table inet conn3x_metadata
        delete table inet conn3x_metadata
        table inet conn3x_metadata {
          chain output {
            type filter hook output priority 0; policy accept;
            ip daddr 169.254.169.254 meta skuid != 0 reject
          }
        }
      NFT
    }
  }

  step "metadata_rule_at_boot" {
    line {
      path = "/etc/sysconfig/nftables.conf"
      line = "include \"/etc/nftables/conn3x-metadata.nft\""
    }
  }

  # Starting the service loads the rule now; enabling it loads it at boot.
  step "metadata_root_only" {
    service {
      name    = "nftables"
      state   = "started"
      enabled = true
    }
  }

  step "deploy_user" {
    user {
      name  = "deploy"
      shell = "/bin/bash"
    }
  }

  step "deploy_key" {
    authorized_key {
      user = "deploy"
      key  = file("${path.module}/deploy.pub")
    }
  }
}

output "addresses" {
  value = { for name, d in digitalocean_droplet.app : name => d.ipv4_address }
}
```

Here's what it does, top to bottom:

- **Encrypts state and saved plans** with a passphrase you supply. State holds each droplet's private host key, so it gets the same care as any other secret.
- **Generates a host key for each droplet** with the `tls` provider, and hands it to the droplet through cloud-init. The droplet starts with that key instead of making its own.
- **Creates the droplets** with the `digitalocean` provider, one for each name in `local.servers`, and a cloud firewall that lets SSH in from `admin_cidrs` and nothing else.
- **Builds the circuit's `hosts` from the droplets.** Each host is a [host object](/reference/circuits/hosts#a-map-of-names-to-host-objects) with the droplet's address and its pinned `host_key`. Conn3x accepts only that key, so even the first connection to a new droplet is verified, and you don't need a `known_hosts` entry.
- **Locks the metadata service to root.** DigitalOcean serves user data, host key included, to any process on the droplet that asks. The first four steps install nftables and add a rule that refuses everyone but root, before any other account exists.
- **Configures each droplet** with two more steps: a [`user`](/modules/user) and an [`authorized_key`](/modules/authorized_key).

`timeout = "5m"` keeps Conn3x retrying while a new droplet boots, so there's no separate wait step.

## Set your credentials

Export your token, so the `digitalocean` provider can read it:

```sh
export DIGITALOCEAN_TOKEN=dop_v1_...
```

The other three inputs go in as `TF_VAR_` variables, so every command below picks them up without `-var` flags:

```sh
export TF_VAR_state_passphrase="$(openssl rand -hex 16)"
export TF_VAR_admin_cidrs="[\"$(curl -4 -s https://ifconfig.me)/32\"]"
export TF_VAR_ssh_key_id=<your key ID or fingerprint>
```

Write the passphrase down somewhere safe. Every later command needs the same one to read state, and without it the state is unreadable. `admin_cidrs` is your own public address, so the firewall lets you in and keeps everyone else out.

The `deploy` user gets the public key in `deploy.pub`, next to `main.tf`. Copy yours there, or any public key you want the account to accept:

```sh
cp ~/.ssh/id_ed25519.pub deploy.pub
```

## Initialize

```sh
conn3x init
```

The example ships with a `.terraform.lock.hcl`, so `init` installs the provider versions it names:

```text
Initializing provider plugins...
- terraform.io/builtin/conn3x is built in to Conn3x
- Reusing previous version of hashicorp/tls from the dependency lock file
- Reusing previous version of digitalocean/digitalocean from the dependency lock file
- Installing hashicorp/tls v4.4.2...
- Installing digitalocean/digitalocean v2.107.0...
- Installed hashicorp/tls v4.4.2 (signed, key ID 0C0AF313E5FD9F80)
- Installed digitalocean/digitalocean v2.107.0 (signed, key ID F82037E524B9C0E8)
```

There's no warning about unencrypted state this time. The `encryption` block took care of that.

## Plan

```sh
conn3x plan
```

The plan covers both layers at once: three host keys, three droplets, the firewall, and six steps on each droplet.

```text
  # conn3x_authorized_key.app__deploy_key["app-1"] will be created
  # conn3x_authorized_key.app__deploy_key["app-2"] will be created
  # conn3x_authorized_key.app__deploy_key["app-3"] will be created
  # conn3x_file.app__metadata_rule["app-1"] will be created
  # conn3x_file.app__metadata_rule["app-2"] will be created
  # conn3x_file.app__metadata_rule["app-3"] will be created
  # conn3x_line.app__metadata_rule_at_boot["app-1"] will be created
  # conn3x_line.app__metadata_rule_at_boot["app-2"] will be created
  # conn3x_line.app__metadata_rule_at_boot["app-3"] will be created
  # conn3x_package.app__nftables["app-1"] will be created
  # conn3x_package.app__nftables["app-2"] will be created
  # conn3x_package.app__nftables["app-3"] will be created
  # conn3x_service.app__metadata_root_only["app-1"] will be created
  # conn3x_service.app__metadata_root_only["app-2"] will be created
  # conn3x_service.app__metadata_root_only["app-3"] will be created
  # conn3x_user.app__deploy_user["app-1"] will be created
  # conn3x_user.app__deploy_user["app-2"] will be created
  # conn3x_user.app__deploy_user["app-3"] will be created
  # digitalocean_droplet.app["app-1"] will be created
  # digitalocean_droplet.app["app-2"] will be created
  # digitalocean_droplet.app["app-3"] will be created
  # digitalocean_firewall.app will be created
  # tls_private_key.host["app-1"] will be created
  # tls_private_key.host["app-2"] will be created
  # tls_private_key.host["app-3"] will be created

Plan: 25 to add, 0 to change, 0 to destroy.
```

The droplets don't exist yet, so each step's connection details are unknown until apply:

```text
      + ssh {
          + host             = (known after apply)
          + host_key         = (known after apply)
          + private_key_file = "~/.ssh/id_ed25519"
          + timeout          = "5m"
          + user             = "root"
        }
```

## Apply

```sh
conn3x apply
```

Type `yes` when asked. Conn3x generates the host keys, creates the droplets and the firewall, waits for each droplet to answer on SSH, then runs the steps. Here are the completion lines for `app-1` and the firewall:

```text
tls_private_key.host["app-1"]: Creation complete after 0s [id=18e3e5b867d26da7ce6292481325717dae82d3d2]
digitalocean_droplet.app["app-1"]: Creation complete after 32s [id=628703189]
digitalocean_firewall.app: Creation complete after 1s [id=cc8e903c-0290-4007-9ca1-6eb610eac6b9]
conn3x_package.app__nftables["app-1"]: Creation complete after 52s [id=104.236.112.101:package:nftables]
conn3x_file.app__metadata_rule["app-1"]: Creation complete after 1s [id=104.236.112.101:/etc/nftables/conn3x-metadata.nft]
conn3x_line.app__metadata_rule_at_boot["app-1"]: Creation complete after 0s [id=104.236.112.101:line:/etc/sysconfig/nftables.conf]
conn3x_service.app__metadata_root_only["app-1"]: Creation complete after 1s [id=104.236.112.101:service:nftables.service]
conn3x_user.app__deploy_user["app-1"]: Creation complete after 1s [id=104.236.112.101:user:deploy]
conn3x_authorized_key.app__deploy_key["app-1"]: Creation complete after 1s [id=104.236.112.101:authorized_key:deploy]

Apply complete! Resources: 25 added, 0 changed, 0 destroyed.
```

The three droplets go up side by side, so the whole run took about a minute and a half. Most of that is the droplets booting and `dnf` installing nftables.

When it finishes, the `addresses` output lists each droplet's public address:

```sh
conn3x output addresses
```

```text
{
  "app-1" = "104.236.112.101"
  "app-2" = "143.198.27.100"
  "app-3" = "45.55.37.120"
}
```

Log in as `deploy` to check the account. Your `~/.ssh/known_hosts` doesn't have the droplets' keys, so `ssh` asks you to confirm the fingerprint. Conn3x didn't need to: it already had the key from the plan.

While you're there, ask the metadata service for the user data. As `deploy` the request is refused, so `curl` prints `000` and exits 7. As `root` it still answers.

```sh
curl -s -m 5 -o /dev/null -w '%{http_code}\n' http://169.254.169.254/metadata/v1/user-data
```

Run `conn3x plan` again. It reads the droplets and the firewall from DigitalOcean and the steps from each droplet, and reports no changes:

```text
No changes. Your infrastructure matches the configuration.
```

## Remove one droplet

Take `app-3` out of `local.servers` in `main.tf`:

```hcl
locals {
  servers = toset(["app-1", "app-2"])
}
```

Plan and apply again. The same plan destroys the `app-3` droplet and its host key, removes its six steps, and takes it out of the firewall:

```text
Plan: 0 to add, 1 to change, 8 to destroy.
```

The steps go first, newest first, while the droplet is still there to connect to. The `authorized_key` step defaults to `on_remove = "delete"`, so Conn3x deletes the deploy key from `app-3` before the droplet goes:

```text
conn3x_authorized_key.app__deploy_key["app-3"]: Destruction complete after 1s
conn3x_user.app__deploy_user["app-3"]: Destruction complete after 0s
...
digitalocean_droplet.app["app-3"]: Destruction complete after 21s
tls_private_key.host["app-3"]: Destruction complete after 0s
digitalocean_firewall.app: Modifications complete after 1s [id=cc8e903c-0290-4007-9ca1-6eb610eac6b9]

Apply complete! Resources: 0 added, 1 changed, 8 destroyed.
```

See [Removal](/reference/circuits/removal) for each module's default.

## Destroy the droplets

Destroy everything the configuration created, and type `yes`:

```sh
conn3x destroy
```

```text
Destroy complete! Resources: 17 destroyed.
```

That's the two droplets left, their host keys and steps, and the firewall. The charges stop here. Check the **Droplets** page in the DigitalOcean control panel to confirm none are left. `destroy` doesn't remove the SSH key from your DigitalOcean account, because the configuration didn't create it.

The state is encrypted, but it still holds the host keys, so delete it as well:

```sh
rm -f terraform.tfstate terraform.tfstate.backup
```

## Next steps

- [Reach hosts through a bastion](/tutorials/bastion), for servers without a public address.
- [Create and configure a server in one plan](/guides/provision-and-configure) adds nginx and a firewall to a single droplet.
- [Hosts](/reference/circuits/hosts) covers building `hosts` from resources.
- OpenTofu's [state encryption](https://opentofu.org/docs/language/state/encryption/) docs cover the `encryption` block and its other key providers.
