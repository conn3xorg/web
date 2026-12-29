---
title: Migrate from Ansible
description: Convert a playbook into circuits with conn3x convert ansible, and finish what it leaves.
---

`conn3x convert ansible` reads a playbook and writes circuits. It converts the tasks it can show mean the same thing in Conn3x, and leaves every other task in the output, commented out, with the reason, so nothing is lost in translation.

```sh
conn3x convert ansible -i inventory.ini -out site.tf site.yml
```

```text
Converted 11 tasks. 1 thing needs you; each is marked TODO(convert):
  line 72, Check the disk: uses the stat module, which has no Conn3x equivalent yet
```

Write the output next to the playbook: when a task copies a file from `files/`, the circuit reads it from the same place.

Some steps convert cleanly and still need you once, such as the `#Ansible:` job a converted `cron` task leaves behind in the crontab. Since v0.11.0 those get their own heading in the summary, and a `TODO(convert)` line in the file. They don't change the exit code, because they're written on every run:

```text
Converted 11 tasks. 1 thing needs you; each is marked TODO(convert):
  line 72, Check the disk: uses the stat module, which has no Conn3x equivalent yet
1 note on a converted step to act on once, also marked TODO(convert):
  line 52, Nightly cleanup: Delete the "#Ansible: clean tmp" job Ansible left in the user's crontab, or it runs twice.
```

## What you get

- One circuit per play, with `become` carried over. [How become comes across](#how-become-comes-across) has the details.
- Each circuit's `hosts`, read from the inventory you pass with `-i`: the play's group and its children, at `ansible_host` where it's set. INI and YAML inventories both work.
- The `ssh` block's `user` and `port`, from `ansible_user` and `ansible_port`, when every host in the group agrees on them. If they don't, the circuit says so under a `TODO(convert)` line, because a circuit logs in to all its hosts the same way.
- Without `-i`, a `variable "<group>_hosts"` for each group instead, for you to set in `terraform.tfvars`, and an `ssh_user` variable. There's always an `ssh_private_key_file` variable.
- A step per task, named after the task, and handlers for the service restarts and reloads your tasks notify.
- Simple `{{ var }}` references to the play's `vars` filled in.

```hcl
step "write_the_home_page" {
  file {
    path    = "/usr/share/nginx/html/index.html"
    content = "<h1>Hello</h1>\n"
    mode    = "0644"
  }
  notify = [handler.reload_nginx]
}
```

### How become comes across

A play's `become: true` turns into `become = true` in its circuit's `ssh` block, so every step runs through sudo. Each play gets a circuit and an `ssh` block of its own, so two plays that become in different ways can't trip over each other.

Since v0.61.0, a play's `become_method: doas` carries over too, as `become_method = "doas"`, as long as nothing can override it. If something might, you get a TODO instead and the steps are written as if the play hadn't set it. That happens when `ansible_become_method` is set in the play's vars, a `vars_files` file or the inventory, or when the converter can't read everything that could set it, such as a vars file encrypted with Ansible Vault. With `-out`, where roles convert to circuits of their own, it also happens when the play calls a role, since a role's circuit can't take doas yet.

What stays for review: `become_method: su`, a method built with Jinja such as `'{{ method }}'`, and `become_method` on a single task, since one `ssh` block decides how every step becomes.

#### Become passwords

The converter never copies a become password into a circuit. What it does depends on the method.

- **sudo.** Since v0.69.0, a sudo play with a become password gets `become_password_file = var.become_password_file` on its `ssh` block, a `become_password_file` variable, and a TODO naming the key it found. Put the password on one line in a file only you can read (`chmod 600`), and set the variable to its path.
- **doas.** Conn3x can't answer a doas password yet. Since v0.69.0, a doas play with a become password keeps `become_method = "doas"` and gets a TODO to add a `permit nopass` rule for the login user to `/etc/doas.conf` on each host.

A password counts wherever Ansible would find it: play vars, `vars_files`, `include_vars`, `set_fact` in this play or an earlier one, block and task vars, `vars_prompt`, the inventory, and `group_vars` and `host_vars`. The keys are `ansible_become_password` and `ansible_become_pass`, plus `ansible_sudo_pass` for sudo and `ansible_doas_pass` for doas. `ansible.cfg` counts too, read the way Ansible reads it, inline `;` comments included: `become_ask_pass` set true (`t` works, as in Ansible), or a `password` under `[sudo_become_plugin]` or `[doas_become_plugin]`.

Since v0.69.0, a vaulted password is seen too. An inline `!vault` value in `group_vars` or `host_vars`, or the JSON `__ansible_vault` form, counts as the key being set, from the key alone: the value is never read or decrypted. A vars file encrypted whole might set a password, so a sudo play under one still gets the password file, with a TODO that says it may need one and to remove `become_password_file` if it doesn't. A doas play under one stays off, because the file might set `ansible_become_method` too.

A converted play that needs a password stops for review, so the conversion exits 3. Before v0.69.0, such a play could convert with exit 0, then fail at its first sudo or doas.

#### Network devices

Since v0.28.0, an Arista EOS play's `become` becomes the `ssh` block's `become`, which is enable mode. Since v0.66.0, a Cisco IOS play's does too, and on both only with `become_method: enable` or no method at all; any other method leaves `become` off, with a TODO. Also since v0.66.0, an enable password in `ansible_become_password` or `ansible_become_pass` stays out of the circuit: the block gets `become_password_file = var.become_password_file`, and a TODO tells you to put the secret on one line in a file only you can read. Junos and VyOS take no `become`, so a play there that sets it gets a TODO to log in as a user whose session starts privileged.

A playbook with both an enable play and a sudo play shares one `var.become_password_file` between them, and the TODO says so. If the enable secret and the sudo password differ, convert those plays separately, each with the file it needs.

## Modules it converts

`copy`, `file` (directories and links), `lineinfile`, `blockinfile`, `package`, `dnf`, `yum`, `apt`, `service`, `systemd`, `systemd_service`, `user`, `group`, `authorized_key`, `cron`, `sysctl`, `hostname`, `timezone`, `firewalld`, `ufw`, `seboolean`, `sefcontext`, `get_url`, `unarchive`, `git`, `mount`, `apt_repository`, `yum_repository`, `ini_file`, `replace`, `known_hosts`, `pam_limits`, `pip`, `command`, `shell` and `wait_for`, with or without their collection prefix.

`apt_repository`, `yum_repository`, `ini_file` and `replace` arrived in v0.6.10, and each converts only as far as it can be proved the same. A repository needs its signing key saved beside the playbook. A `replace` pattern using `\d`, `\w` or `\s` stays for review, because Python and Go read them differently, so rewrite `\d` as `[0-9]` and convert again.

New in v0.6.11, `known_hosts` becomes a [known_hosts](/modules/known_hosts#from-ansible) step and `pam_limits` a [limit](/modules/limit#from-ansible) step. Some of each stay for review, and their pages say which.

New in v0.6.12, `ansible.builtin.pip` with a `virtualenv` becomes a [pip](/modules/pip#from-ansible) step, one for each name. Without a `virtualenv` it stays for review, since a `pip` step doesn't install system-wide. So does `requirements`: that file is on the host, where the converter can't see what it pins, so give each package a step with its version.

Since v0.12.0, database tasks convert too. `community.postgresql.postgresql_db` and `postgresql_user` become [postgresql_database](/modules/postgresql_database) and [postgresql_role](/modules/postgresql_role) steps, and `become_user: postgres` on the task is allowed. `community.mysql.mysql_db` and `mysql_user` become [mysql_database](/modules/mysql_database) and [mysql_user](/modules/mysql_user) steps, with the database-level parts of `priv` as `grants`. A password is never copied: a `TODO(convert)` asks you to set `password_wo`. Drops, dumps and imports, `login_*` options, table and global privileges, and `append_privs` stay for review.

Since v0.14.0, a `postgresql_user` task with `db` and a database-level `priv` such as `CONNECT/TEMP` gives its role `database_grants`. A note goes with it, because in Conn3x that list is the role's whole set of grants on the database, where Ansible only added to them. `postgresql_privs`, `priv` on single tables and `grant_option` still stay for review.

Also new in v0.14.0: an `authorized_key` task with `exclusive: true` becomes an [authorized_key](/modules/authorized_key) step with `exclusive = true`, so the user's keys are exactly the ones it lists. A `file` task with `recurse: yes` becomes a [directory](/modules/directory) step with `recurse = true` when its `mode` is symbolic, such as `u=rwX,g=rX,o=`, or when it sets only `owner` and `group`. A numeric `mode` with `recurse` stays for review, because the directories need the execute bit and a numeric mode would give it to every file under them too.

New in v0.17.0, `ansible.posix.synchronize` pushing a directory becomes a [directory_copy](/modules/directory_copy) step, and `delete: yes` carries over. rsync's trailing slash still decides where it lands: `src: site/` copies what's in `site` into `dest`, and `src: site` puts `site` itself under `dest`. Every file gets one mode and one owner, where rsync kept each file's own, so a note asks you to set them. Pull mode, `rsync_opts`, include and exclude rules, `dirs` and `copy_links` stay for review.

Since v0.20.0, four more kinds of task convert:

- **Waiting for an app.** A `uri` task that retries until it gets a status, such as `until: health.status == 200` with `retries: 30` and `delay: 2`, becomes a [wait_for](/modules/wait_for) step with `url` and a `timeout` of 60s. The registered result isn't kept, and any other `uri` task stays for review.
- **ACL entries.** `ansible.posix.acl` becomes an [acl](/modules/acl) step for its one entry. Ansible's `state` defaults to `query`, which reads and changes nothing, so a task without `state: present` or `absent` stays for review. So do `recursive` and the `X` permission.
- **Package holds.** `dpkg_selections` with `hold` or `install`, and `community.general.yum_versionlock`, become [package_hold](/modules/package_hold) steps. A versionlock name with a version or a wildcard, such as `httpd-0:2.4.57-2.el9`, stays for review: a hold keeps whatever version is installed.
- **One key in a JSON file.** You probably edit JSON with two tasks: a `slurp` that reads the file, then a `copy` that writes it back with its content run through `community.general.json_patch`. That pair becomes one [json_value](/modules/json_value) step for each `add`, `replace` or `remove`. The step changes that key and leaves the rest of the file exactly as it was. `/upstreams/0/host` becomes the key `upstreams[0].host`, and the slurp becomes a comment. Appends with `/-`, an `add` at an array index (which inserts), `move`, `copy`, `test`, and values held in variables stay for review.

Since v0.66.0, `community.general.locale_gen` becomes a [locale_gen](/modules/locale_gen) step for each locale it names, and `state` carries over. Like the task, the step generates the locale and leaves `LANG` alone; a [locale](/modules/locale) step is the one that sets it. A name that isn't a valid locale stays for review.

A `cron` task still becomes a [cron](/modules/cron) step, which keeps the job in `/etc/cron.d`. If you'd rather the jobs stay in the user's own crontab, the one `crontab -e` edits, move them into one [crontab](/modules/crontab) step for that user, new in v0.14.0. It owns the whole file, so list every job the user should keep.

New in v0.7.0, a `copy` task's `validate` carries over to the [file](/modules/file#from-ansible) step, minus any quotes around `%s`. Ansible runs `validate` without a shell, and Conn3x runs it through `sh`, so one with a pipe, a redirect, `$`, a glob or a second line stays for review.

### Windows

Since v0.7.0, Windows tasks convert into the [Windows modules](/modules/windows_file), 30 of the 45 out of [experimental](/reference/maturity#preview-and-experimental-together). These tasks convert:

- From `ansible.windows`: `win_acl`, `win_acl_inheritance`, `win_command`, `win_copy`, `win_feature`, `win_file`, `win_group`, `win_group_membership`, `win_package`, `win_path`, `win_powershell`, `win_regedit`, `win_service`, `win_shell`, `win_user` and `win_wait_for`.
- From `community.windows`: `win_firewall_rule`, `win_iis_webapppool`, `win_iis_website` and `win_scheduled_task`.
- From `microsoft.iis`, which replaces the community IIS modules: `web_app_pool` and `website`.

As on Linux, the collection prefix is optional. `win_command` and `win_shell` become [windows_powershell](/modules/windows_powershell) steps with a review note above them, because PowerShell can read a command line differently from how `win_command` ran it. A `win_package` needs a SHA-256 for its MSI, or it stays for review.

Every converted IIS site gets a `TODO(convert)` note. Apply refuses a [windows_iis_site](/modules/windows_iis_site) whose `physical_path` anyone but administrators can change, and a new folder under `C:\inetpub` or at the top of `C:`, with only inherited rules, is one of those. The note says what to give its [windows_directory](/modules/windows_directory) step: full control for SYSTEM and Administrators, and read for IIS_IUSRS and IUSR. A `win_iis_website` gets a second note, because Ansible used `port`, `ip` and `hostname` only when it made the site, and in Conn3x they're the site's whole list of bindings.

New in v0.7.1, a playbook that builds a domain controller comes across too. `microsoft.ad.domain`, by that full name, and `win_domain` become a [windows_ad_forest](/modules/windows_ad_forest) step, with a `TODO(convert)` for the Directory Services Restore Mode password: the task's own is never copied, so set `safe_mode_password_wo` from an ephemeral variable. With `reboot: true` you also get a [windows_reboot](/modules/windows_reboot) step and a wait on port 9389, since sshd answers long before AD does. `install_dns: false`, `domain_mode` and `forest_mode` stay for review. `win_dns_client` becomes a [windows_dns_client](/modules/windows_dns_client) step when it names one adapter exactly; a wildcard, several adapters or a reset to DHCP stay for review.

Since v0.7.2 the rest of the domain comes across as well. `microsoft.ad.membership` and `win_domain_membership` become a [windows_domain_membership](/modules/windows_domain_membership) step, and `microsoft.ad.domain_controller` and `win_domain_controller` a [windows_ad_domain_controller](/modules/windows_ad_domain_controller) step. The `microsoft.ad` names need their full collection prefix, like `microsoft.ad.domain`. `domain_admin_user` becomes `username`, and no password is ever copied: a `TODO(convert)` asks you to set `password_wo`, and on a domain controller `safe_mode_password_wo` too, from ephemeral variables. `reboot: true` adds a [windows_reboot](/modules/windows_reboot) step, and after a promotion the same wait on port 9389. A join's `domain_ou_path` becomes `ou`.

Since v0.12.0, `microsoft.ad.domain_child` becomes a [windows_ad_domain](/modules/windows_ad_domain) step, with the same reboot and wait when it sets `reboot: true`. `domain_admin_user` has to name its domain by its DNS name, such as `admin@lab.example.com`, as the step needs. A new tree, `domain_mode` and `site_name` stay for review, and no password is copied.

Some tasks still stay for review, each with the reason. Leaving a domain or demoting a controller won't convert, because Conn3x never does either. Neither will an offline join blob, a rename while joining, `domain_server`, a read-only domain controller, a promotion without DNS, or `site_name`, `install_media_path` and `replication_source_dc`. A task without `domain_admin_user` stays too, since both modules join or promote with a named account.

New in v0.7.3, so do the things you keep in a domain. `microsoft.ad.ou` becomes a [windows_ad_ou](/modules/windows_ad_ou) step, `microsoft.ad.group` and `win_domain_group` a [windows_ad_group](/modules/windows_ad_group) step, and `microsoft.ad.user` and `win_domain_user` a [windows_ad_user](/modules/windows_ad_user) step. Again the `microsoft.ad` names need their full prefix. A group's `members.add` list comes across as members that are only added, and `members.set` as the whole list, with `authoritative = true`. A user's password is never copied: a `TODO(convert)` asks you to set `password_wo` from an ephemeral variable.

Since v0.12.0, `win_updates` becomes a [windows_update](/modules/windows_update) step. Categories match the way Ansible matches them, accept and reject lists made only of KB numbers carry over, and `reboot: true` adds a [windows_reboot](/modules/windows_reboot) step that waits Ansible's 1200 seconds. One difference matters: Ansible kept installing and rebooting until nothing was left, and Conn3x installs one round on each apply.

These stay for review, with the reason:

- `state: absent`. Removing a step forgets the object, and deletes it only with `on_remove = "delete"`, so there's no step that means "delete this".
- `domain_server`, `domain_username`, `domain_password` or `domain_credentials`. Conn3x runs these steps on a domain controller, as its own login.
- `identity`, used to rename or move an object, and a `sam_account_name` that isn't the same as `name`, since Conn3x uses one name for both.
- `members.remove`, and a member named any way but its sAMAccountName: a distinguished name, `DOMAIN\name`, a UPN or a SID.
- A user's `groups`. Put the user in each group's `members` instead.
- `state: query` on a user, which only looks.

You won't get a step for `debug`, since all it does is print. The task is dropped, and a comment in its place says so. What it printed isn't copied, because a debug message can hold a secret. A `debug` with a `when` or a `register` stays as a TODO, and its contents stay out of that comment too.

Since v0.7.3, `ping` goes the same way. Conn3x connects to every host before it does anything, so a task that only checks the connection has nothing left to do. Two kinds stay for review: `data: crash`, which fails the task on purpose to stop the play, and `data` from a template, which could turn out to be `crash`.

`setup`, `service_facts` and `package_facts` are dropped too, since they only gather facts. If a later task in the play, or one of its handlers, reads those facts, the note says so, and that task stays for review. A step can't read Ansible's facts, so check what the task did with them. [Host facts](/reference/host-facts) are the Conn3x way to read a host's OS at plan time.

A task with `loop:` over a plain list in the playbook, using `{{ item }}`, becomes a [repeated step](/reference/circuits/steps#for_each). Since v0.20.0, so does `with_items:` over one:

```hcl
step "tools" {
  for_each = ["git", "jq"]
  package {
    name = item.value
  }
}
```

In a role, since v0.20.0, a `loop:` or `with_items:` over a default that's a list of plain values, such as `admins: [alice, bob]`, works the same way. The default becomes a `list(string)` variable, so a caller can set its own list, and the step gets `for_each = var.admins`. A step can't repeat an item, so the list can't hold the same value twice; Ansible would run it twice. Since the caller sets the items, `item` goes only where a role default could go itself, such as a user, group, service or package name, or a line of a file, but not a path. A package list also refuses an item with a comma, which Ansible would split into two packages. A list of maps works too, since v0.20.0: `item.name` becomes `item.value.name`, the step gets `for_each = { for i in var.admins : i.name => i }`, and the variable's type lists the fields the role reads, with `| default('x')` making one optional. Since v0.39.0, `{{ item.x | default(omit) }}` leaves the argument unset for an item without `x`, and `default(true)`, `default(false)` or a number gives the text Ansible would write. A number with a leading zero, such as `default(0644)`, stays for review, because Jinja refuses it. That holds where the field goes into a name, as a user, group or service has, not yet into a path or a template.

`blockinfile` keeps Ansible's `ANSIBLE MANAGED BLOCK` marker, so Conn3x takes over the blocks Ansible already wrote instead of adding second copies.

Since v0.21.0, a task that only looks, a `command` with `register` and `changed_when: false`, becomes a [`conn3x_command`](/reference/host-files-and-commands) data source, read once per host at plan. A `when` on it, such as `php_installed.rc != 0`, `php_installed is failed`, `php_installed.stdout == 'text'` or `'text' in php_installed.stdout`, becomes an expression on that read. Unless the task set `failed_when: false` or `ignore_errors: true`, a postcondition fails the plan on a non-zero exit, as Ansible would have stopped the play.

A data source reads before any step runs, though, and Ansible ran the probe after the tasks above it. So the plan-time read is used only when nothing before the probe could have changed what it reads: every earlier task is another probe, a fact read or a `set_fact`. Since v0.39.0, a probe after a package, template or other task that changes the host becomes a circuit [`probe`](/reference/circuits/steps#probe) instead, at the task's place. It reads after every step above it, during the apply when something there is changing. A `when` on its `rc`, `stdout`, `stat.exists`, or `is succeeded` and `is failed`, becomes `only_if` on the later step, which is decided at apply; any part of the `when` on role defaults or facts stays in `when`. Since v0.45.0, a late `command` probe without `failed_when: false` or `ignore_errors: true` converts with a [postcondition](/reference/circuits/steps#stop-the-run-on-a-probe) on `self.exit_code == 0`, so a non-zero exit stops the apply there and the steps below it don't run, as Ansible stops the play. Before, it stayed for review. `when: x is changed` on a `command` task becomes `triggers` on the earlier step's `revision`, with a note that the command also runs on the first apply. `shell` probes, probes with their own `when`, and any other `failed_when` stay for review.

Since v0.40.0, three more keywords convert. A `set_fact` whose values are plain text, or built from role defaults, under a `when` the plan can read, becomes a `local` that the steps after it read, per host when it reads a fact. A step before it still reads the role default, as in Ansible, where `set_fact` outranks role defaults only from its own place in the play. A `set_fact` that reads a registered result, uses a filter, reads a fact in a looped include, or sets something nothing reads stays for review and says which, and a step that reads its name after it stays too. `changed_when` only decides what Ansible reports, so where nothing reads that report, no `notify` and no `is changed`, it's dropped with a note on the step; where something does, the task stays, and the reason says why handlers would fire differently. A task's `become_user` on a `command` or `shell` task with `become` on becomes the step's [`user`](/modules/command), which runs the command through `runuser`. Where the user makes no difference, such as `root`, `become: false` or a PostgreSQL step as `postgres`, it's dropped; on other modules it stays for review, saying what's missing.

Since v0.41.0, more of a role's details come across. A `when` that asks `x is defined` reads the way Ansible does inside a role: a role default is always defined, so the test drops out, and a task that needs the name undefined never runs, so it converts to nothing with a comment. A name nothing in the role sets becomes a variable the caller can set, null by default, and `x is defined` reads `var.x != null`. `x | default(...)` on a role default reads the default, and `x | bool` on a text or number default follows ansible-core's `to_bool`. Names the role sets as it runs, facts, and a bare text or list default stay for review, each with its own reason. A `stat` on a path from a role default converts too, with the `when`s that read its `.stat.exists`; the [command page](/modules/command#from-ansible) says how the path is quoted and checked. A `service` handler with `sleep` converts, with a comment, because Ansible's own service action drops `sleep` under systemd, the only service manager Conn3x drives. A `systemd` handler with `daemon-reload=true`, written as key=value text or with the `daemon-reload` alias, gets the daemon-reload note: Conn3x reloads systemd itself when a unit file changes. A handler that still stays says what it does instead: runs a command, includes tasks, or sets another state.

A `$` in a `file`, `copy`, `template`, `lineinfile` or `blockinfile` path is something Ansible expands from the host's environment, and since v0.41.0 the converter no longer keeps it as text. A `$` written in one of those paths stays for review, and a role default used in one gets validations that refuse a `$` or a NUL, which the role's own value has to pass too.

Since v0.42.0, a role's templates come across much further. Inside a `for` over a list of maps, `{{ site.name }}`, `{{ site.alias | default('none') }}` and an `if` on the item carry over, and so does a second `for` over a list inside each item, as nginx's `{% for server in upstream.servers %}` is. `{% block %}` without `extends` renders in place. A printed bool comes out `True` or `False`, as Ansible writes it, and `| lower` on a bool, `| hash('sha1')` and `| indent(...)` translate. A template can read what `vars/<family>.yml` sets, each family getting its own value, and an `if` comparing such values is worked out per family. `ansible_facts.processor_vcpus` in a default the template prints is counted on each host at plan the way Ansible counts it, from `/proc/cpuinfo`, which isn't what `nproc` or `conn3x_host`'s `cpus` says; set the variable yourself and yours wins. A template task whose `src` is a role default, the way a role lets you swap in your own template, renders the role's own template, converted, and keeps the variable: leave it at the role's value for the role's file, or set it to the path of a `.tftpl` you've written in templatefile syntax. A Jinja `.j2` there stops `validate` with a message saying what to do. And a `register` that stops a task now names the file and line that read it, what they read, and why that can't carry over. A `get_url` whose result is read only as `{{ R.dest }}` hands the reader its own `dest`, so give `dest` as the file's full path, as the [download page](/modules/download#from-ansible) explains.

Since v0.43.0, Ansible's `version` test converts in a role's templates and task `when`s: `rabbitmq_version is version('3.12.10', '>=')`, `version_compare`, `is not` and all 14 operator spellings, on a text role default against a literal. Ansible compares versions loosely, part by part as numbers, so `1.2` sorts before `1.2.0` and nothing is padded with zeros, and Conn3x makes the same compare. The variable gets a validation that holds it to numbers and dots, the only form where the two are sure to agree, so a caller's `3.12.2-1` is refused at plan. `strict`, `semver`, `pep440` and versions with letters stay for review. Three more `when`s convert: `ansible_facts.system == "Linux"`, which is true on every host a role's circuit runs on; a role default looked for in a converted probe's output, such as `go_version not in go_version_result.stdout`, held to ASCII because HCL compares text after Unicode normalization and Python doesn't; and `list | length | bool`, which is true for exactly one item, as in ansible-core 2.22. `with_items` takes the same path as `loop`, `{{ x | default([]) }}` over a list default loops over the list, and `include_vars` with `with_fileglob` over the role's own `vars/` loads each host's file, as `with_first_found` does. Where the source of an `is changed` converts, `when` and all, a `command` reader follows it through `triggers` and takes the source's `when`, since Ansible's `is changed` is false wherever the source was skipped. That's only for `command`, `shell` and package sources, whose revision changes exactly when Ansible reports changed. And every `when`, `with_*` loop and `is changed` the converter leaves now says what's in the way: a probe that stays and its line, a role default the circuit doesn't keep, a host fact with no exact match such as `pkg_mgr`, a register, or the source task that stays.

Since v0.44.0, a `command` task's line converts the way Ansible reads it. Ansible's command module splits the line with Python's `shlex.split` and hands each piece to the program as plain text, so `ls | wc` runs `ls` with two arguments, `|` and `wc`. The converter makes the same split, quotes each piece for `/bin/sh` and puts `exec` in front, so the program gets the same arguments and runs from `PATH`, not as a shell builtin: `echo 'a\nb'` prints `a\nb`, as `/usr/bin/echo` does, where dash's builtin would print two lines. A role default in the line stays a variable, quoted once the plan has its value, with validations that refuse a value Ansible would split, unquote or expand. The [command](/modules/command#from-ansible) page has the details. In a task's arguments, `dirname`, `basename` and `lower` translate too, through HCL that gives what Python gives: HCL's own `dirname` would clean `/a//b/c` to `/a/b`, where Ansible says `/a//b`, and `lower` keeps the value to ASCII, because Python and Go lowercase `İ` differently. So do `{{ x | default(x) }}` and `{{ item.name | default(item) }}`. Any other filter, inline if or fact names itself in the reason.

Since v0.45.0, the steps after a probe wait for it, so a probe that fails stops the run where Ansible would stop the play, and haproxy's `haproxy -v` converts. More of geerlingguy's `x: "{{ __x }}"` defaults convert too, the `set_fact` under `when: x is not defined` that uses the host's `vars/<family>.yml` value unless you set `x`: one whose file is included under a `when` of its own, one whose family values are text starting with a digit, such as `20-apcu.ini`, `1g` or `1m`, and one beside a family file nothing loads. Each OS family gets its own value, and yours wins on all of them, as in Ansible.

Since v0.46.0, a task that retries itself converts. Say a task registers `R` and retries `until: R is succeeded` (or `success`, `successful`, `is not failed`, `is not failure`, which ansible-core treats the same): it becomes a step with a [`retry`](/reference/circuits/steps#retry) block, and the register goes when nothing else reads it. The tries are counted as ansible-core 2.22 counts them, so `retries: 5` is `attempts = 6` and `until` without `retries` is four tries, and `delay` carries over, 5 seconds when the task doesn't set it. `retries` without `until` retries a failure too, as Ansible does. Any other `until` stays for review and names the condition. A `uri` task that waits for a status still becomes a `wait_for` step, as above.

Since v0.47.0, `until` can be a list, as ansible-core allows. `[R is succeeded]` converts like the scalar, and so does a list made only of that test, while `until: []` matches Ansible: one try, or a retry on failure when `retries` is set. A list with any other condition stays for review and names it, and one with a nested list or map quotes ansible-core's "Conditional expressions must be strings."

Since v0.48.0, handlers come across much more as Ansible runs them. A `command` or `shell` handler, such as geerlingguy.nfs's `exportfs -ra`, becomes a handler with a [`command` block](/reference/circuits/handlers#running-a-command), read exactly as a command task is; one with `creates`, `removes` or `stdin` still stays. `meta: flush_handlers` becomes a [`flush`](/reference/circuits/handlers#flush) where it was, and so does the end of `pre_tasks`, or of the roles and tasks, where Ansible flushes too. A flush below a notifier that stays for review stays with it. A role template picked by family, such as `src: memcached-{{ ansible_facts.os_family }}.conf.j2`, converts per family, and `{{ ansible_managed | comment }}` renders ansible-core's own text, with a note to change it if your `ansible.cfg` sets `ansible_managed`. A loop over items with Jinja in them converts when the converter can prove the items differ, and a one-line `apt: "name={{ list }}"` reads its list from `vars/` as the mapping form does.

Since v0.49.0, two more Jinja tests convert. `x is sameas true` is Python's `is`, so it holds for `True` and nothing else, not `1` and not `"yes"`; on a true-or-false role default it reads the variable. `x is string` is answered by the variable's type before anything runs, so the branch that can't run is dropped, as in geerlingguy.memcached's template. A default like `3.4.7`, with two dots, is text, as Ansible's YAML reads it. And a task that reads a name an `include_vars` the converter can't follow could also set, such as `include_vars: "{{ site }}.yml"`, stays for review instead of converting to a value Ansible might replace. The reason names the variable and says its value isn't known until the play runs.

Since v0.50.0, a block with a `when` converts task by task: each task gets the block's `when` first, then its own, and a nested block adds its `when` after the outer one's, which is the order Ansible tests them. A `when` on a block with `rescue` or `always` still stays. An imported file's tasks test the import's `when` first, too. A few more Jinja shapes on role defaults convert:

- `{{ list | join(' ') }}` becomes HCL's `join`, which does the same thing, as in geerlingguy.security's `AllowUsers` line. A `join` on text, on a list of maps, with `attribute=`, or inside a path or a command still stays.
- `{{ x | regex_replace('x', '') }}` becomes `replace`, but only when the pattern is plain text with no special characters, where Python's regular expressions and HCL's agree. A real regex, a `\1` or `ignorecase` stays.
- A text default built with `+` or `~` and one `x if y else z`, such as geerlingguy.ntp's `"0{{ '.' + ntp_area if ntp_area else '' }}.pool.ntp.org iburst"`.

A probe, such as a version check, can read a value from `vars/<family>.yml`, so it runs `apache2 -v` on Debian and `httpd -v` on Red Hat, as a step's arguments already could. And a `set_fact` of `"{{ munin_packages | default(munin_default_packages) }}"`, your list or else the one from `vars/<family>.yml`, as geerlingguy.munin picks its packages, makes `munin_packages` a variable you can set, with the family's list when you leave it null. An empty list you pass installs nothing, as in Ansible. A `set_fact` that tests a probe still stays, because the probe runs during the apply, and the reason now says so.

Since v0.50.1, a handler can restart a service that a `set_fact` picks per family. geerlingguy.ntp restarts `{{ ntp_daemon }}`, which is `ntpsec` on Debian and `chronyd` on Red Hat unless you set it, and its handler now restarts your `ntp_daemon` when you set one and the family's service when you don't, as ansible-core 2.22.0 does. A family value built with Jinja, or one that comes through an `include_vars` the converter doesn't follow, still leaves its handler for you.

### More modules, one step each

These tasks convert too, each into the step in the second column. Every step's page has a **From Ansible** section that says which options carry over, which defaults differ, and what stays for review.

| Ansible task | Conn3x step |
| --- | --- |
| `ansible.builtin.debconf` | [debconf](/modules/debconf#from-ansible) |
| `ansible.builtin.fetch` | [fetch](/modules/fetch#from-ansible) |
| `ansible.posix.selinux` | [selinux_mode](/modules/selinux_mode#from-ansible) |
| `community.general.alternatives` | [alternatives](/modules/alternatives#from-ansible) |
| `community.general.flatpak` | [flatpak](/modules/flatpak#from-ansible) |
| `community.general.htpasswd` | [htpasswd](/modules/htpasswd#from-ansible) |
| `community.general.modprobe` | [modprobe](/modules/modprobe#from-ansible) |
| `community.general.nmcli` | [nm_connection](/modules/nm_connection#from-ansible) |
| `community.general.npm` | [npm](/modules/npm#from-ansible) |
| `community.general.parted` | [partition](/modules/partition#from-ansible) |
| `community.general.snap` | [snap](/modules/snap#from-ansible) |
| `community.general.sudoers` | [sudoers](/modules/sudoers#from-ansible) |
| `community.crypto.openssh_keypair` | [ssh_keypair](/modules/ssh_keypair#from-ansible) |
| `community.crypto.openssl_csr` | [tls_csr](/modules/tls_csr#from-ansible) |
| `community.crypto.openssl_dhparam` | [tls_dh_params](/modules/tls_dh_params#from-ansible) |
| `community.docker.docker_container`, `containers.podman.podman_container` | [container](/modules/container#from-ansible) |
| `community.postgresql.postgresql_schema` | [postgresql_schema](/modules/postgresql_schema#from-ansible) |
| `community.postgresql.postgresql_ext` | [postgresql_extension](/modules/postgresql_extension#from-ansible) |
| `community.postgresql.postgresql_alter_system`, `postgresql_set` | [postgresql_setting](/modules/postgresql_setting#from-ansible) |
| `community.mysql.mysql_variables` | [mysql_variable](/modules/mysql_variable#from-ansible) |
| `ansible.windows.win_environment` | [windows_environment](/modules/windows_environment#from-ansible) |
| `ansible.windows.win_share` | [windows_share](/modules/windows_share#from-ansible) |
| `ansible.windows.win_certificate_store` | [windows_certificate](/modules/windows_certificate#from-ansible) |
| `win_dns_record` | [windows_dns_record](/modules/windows_dns_record#from-ansible) |

One that doesn't: `community.general.capabilities` stays for review. It adds or takes off one capability and keeps the rest, while a [file_capabilities](/modules/file_capabilities#from-ansible) step owns the file's whole set, so converting it could take away a capability a package gave the file.

## What it leaves for you

How much that is on real roles, measured on fifteen from Ansible Galaxy, is on [How much of a role converts](/guides/ansible-convert-coverage).

Each of these stays as commented YAML under a `# TODO(convert)` line:

- **Anything under `no_log`.** Its values would land in the file, so they're left out of the comment too. That includes a `no_log` set on the block or the play. The exception, since v0.38.0, is a role's task whose every value comes straight from one role default and goes into a write-only argument: `copy`'s `content` becomes `content_wo` and a `template` gets `write_only = true`, and a password goes to `password_wo` on `mysql_user`, `postgresql_role` and `htpasswd`, `password_hash_wo` on `user`, or `value_wo` on a `debconf` password. Those variables become `sensitive`, and `ephemeral` when nothing else reads them. A literal in the role, a Jinja expression, an argument with no write-only form, a loop, or a `when` that reads the secret keeps the task for review.
- **Control flow:** `with_*`, `when`, `register`, `ignore_errors`, an `until` that waits for anything but the task's own success, and similar, and any loop other than over a plain list. A `when` becomes a choice of which hosts the circuit covers, made at plan time, and a loop over a variable or over items with fields becomes a step with [`for_each`](/reference/circuits/steps#for_each) that you write. These need a person.
- **Jinja templates and filters.** Rewrite templates in `templatefile` syntax (`${var}`, `%{ if }`) and use a [template](/modules/template) step.
- **`win_template`.** Rewrite it in `templatefile` syntax for a [windows_file](/modules/windows_file) step, which writes line endings as they are, where `win_template` defaults to CRLF.
- **Commands and reboots that ran on every play.** A Conn3x step runs when something is out of date, so it needs a `creates`, `removes` or `unless` guard, or `triggers`, to know when. That includes every `win_reboot`: a [windows_reboot](/modules/windows_reboot) step reboots once, then again when its `triggers` change, or with `only_if_pending`.
- **`get_url` without a sha256 checksum.** Conn3x only downloads what it can verify.
- **A `file` link that sets `owner`, `group` or `mode`.** A Conn3x [link](/modules/link) step doesn't manage those, so the converter won't quietly drop them.
- **A `command` argument Ansible expands on the host,** one starting with `~` or holding `$NAME`, `${NAME}` or `$1`, in the line or in `argv`. Ansible's `expand_argument_vars` replaces it with the host's value, and a quoted word would give the program the text. Add `expand_argument_vars: false` if you meant the text, and the task converts. Before v0.44.0, any `;`, `|`, `$`, `*` or `>` kept a `command` task here; now the line converts as Ansible splits it.
- **Text that isn't Unicode NFC,** such as an `e` followed by a combining accent (U+0301), in a role default, `content`, `line`, a template or a file under `files/`. OpenTofu composes every string to NFC, so it would reach the host as one `é` (U+00E9), different bytes from the ones Ansible writes. Since v0.44.0 the converter refuses such text and says why. It can't check a value a caller passes, since OpenTofu composes it before the plan sees it, so each converted circuit's README says so. See [file](/modules/file#how-it-works).
- **Anything tagged `never`.** Ansible runs it only when you ask for one of its tags, and a step would run on every apply. That covers a task, a handler, an import, a role call or a whole play.
- **A value encrypted with Ansible Vault.** The converter can't read it and won't write the ciphertext into a circuit, so a task that uses one stays. Since v0.16.0 its TODO says how to move the secret to a [SOPS file](/reference/circuits/secrets#sops-files), which `conn3x_secrets` reads without it ever reaching state. An [ephemeral variable](/reference/circuits/secrets#ephemeral-variables) works too.
- **A `src` outside the playbook's or role's directory,** or one that's a link. The converter reads only the files that came with the playbook.
- **A block that sets `when`, `become` or another keyword,** which would apply to every task inside it, and a block with `rescue` or `always` inside another block's. So does a rescue task that reads `ansible_failed_task` or `ansible_failed_result`, or that notifies a handler.
- **Arguments it doesn't know.** Rather than drop an argument and change behaviour silently, it leaves the whole task.

Since v0.12.0 the converter also tells you what it couldn't carry over from the play itself. Keywords such as `check_mode`, `connection`, `module_defaults`, `run_once` and `vars_prompt` are listed at the top of the circuit. Since v0.51.0, a play's `environment` of plain values isn't one of them: each `command` and `shell` step gets it, merged under the task's own, as Ansible merges them. A task with another module in that play stays for review, since a `package` step, say, has nowhere to pass an `http_proxy` on. `vars_files` converts too: each file that's a plain path beside the playbook is read in order and laid over the play's `vars`, a later file winning, as in Ansible. One named by Jinja, a first-found list, or a file that's missing or encrypted stays listed at the top of the circuit, naming the file. And a `copy` or `template` task without `mode` gets a note, because the step sets `0644` where Ansible left an existing file's mode alone.

The command exits 3 while anything is left, so you can keep running it in CI until the count reaches zero.

Your servers already look the way the playbook left them. To take them over without Conn3x setting everything up again, add `import = true` to the steps: see [Adopt servers you already run](/guides/adopt-servers).

## Where Ansible's options went

Some of what you set on a play, a task or the `ansible-playbook` command line has a Conn3x equivalent. Since v0.15.0:

| Ansible | Conn3x |
| --- | --- |
| `delegate_to: lb` on a task | [`on = "lb"`](/reference/circuits/steps#on) on the step. Each host keeps its own step, and it runs over `lb`'s connection. The converter writes it for you when `delegate_to` names a host. |
| `delegate_to: localhost` on a task | [`on = "controller"`](/reference/circuits/steps#on-the-controller), on a `command` step. It runs on your machine, as you, without sudo. The converter writes it for `command` and `shell` tasks; other modules on the controller stay for review. Templated names stay for review too. |
| `group_vars/` and `host_vars/` | Read with the inventory, by `-i` and by `inventory()`. Since v0.16.0, a `{{ var }}` every host in the play shares becomes its value in the step; one that differs by host stays for review. |
| An inventory file | [`hosts = provider::conn3x::inventory("inventory.ini", "web")`](/reference/circuits/hosts#from-an-ansible-inventory), which reads a group's hosts, ports, users and variables from it. New in v0.16.0. |
| `ansible-playbook --limit 'web*'` | [`conn3x plan -limit='web*'`](/reference/cli/plan#-limit), or the same on `apply` and `refresh`. The pattern syntax is Ansible's, without groups. |
| `serial: 2`, `serial: "20%"` or `serial: [1, 5, "50%"]` on a play | [`batch_size = 2`](/reference/cli/apply#batches), `"20%"` or [`[1, 5, "50%"]`](/reference/cli/apply#batches-that-widen) on a circuit with `strategy = "per_host"`. The converter writes all three. A templated `serial`, or a list with a templated item, goes to review. |
| `max_fail_percentage` | [`max_failures = "20%"`](/reference/cli/apply#when-a-rollout-stops). Both count it against the batch that ran, with the hosts failed before it, and both stop when every host in a batch fails. The converter writes it. |
| `block` with `rescue` and `always` | The block's tasks become steps in its place, the `rescue` tasks become [`rescue`](/reference/circuits/rescues) blocks and the `always` tasks [`always`](/reference/circuits/rescues#always) blocks, each watching the block's steps. A block nested inside another flattens into it. The converter writes these since v0.16.0. |

## Convert a role

Since v0.9.0 there's `-role`. Point it at a role's directory, and `-out` at a new one, and you get a circuit laid out like the ones in [the catalogue](/circuits), ready to call as a module.

Since v0.16.0, `-role` also takes a role straight from Galaxy, so there's no `ansible-galaxy install` first:

```sh
conn3x convert ansible -role geerlingguy.nginx,3.3.1 -out circuit-nginx
```

Leave off the version to get the newest one Galaxy lists. Conn3x downloads the role from GitHub, as `ansible-galaxy` does, converts it from a temporary directory, and adds a "Source" section to the circuit's README naming the role, the version and the repository. A directory with the same name on disk is used instead. Collections aren't downloaded; their roles come with the collection.

```sh
conn3x convert ansible -role roles/app -out circuit-app
```

```text
Converted all 7 tasks.
```

Here's the role going in, and what comes out:

```text
roles/app/                  circuit-app/
  defaults/main.yml           main.circuit.hcl
  vars/main.yml               variables.tf
  tasks/main.yml              outputs.tf
  tasks/install.yml           README.md
  handlers/main.yml           files/app.service
  templates/app.conf.j2       templates/app.conf.tftpl
  files/app.service
  meta/main.yml
```

- `tasks/main.yml` becomes the steps, with any `import_tasks` read in where it sits. `handlers/main.yml` becomes the handlers.
- Each default in `defaults/main.yml` becomes a variable with that default, so you set it where you call the circuit, as a play would.
- A `when` that tests the OS family, turns a true-or-false default on or off (`fail2ban_enabled | bool`, `not repo_add`), or, since v0.20.0, compares a text default to text (`install_method == 'package'`), becomes the step's `when`. Since v0.20.0, a `when` list mixing the two converts too, joined with `&&` as Ansible ANDs a list: `local.os_family[each.key] == "debian" && var.fail2ban_enabled`.
- Since v0.36.0, a `when` that compares the release codename or the service manager, such as `ansible_facts.distribution_release == 'bookworm'` or `ansible_service_mgr == 'systemd'`, converts too. The circuit reads each host's `os_codename` and `service_manager` from `conn3x_host` at plan. Only `==` and `!=` convert. A fact inside an argument, such as `suites: "{{ ansible_facts.distribution_release }}"`, becomes the same per-host lookup. A codename converts there only on a task limited to Debian-family hosts, since Rocky Linux and Fedora have none, and `distribution` and `distribution_version`, whose values differ between Ansible and Conn3x, stay for review.
- Since v0.36.0, a `when` that tests the Ansible version, such as `ansible_version.full is version('2.12', '>=')`, is read as ansible-core 2.16 or later, the oldest release you could still be running a supported role on. A test that gives the same answer for every release from 2.16 on drops out: a true one leaves the task's other conditions, a false one means the task never runs. A test whose answer depends on which release runs it stays for review, and the converted README says which version the `when`s were read as.
- Since v0.36.0, a role default built from other defaults with `{{ name }}`, such as `docker_packages: ["docker-{{ docker_edition }}"]`, becomes a variable too. Left unset, it's null, and a local in `variables.tf` builds the value the way the role does, so `-var docker_edition=ee` changes the package names. A default that uses a filter, a lookup, a fact or a condition still stays as it is.
- `vars/main.yml` is filled in where it's used. In Ansible a role's vars beat anything the play sets, so the circuit doesn't let a caller change them either.
- Per-OS values in `vars/`, loaded with `include_vars: "{{ ansible_os_family }}.yml"` or a `with_first_found` list, are looked up for each host. Usually that's by the host's family. Since v0.22.0, a role with files per release, such as `Ubuntu-24.04.yml` beside `Debian.yml`, converts too: the circuit reads each host's distribution and version at plan and picks the file Ansible would load. Several includes work together too: a later file's values win, as in Ansible, and an include whose `when` only tests the family or distribution loads only on those hosts. A file per minor release, such as `Rocky-9.4.yml`, still stays for review. The `set_fact` geerlingguy's roles use to default a setting to its family value, `x: "{{ __x }}"` under `when: x is not defined`, keeps Ansible's order: your `x` first, then the family value. Since v0.45.0 that covers a task file included under its own `when` and text such as `20-apcu.ini`. A family value that's Jinja, as jenkins's repo URLs are, still stays for review, and says so. Where a family's file sets a value the converter can't carry over, the plan stops unless you set `x`, and the message says that's why.
- A template becomes a `.tftpl` file and a [template](/modules/template) step when it prints variables with `{{ name }}` and, since v0.41.0, when it uses `if`, `elif`, `else`, `for` over a list default, `{# comments #}` and `-` whitespace control. Since v0.42.0, item fields, nested loops, `{% block %}`, printed bools, `lower`, `hash('sha1')`, `indent`, values from `vars/<family>.yml` and `processor_vcpus` convert too, and a `src` from a role default renders the role's own template while keeping the variable. Line breaks follow Ansible's Jinja settings, `trim_blocks` on, down to the last one in the file, and a condition reads as a task's `when` would. The converted files match what ansible-core 2.22.0 writes, byte for byte. The files your tasks copy come along into `files/`.
- `variables.tf` starts with the `hosts` and `ssh_` variables every circuit in the catalogue takes, so you call this one the same way.

This default and task:

```yaml
# defaults/main.yml
app_user: app

# tasks/main.yml
- name: App config
  ansible.builtin.template:
    src: app.conf.j2
    dest: "{{ app_dir }}/app.conf"
    owner: "{{ app_user }}"
    mode: "0640"
  notify: Restart app
```

come out as:

```hcl
variable "app_user" {
  type        = string
  default     = "app"
  description = "From the role's defaults/main.yml."
}

step "app_config" {
  template {
    source      = "${path.module}/templates/app.conf.tftpl"
    destination = "/opt/app/app.conf"
    vars = {
      app_dir      = "/opt/app"
      app_greeting = var.app_greeting
      app_port     = var.app_port
      app_user     = var.app_user
    }
    mode  = "0640"
    owner = var.app_user
  }
  notify = [handler.restart_app]
}
```

`app_dir` came from `vars/main.yml`, so it's written in. The template's `{{ app_port }}` is now `${app_port}`, and a `${` that was already in it is escaped, so it still prints as written.

Then call it like any other circuit:

```hcl
module "app" {
  source = "./circuit-app"

  hosts = {
    web1 = "203.0.113.10"
  }

  ssh_private_key_file = "~/.ssh/id_ed25519"
  app_greeting         = "Hello from Conn3x"
}
```

### Roles a play runs

Since v0.51.0, a `site.yml` that pulls in one playbook per tier with `import_playbook` converts too. Each import is replaced by the plays of the file it names, nested imports included, with that file's paths read from its own directory, as Ansible reads them. An import with `when`, `vars` or `tags`, one named by Jinja, or one outside the playbook's directory stays for review.

Since v0.51.0, `conn3x convert ansible -host-modules -out DIR` can carry over a task whose module has no Conn3x step yet, such as a module from a collection, instead of leaving it for review. It becomes a [`script` step](/modules/script) that runs that module on the host, through a small program Conn3x writes beside the circuit, `conn3x_ansible_module.py`. So the host needs ansible-core and the collection installed, and the program finds the module there as Ansible does, short names included. A plan runs the module in check mode, so drift is whatever its check mode can see, and a module without check mode is refused. Loops, values the converter can't write out, secrets and `become_user` still stay for review. It's off by default, since every other step runs with nothing installed on the host.

Most playbooks are a list of roles. Since v0.11.0, converting one with `-out` converts the roles too. Each role the play runs, from its `roles:` list or from an `include_role` or `import_role` in its tasks (since v0.13.0, also one in a file the play pulls in with `import_tasks`), is read from `roles/` beside the playbook and written to a circuit directory beside the output file. The output calls each one as a `module`, in the order Ansible runs it:

```sh
conn3x convert ansible -i inventory.ini -out site.tf site.yml
```

```hcl
circuit "web" {            # pre_tasks
  ...
}

module "web" {
  source = "./circuit-web"

  hosts                = var.web_hosts
  ssh_user             = var.ssh_user
  ssh_private_key_file = var.ssh_private_key_file
  ssh_become           = true

  web_port = 8080          # the play's vars beat the role's defaults

  depends_on = [conn3x_package.web__install_curl]
}

circuit "web_2" {          # tasks, after the role
  ...
}
```

- **Order.** Ansible runs `pre_tasks`, then `roles`, then `tasks`, then `post_tasks`. The play splits around each role call, and each part waits for the one before it with `depends_on`.
- **Handlers across a role call.** Since v0.48.0, a role call stays for review where the circuits would run a handler at a different moment from Ansible: a role whose circuit runs its handlers at its end, with a step after it in the same section and no flush between. Add `meta: flush_handlers` after the role and it converts exactly. A call also stays where one side notifies a handler the other side defines too, or listens for, since Ansible runs the one loaded last, and its listeners, while a circuit can't notify across circuits yet. The reason names the handler Ansible would run.
- **Vars.** The play's `vars` and the call's own `vars` become module inputs wherever the role's circuit has a variable for them, and the call's value wins, as in Ansible. A var with nowhere to go gets a `TODO(convert)`.
- **`become`** on the call sets `ssh_become`.
- **`apply` and `public`.** Since v0.52.0, `include_role` with `apply: {become: true}` converts like `become` on the call: Ansible wraps the role's tasks in a block with that `become`, which is what `ssh_become` does. If the call sets `become` too, the two have to agree, or it stays for review. Any other `apply` key, such as `tags` or `environment`, still stays for review and the reason names it. `import_role` with `public: true` converts as if it weren't there, since an imported role's vars are already public in Ansible by default. `public: false`, and `public` on `include_role`, still stay for review.
- **Dependencies.** A role's `meta/main.yml` dependencies convert the same way and run before it, with the vars `meta/` gives them. As in Ansible, a role that already ran with the same vars doesn't run again, while `include_role` always runs. A dependency that can't convert, or a cycle, stays for review.
- **`when` on the OS family,** such as `when: ansible_os_family == 'Debian'`, filters the hosts the module gets, using `os_family` from a `conn3x_host` data source.
- **Part of a role.** Since v0.12.0, `include_role` and `import_role` take `tasks_from`, `vars_from`, `defaults_from` and `handlers_from`. The role converts again from those files into its own circuit directory, such as `circuit-web-install` for `tasks_from: install`.
- **A role in a loop.** Also since v0.12.0, `include_role` with `loop` over a plain list becomes one module per item, each waiting for the one before, as Ansible runs them in order. The role converts into `circuit-<role>-each`, where the loop variable is a required input.
- **Reuse and re-runs.** A role called twice converts once and gets two module blocks. A `circuit-<role>/` directory that already has files is kept as it is, and the summary says so, so converting again never writes over your edits.

### Roles from Ansible Galaxy

The converter never downloads anything. Install the role with `ansible-galaxy`, which already handles versions, private servers and collection signatures, then convert the copy on your disk:

```sh
ansible-galaxy role install <namespace>.<role> -p roles
conn3x convert ansible -role roles/<namespace>.<role> -out circuit-<role>
```

The circuit takes the name after the dot. For a role inside a collection, point `-role` at `ansible_collections/<namespace>/<collection>/roles/<role>` wherever `ansible-galaxy collection install` put it.

`-out` has to be a new or empty directory, so converting again never writes over a circuit you've started editing.

### What a role leaves for you

Everything a playbook leaves, plus:

- **A default where its value needs checking first,** such as a path or a mode. In a playbook the converter can check the value it sees; in a role, whoever calls the circuit can set anything. So a default stays a variable only where Conn3x uses it exactly as Ansible does: content, a `line` or `block`, a package, service, user or group name, an `owner` or `group`. Since v0.36.0 that includes a service's `state` or `enabled`, a package's `state` and a package task's `enablerepo`, with a validation on the values the step takes.
- **Defaults that are maps or Jinja, and most lists.** These stay out of `variables.tf`, with a comment saying why. A true-or-false default becomes a `bool` variable, and a list of plain values a `list(string)` one where a loop runs over it. A task that prints either into text still stays for review: Jinja prints `true` as `True` and a list in Python's own syntax, and HCL would print them differently. Since v0.42.0, a template that prints a bool is the exception: it writes `True` or `False`, as Ansible does. Since v0.36.0, a default built from other defaults with plain `{{ name }}` converts, as described above. Since v0.47.0, a map of plain values becomes an `object({...})` variable once a `when` reads it as `x.key == 'text'` or `!= 'text'`. The keys a `when` reads are required, because your map replaces the default whole, as in Ansible, and Ansible stops on a missing key. `x.keys() | length` on an empty map default converts too, as `length(keys(var.x))` over a `map(string)`. Every other read of the map stays for review and names itself, `to_nice_json` among them.
- **`include_tasks` with a `loop`, a `when` or a file named by Jinja,** which Ansible works out only when the play gets there. One that names a fixed file and sets nothing else is read like `import_tasks` since v0.20.0, and so is one whose `when` only tests the OS family or turns on a role's true-or-false default, as `fail2ban_enabled | bool` does. An `import_tasks` with `vars` stays too. One with a `when` is read in, since v0.20.0, and Ansible's way of giving that `when` to every task it brings in is followed, so each task converts or stays on its own. Since v0.36.0, an `include_tasks` behind any `when` the converter reads, the codename, service manager or a text default among them, or behind a read-only probe registered before it, is followed the same way. One whose tasks `register` or `set_fact` a name its `when` reads still stays: Ansible tests an include's `when` once, before those tasks run.
- **`include_role`, `import_role` and dependencies in `meta/main.yml`.** `-role` writes one directory, so they have nowhere to go. Convert a playbook that runs the role with `-out` instead, such as `- hosts: all` with `roles: [app]`, and they come along, as [Roles a play runs](#roles-a-play-runs) describes.
- **`become` on a task.** In a circuit the `ssh` block decides that for every step: log in as root, or set `ssh_become`. Since v0.40.0, a task's `become_user` on a `command` or `shell` task becomes the step's `user`, with a note that switching needs `ssh_become`.
- **Templates with `{% set %}`, a filter other than `default`, `lower`, `hash('sha1')` or `indent` in `{{ }}`, a `version` test Conn3x can't match exactly, such as `strict` or `semver`, or another construct the converter can't translate.** The reason names the construct with its file and line. Rewrite that part in `templatefile` syntax.
- **`argument_specs`.** Its checks don't carry over to variable types yet.

The exit codes are the same: 3 while anything is left.

Still deciding? [Conn3x vs Ansible](/compare/ansible) runs the same playbook both ways, and says where Ansible is the better choice.
