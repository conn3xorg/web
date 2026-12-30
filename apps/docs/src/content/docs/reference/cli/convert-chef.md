---
title: conn3x convert chef
description: Convert a Chef cookbook, a chef-repo's roles, environments, nodes and data bags, or a Policyfile lock, into circuits, in the order Chef converges them, without running Ruby.
---

`conn3x convert chef` reads a Chef recipe, and every recipe it includes, and writes the resources Chef would converge as steps of a circuit, in the order Chef converges them. A resource becomes a step when the converter can show the step leaves the host as Chef would. Every other resource stays in the output under a `TODO(convert)` line that says why, for you to finish by hand.

No Ruby runs. The converter reads the static Ruby cookbooks are written in, so you don't need Chef, Cinc or Ruby on the machine, and nothing in the cookbook runs while it converts.

This command is Conn3x only, and new in v0.58.0. Templates, chef-repos, data bags, loops, guards on any resource and `:before` are new in v0.59.0, and Policyfile locks in v0.72.0.

## Usage

```sh
conn3x convert chef [-recipe NAME] [-cookbook-path DIRS] [-out FILE] COOKBOOK_DIR
conn3x convert chef (-run-list LIST | -nodes DIR) [-environment NAME] [-cookbook-path DIRS] [-out FILE] CHEF_REPO
conn3x convert chef -policy LOCK -policy-group NAME [-named-run-list NAME] [-cookbook-path DIRS] [-out FILE] CHEF_REPO
```

Options can come before or after the directory.

**A cookbook.** `COOKBOOK_DIR` is one cookbook, the directory with `metadata.rb` in it. `-recipe` names the recipe as Chef does, `nginx` or `nginx::conf`, and without it the converter takes the cookbook's `default` recipe. `include_recipe` splices the included recipe in where it's called, and a recipe that's already in the run adds nothing, as in Chef. The cookbooks `metadata.rb` depends on come from `-cookbook-path`, or from the directory `COOKBOOK_DIR` is in. Nothing is downloaded, so vendor them first, with `berks vendor` for instance.

**A chef-repo.** With `-run-list` or `-nodes`, the directory is a chef-repo: `cookbooks/`, `roles/`, `environments/`, `nodes/` and `data_bags/`, with roles and environments in JSON or Ruby. `-run-list` converts one run list into one circuit. `-nodes` reads a directory of node JSON and writes a circuit for each distinct list of recipes the nodes converge. See [A chef-repo](#a-chef-repo).

**A Policyfile.** With `-policy`, the directory is the chef-repo a `Policyfile.lock.json` takes its cookbooks from, and the lock's run list becomes one circuit. New in v0.72.0. See [A Policyfile](#a-policyfile).

The circuit goes to standard output, or to the file `-out` names. A summary goes to standard error, so redirecting standard output captures only the circuit.

## Options

| Option | Description |
| --- | --- |
| `-recipe=NAME` | The recipe to convert, such as `nginx` or `nginx::conf`. The cookbook's `default` recipe when it's left out. Not with a chef-repo. |
| `-cookbook-path=DIRS` | Directories to find the cookbooks `metadata.rb` depends on in, such as a `berks vendor` directory, separated as in `PATH`. Without it, the directory `COOKBOOK_DIR` is in, or a chef-repo's `cookbooks/`. With `-policy`, only the cookbooks the lock gives no path source are looked for here. |
| `-run-list=LIST` | A run list, such as `role[web],recipe[ntp]`, to convert from `CHEF_REPO` into one circuit whose hosts are a variable. Since v0.59.0. |
| `-nodes=DIR` | A directory of node JSON, as `knife node show -l -F json` prints it, to convert from `CHEF_REPO`: one circuit for each distinct list of recipes, each node a host. Since v0.59.0. |
| `-environment=NAME` | The environment, over each node's `chef_environment`, as `chef-client -E` takes it. Since v0.59.0. |
| `-policy=LOCK` | The `Policyfile.lock.json` to convert into one circuit, with its cookbooks from `CHEF_REPO`. A `Policyfile.rb` reads the lock beside it. New in v0.72.0. |
| `-policy-group=NAME` | The policy group the hosts are in, as their `policy_group` gives it. Required with `-policy`. New in v0.72.0. |
| `-named-run-list=NAME` | A named run list of the lock to convert in place of its `run_list`, as `chef-client -n` takes it. New in v0.72.0. |
| `-out=FILE` | Write the circuit to `FILE` instead of standard output. The files `cookbook_file` copies go to `files/COOKBOOK/` beside it, the templates to `templates/COOKBOOK/`, a repository's key beside them, and with `-nodes` the attributes that differ by node to `attributes/`. |

A chef-repo takes one of `-run-list` or `-nodes`, and no `-recipe`. `-policy` needs `-policy-group`, and takes no `-recipe`, `-run-list`, `-nodes` or `-environment`: Chef refuses `-E` with a policy, and runs no other list. `-policy-group` and `-named-run-list` need `-policy`. Breaking any of these rules is an error.

Without `-out` nothing is written beside the circuit, and a warning on standard error says how many files the circuit reads:

```text
Warning: the circuit reads 2 files its cookbook_file, template and repository resources copy from the cookbooks, or its host data, from files/, templates/ and attributes/ beside it; convert with -out to write them there.
```

A file already in `files/` or `templates/` with other content is never replaced. The run stops before writing anything, the circuit included, and names the file:

```text
Error: files/site/index.html already exists with other content; move it aside, or convert into another directory
```

## What the circuit looks like

From a cookbook, the output declares three variables and one circuit named after the cookbook:

- `<cookbook>_hosts`, a map of host name to address, for you to set. The `site` cookbook gives `site_hosts`.
- `ssh_user` and `ssh_private_key_file`, for the `ssh` block.

The `ssh` block sets `become = true`, since Chef converges as root. Each step sits under a `# Chef: FILE line N, type[name]` comment that points back at the resource, and is named after the resource's name and type, so `package 'nginx'` gives `nginx_package`. An `execute` or `bash` resource is the exception: its name is often its command, which can hold a password no pattern spots, so it's never shown. The comment says `execute[…]`, and the step is named after its line, as `execute_line_17`. The titles of `script`, `ksh`, `csh`, `perl`, `python`, `ruby`, `batch` and `powershell_script` resources, which stay for review, are hidden the same way, as `python[…]`.

From a chef-repo, the hosts come from the nodes with `-nodes`, or a `<run_list>_hosts` variable with `-run-list`: `role[web]` gives `role_web_hosts`.

## Example

A small cookbook, `site`. `attributes/default.rb`:

```ruby
default['site']['port'] = 8080
default['site']['server_name'] = 'example.com'
```

`recipes/default.rb`:

```ruby
package 'nginx'

template '/etc/nginx/conf.d/site.conf' do
  source 'site.conf.erb'
  owner 'root'
  group 'root'
  mode '0644'
  variables(port: node['site']['port'], server_name: node['site']['server_name'])
  notifies :reload, 'service[nginx]', :delayed
end

cookbook_file '/var/www/html/index.html' do
  source 'index.html'
  mode '0644'
end

execute 'build-cache' do
  command '/usr/local/bin/build-cache'
  creates '/var/cache/site/ready'
end

execute 'clear-tmp' do
  command 'rm -rf /tmp/site-*'
end

service 'nginx' do
  action [:enable, :start]
end
```

`templates/site.conf.erb`:

```erb
server {
  listen <%= @port %>;
  server_name <%= @server_name %>;
}
```

```sh
conn3x convert chef -out site.circuit.hcl cookbooks/site
```

Standard error:

```text
Converted 5 resources. 1 thing needs you; each is marked TODO(convert):
  site/recipes/default.rb line 22, execute[…]: has no not_if, only_if or creates; Chef runs it on every converge, a command step only once
5 notes on converted steps to act on once, also marked TODO(convert):
  site/recipes/default.rb line 17, execute[…]: Where the command ran and its not_if, only_if or creates still say to run it, Chef runs it again on the next converge; Conn3x fails the step.
  site/recipes/default.rb line 17, execute[…]: Chef stops the command after 3600 seconds, its default timeout; a command step has no timeout to set.
  site/recipes/default.rb line 26, service[nginx]: On the first apply the steps that notify this handler are new to Conn3x, so it runs once even where Chef would find nothing changed.
  site/recipes/default.rb line 26, service[nginx]: When a resource fails, Chef still runs the delayed notifications queued before it, and when one of them fails, the rest. Conn3x runs this handler on the next apply in which every step above it succeeds, so a step that keeps failing holds it back where Chef runs it on every failed run, and a handler that fails stops the handlers after it on that host until then. If the circuit's first apply fails, the handler isn't created, and the next apply creates it without running it: restart the service or run the command by hand, or conn3x taint the handler once an apply has created it.
  site/recipes/default.rb line 26, service[nginx]: Chef's :reload fails the run on a unit that can't reload; the handler's try-reload restarts it instead. Both leave a stopped unit stopped.
```

It exits 3, because `clear-tmp` has no guard. `site.circuit.hcl`:

```hcl
# Converted from the Chef recipe site by conn3x convert chef.
# Search for TODO(convert) to find what still needs a person.

variable "site_hosts" {
  type        = map(string)
  description = "Hosts to apply the Chef recipe site to, as name = address."
}

variable "ssh_user" {
  type        = string
  description = "User Conn3x logs in as."
}

variable "ssh_private_key_file" {
  type        = string
  description = "Private key Conn3x logs in with."
}

circuit "site" {
  hosts = var.site_hosts

  ssh {
    user             = var.ssh_user
    private_key_file = var.ssh_private_key_file
    become           = true
  }

  # Chef: site/recipes/default.rb line 1, package[nginx]
  step "nginx_package" {
    package {
      name = "nginx"
    }
  }

  # Chef: site/recipes/default.rb line 3, template[/etc/nginx/conf.d/site.conf]
  step "etc_nginx_conf_d_site_conf_template" {
    template {
      destination = "/etc/nginx/conf.d/site.conf"
      source      = "${path.module}/templates/site/site.conf.tftpl"
      vars = {
        port        = "8080"
        server_name = "example.com"
      }
      mode  = "0644"
      owner = "root"
      group = "root"
    }
    notify = [handler.nginx_reload]
  }

  # Chef: site/recipes/default.rb line 12, cookbook_file[/var/www/html/index.html]
  step "var_www_html_index_html_cookbook_file" {
    file {
      path    = "/var/www/html/index.html"
      content = file("${path.module}/files/site/index.html")
      mode    = "0644"
    }
  }

  # Chef: site/recipes/default.rb line 17, execute[…]
  # TODO(convert): Where the command ran and its not_if, only_if or creates still say to run it, Chef runs it again on the next converge; Conn3x fails the step.
  # TODO(convert): Chef stops the command after 3600 seconds, its default timeout; a command step has no timeout to set.
  step "execute_line_17" {
    command {
      command = "cd / || exit; /usr/local/bin/build-cache"
      creates = "/var/cache/site/ready"
    }
  }

  # TODO(convert): Resource execute[…] (site/recipes/default.rb line 22) has no not_if, only_if or creates; Chef runs it on every converge, a command step only once.

  # Chef: site/recipes/default.rb line 26, service[nginx]
  step "nginx_service" {
    service {
      name    = "nginx"
      state   = "started"
      enabled = true
    }
  }

  # Chef: site/recipes/default.rb line 26, service[nginx], when notified to :reload
  # TODO(convert): On the first apply the steps that notify this handler are new to Conn3x, so it runs once even where Chef would find nothing changed.
  # TODO(convert): When a resource fails, Chef still runs the delayed notifications queued before it, and when one of them fails, the rest. Conn3x runs this handler on the next apply in which every step above it succeeds, so a step that keeps failing holds it back where Chef runs it on every failed run, and a handler that fails stops the handlers after it on that host until then. If the circuit's first apply fails, the handler isn't created, and the next apply creates it without running it: restart the service or run the command by hand, or conn3x taint the handler once an apply has created it.
  # TODO(convert): Chef's :reload fails the run on a unit that can't reload; the handler's try-reload restarts it instead. Both leave a stopped unit stopped.
  handler "nginx_reload" {
    service {
      name   = "nginx"
      action = "try-reload"
    }
  }
}
```

Beside it, `-out` wrote `files/site/index.html` and `templates/site/site.conf.tftpl`. The port and server name came from the attribute file, as literals, and the template's `<%= @port %>` became `${port}`.

## Resources it converts

These seventeen resource types are the ones the converter knows. "Converts with a note" means the step is written, with a `TODO(convert)` comment above it naming something to check or do once. "Stays for review" lists the main reasons. A value the step can't take, such as a `version` on a `package`, sends that one resource to review on its own. So does a property Chef has that the converter doesn't take, such as `options` on a `package`, even on a resource with `action :nothing`, which then doesn't become a handler. A property Chef doesn't have for that resource is another matter: see [Any other resource](#any-other-resource).

| Chef resource | Step | Converts with a note | Stays for review |
| --- | --- | --- | --- |
| `package` | [`package`](/modules/package), with `package_name` and action `:install`, `:upgrade`, `:remove` or `:nothing` | | `version`, any other action |
| `service` | [`service`](/modules/service), with `service_name` and action `:start`, `:stop`, `:enable`, `:disable` or `:nothing`, on systemd hosts. `supports` is taken, since Chef's systemd provider ignores it. | | `:restart` and `:reload` as actions of the resource itself, since Chef runs them on every converge and a service step never does. As notifications they convert: see [Notifications](#notifications). |
| `file` | [`file`](/modules/file), with `content` | No `mode`: Chef leaves an existing file's mode, and the step sets `0644`. | |
| `cookbook_file` | [`file`](/modules/file), reading the copy `-out` writes to `files/COOKBOOK/` with `file()` | As `file` | A `source` that isn't in the cookbook's `files/default/` or `files/` |
| `template` | [`template`](/modules/template): see [Templates](#templates). Since v0.59.0. | As `file` | A source in another cookbook, ERB the converter can't follow |
| `remote_file` | [`download`](/modules/download), from an `http` or `https` source with a 64-digit SHA-256 `checksum` | | Any other source, no `checksum`, `:delete` |
| `directory` | [`directory`](/modules/directory), with `recursive` | No `mode`: the step sets `0755`. Without `recursive true`, Chef fails when the parent is missing, and the step creates it. | |
| `link` | A symbolic link, with `to` | | `owner`, `group` and `mode`, a hard link |
| `execute`, `bash` | [`command`](/modules/command), with `creates`, `not_if` and `only_if` strings joined into its `unless` in the order Chef checks them: the `only_if`s, then the `not_if`s, then `creates`; the command, or `bash`'s `code`, runs in `cwd`, or in `/` as Chef runs it, as `user`, with `environment` | Where the command ran and its guards still say to run it, Chef runs it again on the next converge, and Conn3x fails the step. Chef's default timeout of 3600 seconds has no equivalent. | No guard at all, since Chef runs it on every converge and a command step once; only `only_if` guards, which say when it may run but not when it's done, so the step would fail every apply while they hold; a guard Chef would run as another user or with another environment than the resource's |
| `user` | [`user`](/modules/user), with `uid`, `gid` as a group's name, `home`, `shell`, `comment`, `system`, `manage_home`, and action `:create`, `[:create, :lock]` or `[:create, :unlock]`. A crypt hash in `password` goes in `password_hash_wo`. `create_home` is always written, since Chef's `manage_home` defaults to `false` and the step's `create_home` to `true`. | | A numeric `gid`, `:remove`, `:modify`, `:manage`, `:lock` or `:unlock` alone, a second resource for the same user |
| `group` | [`group`](/modules/group), with `gid` and `system` | Chef empties a group's members on every converge unless the resource lists them or sets `append true`; a group step leaves them alone. | `members`, the same group without members when it commonly grants privileges, such as `sudo`, `wheel` or `docker`, `:remove`, `:modify`, `:manage`, a second resource for the same group |
| `cron_d`, `cron` | [`cron`](/modules/cron), a file of its own in `/etc/cron.d`, with `command`, `user`, the five time fields as numbers, `*`, ranges, steps and lists, or `predefined_value` or `time` as an `@` schedule | `cron` keeps the job in the user's crontab: delete it from there once. `cron_d` writes the file Chef does, `0600`. | `%` in the command, a command that looks like it holds a secret, such as `mysql -p`, two resources for one `/etc/cron.d` file |
| `apt_repository` | [`repository`](/modules/repository), with `uri`, `distribution`, `components` and a `key` from the cookbook's `files/`, which `-out` writes beside the circuit | | A key given as a URL or a key ID for a keyserver |
| `yum_repository` | [`repository`](/modules/repository), with `baseurl`, `priority`, and a `gpgkey` `file://` path that a `cookbook_file` of the run puts the key at | | `gpgcheck false`, `enabled false`, `mirrorlist`, `metalink` |
| `git` | [`git`](/modules/git), with `repository`, `revision`, `depth`, `enable_submodules` and `user` | The step checks out the commit detached, where Chef checks a branch out on a local branch of its name. | `checkout_branch`, `:checkout`, a URL with a login or token in it, which isn't shown, two resources for one checkout |

`file`, `cookbook_file`, `remote_file`, `directory` and `link` each take `path`, `owner`, `group` and `mode`, though `link` takes no `owner`, `group` or `mode`, and action `:create`, `:delete` or `:nothing`, though `remote_file` takes no `:delete`.

Anything that looks like a secret, in a command, a URL, a name or an attribute, sends its resource to review, and the reason never quotes it. So does `ignore_failure true` or `ignore_failure :quiet`, since Chef carries on past the failure and a failed step stops that host's later steps. `ignore_failure false` converts.

### Guards on other resources

Since v0.59.0, a string `not_if` or `only_if` on a resource other than `execute` and `bash` becomes a [probe](/reference/circuits/steps#probe) right above the step, and the step's `only_if` reads its exit code. The probe checks the guards in the order Chef does: the `only_if`s first, then the `not_if`s. Like Chef's, each runs in a `sh -c` of its own, in `/`.

`tools/recipes/default.rb`:

```ruby
file '/etc/app/feature.conf' do
  content "enabled\n"
  mode '0644'
  only_if 'test -d /etc/app'
  not_if 'test -f /etc/app/feature.lock'
end
```

```hcl
  # Chef: tools/recipes/default.rb line 5, file[/etc/app/feature.conf]
  # TODO(convert): The probe runs on every plan and refresh too.
  probe "etc_app_feature_conf_file_guards" {
    command = "cd / || exit; ! sh -c 'test -d /etc/app' || sh -c 'test -f /etc/app/feature.lock'"
  }
  step "etc_app_feature_conf_file" {
    only_if = data.conn3x_command.tools__etc_app_feature_conf_file_guards[each.key].exit_code != 0
    file {
      path    = "/etc/app/feature.conf"
      content = "enabled\n"
      mode    = "0644"
    }
  }
```

A guard stays for review, with its resource, where a probe can't stand in for it:

- inside an `if` or `case` on the platform, since a probe runs on every host;
- below a resource with an `:immediately` notification, since Chef runs that notification before it checks the guard, and a probe doesn't wait for it;
- on a resource that only a notification runs;
- where it looks like it holds a credential, such as `mysql -p` or `--password=`.

```text
  tools/recipes/review.rb line 11, file[/etc/app/extra.conf]: has a guard, and a probe doesn't wait for the :immediately notifications Chef runs above it
  tools/recipes/review.rb line 22, package[policycoreutils-python-utils]: has a guard in an if or case, and a probe runs on every host
```

### Loops

Since v0.59.0, `.each` over a literal list of text or whole numbers, such as `%w(git curl).each do |p|` or `['a', 'b'].each`, repeats its body for each item, as Chef does. Each item gets steps of its own, in the order Chef converges them. The converter doesn't use `for_each`, because a `for_each` step runs its items together, in no fixed order.

```ruby
%w(git curl).each do |p|
  package p
end
```

```hcl
  # Chef: tools/recipes/default.rb line 2, package[git]
  step "git_package" {
    package {
      name = "git"
    }
  }

  # Chef: tools/recipes/default.rb line 2, package[curl]
  step "curl_package" {
    package {
      name = "curl"
    }
  }
```

A loop over anything else, such as an attribute, a loop in a loop, `each_with_index`, a `{ |x| }` block, and `include_recipe` in a loop send the whole file to review, as [below](#any-other-resource). `node['users'].each` gives:

```text
  tools/recipes/attr.rb line 1, recipe[tools::attr]: loops over an attribute, not a literal list; that could add, drop or change resources in it or any recipe of the run, so the whole file, with 1 resource, is left for review, and no recipe of the run converts
```

There's a limit on how far loops expand: 10,000 resources and attribute sets, or 16 MiB of values, for the whole run. With `-nodes`, every node's run draws on that one budget, and nodes that converge the same recipes count once. Past it, no recipe of the run converts:

```text
  tools/recipes/big.rb line 1, recipe[tools::big]: brings what the loops of the run make to more than 10000 resources and attribute sets, or 16777216 bytes, the most the converter expands, so no recipe of the run converts
```

A second limit covers every resource, in a loop or not: at most 250,000 resources in a run, holding at most 64 MiB once their attribute reads are settled. That counts the text `"#{}"` builds, each `cookbook_file` and template source read, and a template's source again for each distinct render of it: resources that render it with the same variables share one render, and are charged once (since v0.60.0). A cookbook can't make the converter read a big value thousands of times over. Past it, no recipe of the run converts:

```text
  tools/recipes/default.rb line 1, recipe[tools::default]: brings what the resources of the run hold to more than 250000 resources, or 67108864 bytes once their attribute reads are settled, the most the converter converts, so no recipe of the run converts
```

With `-nodes`, the first node of each run list counts against those 250,000 resources and 64 MiB. The other nodes that share a run list are compiled only to be compared with the first, and they draw on a separate budget of 20,000,000 resources, or 256 MiB, between them. Since v0.60.0 each of them keeps only what sets it apart from the first node and what the first node's templates read from it, so a large fleet no longer holds every node's whole attribute tree in memory.

### Any other resource

Any other resource Chef has, such as `mount`, `apt_update` or `log`, stays for review on its own, and the rest of the run converts around it. Given this recipe:

```ruby
package 'nginx' do
  version '1.26.3-1'
end

service 'nginx' do
  action :restart
end

mount '/data' do
  device '/dev/sdb1'
  fstype 'ext4'
end

directory '/srv/app' do
  owner 'app'
end
```

```text
Converted 1 resource. 3 things need you; each is marked TODO(convert):
  rev/recipes/default.rb line 1, package[nginx]: sets version at line 2, which the converter doesn't convert yet
  rev/recipes/default.rb line 5, service[nginx]: has action :restart, which Chef runs on every converge and a service step never does
  rev/recipes/default.rb line 9, mount[/data]: is a resource the converter doesn't convert yet
2 notes on converted steps to act on once, also marked TODO(convert):
  rev/recipes/default.rb line 14, directory[/srv/app]: Without recursive true, Chef fails when the parent directory is missing; this step creates it, and any missing above it, with mode 0755.
  rev/recipes/default.rb line 14, directory[/srv/app]: Set mode if this directory isn't meant to be 0755. The resource sets none, so Chef leaves the mode of one that's already there, and Cinc created a new one 0755 under the umask 022 it ran with; this step sets 0755.
```

A property Chef has that the converter doesn't take is the same, and the reason names it:

```text
  rev/recipes/opts.rb line 1, package[nginx]: sets options at line 2, which the converter doesn't convert yet
```

Some calls leave the whole file for review instead. Chef compiles a recipe by running it, so a call the converter doesn't know could add, drop or change any resource of the run. The converter can't rule that out, so the whole file goes to review, and no recipe of the run converts. That covers:

- a name Chef has no resource for:

  ```text
    rev/recipes/bogus.rb line 3, recipe[rev::bogus]: calls frobnicate, which the converter doesn't know; that could add, drop or change resources in it or any recipe of the run, so the whole file, with 2 resources, is left for review, and no recipe of the run converts
  ```

- a property Chef doesn't have for that resource, such as `colour` on a `package`;
- a resource that converges while Chef compiles the run, since it can change what later resources read: one that sets `compile_time` to anything but a literal `false`, and `hostname` or `ohai_hint` unless they set `compile_time false`;
- a resource, property, guard or notification written as a Ruby block, such as `not_if { ::File.exist?('/x') }` or a `ruby_block`'s `block`;
- an `if` on anything but the platform, and `include_recipe` inside an `if`, `case` or loop;
- a loop that isn't `.each` over a literal list, or a loop in a loop, as in [Loops](#loops);
- setting an attribute without `node.`;
- a node attribute used with a method after it, such as `node['base']['admins'].join(' ')`, or anything other than a node attribute inside `#{}`;
- Ruby such as `send` or `eval`.

So does Ruby that Chef loads into every run before any recipe, from each cookbook of the run: libraries, custom resources, definitions, Ohai plugins, an attribute file that does more than set attributes, and a `metadata.rb` the converter doesn't follow. Every file read must be in its cookbook's directory: a link out of it, or a FIFO or a device, stops the run with an error.

## Notifications

`notifies` and `subscribes`, `:delayed` or `:immediately`, become [handlers](/reference/circuits/handlers) that the resource's step notifies:

| Notification | Handler |
| --- | --- |
| `:restart` to a `service` | Restarts the service. |
| `:reload` to a `service` | `try-reload`, which leaves a stopped unit stopped, as Chef does. |
| `:run` to an `execute` or `bash` with `action :nothing` and no guards | A handler with a `command` block. |

Handlers run once, in the order Chef first queues them, at the end of the run, or at a `flush` right after a step whose `:immediately` notifications are all that's pending there. Elsewhere they wait for the end, with a `TODO(convert)` note, and so do handlers Chef could run in another order.

A notification is matched as Chef matches it, by type and name exactly. One the converter can't match, one to a resource left for review, any other action, and a notification from a resource that does nothing unless notified leave the resource with the notification for review.

### :before

Since v0.59.0, `notifies :run, 'execute[x]', :before`, to an `execute` or `bash` with `action :nothing`, becomes a [`prereq`](/reference/circuits/rescues#prereq) that runs before the notifying step. A note says how the timing differs: Chef runs it just before the resource, and only where the resource changes, while a prereq runs before any step, where the plan shows its step changing, and everywhere on the first apply.

```ruby
execute 'stop-app' do
  command 'systemctl stop app'
  action :nothing
end

file '/opt/app/release' do
  content "2.1\n"
  mode '0644'
  notifies :run, 'execute[stop-app]', :before
end
```

```hcl
  # Chef: tools/recipes/default.rb line 12, execute[…], does nothing unless notified, and becomes a prereq.

  # Chef: tools/recipes/default.rb line 12, execute[…], when notified to :run
  # TODO(convert): Chef runs :before just before the resource, where it changes; a prereq runs before any step, where the plan shows its step changing, and everywhere on the first apply. The apply stops if the plan then differs.
  # TODO(convert): Chef stops the command after 3600 seconds, its default timeout; a command step has no timeout to set.
  prereq "execute_line_12_before" {
    before = [step.opt_app_release_file]
    command {
      command = "cd / || exit; systemctl stop app"
    }
  }

  # Chef: tools/recipes/default.rb line 17, file[/opt/app/release]
  step "opt_app_release_file" {
    file {
      path    = "/opt/app/release"
      content = "2.1\n"
      mode    = "0644"
    }
  }
```

`:before` on a resource with guards stays for review, since Chef checks the guards before it decides and a prereq can't. So does `:before` to anything other than an `execute` or `bash`.

## Templates

Since v0.59.0, a `template` with its source in the cookbook's `templates/default/` or `templates/` becomes a [`template`](/modules/template) step. `-out` writes the ERB as a `.tftpl` under `templates/COOKBOOK/`, with `.erb` dropped. The step takes `variables` as its `vars`, and `owner`, `group` and `mode`. `sensitive true` becomes `write_only`, which keeps the rendered file out of plan and state, though not its `vars`, and a note says so.

The ERB is trimmed as Chef's Erubis trims it, so `-%>` eats its line break in the `.tftpl` too. It converts when it uses only:

- text;
- `<%= @name %>` of a variable, or `<%= node['a']['b'] %>`, which reads the attribute as the whole run sets it;
- `<% @list.each do |x| %>`, printing a list's items;
- `if`, `elsif`, `else` and `unless` on variables and node reads, alone or with `==` or `!=`.

Anything else in a tag stays for review, as does walking a hash, or testing a loop's item. A test is settled when the converter runs, from the values it read, so the `.tftpl` holds only the branch Chef would take.

The `base` cookbook's `admins.erb`:

```erb
<% @admins.each do |a| -%>
<%= a %> ALL=(ALL) NOPASSWD: ALL
<% end -%>
```

becomes `templates/base/admins.tftpl`:

```text
%{ for a in admins ~}
${a} ALL=(ALL) NOPASSWD: ALL
%{ endfor }
```

## Attributes and precedence

The converter loads attributes in the order Chef compiles a run. It reads the attribute files of every cookbook of the run, a cookbook's dependencies first, and in each `default.rb` first, then the rest by name. A `node.default`, `node.normal`, `node.override` or `force_` set in a recipe takes effect for the resources below it.

The levels merge in Chef's order of precedence, as Cinc merges them. Hashes merge key by key. Two arrays within the default levels, or within the override levels, merge as their union. Anything else is replaced by the higher level.

A `node['a']['b']` read in a resource's name, a property, a guard or a notification, or inside a string with `#{}`, becomes the literal Chef would read there. In the [chef-repo example](#a-chef-repo), the `base` cookbook sets a default and the `web` role overrides it:

```ruby
default['base']['motd'] = 'Managed by Chef'
default['base']['admins'] = ['alice']
```

```json
"override_attributes": {"base": {"motd": "Web server, managed by Conn3x"}}
```

The `prod` environment sets `base.admins` to `["bob"]` at the default level. Converting `role[web]` with `-environment prod` gives:

```hcl
      content = "Web server, managed by Conn3x\n"
```

```hcl
      vars = {
        admins = ["alice", "bob"]
      }
```

The role's override wins over the cookbook's default, and the two default-level arrays come out as their union. Without `-environment prod`, `admins` is `["alice"]`.

A read stays for review, with the resource it's in, when:

- the value is an automatic one, from Ohai or chef-client, such as `platform` or `name`, which differs by host;
- no attribute file or recipe of the run sets it;
- it's set from such a value, or inside a platform branch;
- a `normal` set later in the run covers it, since Chef keeps normal attributes on the node and every run after the first reads that value;
- its key or its value looks like a secret, such as `password` or a URL with a login in it. The value is never shown.

With `-nodes`, a node's `normal` attributes count, and its automatic ones settle what an Ohai read would be. See [Host data](#host-data-with--nodes).

## Platform branches

`if` and `unless` on `platform?` or `platform_family?`, and `case` on `node['platform']` or `node['platform_family']`, give the steps inside them a `when` on the host's facts. The circuit adds a [`conn3x_host`](/reference/host-facts) data source to read them. Ohai's `platform` and `platform_family` come from `os_id`, as Cinc gives them on Debian and Rocky Linux: `debian` and `debian`, or `rocky` and `rhel`. A host with any other `os_id` fails the plan, rather than take a branch Chef might not.

```ruby
if platform_family?('rhel')
  package 'policycoreutils-python-utils'
end
```

```hcl
  # Chef: base/recipes/default.rb line 4, package[policycoreutils-python-utils]
  step "policycoreutils_python_utils_package" {
    when = { debian = "debian", rocky = "rhel" }[data.conn3x_host.base_default_site_default_facts[each.key].os_id] == "rhel"
    package {
      name = "policycoreutils-python-utils"
    }
  }
```

A `case` on an attribute the run sets is settled when the converter runs. A `case` on any other value leaves what's inside it for review. So does a notification between resources in different branches.

## A chef-repo

Since v0.59.0. With `-run-list` or `-nodes`, the converter reads a chef-repo. Roles expand, and attributes merge, as Cinc does them, roles' `env_run_lists` included. `-environment` wins over a node's `chef_environment`, as `-E` does, and without either the environment is `_default`.

The example repository below has two cookbooks, `base` and the `site` cookbook from the [example](#example), with the `clear-tmp` resource taken out. `roles/web.json`:

```json
{
  "name": "web",
  "json_class": "Chef::Role",
  "chef_type": "role",
  "run_list": ["recipe[base]", "recipe[site]"],
  "default_attributes": {"site": {"port": 80}},
  "override_attributes": {"base": {"motd": "Web server, managed by Conn3x"}}
}
```

`environments/prod.json`:

```json
{
  "name": "prod",
  "json_class": "Chef::Environment",
  "chef_type": "environment",
  "default_attributes": {"base": {"admins": ["bob"]}},
  "override_attributes": {}
}
```

`cookbooks/base/recipes/default.rb`:

```ruby
package 'chrony'

if platform_family?('rhel')
  package 'policycoreutils-python-utils'
end

file '/etc/motd' do
  content "#{node['base']['motd']}\n"
  mode '0644'
end

file '/etc/mailname' do
  content node['base']['mailname']
  mode '0644'
end

template '/etc/sudoers.d/admins' do
  source 'admins.erb'
  mode '0440'
  variables(admins: node['base']['admins'])
end

user 'deploy' do
  uid 1001
  shell data_bag_item('users', 'deploy')['shell']
  manage_home true
end

file '/etc/app/db-password' do
  content data_bag_item('secrets', 'db')['password']
  mode '0600'
end
```

Its attribute file also sets `default['base']['mailname'] = 'localhost'`.

`-run-list` gives one circuit, `role_web`, whose hosts are the variable `role_web_hosts`:

```sh
conn3x convert chef -run-list 'role[web]' -environment prod -out web.circuit.hcl chef-repo
```

```hcl
# The run list role[web], which Chef expands to base::default, site::default.
circuit "role_web" {
  hosts = var.role_web_hosts
```

A missing role, recipe or environment is an error. A role cycle, and a role or environment the converter can't read, stay for review.

### Host data with -nodes

`-nodes` reads node JSON, as `knife node show -l -F json` prints it. Each node is a host at its `ipaddress`, or its `fqdn` without one, and nodes that converge the same list of recipes share a circuit. A node with neither goes to review, and you set its address in `var.node_addresses`. A node on a Policyfile, with a `policy_name` or `policy_group`, goes to review too: see [A Policyfile](#a-policyfile). `nodes/web1.json`:

```json
{
  "name": "web1",
  "chef_environment": "prod",
  "json_class": "Chef::Node",
  "chef_type": "node",
  "run_list": ["role[web]"],
  "normal": {"base": {"mailname": "web1.example.com"}},
  "automatic": {"ipaddress": "192.0.2.11", "fqdn": "web1.example.com", "platform": "debian", "platform_family": "debian"}
}
```

`web2.json` is the same, with `web2`, `192.0.2.12`, and Rocky Linux: `"platform": "rocky", "platform_family": "rhel"`.

```sh
conn3x convert chef -nodes chef-repo/nodes -out web.circuit.hcl chef-repo
```

```text
Converted 11 resources. 1 thing needs you; each is marked TODO(convert):
  base/recipes/default.rb line 29, circuit base_default_site_default, file[/etc/app/db-password]: reads data_bag_item('secrets', 'db')['password'] at line 30, which is encrypted, or chef-vault's; the converter decrypts nothing
6 notes on converted steps to act on once, also marked TODO(convert):
  site/recipes/default.rb line 17, circuit base_default_site_default, execute[…]: Where the command ran and its not_if, only_if or creates still say to run it, Chef runs it again on the next converge; Conn3x fails the step.
  site/recipes/default.rb line 17, circuit base_default_site_default, execute[…]: Chef stops the command after 3600 seconds, its default timeout; a command step has no timeout to set.
  site/recipes/default.rb line 22, circuit base_default_site_default, service[nginx]: On the first apply the steps that notify this handler are new to Conn3x, so it runs once even where Chef would find nothing changed.
  site/recipes/default.rb line 22, circuit base_default_site_default, service[nginx]: When a resource fails, Chef still runs the delayed notifications queued before it, and when one of them fails, the rest. Conn3x runs this handler on the next apply in which every step above it succeeds, so a step that keeps failing holds it back where Chef runs it on every failed run, and a handler that fails stops the handlers after it on that host until then. If the circuit's first apply fails, the handler isn't created, and the next apply creates it without running it: restart the service or run the command by hand, or conn3x taint the handler once an apply has created it.
  site/recipes/default.rb line 22, circuit base_default_site_default, service[nginx]: Chef's :reload fails the run on a unit that can't reload; the handler's try-reload restarts it instead. Both leave a stopped unit stopped.
  attributes/hosts, host data: holds the attributes that differ by node, in plain text; check it before you commit it
```

The circuit is named after its recipes, and takes its hosts from the nodes:

```hcl
# The recipes base::default, site::default, which the nodes web1, web2 converge.
circuit "base_default_site_default" {
  hosts = {
    "web1" = "192.0.2.11"
    "web2" = "192.0.2.12"
  }
```

`base.mailname` differs by node, so the step reads it from [host data](/reference/circuits/hosts#layered-host-data) instead of a literal:

```hcl
  # Chef: base/recipes/default.rb line 12, file[/etc/mailname]
  step "etc_mailname_file" {
    file {
      path    = "/etc/mailname"
      content = provider::conn3x::hostdata("${path.module}/attributes", { host = each.key }).values["base"]["mailname"]
      mode    = "0644"
    }
  }
```

`attributes/hierarchy.yaml` has one layer:

```yaml
# Each node's attributes that its circuit's steps read and that differ by node.
hierarchy:
  - "hosts/{host}.yaml"
```

and `attributes/hosts/web1.yaml` holds only what differs:

```yaml
"base":
  "mailname": "web1.example.com"
```

The directories under `attributes/` are written `0700` and the files `0600`. Host data is plain text, so read it before you commit it, as the note at the top of the circuit says.

A read can come from host data only when it's the whole value of a property and is text on every node. A read that differs by node anywhere else, such as inside a template's `variables`, stays for review. If an `if` or `case` takes a different branch on one node from another, other than a [platform branch](#platform-branches), the circuit goes to review, and the reason says to give those nodes circuits of their own.

## A Policyfile

New in v0.72.0. A policy pins every cookbook in a `Policyfile.lock.json`, so the lock already says what a host converges. `-policy` reads that lock and turns its run list into one circuit, the way `-run-list` does for a chef-repo. Its hosts are a variable, `<name>_hosts`, after the `name` in the lock.

```sh
conn3x convert chef -policy policyfiles/web.lock.json -policy-group prod -out web.circuit.hcl chef-repo
```

`-policy-group` is required, because Chef won't run a policy without one, and the group decides which of the lock's attributes win.

### The lock, not the Policyfile

Only `Policyfile.lock.json` is read. `Policyfile.rb` is Ruby, and the lock is what `chef install` or `cinc install` resolved it to. Point `-policy` at a `Policyfile.rb` and the converter reads the `Policyfile.lock.json` beside it. With no lock there, the policy stays for review, and the reason says to run `chef install`, or `cinc install`, and convert again.

A lock is someone else's data, so it's read with the same limits as node JSON: a regular file of at most 16 MiB, opened without blocking. A top-level key other than the ones `chef install` writes sends the policy to review, and the reason names the key.

### Where the cookbooks come from

Nothing is downloaded. Each cookbook in the lock's `cookbook_locks` is found in one of two places:

- **A path source.** A cookbook the lock gives a `source` path is read from there. A relative path counts from the lock's directory. It has to be a directory inside `CHEF_REPO`: a source outside it is an error, and so is one that leads out of it through a link, which isn't followed.
- **Anything else**, such as a cookbook from the Supermarket or a Chef Infra Server, is found by name in `-cookbook-path`, or in `CHEF_REPO/cookbooks` without it, in a directory named after the cookbook. Put a copy there first.

Chef syncs only the cookbooks the lock holds. So a recipe, or a dependency in `metadata.rb`, from a cookbook `cookbook_locks` doesn't hold is an error, as it fails the run in Chef.

When the cookbook the converter finds isn't the version the lock gives, the circuit still converts, with a note:

```text
  policyfiles/web.lock.json, policy web: locks the cookbook base at 1.3.0, and the converter reads the one here, 1.2.0; run chef update, or cinc update, to lock what's here
```

The steps come from the cookbook on disk, not from the version Chef would fetch, so either update the lock or check out the version it names.

### The run list

The lock's `run_list` converges as written, and a recipe listed twice runs once. `-named-run-list` runs one of the lock's `named_run_lists` in its place, as `chef-client -n` does. These fail the run in Chef, so they're errors here:

- a `role[...]` in the run list, since a policy runs only `recipe[NAME]`;
- a named run list the lock doesn't have;
- a lock with no `cookbook_locks`, or with no `run_list`, or one that isn't a list of text.

An empty run list, `"run_list": []`, isn't an error. The policy converges no recipe, so it's left out of the circuit, and a note says so. The run exits 0:

```text
Converted all 0 resources.
1 note on a converted step to act on once, also marked TODO(convert):
  policyfiles/empty.lock.json, policy pol: converges no recipe, so it's in no circuit
```

### Precedence

The lock's `default_attributes` and `override_attributes` sit where a role's would. They beat a cookbook's `default` and `override`, and lose to `force_override`. Arrays at the default levels, or at the override levels, still come out as their union.

Then the policy group's key is hoisted. If the lock's attributes have a key named after the group, and it's a hash, it's merged over the rest of its level, with arrays replaced rather than unioned. The key stays readable under its own name too, so `node['prod']['base']['admins']` still reads. A group key that isn't a hash merges nothing.

### What Chef sets for a policy

Three automatic attributes come from the lock and the group, over anything a cookbook sets, as chef-client sets them:

| Attribute | Value |
| --- | --- |
| `node['policy_name']` | The lock's `name` |
| `node['policy_group']` | `-policy-group` |
| `node['chef_environment']` | `-policy-group` too: under a policy, the environment is the group |

chef-client sets `node['policy_revision']` at the automatic level too, and the converter doesn't fill it in, so a resource that reads it stays for review. Outside `-policy`, chef-client doesn't set it, and a cookbook's own `policy_revision` attribute reads like any other.

### Example

A chef-repo with one cookbook, `base`, and a lock in `policyfiles/`. `cookbooks/base/attributes/default.rb`:

```ruby
default['base']['motd'] = 'Managed by Chef'
default['base']['admins'] = ['alice']
```

`cookbooks/base/recipes/default.rb`:

```ruby
package 'chrony'

file '/etc/motd' do
  content "#{node['base']['motd']} (#{node['policy_name']}, #{node['policy_group']})\n"
  mode '0644'
end

template '/etc/sudoers.d/admins' do
  source 'admins.erb'
  mode '0440'
  variables(admins: node['base']['admins'])
end
```

`policyfiles/web.lock.json`, as `chef install` writes it, trimmed to the keys that matter here:

```json
{
  "revision_id": "3c1f0e5d8a9b7c6d5e4f3a2b1c0d9e8f7a6b5c4d3e2f1a0b9c8d7e6f5a4b3c2d1",
  "name": "web",
  "run_list": ["recipe[base::default]"],
  "named_run_lists": {},
  "included_policy_locks": [],
  "cookbook_locks": {
    "base": {
      "version": "1.2.0",
      "identifier": "0123456789abcdef0123456789abcdef01234567",
      "source": "../cookbooks/base",
      "source_options": {"path": "../cookbooks/base"}
    }
  },
  "default_attributes": {
    "base": {"admins": ["bob"]},
    "prod": {"base": {"admins": ["carol"]}}
  },
  "override_attributes": {
    "base": {"motd": "Web server"}
  },
  "solution_dependencies": {"Policyfile": [["base", ">= 0.0.0"]], "dependencies": {"base (1.2.0)": []}}
}
```

```sh
conn3x convert chef -policy policyfiles/web.lock.json -policy-group prod -out web.circuit.hcl .
```

```text
Converted all 3 resources.
```

Part of the circuit, without the `ssh` block and the `chrony` step:

```hcl
# The policy web, which Chef expands to base::default.
circuit "web" {
  hosts = var.web_hosts

  # Chef: base/recipes/default.rb line 3, file[/etc/motd]
  step "etc_motd_file" {
    file {
      path    = "/etc/motd"
      content = "Web server (web, prod)\n"
      mode    = "0644"
    }
  }

  # Chef: base/recipes/default.rb line 8, template[/etc/sudoers.d/admins]
  step "etc_sudoers_d_admins_template" {
    template {
      destination = "/etc/sudoers.d/admins"
      source      = "${path.module}/templates/base/admins.tftpl"
      vars = {
        admins = ["alice", "carol"]
      }
      mode = "0440"
    }
  }
```

The lock's override beat the cookbook's default for the motd, and `policy_name` and `policy_group` were filled in. For `admins`, the `prod` key replaced the lock's `["bob"]` with `["carol"]` when it was hoisted, and the result was then unioned with the cookbook's `["alice"]`. With `-policy-group staging`, the lock has no `staging` key, and `admins` is `["alice", "bob"]`.

### What stays for review

- **`include_policy`.** A lock whose `included_policy_locks` isn't empty stays for review whole, since the converter doesn't follow the policies it includes.
- **A `Policyfile.rb` with no lock beside it**, as above.
- **`node['policy_revision']`**, as above.
- **Nodes on a policy, under `-nodes`.** `-nodes` doesn't resolve a node to its lock yet. A node JSON with a `policy_name` or `policy_group` stays for review, and the reason says `uses a Policyfile; convert its Policyfile.lock.json with -policy`. Convert each policy and group with `-policy` instead.

## Data bags

Since v0.59.0. With `-run-list` or `-nodes`, `data_bag_item('users', 'deploy')['shell']` reads `data_bags/users/deploy.json` and writes the value as a literal. The read has to be the whole value of a property. Inside a string's `#{}`, it sends the whole file to review.

`data_bags/users/deploy.json`:

```json
{
  "id": "deploy",
  "shell": "/bin/bash"
}
```

```ruby
user 'deploy' do
  shell data_bag_item('users', 'deploy')['shell']
  manage_home true
end
```

```hcl
  # Chef: accounts/recipes/default.rb line 1, user[deploy]
  step "deploy_user" {
    user {
      name        = "deploy"
      shell       = "/bin/bash"
      create_home = true
    }
  }
```

From a lone cookbook there's no `data_bags/` to read, so the read stays for review and the reason says to convert the chef-repo instead:

```text
  accounts/recipes/default.rb line 1, user[deploy]: reads data_bag_item('users', 'deploy')['shell'] at line 2, which Chef reads from a chef-repo's data_bags/; convert the repo with -run-list or -nodes
```

These stay for review too:

- a whole item, `data_bag_item('users', 'deploy')` with no key after it;
- an item that isn't in `data_bags/` by that exact name, since Chef fails the run;
- a key the item doesn't hold;
- a value that looks like a secret, or a bag, item or key named like one, so anything read from a bag called `secrets`, however plain the item:

  ```text
    accounts/recipes/default.rb line 5, user[deploy]: reads data_bag_item('secrets', 'plain')['shell'] at line 6, which looks like it holds a secret; the converter writes none in the circuit
  ```

- a number with a fraction.

### Encrypted items

The converter decrypts nothing, and no ciphertext reaches the circuit or a reason. An item goes to review whole, whichever key you read, when it holds:

- an encrypted value anywhere in it, one with `encrypted_data`, as `knife data bag create --secret` writes;
- a value that looks like the older format's ciphertext, base64 of whole AES blocks;
- chef-vault's `admins` and `clients` keys.

So a plain key beside an encrypted one doesn't convert either. `data_bags/secrets/app.json` has a plain `user` and an encrypted `password`, and the read of `user` goes to review:

```text
  accounts/recipes/default.rb line 6, user[app]: reads data_bag_item('secrets', 'app')['user'] at line 7, which is encrypted, or chef-vault's; the converter decrypts nothing
```

Put those values in a SOPS file and read them with [`conn3x_secrets`](/reference/circuits/secrets#sops-files) into a write-only argument, such as `password_hash_wo` on a `user` step.

## The review report

The summary on standard error counts resources. Each resource left for review is listed with its file, line and `type[name]`, and why. With `-nodes`, each line names its circuit too. Notes on converted steps follow under a heading of their own, and they don't change the exit code.

In the circuit, a resource left for review is a `TODO(convert): Resource ...` comment in the place its step would go. A file left for review whole is one `TODO(convert): Recipe ...` comment, and a note that covers the whole run, such as the host data one, goes at the top. Notes on a converted step sit above it. Search for `TODO(convert)` to find them all.

## Cookbooks you didn't write

A converted circuit runs on the machine you apply it from, where your keys and files are. So a cookbook from the Supermarket, or from another team, deserves the review you'd give their code before you apply what the converter wrote.

Converting one is safe in itself: the converter runs none of the cookbook's Ruby, and a link that leads out of a cookbook, or a lock's cookbook source that leads out of the chef-repo, stops the run instead of being read.

Applying is where the review counts. Start with `templates/`. `templatefile` renders each `.tftpl` on your machine, and it runs any `${...}` or `%{...}` in it as code, `file()` included. The converter writes the template's own text with those escaped, and keeps a `$` right before a tag as text:

```erb
  # ${HOME} and %{x} stay text
  root $<%= @server_name %>;
```

```text
  # $${HOME} and %%{x} stay text
  root ${"$"}${server_name};
```

So a live directive in a converted template should come from a `<%= %>` or `<% %>` tag in the cookbook's ERB, and nowhere else. Chef templates first converted in v0.59.0, after the [GHSA-474c-cggq-928f](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-474c-cggq-928f) fix in v0.58.0, so there's no older `.tftpl` to convert again.

Then read the `command` steps. The converter carries an `execute` or `bash` command across as the cookbook wrote it, and it runs on your hosts as root, unless the resource sets `user`.

## How it's checked

None of the converter's choices is a guess. Every change runs Cinc Client 19.4.46, the free build of Chef Infra Client, on Debian 13 and Rocky Linux 10 over the converter's test cookbooks, and diffs what Cinc did against checked-in recordings: the order resources converge in, the files and modes they leave, which guards run, how attributes merge, the bytes a template renders, what a chef-repo's roles, environments and nodes expand to, what Cinc reads from each data bag item, and, since v0.72.0, what a Policyfile lock converges for each policy group, served as a Chef Infra Server serves it. The tests hold the converter to those recordings. The Ruby reader is checked against Ruby's own parser, and fuzzed against it.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Every resource converted. Notes on converted steps don't change it. |
| 1 | An error, such as no directory, both `-run-list` and `-nodes`, `-recipe` with either, `-policy` without `-policy-group` or with `-environment`, a lock Chef would fail the run on, a lock cookbook source outside the chef-repo, a missing cookbook, role, recipe or environment, a file read through a link out of its cookbook, or a file in `files/` or `templates/` with other content. |
| 3 | The output was written, and some resources are marked `TODO(convert)`. |

Exit code 3 lets a CI job fail until nothing is left to finish.

## What isn't converted yet

Each of these goes to review today:

- **Resource types not in the [table](#resources-it-converts)**, such as `mount`, `apt_update` and `log`, and properties Chef has that the converter doesn't take, such as a package's `options`. Each leaves its own resource for review.
- **Ruby beyond what a recipe declares**: blocks, such as a `ruby_block`, loops other than `.each` over a literal list, `if` on anything but the platform, method calls on attributes, compile-time resources, libraries, custom resources and definitions. Each leaves its whole file for review, and no recipe of the run converts.
- **`ignore_failure`**, and guards a probe can't stand in for, such as one in a platform branch or below an `:immediately` notification.
- **`:before`** on a resource with guards, or to anything other than an `execute` or `bash`.
- **A `package` `version`**, and actions such as `:restart` or `:reload` on a resource itself.
- **Encrypted data bag items and chef-vault.**
- **`include_policy`**, a `Policyfile.rb` with no lock, `node['policy_revision']`, and nodes on a policy under `-nodes`. See [A Policyfile](#a-policyfile).
- **A template from another cookbook**, and ERB beyond the tags [above](#templates).
