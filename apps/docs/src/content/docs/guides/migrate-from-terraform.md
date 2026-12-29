---
title: Use Conn3x with Terraform or OpenTofu configuration
description: Your existing configuration works in Conn3x; add circuits beside it.
---

Conn3x is built on OpenTofu, so the configuration you have runs unchanged: the same providers, the same modules, the same `.tf` files. Run `conn3x init` and `conn3x plan` where you'd run `tofu` or `terraform`.

## Your state

Conn3x reads and writes OpenTofu state, and OpenTofu reads Terraform state up to its supported versions. Back up your state before the first `conn3x apply`, and point Conn3x at it the way your backend already does: the S3, GCS, azurerm, Kubernetes, Consul, PostgreSQL and HTTP backends are all included. Tencent COS and Alibaba OSS aren't, to keep the binary small; move that state to another backend with OpenTofu's `init -migrate-state` first.

## What stays the same

- **Commands.** `init`, `plan`, `apply`, `destroy`, `import`, `state`, `workspace`, `output`, `test` and the rest have the same names and options. Swap `terraform` or `tofu` for `conn3x` in your scripts and Makefiles.
- **Files.** Configuration is still `.tf` and `.tfvars`. Local state is still `terraform.tfstate`, and the lock file is still `.terraform.lock.hcl`.
- **Variables.** `-var`, `-var-file`, `terraform.tfvars`, `*.auto.tfvars` and `TF_VAR_name` work as before.
- **Providers.** `conn3x init` installs the providers your configuration names, from the same registry.

## What's new on the first run

Commands such as `init`, `validate` and `apply` print a warning while state isn't encrypted:

```text
Warning: This configuration's state isn't encrypted

Conn3x state records cloud resources and what it reads from your servers,
and both can include things you'd rather keep private. Turn on state
encryption with an encryption block in the terraform block, or set
TF_ENCRYPTION:
https://opentofu.org/docs/language/state/encryption/
```

It's a warning, not an error, and nothing stops working. It's there because, once you add circuits, state holds what Conn3x read from your hosts as well as your cloud resources. Turn on [OpenTofu's state encryption](https://opentofu.org/docs/language/state/encryption/) and it goes away.

[`conn3x providers`](/reference/cli/providers) lists one provider you didn't add, `terraform.io/builtin/conn3x`, as soon as a configuration has a circuit. It's built into the binary, so `init` downloads nothing for it and the lock file has no entry for it.

## In CI

On GitHub Actions, [setup-conn3x](https://github.com/conn3xorg/setup-conn3x) replaces `hashicorp/setup-terraform` or `opentofu/setup-opentofu`, and the steps after it change only their command name:

```yaml
- uses: conn3xorg/setup-conn3x@v1
  with:
    version: 0.71.0
- run: conn3x init -input=false
- run: conn3x plan -input=false -out=tfplan
```

Pin `version`, as you pin Terraform's. Other CI systems download the release archive; see [Install](/install).

## Add a circuit

Where you configure servers today with a separate tool, add a circuit beside the resource that creates them. It can live in any `.tf` file, or in a `.circuit.hcl` file in the same directory:

```hcl
circuit "app" {
  hosts = { for name, vm in aws_instance.app : name => vm.private_ip }

  ssh {
    user   = "ec2-user"
    become = true
  }

  step "agent" {
    package { name = "amazon-cloudwatch-agent" }
  }
}
```

The next plan shows the instances and the packages for them together. See [Create and configure a server in one plan](/guides/provision-and-configure) for a complete example.

When those servers were set up by another tool and already have what the circuit describes, [adopt them](/guides/adopt-servers) with `import = true` on the steps, so the first apply records what's there instead of redoing it. Steps take the same `lifecycle` block your resources do, so `prevent_destroy`, `ignore_changes` and preconditions come with you.

## From provisioners

A `remote-exec` or `file` provisioner runs once, when its resource is created, and never again. Nothing checks later that the package is still installed or the file still says what it said. A step does both jobs and keeps doing them: every plan reads the host, and a change shows in the plan like any other.

```hcl
# Before: runs once, at create.
resource "aws_instance" "web" {
  # ...
  provisioner "remote-exec" {
    inline = ["sudo apt-get install -y nginx"]
  }
}
```

```hcl
# After: checked on every plan.
circuit "web" {
  hosts = { web1 = aws_instance.web.private_ip }

  ssh {
    user   = "ubuntu"
    become = true
  }

  step "nginx" {
    package {
      name = "nginx"
    }
  }

  step "site" {
    file {
      path    = "/etc/nginx/conf.d/app.conf"
      content = file("${path.module}/app.conf")
    }
  }
}
```

A step doesn't take `provisioner` or `connection`; the circuit's `ssh` block connects every step. Where a provisioner ran a script with no module to replace it, use a [`command`](/modules/command) step, which skips the command while `creates`, `removes` or `unless` says it has already done its job, or [`conn3x convert ansible`](/reference/cli/convert-ansible) if the script was a playbook.

## Commands Conn3x adds

| Command | What it does |
| --- | --- |
| [`conn3x drift`](/reference/cli/drift) | Report what changed outside Conn3x, in the cloud and on hosts, without changing anything. |
| [`conn3x run`](/reference/cli/run) | Run a command or a module on hosts, without a circuit. |
| [`conn3x convert`](/reference/cli/convert-ansible) | Turn Ansible, Chef, Puppet or Salt code into circuits. |
| [`conn3x lint`](/reference/cli/lint) | Check circuits for what the circuit grader marks down. |
| [`conn3x each`](/reference/cli/each) | Plan every root configuration under a directory, in order. |
| [`conn3x rollback`](/reference/cli/rollback) | Put back the copy a step's backup made of its file. |

## Compare the two

Weighing this against Terraform or OpenTofu with Ansible? [Conn3x vs Terraform and Ansible](/compare/terraform-and-ansible) builds the same server both ways.
