---
title: Glossary
description: "What the words in the Conn3x docs mean: circuit, step, module, probe, handler, rescue, drift, on_remove, in_sync, revision and more, each with a link to its reference page."
---

The words the docs use for Conn3x's own ideas, in one place. Terraform and OpenTofu terms, such as resource, provider and state, mean what they mean there.

## Agent

The Conn3x host agent is an [experimental](/reference/maturity) program whose builds are bundled inside the Conn3x binary, one per architecture. It's off by default, and without it Conn3x runs every command over plain SSH. [`conn3x version`](/reference/cli/version) lists the builds a binary carries.

## become

An `ssh` block setting that runs every command on the host as root, through `sudo`, or through `doas` with `become_method`. See [SSH](/reference/circuits/ssh).

## Circuit

A circuit configures a group of hosts. It names them in `hosts`, says how to reach them in an `ssh` block, and lists the steps to run on them. It lives in a `.circuit.hcl` file, or in an ordinary `.tf` file beside your resources. See [the circuit language](/reference/circuits) and [Concepts](/concepts).

The word also names a published, reusable circuit, such as [circuit-nginx](/circuits/nginx), that you call as a module.

## Circuit grade

The A to F grade every published circuit gets from a list of checks, such as whether CI applies it on real distributions. See [Circuit grades](/reference/circuit-grades).

## Converter

`conn3x convert ansible`, `chef`, `puppet` and `salt` turn another tool's code into circuits. `conn3x convert ansible` writes a step only when it can show the step does what Ansible does, and leaves the rest commented out with the reason. See [conn3x convert ansible](/reference/cli/convert-ansible) and [How much of a role converts](/guides/ansible-convert-coverage).

## Drift

A difference between what a host or cloud resource has now and what the last apply left there: a file someone edited, a service someone stopped. Every plan reads the hosts, so every plan sees drift and shows the change that puts it back. [`conn3x drift`](/reference/cli/drift) only reports it. See [Find drift](/guides/drift).

## Handler

A block that restarts or reloads a systemd service, or since v0.48.0 runs a command, on the hosts where a step that notifies it changed something. Handlers run after the circuit's steps, in the order they're written, unless a `flush` runs them sooner. See [Handlers](/reference/circuits/handlers).

## Host fact

What Conn3x reads about a server over SSH when you plan, such as its operating system, architecture or memory, through the `conn3x_host` data source. See [Host facts](/reference/host-facts).

## import

A step argument that adopts what's already on a host into state, so Conn3x manages it from then on without creating it first. See [import](/reference/circuits/steps#import) and [Adopt servers](/guides/adopt-servers).

## in_sync

A read-only attribute many modules record: whether the host matched the step when Conn3x last read it. A step that isn't in sync plans a change. You'll see it in [`conn3x show`](/reference/cli/show).

## Lowering

How a circuit becomes plain OpenTofu resources: each step is a `conn3x_MODULE` resource with one instance per host, so `step "nginx"` in circuit `web` is `conn3x_package.web__nginx["web1"]`. That's why a cloud server and the packages on it fit in one plan. See [Addresses](/reference/circuits/addresses).

## Module

What a step does: `package`, `file`, `service`, `firewalld` and more than 160 others. Each step has exactly one module block. Every module has its own page, and the [modules overview](/modules) lists them all.

Terraform's own modules, a directory of `.tf` files you call with a `module` block, work in Conn3x too, and a published circuit is one.

## on_remove

A module argument that says what happens on the host when its step is removed from the circuit or destroyed: `"forget"` leaves the host as it is, and `"delete"` takes away what the step made. Each module's page gives its default. See [Removal](/reference/circuits/removal).

## only_if

A step argument like `when`, except that its condition can wait for the apply. Use it when the answer comes from the host after an earlier step changed it, usually from a probe. See [only_if](/reference/circuits/steps#only_if).

## Probe

A block that runs a command on every host in the circuit and gives later steps its `exit_code`, `stdout` and `stderr`, usually for an `only_if` to read. It must not change the host, since every plan runs it. See [probe](/reference/circuits/steps#probe).

## Rescue

A block that runs on a host only when a step or handler it watches failed there, to put the host back the way it was, as Ansible's `rescue` does. See [Rescues](/reference/circuits/rescues).

## Revision

A computed value on every host step. Conn3x gives a step a new revision when an apply changes something on the host and keeps the old one when nothing changed, which is how handlers know what to run. See [Revision and handlers](/internals/revision-and-handlers).

## run_once

A step argument that runs the step on one host only, for what happens once per circuit, such as a database migration. See [run_once](/reference/circuits/steps#run_once).

## Step

One unit of work in a circuit: a module applied to every host. Steps run in the order they're written, and by default a step starts only after the step before it has finished on every host. See [Steps](/reference/circuits/steps).

## when

A step argument that runs the step only on the hosts where a condition is true, as Ansible's `when` does. The condition must be known when you plan. See [when](/reference/circuits/steps#when).

## Write-only argument

An argument whose value reaches the host but never the plan or the state, such as a file's `content_wo` or a user's `password_wo`. `conn3x show` prints `(write-only attribute)` in its place. See [Secrets in files](/concepts#secrets-in-files).
