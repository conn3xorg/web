---
title: How much of a role converts
description: "What conn3x convert ansible turns into steps today, measured on fifteen popular Galaxy roles, what it leaves for you and why, and which gaps are being closed."
---

`conn3x convert ansible` converts a task only when it can show the step does what Ansible does. Everything else stays in the output, commented out, with the reason. This page says how much that is on real roles, so you can decide whether converting saves you time before you try it.

The numbers are for Conn3x v0.50.0, measured on 3 December 2026. Across the fifteen roles below it converts 144 tasks and leaves 194 for you. On the same role releases v0.49.0 converted 136 and left 200, v0.48.0 converted the same 136 and left 200, v0.47.0 converted 135 and left 202, v0.46.0 converted 134 and left 203, v0.45.0 converted the same 134 and left 203, v0.44.0 converted 131 and left 206, v0.43.0 converted 129 and left 208, v0.42.0 converted 128 and left 209, v0.41.0 converted 126 and left 211, v0.40.0 converted 125 and left 212, v0.39.0 converted 120 and left 217, v0.36.0 converted 106 and left 231, and v0.25.0 converted 89 and left 247; v0.24.0 converted 86, v0.23.0 61, v0.22.0 57, and v0.21.0 38.

## Fifteen Galaxy roles

We run the converter on fifteen popular roles from Ansible Galaxy, all by geerlingguy, with `conn3x convert ansible -role geerlingguy.<name>`. That downloads each role's latest release, the version in the table. Every circuit it writes passes `conn3x init -backend=false` and `conn3x validate`.

| Role | Version | Converted | Left for you |
| --- | --- | --- | --- |
| apache | 4.2.1 | 13 | 14 |
| certbot | 5.5.0 | 8 | 10 |
| docker | 8.0.1 | 12 | 22 |
| firewall | 2.7.0 | 10 | 2 |
| git | 3.0.1 | 4 | 9 |
| java | 2.6.1 | 4 | 8 |
| mysql | 6.5.0 | 13 | 37 |
| nginx | 3.3.1 | 9 | 10 |
| nodejs | 7.1.0 | 6 | 9 |
| ntp | 4.0.1 | 10 | 4 |
| php | 6.2.1 | 20 | 35 |
| pip | 3.1.2 | 1 | 2 |
| postgresql | 4.3.0 | 14 | 22 |
| redis | 2.0.0 | 5 | 5 |
| security | 3.1.0 | 15 | 5 |
| **Total** | | **144** | **194** |

"Left for you" counts every task and handler that stayed for review, plus role-level items such as `meta/main.yml` dependencies. So on roles this size, expect the converter to write about one task in three and to explain the rest. The explanation is the useful part: each `TODO(convert)` says what stopped it, which is usually the thing you'd have to think about anyway.

In v0.50.0, eight tasks moved on these fifteen. docker's RHEL 8 containerd block converts task by task, three tasks, now that a block's `when` goes onto each task inside it. security's `AllowUsers` and `AllowGroups` lines convert, now that `join` on a list default becomes HCL's `join`, and nodejs's two installs convert, now that `regex_replace('x', '')` with a plain-text pattern becomes `replace`. apache's version check converts to a probe that runs `apache2 -v` on Debian and `httpd -v` on Red Hat, read from `vars/<family>.yml`. ntp's server list, `"0{{ '.' + ntp_area if ntp_area else '' }}.pool.ntp.org iburst"`, now converts as a default, but its template still waits on its per-family choice, so ntp's count stays.

v0.49.0 changed nothing on these fifteen. ntp's template gets past `is sameas true` and stops on the next thing, a loop over `ntp_servers`, which isn't a list default of plain values. apache's two vhosts templates still stay, because an `include_vars` the converter doesn't follow can also set `apache_vhosts_version`. Their reason used to say the value wasn't known on Debian, or on Red Hat, hosts; now it says it isn't known until the play runs, since that include can change it on any host.

In v0.48.0, apache's `Ensure Apache is installed on Debian.` converts: the task is written on one line, `apt: "name={{ apache_packages }} ..."`, and the converter now reads the list from `vars/` there just as it does in the mapping form. nginx's `validate nginx configuration` handler, which runs `nginx -t`, becomes a command handler, so nginx leaves one thing fewer. docker's two `meta: flush_handlers` tasks still stay, now because a task above each one notifies a handler and stays for review. mysql's `Disallow root login remotely` gets past its loop and stops on the next thing, a command with no guard. Its `my.cnf` template and ntp's get past `{{ ansible_managed | comment }}`, then stop on `mysql_datadir` and on `is sameas true`.

In v0.47.0, docker's `Ensure /etc/docker/ directory exists.` converts, now that a `when` can read its map default as `docker_daemon_options.keys() | length > 0`. `Configure Docker daemon options.` gets past the same `when` and stops on `to_nice_json`: Ansible writes that JSON over several lines, indented, with keys sorted and non-ASCII escaped, and HCL's `jsonencode` writes it on one line. postgresql's host-based authentication task still stays, and now says why: its `postgresql_hba_entries` default is a list of maps whose values use Jinja.

v0.46.0 changed nothing on these fifteen: none of them retries a task with `until`, `retries` or `delay`. In v0.45.0, three tasks moved, all geerlingguy's `x: "{{ __x }}"` defaults. mysql's `Define mysql_log_error.` converts, now that the converter sees no include could load the `vars/Ubuntu.yml` that sets it differently. php's `Define php_apc_conf_filename.` converts, its `20-apcu.ini` read as text, as YAML and Python read it, and so does `Define php_opcache_conf_filename.`. php's two APCu config tasks get past the `set_fact` now, and stop on something else: they'd be different steps on Debian and Red Hat hosts. apache's and mysql's version probes, once held back because Ansible stops the play when they fail, now have a postcondition to do that with, and stop on the next thing: their command reads a value from `vars/<family>.yml`, which a probe can't take yet. nodejs's Red Hat task that installs the NodeSource release package straight from a URL still stays for review, because there's nothing to check the file against. Download it with a `download` step and a `sha256`, then install it with a `package` step's `source`.

### Twenty-one more

v0.36.0's work came from converting 36 of geerlingguy's roles, so here are the other twenty-one, measured the same way. In v0.50.0, six tasks moved. munin's install converts, now that `munin_packages | default(munin_default_packages)` in a `set_fact` becomes a variable you can set, with the family's list when you leave it null, and so does its dnf-plugins install, from a block with a `when`; php-versions' dnf-plugins install and varnish's apt dependencies convert from their blocks too. kubernetes' kubelet file check converts to a probe that picks `/etc/default` or `/etc/sysconfig` by family. ruby and varnish leave more for you than before, three and one, but nothing converts less: a block that stays used to count once, and now each task inside it shows its own reason, such as ruby's source download with no checksum. In v0.49.0, two tasks moved. memcached's `Copy Memcached configuration.` converts, now that `memcached_listen_ip is string` is answered by the variable's type, so all six of memcached's tasks convert. ruby's `Check if ruby is up-to-date` converts to a probe, now that its `ruby_version` default, `3.4.7`, reads as text, which is how Ansible's YAML reads two dots. In v0.48.0, nfs's `reload nfs` handler converts to a command handler that runs `exportfs -ra`, and so does `Copy exports file.`, which notifies it. supervisor's `Ensure Supervisor config paths are present.` converts, its two templated paths proven different, and so does its init script for non-systemd hosts, picked by OS family. memcached's config gets past its family-named template and stops on `is string` inside it. elasticsearch's and jenkins' flushes still stay, each below a notifier that stays, and solr's and kubernetes' loops move on to their next reason. In v0.47.0, kubernetes' Flannel and Calico tasks get past their `when` on the `kubernetes_pod_network` map default and stop on the next thing: they run on every play, with no guard to say when they're done. So the counts don't change. In v0.46.0, the seven tasks here that retry, in jenkins, kubernetes and repo-epel, get past "uses delay" and stop on another reason further on, such as a download with no checksum or a role default that's a list. So the counts don't change. In v0.45.0, four tasks in them moved. haproxy's `Get HAProxy version.` converts to a probe that stops the run if `haproxy -v` fails, as the play would. ruby's `Define ruby_build_packages`, in a file included under `when: ruby_install_from_source`, converts, and so do the two package installs that read it. kubernetes' join-command probe still stays, now because it has a `when` of its own, and a probe reads, and would stop, every host. All 21 circuits pass `conn3x validate`.

| Role | Version | Converted | Left for you |
| --- | --- | --- | --- |
| composer | 1.9.2 | 3 | 10 |
| elasticsearch | 5.2.0 | 4 | 7 |
| gitlab | 3.2.0 | 6 | 8 |
| go | 1.1.0 | 3 | 2 |
| haproxy | 1.3.2 | 4 | 2 |
| jenkins | 5.3.1 | 9 | 33 |
| kubernetes | 8.3.0 | 11 | 23 |
| memcached | 2.2.0 | 6 | 0 |
| munin | 2.2.1 | 5 | 4 |
| nfs | 2.1.1 | 7 | 1 |
| php-versions | 7.2.0 | 5 | 13 |
| postfix | 2.1.0 | 2 | 1 |
| rabbitmq | 3.0.0 | 7 | 5 |
| repo-epel | 3.1.1 | 1 | 3 |
| repo-remi | 2.1.0 | 0 | 2 |
| ruby | 3.2.1 | 14 | 7 |
| samba | 1.3.0 | 4 | 1 |
| solr | 7.0.0 | 3 | 12 |
| supervisor | 3.3.0 | 7 | 4 |
| swap | 2.2.0 | 2 | 9 |
| varnish | 3.3.2 | 10 | 12 |
| **Total** | | **113** | **159** |

All 36 together: 257 converted, 353 left for you, against 243 and 358 at v0.49.0, 241 and 360 at v0.48.0, 237 and 366 at v0.47.0, 236 and 367 at v0.46.0 and v0.45.0, 229 and 374 at v0.44.0, 225 and 378 at v0.43.0, 220 and 383 at v0.42.0, 217 and 386 at v0.41.0, 209 and 396 at v0.40.0, 202 and 403 at v0.39.0, and 185 and 420 at v0.36.0.

## What stops a task

These are the reasons the fifteen roles hit most, in order:

| Reason | Tasks |
| --- | --- |
| A `set_fact` the plan can't work out: under a `when` it can't read, or built from a registered result, a filter, a lookup or a per-OS value | 18 |
| `no_log` | 16 |
| A role default whose value Conn3x would use differently from Ansible for some settings | 13 |
| A step that reads a name after a `set_fact` that stays for review | 12 |
| A task or include only for OS families the converter doesn't write steps for, such as Arch Linux, SUSE or FreeBSD | 11 |
| A Jinja expression the converter can't translate, in the task or in the role default it reads | 10 |
| A per-OS value that isn't plain text, such as a list, or text YAML could read as a number | 7 |
| `include_vars` the converter can't read | 6 |
| A `when` on a host fact with no exact match in `conn3x_host`, such as `pkg_mgr` or `services` | 6 |
| A `with_*` loop over a register, a list from `vars/`, or items with Jinja in them | 5 |
| A `when` on a role default the circuit doesn't keep: a map, a list or Jinja | 5 |
| A `when` on whether a task changed, where the task that registers it stays for review | 4 |
| A `register` read where its result can't carry over, such as inside a `set_fact` or as a loop's `.results` | 4 |
| A `when` that asks whether a name is defined, or reads it through `default`, where the role sets it as it runs | 4 |
| A `when` on a probe's result, where the probe itself stays for review | 4 |
| A probe reading a `vars/<family>.yml` value that a `set_fact` hands over to the caller, so you could set it | 4 |

A `when` on the host's OS family, distribution, major version, release codename or service manager converts, as does one on a true-or-false role default, a role default compared to text, a list's length, whether a package is installed, `ansible_version`, or a read-only probe's result, and any of those combined with `and`, `or` and `not`. Since v0.39.0, so does one on a probe that reads after tasks that change the host, as `only_if`. Since v0.41.0, so do `is defined` and `is not defined`, `default` on a role default, and `bool` on a text or number default. Since v0.43.0, so do `is version()`, `ansible_facts.system`, a role default looked for in a probe's output, and `list | length | bool`. Since v0.47.0, so do a key of a map default compared to text, such as `x.key == 'text'`, and `x.keys() | length` on an empty map default. No `when` left in these roles says only "uses when" any more: each names the probe, default, fact or register it reads.

The OS-family row is mostly roles' setup files for Arch Linux, SUSE, FreeBSD and OpenBSD. The converter writes steps for Debian and Red Hat family hosts, so on the hosts it targets those tasks would never run. They stay in the output, commented out, so you can see what was left behind.

## What changed in v0.50.0

Between v0.49.0 and v0.50.0 the 36 roles went from 243 tasks converted to 257, and from 358 things left for you to 353. Every conversion below leaves the same files on a Rocky Linux 10 host as ansible-core 2.22.0 does.

- A block with a `when` converts task by task: each task gets the block's `when` first, then its own, the order Ansible tests them. docker's RHEL 8 containerd block, munin's and php-versions' dnf-plugins installs and varnish's apt dependencies convert. A block that still stays now shows each task's own reason, which is why ruby and varnish leave more than before ([#1644](https://github.com/conn3xorg/conn3x/pull/1644)).
- `join` on a list default becomes HCL's `join`, so security's `AllowUsers` and `AllowGroups` lines convert ([#1648](https://github.com/conn3xorg/conn3x/pull/1648)).
- `regex_replace` with a plain-text pattern becomes `replace`, so nodejs's two installs convert ([#1650](https://github.com/conn3xorg/conn3x/pull/1650)).
- A probe reads a value from `vars/<family>.yml`, so apache's version check and kubernetes' kubelet file check convert ([#1653](https://github.com/conn3xorg/conn3x/pull/1653)).
- A `set_fact` of `x | default(list)` becomes a variable you can set, so munin's install converts ([#1656](https://github.com/conn3xorg/conn3x/pull/1656)).
- A text default built with `+`, `~` and an inline `if` converts, as ntp's server list does; its template still waits ([#1623](https://github.com/conn3xorg/conn3x/pull/1623)).

## What changed in v0.49.0

Between v0.48.0 and v0.49.0 the 36 roles went from 241 tasks converted to 243, and from 360 things left for you to 358.

- `is sameas true` and `is string` convert. `sameas` is Python's `is`, so it's `True` and nothing else, and on a true-or-false role default it reads the variable. `is string` is answered by the variable's type before anything runs, so the converter drops the branch that can't run. memcached's config converts, and ntp's template moves on to its next reason ([#1599](https://github.com/conn3xorg/conn3x/pull/1599)).
- A default such as `3.4.7`, with two dots, is text, as Ansible's YAML reads it, so ruby's version check converts ([#1599](https://github.com/conn3xorg/conn3x/pull/1599)).
- A task argument reading a name that an `include_vars` the converter doesn't follow could set stays for review, and says the value isn't known until the play runs. Where that file's value is the same as the one the converter used, as with apache's Amazon Linux file, the task still converts ([#1534](https://github.com/conn3xorg/conn3x/pull/1534), [#1616](https://github.com/conn3xorg/conn3x/pull/1616)).

## What changed in v0.48.0

v0.48.0 is mostly about handlers. Between v0.47.0 and v0.48.0 the 36 roles went from 237 tasks converted to 241, and from 366 things left for you to 360.

- A `command` or `shell` handler converts to a handler with a [`command` block](/reference/circuits/handlers#running-a-command), read exactly as a command task is. One with `creates`, `removes` or `stdin` stays. nfs's `reload nfs` converts, and so does the task that notifies it ([#1578](https://github.com/conn3xorg/conn3x/pull/1578)).
- `meta: flush_handlers` converts to a [`flush`](/reference/circuits/handlers#flush), and the end of `pre_tasks`, or of the roles and tasks, gets one where Ansible flushes too. A flush below a notifier that stays for review stays with it, which is where the four flushes in these roles stop ([#1584](https://github.com/conn3xorg/conn3x/pull/1584), [#1573](https://github.com/conn3xorg/conn3x/pull/1573)).
- A template picked by OS family, such as `memcached-{{ ansible_facts.os_family }}.conf.j2`, converts per family, and `{{ ansible_managed | comment }}` renders ansible-core's own text, with a note to change it if your `ansible.cfg` sets `ansible_managed`. supervisor's init script converts ([#1590](https://github.com/conn3xorg/conn3x/pull/1590)).
- A loop over templated items converts when the converter can prove the items differ, as supervisor's two config paths do ([#1572](https://github.com/conn3xorg/conn3x/pull/1572)).
- A one-line `apt: "name={{ list }}"` reads its list from `vars/` as the mapping form does, so apache's Debian install converts ([#1576](https://github.com/conn3xorg/conn3x/pull/1576)).
- Reasons that said too little now say what's in the way: a template `src` built from a vars file names the include that decides it, and a loop item's `when` explains the later run that stops it ([#1591](https://github.com/conn3xorg/conn3x/pull/1591), [#1569](https://github.com/conn3xorg/conn3x/pull/1569)).

## What changed in v0.47.0

v0.47.0 reads a `when` and an `until` the way Ansible does in three more places. Between v0.46.0 and v0.47.0 the 36 roles went from 236 tasks converted to 237, and from 367 things left for you to 366.

- A role default that's a map of plain values becomes an `object({...})` variable once a `when` reads it as `x.key == 'text'` or `!= 'text'`, with the keys a `when` reads required, since your map replaces the default whole, as in Ansible. `x.keys() | length` on an empty map default reads as `length(keys(var.x))`. Every other read stays for review and names itself, `to_nice_json` among them. docker's `/etc/docker` task converts, and kubernetes' Flannel and Calico tasks get past their `when` ([#1563](https://github.com/conn3xorg/conn3x/pull/1563)).
- Spacing inside a quoted text in a `when`, a probe comparison or a template `if` stays byte for byte. Before, `when: mode == 'a  b'` became `== "a b"`, and the step was skipped where Ansible runs the task. On the 36 roles it changes no count and no reason ([#1564](https://github.com/conn3xorg/conn3x/issues/1564), [#1565](https://github.com/conn3xorg/conn3x/pull/1565)).
- An `until` written as a list converts like the scalar when every item is the task's own success test, and `until: []` is one try, as in Ansible. A list with any other condition stays for review and names it ([#1566](https://github.com/conn3xorg/conn3x/pull/1566)).

## What changed in v0.46.0

v0.46.0 lets a step retry. The 36 roles stay at 236 tasks converted and 367 things left for you.

- A step takes a [`retry`](/reference/circuits/steps#retry) block, and a task that registers `R` and retries `until: R is succeeded`, or sets `retries` without `until`, converts to one, its tries counted as ansible-core 2.22 counts them. Any other `until` stays for review and names the condition ([#1559](https://github.com/conn3xorg/conn3x/pull/1559), [#1560](https://github.com/conn3xorg/conn3x/pull/1560)).
- No reason in these roles says "uses delay" any more. The seven tasks that did, two in jenkins, three in kubernetes and two in repo-epel, each stop at a reason further down the task.

## What changed in v0.45.0

v0.45.0 lets a probe stop the run. Between v0.44.0 and v0.45.0 the 36 roles went from 229 tasks converted to 236, and from 374 things left for you to 367.

- A `probe` takes `lifecycle { postcondition }`, and the steps after a probe wait for it. A late `command` probe without `failed_when: false` or `ignore_errors: true` converts with a postcondition on its exit code, so a non-zero exit stops the apply there, as Ansible stops the play. One with a `when` of its own still stays, since a probe reads every host ([#1556](https://github.com/conn3xorg/conn3x/pull/1556)).
- More `x: "{{ __x }}"` defaults under `when: x is not defined` convert: in a file included under its own `when`, with text that starts with a digit, such as `20-apcu.ini`, `1g` or `1m`, where no YAML or Python reader would take it for a number or a date, and beside a family file no include can load. Your `x` still wins on every family. A family value that's Jinja, true-or-false, or empty stays for review, and says which ([#1555](https://github.com/conn3xorg/conn3x/pull/1555)).

## What changed in v0.44.0

v0.44.0 is about bytes. Between v0.43.0 and v0.44.0 the 36 roles went from 225 tasks converted to 229, and from 378 things left for you to 374. All 714 text files in them are already Unicode NFC, so the new NFC check stops none of them.

- A `command` task's line is split the way Ansible's command module splits it, with Python's `shlex.split`, and each piece is quoted for `/bin/sh`, so the program gets the same arguments. A role default in the line stays a variable, with validations that refuse a value Ansible would split, unquote or expand. Anything Ansible's `expand_argument_vars` would change, such as `$NAME` or a leading `~`, stays for review and says why, in `argv:` too ([#1543](https://github.com/conn3xorg/conn3x/pull/1543)).
- A converted `command` step runs its program with `exec`, so `echo`, `printf`, `test` and the like run from `PATH`, as Ansible runs them, not as the shell's builtins ([#1547](https://github.com/conn3xorg/conn3x/pull/1547)).
- `dirname`, `basename` and `lower` translate in a task's arguments, giving what Python gives, and so do `{{ x | default(x) }}` and `{{ item.name | default(item) }}`. Checked against ansible-core 2.22.0 on 600 generated values ([#1549](https://github.com/conn3xorg/conn3x/pull/1549)).
- Text that isn't NFC, in a role default, `content`, `line`, a template or a file under `files/`, stays for review. OpenTofu composes every string to NFC, so it would reach the host as different bytes from the ones Ansible writes ([#1551](https://github.com/conn3xorg/conn3x/pull/1551)).

## What changed in v0.43.0

v0.43.0 is about the reasons. Between v0.42.0 and v0.43.0 the 36 roles went from 220 tasks converted to 225, and from 383 things left for you to 378. More to the point, no review note in them says only "can't translate yet" for a `when` or a loop.

- Ansible's `version` test and `version_compare` convert, in templates and task `when`s, with all 14 operator spellings. Ansible compares versions loosely, part by part as numbers, so `1.2` sorts before `1.2.0`, and Conn3x makes the same compare. The variable is held to numbers and dots, so a caller's `3.12.2-1` is refused at plan. `strict`, `semver` and `pep440` stay for review. Checked against ansible-core 2.22.0 on 506 version pairs ([#1538](https://github.com/conn3xorg/conn3x/pull/1538)).
- Every `when` the converter leaves names what it reads. `ansible_facts.system == "Linux"`, a role default looked for in a probe's output, held to ASCII because HCL compares text after Unicode normalization and Python doesn't, and `list | length | bool`, true for exactly one item, convert ([#1539](https://github.com/conn3xorg/conn3x/pull/1539)).
- Every `with_*` loop the converter leaves names its register, inventory read, filter chain or `with_first_found` source. `{{ x | default([]) }}` over a list default converts, and so does `include_vars` with `with_fileglob` over the role's own `vars/` ([#1540](https://github.com/conn3xorg/conn3x/pull/1540)).
- An `is changed` reader names the source task that stays for review. Where the source converts, `when` and all, a `command` reader follows it through `triggers` and takes the source's `when`, for `command`, `shell` and package sources ([#1542](https://github.com/conn3xorg/conn3x/pull/1542)).

## What changed in v0.42.0

v0.42.0 takes the converter further into role templates. Between v0.41.0 and v0.42.0 the 36 roles went from 217 tasks converted to 220, and from 386 things left for you to 383. Every converted template is checked byte for byte against what ansible-core 2.22.0 writes.

- `ansible_facts.processor_vcpus` in a role default a template prints is counted on each host at plan, the way Ansible counts it from `/proc/cpuinfo`, which isn't what `nproc` says. Set the variable and yours wins. A `for` over a list inside each item converts too, which is what nginx's `nginx.conf.j2` needed ([#1535](https://github.com/conn3xorg/conn3x/pull/1535)).
- A template reads what `vars/<family>.yml` sets, per family, and `{{ x | indent(...) }}` translates in every form the 36 roles use ([#1531](https://github.com/conn3xorg/conn3x/pull/1531)).
- Item fields in a `for` over a list of maps, with `default` and `if` on them, `{% block %}` without `extends`, a printed bool as `True` or `False`, `| lower` on a bool and `| hash('sha1')` translate ([#1528](https://github.com/conn3xorg/conn3x/pull/1528)).
- A template whose `src` is a role default renders the role's own template, converted, and keeps the variable. Set it to your own `.tftpl` to swap it; a Jinja `.j2` there stops `validate` with what to do ([#1525](https://github.com/conn3xorg/conn3x/pull/1525)).
- A `register` that stops a task names the file and line that read it, what they read and why that can't carry over. A `get_url` result read only as `.dest` converts to the task's own `dest` ([#1529](https://github.com/conn3xorg/conn3x/pull/1529)).

## What changed in v0.41.0

v0.41.0 is about the details Galaxy roles are fussy about. Between v0.40.0 and v0.41.0 the 36 roles went from 209 tasks converted to 217, and from 396 things left for you to 386.

- A role template with `if`, `elif`, `else`, `for` over a list default, `{# comments #}` or `-` whitespace control becomes `templatefile` syntax, with Ansible's line breaks, checked byte for byte against ansible-core 2.22.0. `{% set %}`, a filter in `{{ }}`, `is version()` and the rest still stay, and the reason names the construct with its file and line ([#1523](https://github.com/conn3xorg/conn3x/pull/1523)).
- `is defined` reads as it does inside a role, where a role default is always defined, and `default` and `bool` on a role default convert ([#1516](https://github.com/conn3xorg/conn3x/pull/1516)).
- A `stat` on a path from a role default converts, with the `when`s that read `.stat.exists`. The path is quoted for the shell at plan, and the variable can't hold a `$` or a NUL ([#1518](https://github.com/conn3xorg/conn3x/pull/1518)).
- A `service` handler with `sleep` converts, a `systemd` handler with `daemon-reload=true` gets the daemon-reload note, and a handler that still stays says what it does ([#1519](https://github.com/conn3xorg/conn3x/pull/1519)).
- A `$` in a `file`, `copy`, `template`, `lineinfile` or `blockinfile` path stays for review, since Ansible expands it on the host, and a role default in one of those paths can't hold one ([#1521](https://github.com/conn3xorg/conn3x/pull/1521)).

## What changed in v0.40.0

v0.40.0 takes three keywords off the list of things that stop a task by themselves. Between v0.39.0 and v0.40.0 the fifteen roles went from 120 tasks converted to 125, and no task says "uses set_fact", "uses changed_when" or "uses become_user" any more: the ones that still stop name the real blocker.

- A `set_fact` whose values are plain text, or built from role defaults, under a `when` the plan can read, becomes a `local` that the steps after it read. A step before it still reads the role default, as in Ansible. The rest stay and say why: a registered result, a filter, a fact read in a looped include, or nothing reading it ([#1511](https://github.com/conn3xorg/conn3x/pull/1511)).
- `changed_when` is dropped, with a note on the step, where nothing reads what Ansible reports: no `notify` and no `is changed` ([#1512](https://github.com/conn3xorg/conn3x/pull/1512)).
- A `command` or `shell` task's `become_user`, with `become` on, becomes the step's [`user`](/modules/command). Where the user makes no difference it's dropped, and other modules stay, saying what's missing ([#1513](https://github.com/conn3xorg/conn3x/pull/1513)).

## What changed in v0.39.0

v0.39.0 lets a step wait for what an earlier step found, and the converter uses it. Between v0.36.0 and v0.39.0 the fifteen roles went from 106 tasks converted to 120.

- A read-only probe after tasks that change the host becomes a circuit `probe`, which reads after the steps before it, instead of staying for review. A `when` on its `rc`, `stdout`, `stat.exists`, or `is succeeded` and `is failed`, becomes `only_if`, decided during the apply. A `command` probe without `failed_when: false` or `ignore_errors: true` still stays, since Ansible stops the play when it fails ([#1500](https://github.com/conn3xorg/conn3x/pull/1500)).
- `when: x is changed` on a `command` task becomes `triggers` on the earlier step's `revision` ([#1500](https://github.com/conn3xorg/conn3x/pull/1500)).
- In a loop over a list of maps, `{{ item.x | default(omit) }}` leaves the argument unset for an item without `x`, and `default(true)`, `default(false)` or a number gives the text Ansible would write. A leading-zero number such as `default(0644)` stays for review ([#1498](https://github.com/conn3xorg/conn3x/pull/1498)).
- `win_path` becomes `windows_path` steps, one per folder in `elements` ([#1508](https://github.com/conn3xorg/conn3x/pull/1508)).

## What changed in v0.36.0

v0.36.0 came out of converting 36 of geerlingguy's roles and working down what each one left. Between v0.25.0 and v0.36.0 the fifteen roles above went from 89 tasks converted to 106.

- A role default used as a `service`'s `state` or `enabled`, or a package's `state`, becomes a variable, validated against the values the step takes ([#1436](https://github.com/conn3xorg/conn3x/issues/1436)).
- `enablerepo: "{{ x | default(omit, true) }}"` becomes `enable_repositories`, unset when the default is empty. A `package` task with `enablerepo` converts only on Red Hat family hosts ([#1437](https://github.com/conn3xorg/conn3x/issues/1437)).
- A role default built from other defaults with plain `{{ name }}`, such as `docker_packages: ["docker-{{ docker_edition }}"]`, becomes a variable, with a local that builds the value the way the role does. Filters, lookups, facts and conditions in a default still stay for review ([#1465](https://github.com/conn3xorg/conn3x/issues/1465)).
- A host fact inside an argument, such as `suites: "{{ ansible_facts.distribution_release }}"`, becomes the per-host lookup. `distribution` and `distribution_version`, whose values differ between Ansible and Conn3x, stay for review, and this works in roles, not yet in a play's own tasks ([#1450](https://github.com/conn3xorg/conn3x/issues/1450)).
- `conn3x_host` reads the release codename and the service manager, so a `when` on either converts.
- `include_tasks` behind a `when` the converter reads, or behind a read-only probe registered before it, is followed, and its condition is added to each task inside. An include whose own tasks set a name the condition reads stays for review ([#1440](https://github.com/conn3xorg/conn3x/issues/1440), [#1453](https://github.com/conn3xorg/conn3x/issues/1453)).
- A role default that's also set in vars files for OS families Conn3x doesn't configure, such as `Suse.yml` or `Archlinux.yml`, stays a variable, with a note naming the files it ignored. The converter also follows `include_vars` with a `first_found` lookup over `vars/` ([#1441](https://github.com/conn3xorg/conn3x/issues/1441)).
- A `when` that tests `ansible_version` is read as ansible-core 2.16 or later, and the circuit's README says so ([#1442](https://github.com/conn3xorg/conn3x/issues/1442)).
- Free-form arguments split the way Ansible splits them, so `service: name={{ redis_daemon }} state=restarted` converts ([#1433](https://github.com/conn3xorg/conn3x/issues/1433)).
- A repository key from the role's `files/` is copied into the output, so the circuit plans; before, the `file()` it pointed to was missing ([#1469](https://github.com/conn3xorg/conn3x/issues/1469)).
- A `path`, `dest` or similar under `~` stays for review, since `~` depends on who the task runs as; before, it converted and then failed `conn3x validate` ([#1445](https://github.com/conn3xorg/conn3x/issues/1445)).

## What changed from v0.26.0 to v0.35.0

These releases mostly taught the converter more modules:

- v0.35.0: a `stat` probe read only as `.stat.exists` becomes a read-only check; `cron` with `cron_file`, `script` running sh or bash, `win_environment`, and `enablerepo` and `default_release` on packages convert; a `raw` task that only installs Python converts to no step. An unquoted `yes`, `1.10` or `0755` in free-form text now stays for review, with what Ansible would pass instead.
- v0.34.0: `copy` with `remote_src: true`, and more `docker_container` and `podman_container` options.
- v0.33.0: `git` with `recursive` maps to `submodules`.
- v0.32.0: a ufw or firewalld port given as a service name, such as `ssh/tcp`, stays for review instead of converting to a step plan refuses.
- v0.31.0: `iptables` and `pamd`.
- v0.29.0: `patch`, `archive` and `docker_compose_v2`.
- v0.28.0: `deb822_repository`, an `apt_key` or `rpm_key` folded into the repository it signs, `git` with `force`, `parted`, `xml`, PostgreSQL schemas and extensions, network config and resource modules, and more `user` and `mount` options.
- v0.27.0: `seport`, `openssh_keypair`, `win_share`, `lineinfile` with `backrefs`, `blockinfile` markers, and `systemd` with `masked`.
- v0.26.0: `backup: yes` on `copy`, `template` and the edit modules carries over.

## What changed in v0.25.0

- A `register` that nothing in the role reads no longer keeps its task for review, and a task that only refreshes the package lists converts whatever its `when` says, since Conn3x refreshes them itself. That took 86 to 89, all in nodejs ([#882](https://github.com/conn3xorg/conn3x/issues/882)).

## What changed in v0.24.0

- A per-OS default that only some releases' vars files set converts. The steps that read it get a precondition, so a host whose release has no such file stops at plan, naming itself, as Ansible stops on the undefined value. Defaults from an included file, such as geerlingguy.mysql's `variables.yml`, count too. That took the fifteen roles from 61 to 79 ([#973](https://github.com/conn3xorg/conn3x/issues/973)).
- A package task whose `name` is a list, from a role default or per OS from `vars/`, becomes a step per item. That took 79 to 86, mostly in php, postgresql and mysql.
- Text from a role, such as a vars file's name, is written into the circuit as an HCL string, so a `${` in it stays text ([GHSA-vw46-5wwm-wc8g](https://github.com/conn3xorg/conn3x/security/advisories/GHSA-vw46-5wwm-wc8g)).

## What changed in v0.23.0

- `ansible_check_mode` reads as false, as it is on every real run, which brought over three tasks ([#917](https://github.com/conn3xorg/conn3x/issues/917)).
- Loops over a list of maps convert, from a role default or written in the task, with role defaults inside the items ([#879](https://github.com/conn3xorg/conn3x/issues/879)). Combined with `validate` and `mode` on `lineinfile` and a dropped daemon-reload handler, that brought over geerlingguy.security's sshd hardening task.

This page gets new numbers with each release.

## Left for you on purpose

Some tasks stay for review because the converted step would behave differently, not because nobody has got to them:

- **`become` on a task.** In a circuit the `ssh` block decides who runs every step. Take it off the task, and log in as root or set `ssh_become`.
- **`no_log`.** Converting the task would write its values into the circuit, where anyone reading the file sees them. Since v0.38.0, a role's `no_log` task does convert when every value it passes comes straight from one of the role's defaults and goes into a write-only argument, such as `content_wo` on a `file` step or `password_wo` on `postgresql_role`. A literal secret, a Jinja expression, a loop or a `when` that reads the secret still keeps the task here, and the reason names what stopped it. None of the 18 `no_log` tasks in the 36 roles converts yet: most loop over users or template a name or path.
- **`force: no` on `copy` or `template`.** Ansible writes the file only when it's missing. A Conn3x step makes the file match on every apply.
- **A task tagged `never`.** Ansible runs it only when you ask for its tag. A step runs on every apply.
- **Templates with Jinja the converter can't translate yet**, such as `{% set %}`, most filters in `{{ }}` or `.items()`. Since v0.41.0, `if`, `for` and comments convert, and since v0.42.0, item fields, nested loops, `{% block %}`, printed bools, `lower`, `hash('sha1')`, `indent` and vars-file values do too, and since v0.43.0, `is version()`. The reason names what's left with its file and line. Rewrite that part in `templatefile` syntax (`${var}`, `%{ if }`).

## Try it on your own role

```sh
conn3x convert ansible -role ./roles/myrole -out ./circuits/myrole
```

The summary lists every task that needs you and why. If the reason you hit most isn't on this page, say so on [GitHub Discussions](https://github.com/conn3xorg/conn3x/discussions). It's how we pick what to convert next. The [migration guide](/guides/migrate-from-ansible) covers the modules that convert and how to finish what's left.
