---
title: Stable, preview, experimental and planned
description: The four words Conn3x uses for how far along something is, what each one promises, and where each applies today.
---

Conn3x labels everything it ships with one of four words. Each says what you can lean on, and how much to test before you do. Anything without a label is stable.

## The four words

**Stable.** Tested on every change, on the systems its page lists. Use it for real work. Conn3x is still before 1.0, so stable means tested, not frozen: if a release changes how you write something stable, its [release notes](https://github.com/conn3xorg/conn3x/releases) say what changed and what to do. Read them before you upgrade.

**Preview.** Usable today, for real servers. The shape of it is settled enough that we tell people to try it, but details may change before 1.0, and there are known gaps that its page names. Try it on hosts you can rebuild before you lean on it.

**Experimental.** It works where we tested it, and the testing is limited: a single setup, a virtual image instead of hardware, or a module new enough that its arguments may change in any release. Don't put it in front of anything critical in production yet. Telling us how it went is the fastest way to move it up.

**Planned.** On the [roadmap](/roadmap), and not in any release. Nothing planned works until a release says it does.

## Preview and experimental together

Windows Server is in preview, and 30 of its 43 `windows_*` modules are out of experimental: the first 25 left it in v0.19.0, and the five added in v0.20.0, `windows_certificate`, `windows_dns_record`, `windows_environment`, `windows_path` and `windows_share`, left it after a run on an AWS Windows Server in December 2026. The other 13 are experimental: the eight added in v0.28.0 and the five added in v0.53.0 pass CI on Windows Server 2022 and 2025 but haven't run on a real server yet. Those labels describe different things.

The preview is about Windows as a whole: Conn3x connects to Windows Server 2022 and 2025 over OpenSSH, puts their steps in the same plan as everything else, and `conn3x drift` checks them. That part works, and it's what the tested [Azure example](https://github.com/conn3xorg/conn3x/tree/main/examples/azure-windows-server) shows.

Experimental is about each module inside it. An experimental module is new, and its arguments may change between releases, so a configuration that uses one may need a few lines changed when you upgrade. A module leaves experimental once it meets every point on the [readiness page](https://github.com/conn3xorg/conn3x/blob/main/docs/windows-readiness.md): CI on Windows Server 2022 and 2025, use in a real circuit, import where it applies, no open bug and a complete page. Its module page says which it is.

## Where each word applies today

| What | Label | Why |
| --- | --- | --- |
| Linux hosts: Rocky Linux, RHEL, AlmaLinux, Fedora, Debian and Ubuntu | Stable | Every change is tested on Rocky Linux 10, Fedora 45, Ubuntu 24.04 and Debian 13. RHEL and AlmaLinux aren't in our CI; Rocky Linux 10 stands in for them. Older releases, such as Rocky Linux 9 or Ubuntu 22.04, aren't tested. |
| The Linux modules, the CLI, `conn3x drift` and `conn3x convert ansible` | Stable | Tested on every change. The converter marks what it can't prove instead of guessing. |
| Official circuits for Linux | Stable | Each is tested on the distributions its page lists. |
| `lifecycle` on steps | Preview | New in v0.8.0. It uses OpenTofu's own lifecycle rules, so they behave as you'd expect, but how they fit steps may still change before 1.0. |
| [`when`](/reference/circuits/steps#when) on steps, to run a step on only some hosts | Preview | New in v0.10.0. It filters the step's `for_each`, so it uses OpenTofu's own rules, but how it reads may still change before 1.0. |
| [`run_once`](/reference/circuits/steps#run_once) on steps, to run a step on one host | Preview | New in v0.10.0. Like `when`, it filters the step's `for_each`, and it's a sync point for every host even under `per_host`. |
| `import` on steps, to [adopt servers you already run](/guides/adopt-servers) | Preview | New in v0.8.0. Since v0.9.0 it works on 21 Linux modules, since v0.11.0 on 25 and since v0.19.0 on 30, since v0.10.0 on Windows modules, since v0.15.0 on 17 of them, and since v0.53.0 on 36, all [listed here](/reference/circuits/steps#import), and through `provider::conn3x::import_id` on steps inside a module. Try it on a server you can rebuild before your oldest one. |
| Windows Server 2022 and 2025 | Preview | Standalone servers work, and so does a domain: a new forest, child domains and new trees, servers joined to it, more domain controllers, and the OUs, groups and users inside it, all from one config in [azure-ad-lab](https://github.com/conn3xorg/conn3x/tree/main/examples/azure-ad-lab). Windows at scale is the work now. |
| 30 of the 43 `windows_*` modules, Active Directory, local users and groups and `windows_update` included | Preview, like Windows Server | The first 25 met every point on the [readiness page](https://github.com/conn3xorg/conn3x/blob/main/docs/windows-readiness.md) in v0.19.0, and the five added in v0.20.0 did in December 2026. |
| The eight `windows_*` modules added in v0.28.0: [`windows_choco_package`](/modules/windows_choco_package), [`windows_download`](/modules/windows_download), [`windows_firewall_profile`](/modules/windows_firewall_profile), [`windows_hostname`](/modules/windows_hostname), [`windows_line`](/modules/windows_line), [`windows_optional_feature`](/modules/windows_optional_feature), [`windows_timezone`](/modules/windows_timezone) and [`windows_user_right`](/modules/windows_user_right) | Experimental | Tested on every change on Windows Server 2022 and 2025, not yet on a real server. `import` on the six that take it is tried on the runners only. The [readiness page](https://github.com/conn3xorg/conn3x/blob/main/docs/windows-readiness.md) says what each needs. |
| The five `windows_*` modules added in v0.53.0: [`windows_audit_policy`](/modules/windows_audit_policy), [`windows_security_policy`](/modules/windows_security_policy), [`windows_volume`](/modules/windows_volume), [`windows_dsc`](/modules/windows_dsc) and [`windows_pagefile`](/modules/windows_pagefile) | Experimental | Tested on every change on Windows Server 2022 and 2025, not yet on a real server. `import` on the four that take it is unit-tested only, and `windows_dsc` doesn't import. The [readiness page](https://github.com/conn3xorg/conn3x/blob/main/docs/windows-readiness.md) tracks what each needs. |
| Running Conn3x itself on Windows (`conn3x.exe`) | Experimental | New in v0.10.0. It ran a plan and apply from Windows Server 2025 against Ubuntu and against itself. |
| Network-device circuits: [RouterOS baseline](/circuits/routeros-baseline), [OPNsense VLANs](/circuits/opnsense-vlans), [Proxmox VE network](/circuits/proxmox-network) | Experimental | Each was tested on a virtual image of its device, not hardware, through a community OpenTofu provider. |
| [Arista EOS modules](/network-devices) (`eos_config`, `eos_hostname`, `eos_vlan` since v0.9.0; `eos_interface` and `eos_user` since v0.10.0; `eos_static_route` since v0.28.0) | Experimental | Tested against cEOS-lab 4.37.0F on a local machine, not in CI and not on hardware. `eos_static_route` is tested against parsed configurations only. |
| [Juniper Junos modules](/network-devices#juniper-junos) (`junos_config`, `junos_hostname`, `junos_vlan`, `junos_interface`, `junos_user` since v0.17.0; `junos_static_route` since v0.20.0) | Experimental | Tested against vJunos-switch 26.2R1.7 on a lab VM, not in CI and not on hardware. |
| [`conn3x lint`](/reference/cli/lint), [`conn3x mcp`](/reference/cli/mcp) and [run reports](/reference/cli/apply#-report) | Experimental | New in v0.10.0. Their output and flags may change between releases. |
| [`conn3x lsp`](/reference/cli/lsp) | Experimental | New in v0.25.0. What it offers may change between releases. |
| [`conn3x each plan`](/reference/cli/each) | Experimental | New in v0.27.0. Plans only; `each apply` isn't here yet. |
| The [`script` step](/modules/script), for modules you write yourself | Experimental | New in v0.26.0. The JSON protocol between Conn3x and your program may change between releases. |
| The [`selinux_port` step](/modules/selinux_port) | Experimental | New in v0.27.0. Every change tests it on hosts without SELinux; with SELinux on, only the nightly runs on real Rocky Linux servers do. |
| The [`container_image`](/modules/container_image), [`container_network`](/modules/container_network) and [`container_volume`](/modules/container_volume) steps | Experimental | New in v0.28.0. Tested on every change with Podman 4 and later; Docker's output is read from unit fixtures only. |
| The [`supervisor_program` step](/modules/supervisor_program) | Experimental | New in v0.28.0. Tested on every change on Ubuntu 24.04; groups and `server_url` are unit-tested only. |
| The [`patch`](/modules/patch) and [`pack`](/modules/pack) steps | Experimental | New in v0.29.0. Tested on every change on Rocky Linux 10 and Debian 13. |
| The [`compose_project` step](/modules/compose_project) | Experimental | New in v0.29.0. Tested on every change with Podman and podman-compose on Rocky Linux 10; Docker's output is read from unit fixtures only. |
| The [`iptables_rule` step](/modules/iptables_rule) | Experimental | New in v0.31.0. Tested on every change on Rocky Linux 10 and Ubuntu 24.04, `persist` included. |
| The [`pam_rule` step](/modules/pam_rule) | Experimental | New in v0.31.0. Tested on every change on Ubuntu 24.04 and Rocky Linux 10. A password login through the edited stack was checked locally; CI checks it only where its containers can verify a password. |
| The [`yaml_value`](/modules/yaml_value) step | Experimental | New in v0.57.0. Fuzzed and reviewed, but not yet run against real-world config files at scale. |
| The [`kernel_args`](/modules/kernel_args) step | Experimental | New in v0.61.0. Run through a real reboot on Rocky Linux 9.8 and 10.2, Ubuntu 24.04 and Debian 13 VMs, as a sudo user with `become`: the arguments were in `/proc/cmdline` after the reboot, `reboot_required` cleared, SELinux labels held on Rocky, and `on_remove = "delete"` took them out again. Not yet run on AlmaLinux, RHEL or an EL8-style host. |
| The [`luks_device`](/modules/luks_device) step | Experimental | New in v0.61.0. Formats, opens, closes and removes a LUKS device on a loop device in end-to-end tests on Rocky Linux 10, with ext4 mounted on top. Not yet run on a VM or through a reboot, so a `/etc/crypttab` line hasn't yet opened a disk at boot. |
| The [`zfs_dataset`](/modules/zfs_dataset) step | Experimental | New in v0.61.0. Run end to end on an Ubuntu 24.04 VM with ZFS 2.2.2 and a file-backed pool: it created a dataset, changed a property, left a child alone when the parent's inherited property changed, refused a create-only change, and destroyed only with `force`. Not yet run on Debian, Rocky with ZFS from its own repository, or FreeBSD. |
| The [`realm_join`](/modules/realm_join) step | Experimental | New in v0.61.0. Joins Rocky Linux 10 and Ubuntu 24.04 to a Samba AD domain controller in end-to-end tests: into an OU, with domain users resolving, a clean second plan, and leaving on removal. Not yet run against a Windows Server domain controller. |
| The [`windows_archive`](/modules/windows_archive) step | Experimental | New in v0.61.0. On Windows Server 2022 and 2025 CI it unpacks a real release zip, refuses 30 kinds of escaping or forbidden entry names, a junction in `dest`, a damaged or short entry and a wrong `sha256`, all with nothing written. |
| The [`rhel_subscription`](/modules/rhel_subscription) step | Experimental | New in v0.61.0. Registered with a real Red Hat account in a RHEL 9 container, not yet on a RHEL VM or on RHEL 10. |
| The [`ssh_certificate`](/modules/ssh_certificate) step | Experimental | New in v0.61.0. In end-to-end tests on Rocky Linux 10, Fedora 45, Ubuntu 24.04 and Debian 13, sshd serves the signed host certificate and an `ssh` client trusting only the CA connects; tested in containers, not yet on a fleet of VMs. |
| The [`tls_locally_signed_cert`](/modules/tls_locally_signed_cert) step | Experimental | New in v0.61.0. Signs with OpenSSL 3 on Rocky Linux 10, Fedora 45, Ubuntu 24.04 and Debian 13 in end-to-end tests, and with OpenSSL 1.1.1 on Alpine 3.16 in unit tests on the host. |
| [`package`](/modules/package) on Arch Linux | Experimental | New in v0.58.0. Tested on every change on the official `archlinux` container image, x86_64 only, not on Manjaro or EndeavourOS. |
| [`repository`](/modules/repository) and [`package_sources`](/modules/package_sources) on SUSE | Experimental | New in v0.28.0. Tested on every change on openSUSE Leap 15.6, not on SUSE Linux Enterprise. |
| [Containers as hosts](/reference/circuits/ssh#containers-instead-of-ssh): `container` in the `ssh` block or a host object, through `podman`, `docker` or `kubectl exec` | Experimental | New in v0.23.0. Unit-tested only; `kubectl exec` can't choose a user. |
| [`conn3x convert salt`](/reference/cli/convert-salt) | Preview | New in v0.54.0, whole state trees since v0.55.0. Every change checks it against a real Salt 3008.6 run on checked-in states. YAML-rendered states and the state modules its page lists only; the rest stays for review. |
| [`conn3x convert puppet -hiera`](/reference/cli/convert-puppet) | Preview | New in v0.56.0. Every change checks it against OpenVox 9.5.0 on checked-in Hiera data. Hiera data only: Puppet manifests, classes and resources don't convert yet. |
| [`conn3x convert chef`](/reference/cli/convert-chef) | Preview | New in v0.58.0; templates, chef-repos, data bags, loops, guards and `:before` since v0.59.0. Every change checks it against Cinc Client 19.4.46 on Debian 13 and Rocky Linux 10, on checked-in cookbooks. The seventeen resource types its page lists only; the rest stays for review, and no Ruby is run. |
| [Inventory scripts](/reference/cli/run#from-an-inventory-script) in `conn3x run -i` and `conn3x convert ansible -i` | Preview | New in v0.56.0. Tested on every change on Linux and macOS. Refused on Windows, and inventory plugins aren't read. |
| [`backup = true` and `conn3x rollback`](/reference/cli/rollback) | Stable | New in v0.52.0. Tested on every change on the Linux hosts above, for `file`, `template`, `line`, `block`, `ini` and `replace`. |
| [`conn3x run`](/reference/cli/run), ad-hoc commands, tasks and plans | Stable | New in v0.16.0. Tested on every change on the Linux hosts above. |
| The host agent | Experimental | Off by default. Conn3x runs every command over plain SSH unless you turn it on. |
| The [Circuit Builder](https://conn3x.org/build), for hosts you already have | Stable | CI validates every circuit it offers, alone and in a set of realistic builds. |
| The Builder creating the servers on AWS, Azure, Google Cloud or DigitalOcean | Preview | We've applied its configs on real servers on all four, by hand rather than on every change. On Azure it creates Linux hosts only. |
| [VyOS modules](/network-devices#vyos) (`vyos_config`, `vyos_hostname`, `vyos_interface` since v0.18.0; `vyos_static_route` and `vyos_user` since v0.20.0) | Experimental | Tested against VyOS 2026.11.13-0016-rolling in a container on a lab VM, not in CI and not on hardware. |
| [Cisco IOS modules](/network-devices#cisco-ios-xe) (`ios_config` since v0.20.0; `ios_hostname`, `ios_interface`, `ios_vlan`, `ios_static_route` and the `conn3x_ios_device` data source since v0.28.0; `ios_banner` since v0.52.0) | Experimental | `ios_config` is tested against IOS XE 17.18 (IOL-XE), IOS XE 26.02 (IOL-L2-XE) and classic IOS 15.9 (IOSv) in Cisco Modeling Labs on a lab VM, not in CI and not on hardware. Classic IOS needs `legacy_algorithms` on the device's host. The other five steps are tested against parsed running configurations only; [#1815](https://github.com/conn3xorg/conn3x/issues/1815) asks for testers with a lab device. |
| Windows hosts in the Builder, macOS hosts | Planned | See the [roadmap](/roadmap). |

## Now, Next and After that

The roadmap groups planned work under Now, Next, After that, Later and Last. Those headings give the order we'll build things in. Everything under them is planned, Now included, until a release ships it, and then it gets one of the other three words.
