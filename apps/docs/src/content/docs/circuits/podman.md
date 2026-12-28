---
title: Podman
description: "Installs Podman and runs your containers as systemd services through Quadlet, with secrets kept in a root-only file."
---

<!-- Generated from the README, variables and outputs of conn3xorg/circuit-podman at v0.2.4. -->

[![Conn3x grade](https://conn3x.org/circuits/podman/grade.svg)](https://conn3x.org/circuits/podman/grade)

A Conn3x circuit that installs Podman from your distribution's own repositories and runs your containers as systemd services through Quadlet. There's no daemon and no Compose file: each container is a unit, so `systemctl status`, `journalctl -u` and boot ordering work the way they do for anything else on the box.

You describe each container in your configuration, with an image pinned to a tag or digest. A change shows up in `conn3x plan` as a diff of its unit file, and the apply restarts only the container that changed. Secrets go in a separate ephemeral input, which Conn3x writes to the host without putting it in state or the plan.

**New to Conn3x?** [Conn3x](https://conn3x.org) is an IaCC tool: infrastructure as code and configuration management in one binary, one plan and one state. You describe your servers and what runs on them in HCL, `conn3x plan` previews every change, and `conn3x apply` applies it. A circuit is a reusable Conn3x module for one concern; this circuit's concern is Podman.

## Usage

```hcl
variable "grafana_password" {
  type      = string
  ephemeral = true
}

module "podman" {
  source = "github.com/conn3xorg/circuit-podman?ref=v0.2.4"

  hosts                = { apps = "192.168.1.30" }
  ssh_private_key_file = "~/.ssh/id_ed25519"

  containers = {
    whoami = {
      image       = "docker.io/traefik/whoami:v1.11"
      ports       = ["8080:80"]
      auto_update = true
    }
    grafana = {
      image       = "docker.io/grafana/grafana:13.3.2"
      ports       = ["3000:3000"]
      volumes     = ["grafana:/var/lib/grafana"]
      environment = { GF_USERS_ALLOW_SIGN_UP = "false" }
    }
  }
  secrets = {
    grafana = { GF_SECURITY_ADMIN_PASSWORD = var.grafana_password }
  }
  auto_update_timer = true
}
```

Then run `conn3x init` and `conn3x apply -var grafana_password=...`. A second `conn3x plan` says `No changes.`

For hosts created in the same plan, pass host objects with the host key you generated, so Conn3x checks it without a known_hosts entry:

```hcl
hosts = {
  for name, d in digitalocean_droplet.app : name => {
    address  = d.ipv4_address
    host_key = tls_private_key.host[name].public_key_openssh
  }
}
```

To try it on a throwaway container first, see [examples/local](https://github.com/conn3xorg/circuit-podman/tree/v0.2.4/examples/local).

## What it does

On each host, in order:

1. Installs the `podman` package from the distribution's repositories.
2. When `registries` is set, writes `/etc/containers/registries.conf.d/50-conn3x.conf` with `unqualified-search-registries`, so short names like `nginx:1.30-alpine` resolve against it. Emptying `registries` deletes the file again.
3. For each container, writes its secrets to `/etc/containers/env/NAME.env` with mode `0600`. A container without secrets gets an empty file.
4. Writes `/etc/containers/systemd/NAME.container`, a Quadlet unit with the image, ports, volumes, environment and any `extra` lines, plus `Restart=always` and `WantedBy=default.target`.
5. When a container's unit or env file changed, runs `systemctl daemon-reload` and restarts `NAME.service`. The first apply starts it.
6. Starts any container service that isn't running.
7. When `auto_update_timer` is true, starts and enables `podman-auto-update.timer`.

Quadlet turns each `.container` file into `NAME.service` when systemd reloads. Generated units can't be enabled with `systemctl enable`; the `[Install]` section is what starts them at boot.

Every container gets `ContainerName=NAME`, so `podman ps`, `podman logs NAME` and `podman exec NAME` use the name you gave it.

Ports are published on all addresses unless you say otherwise, as in `"127.0.0.1:8080:80"`.

Volumes take Podman's `-v` syntax: a named volume such as `grafana:/var/lib/grafana` is created on first start, but a host path such as `/srv/media:/media` must already exist. On Rocky Linux and Fedora, where SELinux enforces, a host path needs `:Z` (private to the container) or `:z` (shared), as in `/srv/media:/media:z`, or the container can't read it; CI doesn't test host-path volumes.

### Images and auto-update

Use fully qualified images, such as `docker.io/library/nginx:1.30-alpine`, and you won't need `registries` at all. Every image needs a tag or a digest. The plan fails on a bare `nginx` or `docker.io/library/nginx`, so an image never drifts as `:latest` without you choosing it.

With `auto_update = true`, the unit gets `AutoUpdate=registry`. Podman then checks the registry for a newer image under the same tag when `podman auto-update` runs, and restarts the container if it pulled one. That only makes sense with a moving tag such as `1.29-alpine`. Auto-update needs a fully qualified image, such as `docker.io/library/nginx:1.30-alpine`, so the plan fails on a short name with `auto_update`. Set `auto_update_timer = true` to have the timer run it daily, or run `podman auto-update` yourself.

### Secrets

`secrets` is ephemeral and sensitive: the values reach the host's env file but not the plan, state or the unit file. State only records an HMAC of the file, so a changed secret shows up as a changed `content_hmac` and restarts that container. Podman reads the file as `KEY=VALUE` lines, taking each value literally, so a value can't hold a newline. The plan fails on a secret for a name that isn't in `containers`, or on a variable name that isn't letters, digits and `_`.

### Removing a container

Deleting a container from `containers` leaves its unit file and service in place. Stop it and delete the file on the host first, then remove it from your configuration:

```sh
systemctl stop NAME
rm /etc/containers/systemd/NAME.container /etc/containers/env/NAME.env
systemctl daemon-reload
```

### What it doesn't do

- Rootless containers. Units go in `/etc/containers/systemd` and run as root.
- Pods, networks, volumes or builds as Quadlet units of their own. Add `Network=` or `Pod=` lines through `extra` and create those units yourself.
- Firewall ports. Podman adds its own forwarding rules for published ports. Use the [firewall circuit](/circuits/firewall) for the host's own rules.

## When things go wrong

Look at the service first: `systemctl status NAME.service` shows how systemd sees the container, `journalctl -u NAME.service` has its logs and `podman logs NAME` has the process's own output. Then `conn3x plan`: on a healthy host it says `No changes.`, and anything it shows is what the circuit still wants to change.

- **The plan fails before touching the host.** A validation message names the input to fix: an image without a tag or digest, an `auto_update` image that isn't fully qualified, an environment or secret name that isn't a valid shell name, a secret for a container that isn't in `containers`, or a registry that isn't a host name.
- **The container keeps restarting or never comes up.** Its logs say why. A host path in `volumes` that doesn't exist on the host keeps the container from starting: create the directory, then `systemctl restart NAME.service`.
- **The container can't read a host directory on Rocky Linux or Fedora.** SELinux is enforcing: add `:Z` (or `:z` if other containers share the directory), as in `/srv/media:/media:Z`.
- **A container's restart fails while a package upgrade runs.** A libc6 or systemd upgrade makes systemd re-execute itself mid-apply, which used to fail the restart step. Ref v0.2.0 or later retries across the re-exec, so upgrade the module's `ref`.
- **The plan wants to redo something you changed by hand.** That's the circuit putting its own version back. Stop a container with `systemctl stop NAME.service` and the next apply starts it again; edit a file it manages under `/etc/containers` and the next apply rewrites it.

## Inputs

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `hosts` | any | Required | Hosts to configure, by name. Each value is an address, such as `"203.0.113.10"`, or a host object such as `{ address = "203.0.113.10", host_key = "ssh-ed25519 AAAA..." }`. A host object can also set `user`, `port`, `private_key_file` and `jump_hosts`. The two forms can be mixed. |
| `ssh_user` | string | `"root"` | User to log in as. |
| `ssh_port` | number | `22` | SSH port. |
| `ssh_private_key_file` | string | `null` | Path to a private key. When null, Conn3x uses the SSH agent. |
| `ssh_known_hosts_file` | string | `null` | known_hosts file to check host keys against. When null, `~/.ssh/known_hosts`. Not used for a host object with `host_key`. |
| `ssh_become` | bool | `false` | Run commands as root through sudo. Set it when `ssh_user` isn't root. |
| `containers` | map(object) | `{}` | Containers to run, by name. Names use lowercase letters, digits, `.`, `-` and `_`. Each takes `image` (required, with a tag or digest), `ports` and `volumes` (lists of strings in Podman's `-p` and `-v` syntax), `environment` (map of strings), `extra` (list of extra lines for the `[Container]` section, such as `"Network=host"`) and `auto_update` (bool, default `false`). |
| `secrets` | map(map(string)), sensitive, ephemeral | `{}` | Ephemeral. Secret environment variables by container name, such as `{ grafana = { GF_SECURITY_ADMIN_PASSWORD = var.grafana_password } }`. |
| `registries` | list(string) | `[]` | Registries to search for short image names, in order, such as `["docker.io"]`. Give one: with two or more, Podman refuses short names under systemd, since it has no terminal to ask which one you meant. When empty, the distribution's setting stays. |
| `auto_update_timer` | bool | `false` | Start and enable `podman-auto-update.timer`. Setting it back to `false` leaves the timer as it is. |

## Outputs

| Name | Description |
| --- | --- |
| `services` | Each container's systemd service, such as `{ whoami = "whoami.service" }`. |

## Requirements

Requires Conn3x v0.29.0 or later and systemd on each host, with outbound HTTPS to your distribution's mirrors and to the registries your images come from. Quadlet ships with Podman 4.4 and later; the oldest Podman this was tested with is 4.9.3 on Ubuntu 24.04.

## Tested on

Rocky Linux 10 (Podman 5.8), Fedora 45 (Podman 6.1), Ubuntu 24.04 (Podman 4.9) and Debian 13 (Podman 5.4). CI applies [examples/local](https://github.com/conn3xorg/circuit-podman/tree/v0.2.4/examples/local) to each on amd64, checks that the second plan has no changes, and checks that the example container answers on its published port with the name from its env file.

The CI containers run with SELinux off. On a Rocky Linux 10 droplet with SELinux enforcing, the example was applied by hand alongside an nginx container serving a host directory mounted with `:Z`. Both answered, the second plan had no changes, and the audit log had no denials. The same held on Fedora 44 and AlmaLinux 10 droplets with SELinux enforcing, and both containers came back on their own after a reboot. Without `:Z`, the same directory was unreadable from inside the container.

## License

MPL-2.0. See [LICENSE](https://github.com/conn3xorg/circuit-podman/blob/v0.2.4/LICENSE). Podman itself is Apache-2.0.

## Distributions in CI

At v0.2.4, [CI](https://github.com/conn3xorg/circuit-podman/blob/v0.2.4/.github/workflows/ci.yml) applies this circuit on Rocky Linux 10, Fedora 45, Ubuntu 24.04 and Debian 13.

## Modules it uses

The steps in [`main.circuit.hcl`](https://github.com/conn3xorg/circuit-podman/blob/v0.2.4/main.circuit.hcl) at v0.2.4 call 4 Conn3x modules:

- [`package`](/modules/package), in 1 step: An OS package, installed with dnf on the Red Hat family and apt on Debian and Ubuntu.
- [`file`](/modules/file), in 3 steps: A regular file on a host: its content, mode and ownership.
- [`service_action`](/modules/service_action), in 2 steps: Restarts, reloads, starts or stops a systemd unit when its triggers change.
- [`service`](/modules/service), in 2 steps: A systemd unit: whether it runs, and whether it starts at boot.

## Versions

9 tagged versions since 28 October 2026, newest first.

- [v0.2.4](https://github.com/conn3xorg/circuit-podman/tree/v0.2.4), 26 November 2026
- [v0.2.3](https://github.com/conn3xorg/circuit-podman/tree/v0.2.3), 25 November 2026
- [v0.2.2](https://github.com/conn3xorg/circuit-podman/tree/v0.2.2), 24 November 2026
- [v0.2.1](https://github.com/conn3xorg/circuit-podman/tree/v0.2.1), 24 November 2026
- [v0.2.0](https://github.com/conn3xorg/circuit-podman/tree/v0.2.0), 23 November 2026
- [v0.1.3](https://github.com/conn3xorg/circuit-podman/tree/v0.1.3), 20 November 2026
- [v0.1.2](https://github.com/conn3xorg/circuit-podman/tree/v0.1.2), 6 November 2026
- [v0.1.1](https://github.com/conn3xorg/circuit-podman/tree/v0.1.1), 5 November 2026
- [v0.1.0](https://github.com/conn3xorg/circuit-podman/tree/v0.1.0), 28 October 2026

## Related circuits

- [Firewall](/circuits/firewall): A default-deny ufw or firewalld firewall, picked per host, that opens SSH before it turns on.
- [Docker](/circuits/docker): Installs Docker Engine from Docker's repository and runs your Compose stacks from files in your configuration.
- [k3s](/circuits/k3s): A k3s Kubernetes cluster from servers and agents, with embedded etcd for HA and Raspberry Pi OS support.
- [kubeadm](/circuits/kubeadm): An upstream Kubernetes cluster with kubeadm: containerd, pkgs.k8s.io, HA control planes and a pod network.
- [MicroShift](/circuits/microshift): Turns one Rocky Linux 10 box into a single-node MicroShift cluster, with every unsigned package pinned by checksum.
- [Rancher](/circuits/rancher): Install Rancher Manager on a k3s cluster with Helm and cert-manager, at pinned versions, with the bootstrap password kept out of state.
- [containerd](/circuits/containerd): Install pinned containerd, runc and CNI plugins from upstream releases, with systemd unit and config.toml.
- [Nomad](/circuits/nomad): A HashiCorp Nomad cluster from a pinned release, with an odd server count, gossip encryption and ACLs on, and no secrets in state.

## Source

- Repository: [conn3xorg/circuit-podman](https://github.com/conn3xorg/circuit-podman). This page covers [v0.2.4](https://github.com/conn3xorg/circuit-podman/tree/v0.2.4); the repository's [tags](https://github.com/conn3xorg/circuit-podman/tags) list every release.
- Examples: [examples/local](https://github.com/conn3xorg/circuit-podman/tree/v0.2.4/examples/local).
