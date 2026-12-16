---
title: conn3x convert ansible
description: Convert an Ansible playbook into circuits, or a role into a circuit directory.
---

`conn3x convert ansible` reads an Ansible playbook and writes the equivalent circuits. Tasks it can show mean the same thing become steps. Every other task stays in the output as commented-out YAML under a `TODO(convert)` line that says why, for you to finish by hand.

This command is Conn3x only. For what it converts and how to finish the rest, see [Migrate from Ansible](/guides/migrate-from-ansible).

## Usage

```sh
conn3x convert ansible [options] PLAYBOOK
conn3x convert ansible -role ROLE -out DIR
```

`PLAYBOOK` is required, unless you give `-role`. Options can come before or after it.

With `-role`, it converts one role's directory into a new circuit directory, which `-out` names. Nothing is downloaded: a role from Ansible Galaxy works once you've installed it with `ansible-galaxy`. `-role` is in Conn3x since v0.9.0. [Convert a role](/guides/migrate-from-ansible#convert-a-role) shows what goes in and what comes out.

The circuits go to standard output, or to the file you name with `-out`. A summary goes to standard error, so redirecting standard output captures only the circuits. Since v0.11.0 the summary lists notes on converted steps, such as a crontab line to delete once, under a heading of their own. They don't change the exit code.

With `-out`, each role a play runs, from its `roles:` list or an `include_role` or `import_role` in its tasks, converts from `roles/` beside the playbook into a circuit directory beside the output file, along with the dependencies in its `meta/main.yml`. The output calls each as a `module`, in the order Ansible runs them. This is new in v0.11.0. [Roles a play runs](/guides/migrate-from-ansible#roles-a-play-runs) shows the output.

Since v0.40.0, a `set_fact` with plain values or role defaults becomes a `local`, `changed_when` is dropped with a note where nothing reads what Ansible reports, and a `command` or `shell` task's `become_user` becomes the step's `user`. A task that still stops names what's in the way. [Migrate from Ansible](/guides/migrate-from-ansible#modules-it-converts) has the detail.

Since v0.41.0, a role template with Jinja `if`, `for`, comments or `-` whitespace control becomes a `.tftpl` file, with Ansible's line breaks. `x is defined` reads as it does inside a role, where a role default is always defined. A `stat` on a path from a role default converts, quoted for the shell at plan. A `service` handler with `sleep` converts, and a `systemd` handler with `daemon-reload=true` gets the daemon-reload note, since Conn3x reloads systemd itself. A `$` in a `file`, `copy`, `template`, `lineinfile` or `blockinfile` path stays for review, since Ansible expands it on the host. A template that still stops names the construct, its file and its line. [Migrate from Ansible](/guides/migrate-from-ansible#convert-a-role) has the detail.

Since v0.42.0, a role template converts further: item fields and nested loops in a `for`, `{% block %}`, printed bools, `lower`, `hash('sha1')`, `indent`, values from `vars/<family>.yml`, and `processor_vcpus`, counted on each host at plan as Ansible counts it. A template whose `src` is a role default renders the role's own template and keeps the variable, which takes the path of your own `.tftpl`. A `register` that stops a task names who reads it and why that can't carry over. [Migrate from Ansible](/guides/migrate-from-ansible#convert-a-role) has the detail.

Since v0.43.0, Ansible's `version` test and `version_compare` convert in role templates and `when`s, compared loosely as Ansible does, with the variable held to numbers and dots. `ansible_facts.system`, a role default in a probe's output and `length | bool` convert in a `when`, and `default([])` over a list default and `include_vars` with `with_fileglob` in a loop. Every `when`, `with_*` loop and `is changed` left for review names what's in the way. [Migrate from Ansible](/guides/migrate-from-ansible#convert-a-role) has the detail.

Since v0.44.0, a `command` task's line is split as Ansible's command module splits it, with `shlex.split`, quoted for `/bin/sh` and run with `exec`, so the program gets the same arguments and isn't a shell builtin. An argument Ansible's `expand_argument_vars` would change, such as `$1` or a leading `~`, stays for review, in `argv` too. `dirname`, `basename` and `lower` translate in a task's arguments, as Python gives them. Text that isn't Unicode NFC stays for review, since OpenTofu would compose it and write different bytes. [Migrate from Ansible](/guides/migrate-from-ansible#what-it-leaves-for-you) has the detail.

Since v0.45.0, a late `command` probe that Ansible would stop the play on, one without `failed_when: false` or `ignore_errors: true`, becomes a circuit `probe` with a [postcondition](/reference/circuits/steps#stop-the-run-on-a-probe) on its exit code, and the steps after it wait for it. More of geerlingguy's `x: "{{ __x }}"` per-family defaults convert, with your `x` winning on every family.

Since v0.46.0, a task that registers `R` and retries `until: R is succeeded`, or sets `retries` without `until`, becomes a step with a [`retry`](/reference/circuits/steps#retry) block, its tries counted as ansible-core 2.22 counts them: `retries: 5` is `attempts = 6`. Any other `until` stays for review and names the condition. [Migrate from Ansible](/guides/migrate-from-ansible#modules-it-converts) has the detail.

Since v0.47.0, an `until` written as a list converts when every item is the task's own success test, and `until: []` is one try, as in Ansible. A role's map default of plain values becomes an `object({...})` variable when a `when` reads it as `x.key == 'text'` or `!= 'text'`. Spacing inside a quoted text in a `when`, a probe comparison or a template `if` is kept byte for byte, so `mode == 'a  b'` no longer becomes `"a b"`. [Migrate from Ansible](/guides/migrate-from-ansible#what-a-role-leaves-for-you) has the detail.

Since v0.48.0, a `command` or `shell` handler becomes a handler with a `command` block, and `meta: flush_handlers` becomes a `flush`, as does the end of `pre_tasks` or of the roles and tasks. With `-out`, a role call stays for review where Conn3x would run a handler at a different moment from Ansible, or run a different handler: the reason names the handler and says to add `meta: flush_handlers` after the role where that keeps the order. A template picked by OS family, `{{ ansible_managed | comment }}`, a loop over templated items the converter can prove distinct, and a one-line `apt` with a list from `vars/` convert too. [Migrate from Ansible](/guides/migrate-from-ansible#modules-it-converts) has the detail.

Since v0.49.0, `is sameas true` and `is string` convert, read from the variable's type, and a task argument reading a name that an `include_vars` the converter can't follow could also set stays for review, naming the variable. [Migrate from Ansible](/guides/migrate-from-ansible#modules-it-converts) has the detail.

Since v0.50.0, a block's `when` goes onto each task inside it, ahead of the task's own, and an imported file's tasks test the import's `when` first, as Ansible does. `join` on a list default, `regex_replace` with a plain-text pattern, an inline `x if y else z` on a text default, a probe reading `vars/<family>.yml`, and a `set_fact` of `x | default(list)` convert too. JSON inventories work with `-i`. [Migrate from Ansible](/guides/migrate-from-ansible#modules-it-converts) has the detail.

Since v0.50.1, a handler that restarts a service a `set_fact` picks per family converts, as geerlingguy.ntp's restart ntp does. An INI inventory given to `-i` ends a host line at a `#` comment and reads `host:port`, as Ansible does.

## Options

| Option | Description |
| --- | --- |
| `-i=FILE` | An INI, YAML or JSON inventory, or since v0.51.0 a directory of them, read as `ansible -i` reads one. Since v0.56.0, an executable inventory script too, run as [`conn3x run -i`](/reference/cli/run#from-an-inventory-script) runs one. Each circuit's `hosts`, and the `ssh` block's `user` and `port`, come from it. |
| `-inventory=FILE` | The same as `-i`. |
| `-out=FILE` | Write the circuits to `FILE` instead of standard output. An existing file is overwritten, and since v0.12.0 a link at that path is replaced, not written through. Since v0.11.0, the roles the playbook runs are written beside it, each as a circuit directory, and a directory that already has files is kept as it is. With `-role`, the new directory to write the circuit to. |
| `-role=DIR` | Convert the Ansible role in `DIR` into a circuit directory. Needs `-out`. |

Without `-i`, the output declares variables for you to set instead: a `<group>_hosts` map for each group, and `ssh_user`. It always declares `ssh_private_key_file`.

Since v0.12.0 the converter refuses a file with a NUL byte, whether it's a playbook, a role file or an inventory. It also stops with an error, instead of hanging, on imports that multiply without end and on an inventory group that contains itself.

The summary shows control characters in playbook text as escapes, and the tasks it echoes leave out arguments named like secrets, such as `password`, `token`, `passphrase`, `api_key` and `private_key`.

Write the output next to the playbook. A converted `copy` task reads its source from the same relative path the playbook used.

## Example

`site.yml`:

```yaml
- hosts: web
  become: true
  tasks:
    - name: Install nginx
      ansible.builtin.package:
        name: nginx
        state: present
    - name: Start nginx
      ansible.builtin.service:
        name: nginx
        state: started
        enabled: true
    - name: Do something odd
      ansible.builtin.shell: echo hi | tee /tmp/x
      register: out
```

`hosts.ini`:

```ini
[web]
web1 ansible_host=203.0.113.10 ansible_user=deploy
```

```sh
conn3x convert ansible -i hosts.ini -out web.circuit.hcl site.yml
```

Standard error:

```text
Converted 2 tasks. 1 thing needs you; each is marked TODO(convert):
  line 13, Do something odd: uses register, which the converter can't translate yet
```

`web.circuit.hcl`:

```hcl
# Converted from site.yml by conn3x convert ansible.
# Search for TODO(convert) to find what still needs a person.

variable "ssh_private_key_file" {
  type        = string
  description = "Private key Conn3x logs in with."
}

circuit "web" {
  hosts = {
    web1 = "203.0.113.10"
  }

  ssh {
    user             = "deploy"
    private_key_file = var.ssh_private_key_file
    become           = true
  }

  step "install_nginx" {
    package {
      name = "nginx"
    }
  }

  step "start_nginx" {
    service {
      name    = "nginx"
      state   = "started"
      enabled = true
    }
  }

  # TODO(convert): Task "Do something odd" (site.yml line 13) uses register, which the converter can't translate yet.
  #   - name: Do something odd
  #     ansible.builtin.shell: echo hi | tee /tmp/x
  #     register: out
}
```

When every task converts, the summary is one line:

```text
Converted all 9 tasks.
```

## Roles you didn't write

A converted circuit runs on the machine you apply it from, where your keys and files are. So a role from Ansible Galaxy, or from another team, deserves the review you'd give their code before you apply what the converter wrote.

Start with `templates/`. `templatefile` renders each `.tftpl` on your machine, and it runs any `${...}` or `%{...}` in it as code, `file()` included. The converter writes the role's own text with those escaped, as `$${` and `%%{`. So a live directive in a converted template should come from a `{{ }}` or `{% %}` in the role's template, and nowhere else.

Before v0.58.0 that didn't always hold. A `$` or `%` split from its `{` by a Jinja comment or tag came out as a live directive, and a role written to do it could read a file on your machine and write it to your hosts ([GHSA-474c-cggq-928f](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-474c-cggq-928f)). If you converted a role you didn't write with v0.41.0 to v0.57.1, convert it again with v0.58.0 or later and diff the new `templates/` against the old. A template that changed held a directive.

Then look at links. Until v0.59.0 some reads followed a link wherever it led. A `group_vars/all.yml` beside the inventory that links to a credentials file in your home directory put that file's values into the circuit, and a role's `vars`, `tasks` or `import_tasks` file could do the same ([GHSA-49x9-pjp3-38rh](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-49x9-pjp3-38rh)). Since v0.59.0 every read stays inside the playbook's directory, or the role's, and `group_vars` and `host_vars` stay inside the inventory's directory. A relative link that stays inside still works. An absolute link isn't followed, even to a file inside. A role or an `import_tasks` file named with `../` or an absolute path, or reached through a link out, goes to review. If you converted a playbook you didn't write with v0.9.0 to v0.58.0, convert it again with v0.59.0 or later and diff the output against the old.

## Limits

Since v0.60.0, a playbook can't make the converter read a big file or value thousands of times over. A template, copy `src`, script or signing key larger than 10 MiB isn't read, and its task is left for review. Each of those files is read once, however many tasks use it.

The tasks of a run, with the roles it runs, may number at most 250,000 with their loop items, or hold 64 MiB once their variables are filled in. That counts each variable's value filled into a task or template, each file read, and a template's text again for each task that renders it. Past either, no task of the run converts, and the summary says so.

Each of a loop's items is checked on a copy of its task that isn't kept. Those copies may fill in at most 1 GiB of variables for one task, past which that task is left for review, and 8 GiB across the run, past which no task of the run converts.

A role with a file over 10 MiB in `tasks/`, `handlers/`, `templates/`, `defaults/` or `vars/` can't be searched for who reads a `set_fact`, so each `set_fact` in it stays for review, with a reason that names the file.

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Every task converted. |
| 1 | An error, such as a missing playbook, YAML that isn't valid, or an inventory that can't be read. |
| 3 | The output was written, and some tasks are marked `TODO(convert)`. |

Exit code 3 lets a CI job fail until nothing is left to finish.
