---
title: Get involved
description: Ways to help Conn3x, most of them without writing Go. Report a bug, answer a question, share a circuit, fix the docs, test a release or pick up an issue.
---

Most of what Conn3x needs right now isn't code. A bug report with the plan output in it, an answered question or a fixed sentence in these docs all make the next person's day easier, and every merged change from outside the project is thanked by name in the [release notes](https://github.com/conn3xorg/conn3x/releases).

The ways in below start with the ones that need the least setup.

## Tell us what surprised you

Use Conn3x on a server of your own and notice where it didn't do what you expected. A plan that changed something you didn't ask for, an error that didn't say what was wrong, a step that worked on Ubuntu and not on Rocky: those are bugs, and they're the reports we most want.

[Open an issue](https://github.com/conn3xorg/conn3x/issues/new/choose) and pick the template that fits. Include the `conn3x version`, the distribution of the host, and the plan or apply output. If you're not sure it's a bug, ask in [Q&A](https://github.com/conn3xorg/conn3x/discussions/categories/q-a) first.

## Answer a question

[Discussions](https://github.com/conn3xorg/conn3x/discussions) is where people ask how to do things and share what they've built. If you've solved something someone else is stuck on, answer it. You don't need to be sure: "this worked for me on Debian 13" is useful.

## Share a circuit

If you've written a circuit for something you run, other people probably run it too. [Share a circuit](/guides/share-a-circuit) covers packaging it as a module, testing it on a container and listing it on [conn3x.org/circuits](https://conn3x.org/circuits).

Not ready to publish? Post what you have in the [Circuits](https://github.com/conn3xorg/conn3x/discussions/categories/circuits) category. Rough is fine, and that's where people ask for the ones they'd like to see.

## Write with us

Good writers are harder to find than good developers, and they're what we need most. All of this was written by the people who built the software, and it reads that way in places. You don't need to know Go, OpenTofu or Ansible: you can edit in the browser, and we check every fact before it goes out.

- **Technical writers:** every circuit's README has its own issue listing where to start, and the docs still need a style guide and a glossary.
- **Content writers:** posts about real jobs Conn3x does, social drafts from what we've published, and an honest read of the website.

The [style guide](/style) has the decisions we've made so far. It's all under the [writers wanted label](https://github.com/search?q=org%3Aconn3xorg+label%3A%22writers+wanted%22+state%3Aopen&type=issues). Not sure where to begin? Say what you like writing in [Discussions](https://github.com/conn3xorg/conn3x/discussions).

## Improve the docs

Every page here has an **Edit page** link at the bottom. It opens the page's Markdown on GitHub, where you can change it and open a pull request from the browser. Typos, a step that didn't work as written, an example that's missing: all welcome.

The docs and the website live in [conn3xorg/web](https://github.com/conn3xorg/web).

## Test a release

Releases come out often, and each one is tested on Rocky Linux 10, Fedora 45, Ubuntu 24.04 and Debian 13. Your servers are none of those exactly. When a new [release](https://github.com/conn3xorg/conn3x/releases) lands, run your configuration against a host you don't mind touching, or a container from the [local tutorial](/tutorials/try-locally), and tell us what changed. A report that says "v0.7.0 works on my setup" helps too, in Discussions.

## Pick up an issue

Issues labelled [good first issue](https://github.com/conn3xorg/conn3x/labels/good%20first%20issue) are small, and they name the file to change and the test to add. [help wanted](https://github.com/conn3xorg/conn3x/labels/help%20wanted) issues are bigger, and are ready for anyone to take on. Comment on one to say you're taking it, and a maintainer will assign it to you.

Read [CONTRIBUTING.md](https://github.com/conn3xorg/conn3x/blob/main/CONTRIBUTING.md) before you start. It covers building and testing, and how to keep changes to OpenTofu's own files small. Every commit needs a DCO sign-off:

```sh
git commit -s
```

There's no contributor licence agreement, and your commits land under your name.

## Report a security problem

Don't open a public issue for a vulnerability. Email [security@conn3x.org](mailto:security@conn3x.org), or use GitHub's [private vulnerability reporting](https://github.com/conn3xorg/conn3x/security/advisories/new). [SECURITY.md](https://github.com/conn3xorg/conn3x/blob/main/SECURITY.md) has the details.

Published advisories, newest first:

- [GHSA-49x9-pjp3-38rh](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-49x9-pjp3-38rh): `convert ansible`, `convert salt` and `convert puppet` followed links out of the tree they read, so a playbook, state tree or control repo could copy a file from your machine, such as a credential, into the circuit. Fixed in v0.59.0. See [Roles you didn't write](/reference/cli/convert-ansible#roles-you-didnt-write).
- [GHSA-474c-cggq-928f](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-474c-cggq-928f): `convert ansible` and `convert salt` could write a role's or state's template text into a `.tftpl` as a live `${...}` or `%{...}` directive, which ran on your machine at apply. Fixed in v0.58.0. See [Roles you didn't write](/reference/cli/convert-ansible#roles-you-didnt-write).
- [GHSA-pvv7-6hq6-m2pf](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-pvv7-6hq6-m2pf): values from `conn3x_secrets`, `conn3x_hostdata` and `conn3x_ssh_tunnel` could be saved in state and plan files. Fixed in v0.33.0.
- [GHSA-vw46-5wwm-wc8g](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-vw46-5wwm-wc8g): `convert ansible` wrote role strings into HCL unescaped, so a role could make the circuit evaluate an expression. Fixed in v0.24.0.
- [GHSA-jrhv-423m-2qwq](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-jrhv-423m-2qwq): `conn3x mcp`'s `validate` and `summarise_plan` ran Conn3x in any directory an assistant named. Fixed in v0.12.0.
- [GHSA-88r7-6xcj-vp79](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-88r7-6xcj-vp79): `eos_user` could record a password in state that the switch never accepted. Fixed in v0.12.0.
- [GHSA-qj6w-8h5x-mgpm](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-qj6w-8h5x-mgpm): `windows_file` and `windows_package` could act outside the folder they checked. Fixed in v0.12.0.
- [GHSA-mq96-3gxw-qrpg](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-mq96-3gxw-qrpg): the path guard let root act on some paths other accounts can change. Fixed in v0.12.0. See [Paths as root](/guides/paths-as-root).
- [GHSA-8543-xr34-5mmx](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-8543-xr34-5mmx): `confirm_after` restored a file as root through a path a local user controls. Fixed in v0.12.0.
- [GHSA-px9w-xcwm-8438](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-px9w-xcwm-8438): `convert ansible` could write playbook text into the circuit as live HCL. Fixed in v0.12.0.
- [GHSA-vjfh-6jw8-5rq9](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-vjfh-6jw8-5rq9): `directory` and `file` steps followed symlinks a local user could plant. Fixed in v0.6.12. See [Paths as root](/guides/paths-as-root).
- [GHSA-78rx-v8vx-rjhg](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-78rx-v8vx-rjhg): `authorized_key` followed symlinks in a user's home as root. Fixed in v0.6.10.
