---
title: "Chef to Conn3x: bring the whole chef-repo"
description: "conn3x convert chef started out reading one recipe. Now it reads a chef-repo: roles, environments, nodes, data bags, loops, and templates checked byte for byte against Cinc. Here's what converts, what stays for you, and why."
date: 2026-12-23
author: James Conway
---

Nobody runs one recipe. You run a role, on a node, in an environment, with an attribute the role overrides and a shell that comes out of a data bag. So when `conn3x convert chef` first arrived and read one recipe from one cookbook, it was a start, and you probably noticed how much of your repo it couldn't see.

Now you point it at the repo.

```sh
conn3x convert chef -run-list 'role[web],recipe[ntp]' ./chef-repo
conn3x convert chef -nodes ./nodes -environment production ./chef-repo
```

No Ruby runs, here or anywhere in the converter. It reads the Ruby your cookbooks are written in and never executes it, so you don't need Chef, Cinc or Ruby on the machine you convert from.

## A small repo, converted

Here's one cookbook, `motd`, with a role that overrides its attribute. The recipe:

```ruby
%w(git curl).each do |p|
  package p
end

log 'converging motd'

user 'deploy' do
  shell data_bag_item('users', 'deploy')['shell']
  manage_home true
end

template '/etc/motd' do
  source 'motd.erb'
  mode '0644'
  variables(team: node['motd']['team'])
end
```

The cookbook sets `default['motd']['team'] = 'platform'`. `roles/web.json` overrides it to `web`, and `data_bags/users/deploy.json` says the shell is `/bin/bash`. The template:

```erb
<% if @team == 'platform' -%>
Managed by Chef. Ask in #platform before you change it.
<% else -%>
Managed by the <%= @team %> team.
<% end -%>
```

We ran it with v0.62.1, with the template at `templates/motd.erb` in the cookbook:

```sh
conn3x convert chef -run-list 'role[web]' -out out/web.circuit.hcl chef-repo
```

```text
Converted 4 resources. 1 thing needs you; each is marked TODO(convert):
  motd/recipes/default.rb line 5, log[converging motd]: is a resource the converter doesn't convert yet
```

It exits 3, which means it wrote what it could and left the rest marked. Here's the circuit, without the variable blocks:

```hcl
# The run list role[web], which Chef expands to motd::default.
circuit "role_web" {
  hosts = var.role_web_hosts

  ssh {
    user             = var.ssh_user
    private_key_file = var.ssh_private_key_file
    become           = true
  }

  # Chef: motd/recipes/default.rb line 2, package[git]
  step "git_package" {
    package {
      name = "git"
    }
  }

  # Chef: motd/recipes/default.rb line 2, package[curl]
  step "curl_package" {
    package {
      name = "curl"
    }
  }

  # TODO(convert): Resource log[converging motd] (motd/recipes/default.rb line 5) is a resource the converter doesn't convert yet.

  # Chef: motd/recipes/default.rb line 7, user[deploy]
  step "deploy_user" {
    user {
      name        = "deploy"
      shell       = "/bin/bash"
      create_home = true
    }
  }

  # Chef: motd/recipes/default.rb line 12, template[/etc/motd]
  step "etc_motd_template" {
    template {
      destination = "/etc/motd"
      source      = "${path.module}/templates/motd/motd.tftpl"
      vars = {
        team = "web"
      }
      mode = "0644"
    }
  }
}
```

And `templates/motd/motd.tftpl`, all of it:

```text
Managed by the ${team} team.
```

Look at what got settled on the way. The loop became two steps, in the order Chef would install them. The data bag read became `/bin/bash`. The role's override beat the cookbook's default, so `team` is `web`, and because the `if` was decided when the converter ran, the template kept only the branch Chef would take. The `log` resource, which the converter doesn't know, sits in its place as a TODO, and everything around it converted anyway.

## Roles, environments and nodes

`-run-list` gives you one circuit for one run list, with its hosts as a variable. `-nodes` reads node JSON the way `knife node show -l -F json` prints it, puts each node at its `ipaddress` or `fqdn`, and writes one circuit for each distinct list of recipes, so nodes that converge the same recipes share a circuit. `-environment` wins over each node's `chef_environment`, the way chef-client's `-E` does. Roles and environments can be JSON or Ruby.

An attribute that's the same on every node becomes a literal. One that differs, say `mailname`, is read from `attributes/hosts/NODE.yaml` through `provider::conn3x::hostdata`, the same shape `convert salt -pillar` writes. Only the owner can read those files, and a value that looks like a secret is never written to them.

## Templates, checked against the real thing

Chef 19 renders ERB with Erubis, trim on, and the trim rules are stranger than you'd guess. A `<% %>` alone on its line eats the whole line. Put two tags on that line and nothing is trimmed. Getting that wrong by one newline is the kind of bug that shows up as a config diff six months later.

So we didn't guess. We recorded what Cinc 19.4.46 printed on Debian 13 and Rocky Linux 10, byte for byte, and every converted template is rendered through `templatefile` and compared with it. A template converts when its source is in `templates/default/` or `templates/` and it sticks to text, `<%= %>` of a variable, a node read or a list item, `if`, `elsif`, `else`, `unless`, and `each` over a list. `sensitive true` becomes `write_only = true`. Method calls, a hash's `each`, `helpers`, `verify` and another cookbook's source go to review.

## Data bags and loops

`data_bag_item('users', 'deploy')['shell']` reads `data_bags/users/deploy.json` and becomes a literal, in a recipe, an attribute file or a template's variables. Encrypted items, chef-vault items and anything that looks like a secret stay for review, and the reason never quotes the item. The converter decrypts nothing.

`.each` over a literal list becomes one step per item. It doesn't use `for_each`, because a `for_each` step runs its items together in no fixed order, and Chef converges them one after another. A string `not_if` or `only_if` becomes a probe right above the step, or, on `execute` and `bash`, part of the step's own `unless`, checked in Chef's order: `only_if`, then `not_if`, then `creates`. And `notifies :run, 'execute[x]', :before` becomes a `prereq` when the target has `action :nothing` and neither it nor the notifying resource has guards, with a note on how its timing differs from Chef's.

## What goes to review, and why

Here's the change you'll feel most. When the converter first shipped, one `log` or `apt_update` sent the whole file to review. Now a resource Chef has and the converter doesn't take stays for review on its own, and the rest converts around it. A property it doesn't take, like `options` on a `package` or `retries` on anything, does the same to its own resource.

Some things still take the whole file: a name Chef has no resource for, a property Chef doesn't have, Ruby in a block such as `not_if { ::File.exist?('/x') }`, and resources that run at compile time, like `hostname`, unless they set `compile_time false`. The reason is how Chef works. It compiles a recipe by running it, so Ruby the converter can't follow could add, drop or change any resource after it. Rather than convert a run that might not be the run Chef would do, it hands you the file.

A resource with `ignore_failure true` stays for review on its own. A failed step stops that host's later steps, and nothing in Conn3x carries on past it, so converting it would quietly change what happens on a bad day. Nested loops, `each_with_index`, loops over an attribute, role cycles and Policyfile nodes go to review as well. So does a resource that would fight an earlier one over a path, say a `directory` and a `file` both at `/srv/x`: the later one waits for you, and its reason says which resource it clashes with.

## Big repos, flat memory

Converting 2,000 resources that each read a 100 KB attribute used to take well over a minute and 1.8 GB. Now a run has a budget: 250,000 resources, or 64 MiB once the attribute reads are settled. Past that, the run goes to review rather than eat your laptop.

With `-nodes`, the first node of each run list spends from that budget. Every other node with the same run list is compared with it, cut down to what makes it different, and dropped. Those share a separate budget of their own: 20,000,000 resources, or 256 MiB. On 1,000 nodes that read a 0.96 MB attribute file through their templates, that took a run from 12.9 GB to 162 MB. A fleet of 20,001 nodes with 1,000 packages each converts in about 41 seconds, at 180 MB.

Loops keep a budget of their own, 10,000 resources or 16 MiB. Each `cookbook_file` or template source is read once per conversion, which took 2,000 `cookbook_file` resources sharing one 100 KB source from 25 seconds to a tenth of one. Two thousand resources that render one 100 KB template with the same variables are a single render, charged once, so they convert where they used to blow the 64 MiB budget. And a data bag item is parsed once, however often you read it.

## Try it on your repo

`conn3x convert chef` is in preview, and it converts seventeen resource types; everything else is marked for you. Point it at a copy of your chef-repo with `-run-list` for the role you know best, and read the list it prints on standard error before you read the circuit. The [convert chef reference](https://docs.conn3x.org/reference/cli/convert-chef) has every option and every reason.

Next week we'll go through that list properly: what "needs you" means, and how to work through one.
