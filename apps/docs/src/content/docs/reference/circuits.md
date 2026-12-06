---
title: Circuit language
description: What a circuit is, which files circuits go in, and how Conn3x turns each step into a resource with one instance per host.
---

Conn3x configuration is OpenTofu configuration with one more block type, `circuit`. A circuit configures a group of hosts over SSH, Linux or, [in preview](/reference/maturity), Windows Server: it names the hosts, says how to log in to them, and lists the steps to apply to each one, in order.

This section documents the circuit language in Conn3x v0.10.0. Everything else in a configuration, such as variables, resources, modules, outputs and state, works as the [OpenTofu language documentation](https://opentofu.org/docs/language/) describes.

```hcl
circuit "web" {
  hosts = {
    web1 = "203.0.113.10"
    web2 = "203.0.113.11"
  }

  ssh {
    user   = "deploy"
    become = true
  }

  step "nginx" {
    package {
      name = "nginx"
    }
  }

  step "config" {
    file {
      path    = "/etc/nginx/conf.d/site.conf"
      content = "server { listen 80; server_name ${each.key}.example.com; }\n"
    }
    notify = [handler.reload]
  }

  step "running" {
    service {
      name    = "nginx"
      state   = "started"
      enabled = true
    }
  }

  handler "reload" {
    service {
      name   = "nginx"
      action = "reload"
    }
  }
}
```

## Syntax

```text
circuit "NAME" {
  hosts        = EXPRESSION
  strategy     = "lockstep" | "per_host"           # optional
  batch_size   = NUMBER | "PERCENT%" | [SIZE, ...] # optional, with per_host
  max_failures = NUMBER | "PERCENT%"               # optional, with batch_size

  ssh {
    ARGUMENT = EXPRESSION
    ...
  }

  step "NAME" {
    MODULE {
      ARGUMENT = EXPRESSION
      ...
    }
  }

  flush "NAME" {}                        # optional, since v0.48.0

  handler "NAME" {
    service {
      name = EXPRESSION
    }
  }
}
```

A circuit block takes one label, the circuit's name, and these arguments and blocks:

| Name | Required | Description |
| --- | --- | --- |
| `hosts` | Yes | The hosts to configure. A map of host names to addresses or host objects, or a set of addresses. See [Hosts](/reference/circuits/hosts). |
| `strategy` | No | `"lockstep"`, the default: each step waits for the step before it on every host. `"per_host"`: each host runs its own chain of steps. Since v0.9.0. See [Per host](/reference/circuits/steps#per-host). |
| `batch_size` | No | Apply the circuit to this many hosts at a time, such as `2`, or this percentage of the hosts that change, such as `"20%"`, or a list of them, such as `[1, 5, "50%"]`: each the next batch's size, the last repeating. Needs `strategy = "per_host"`, and has to be a constant. New in v0.15.0; lists since v0.53.0. See [Batches that widen](/reference/cli/apply#batches-that-widen). |
| `max_failures` | No | With `batch_size`, how many hosts may fail before no more batches start: a number, such as `2`, or a percentage of the batch that ran, rounded down, such as `"20%"`. A batch whose every host failed stops the rollout either way. A constant. Defaults to `0`: the first failure stops the rollout. New in v0.15.0; percentages since v0.16.0, of the batch since v0.53.0. See [When a rollout stops](/reference/cli/apply#when-a-rollout-stops). |
| `ssh` | Yes | Exactly one block. How to log in to every host. See [The ssh block](/reference/circuits/ssh). |
| `step` | No | Any number of blocks. Each holds one module and runs on every host, in the order written. See [Steps](/reference/circuits/steps). |
| `handler` | No | Any number of blocks. Each restarts or reloads a service, or, since v0.48.0, runs a command, on the hosts where a step that notifies it changed something. Since v0.48.0, handlers run in the order written. See [Handlers](/reference/circuits/handlers). |
| `flush` | No | Since v0.48.0. Any number of blocks, between steps. Each runs the handlers notified above it there, before the steps below it. See [Flush](/reference/circuits/handlers#flush). |

A circuit with no steps is valid and does nothing.

## Names

Circuit, step, handler and flush names must be valid identifiers: letters, digits, underscores and hyphens, not starting with a digit. They can't contain a double underscore (`__`), because Conn3x uses it to join circuit and step names.

Step names must be unique within a circuit, and so must handler names and flush names. Two circuits can use the same step and handler names. Circuit names must be unique within a module, across all its files: a circuit declared in two files is an error that names both.

## Files

Circuits can go in two kinds of file:

- `.circuit.hcl` files. Conn3x reads them like `.tf` files, so a `.circuit.hcl` file can also hold variables, resources, outputs and any other block.
- `.tf` and `.tofu` files, next to your resources.

Use whichever suits the project. A common layout keeps the cloud in `main.tf` and the hosts in `web.circuit.hcl`. Circuits must be written in native HCL syntax. JSON configuration files (`.tf.json`) can't contain circuits.

Circuits can go in child modules as well as the root module. Their resources then have a `module.NAME.` prefix. See [Resource addresses](/reference/circuits/addresses).

## How a circuit becomes resources

Conn3x doesn't add a new kind of object to the plan. When it reads the configuration, it turns every step and every handler into an ordinary managed resource of its built-in `conn3x` provider:

| In the circuit | Resource |
| --- | --- |
| `step "NAME"` using module `MODULE` in circuit `CIRCUIT` | `conn3x_MODULE.CIRCUIT__NAME` |
| `step "NAME"` using `template` | `conn3x_file.CIRCUIT__NAME` |
| `step "NAME"` using `ufw` | `conn3x_ufw_rule.CIRCUIT__NAME` |
| `handler "NAME"` with a `service` block | `conn3x_service_action.CIRCUIT__NAME` |
| `handler "NAME"` with a `command` block, since v0.48.0 | `conn3x_command_action.CIRCUIT__NAME` |
| `handler "NAME"`'s run at `flush "FLUSH"`, since v0.48.0 | `conn3x_service_action.CIRCUIT__NAME__FLUSH`, or `conn3x_command_action.CIRCUIT__NAME__FLUSH` |

Each resource has `for_each` set to the circuit's `hosts`, so it has one instance per host, keyed by the host's name. A step with its own [`for_each`](/reference/circuits/steps#for_each) has one instance per host and item instead, keyed `"HOST/ITEM"`.

Each instance gets the circuit's `ssh` block, with the host's address filled in. Each step depends on the step before it, and each handler depends on the last step and watches the steps that notify it. Since v0.48.0, each handler also depends on the handler written before it.

For the circuit above, a plan shows these instances:

```text
conn3x_package.web__nginx["web1"]
conn3x_package.web__nginx["web2"]
conn3x_file.web__config["web1"]
conn3x_file.web__config["web2"]
conn3x_service.web__running["web1"]
conn3x_service.web__running["web2"]
conn3x_service_action.web__reload["web1"]
conn3x_service_action.web__reload["web2"]
```

Because steps are resources, everything that works with resources works with them: `plan` and `apply`, state, references from other resources and outputs, `-target`, `moved` and `removed` blocks, and the `state` commands. The names above are what you use for all of these.

## Validation warnings

`conn3x validate` and `conn3x plan` warn about two things in a circuit:

- A handler that no step notifies. It never runs, and Conn3x creates no resource for it.
- A file that one step writes whole, with `file` or `template`, while another step in the same circuit edits part of it with `line`, `block`, `ini`, `replace` or `limit`. Each apply would undo the other. Put the edit in the file's content instead. Conn3x can only compare paths written as literal strings.

## In this section

- [Hosts](/reference/circuits/hosts): the `hosts` argument, host objects and instance keys.
- [The ssh block](/reference/circuits/ssh): every connection setting, jump hosts, host keys and sudo.
- [Steps](/reference/circuits/steps): ordering, dependencies, `for_each` and `lifecycle`.
- [Handlers](/reference/circuits/handlers): `notify`, when handlers run, and the `revision` attribute.
- [Rescues, always and prereq](/reference/circuits/rescues): what runs on a host after a step fails, after it runs at all, or before it changes.
- [Removal](/reference/circuits/removal): what `on_remove` does for each module.
- [Secrets](/reference/circuits/secrets): write-only content and ephemeral variables.
- [Resource addresses](/reference/circuits/addresses): targeting steps and hosts, and using the state commands.
- [Expressions and functions](/reference/circuits/expressions): what circuits inherit from OpenTofu.
- [Host facts](/reference/host-facts): reading a host's operating system and hardware at plan time.
- [Installed packages and services](/reference/host-packages-and-services): reading what a host has installed and running, at plan time.

To check a circuit with `conn3x test`, see the [Test a circuit](/guides/test-a-circuit) guide.
