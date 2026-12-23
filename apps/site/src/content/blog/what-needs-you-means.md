---
title: "What \"needs you\" means in a conversion"
description: "conn3x convert ends with a list: the things that need you, then the notes. They mean different things, they change the exit code differently, and there's an order to working through them that saves a second pass."
date: 2026-12-30
author: James Conway
---

You ran `conn3x convert chef` on a cookbook, the circuit appeared, and standard error ended with a list. Maybe three lines, maybe thirty. It's tempting to skim it, open the circuit and start fixing whatever looks odd.

Read the list first. It's in two parts, they ask different things of you, and the order you take them in decides whether you do the work once or twice.

## Two lists, two meanings

Here's a cookbook, `app`, with a few of the things that commonly end up there:

```ruby
package 'nginx' do
  version '1.26.3-1'
end

template '/etc/nginx/conf.d/app.conf' do
  source 'app.conf.erb'
  mode '0644'
  notifies :reload, 'service[nginx]', :delayed
end

execute 'clear-cache' do
  command 'rm -rf /var/cache/app/*'
end

apt_update 'daily'

service 'nginx' do
  action [:enable, :start]
end
```

Converted with v0.62.1's `conn3x convert chef -out out/app.circuit.hcl app`, standard error says this (we've shortened the middle note):

```text
Converted 2 resources. 3 things need you; each is marked TODO(convert):
  app/recipes/default.rb line 1, package[nginx]: sets version at line 2, which the converter doesn't convert yet
  app/recipes/default.rb line 11, execute[…]: has no not_if, only_if or creates; Chef runs it on every converge, a command step only once
  app/recipes/default.rb line 15, apt_update[daily]: is a resource the converter doesn't convert yet
3 notes on converted steps to act on once, also marked TODO(convert):
  app/recipes/default.rb line 17, service[nginx]: On the first apply the steps that notify this handler are new to Conn3x, so it runs once even where Chef would find nothing changed.
  app/recipes/default.rb line 17, service[nginx]: When a resource fails, Chef still runs the delayed notifications queued before it, ...
  app/recipes/default.rb line 17, service[nginx]: Chef's :reload fails the run on a unit that can't reload; the handler's try-reload restarts it instead. Both leave a stopped unit stopped.
```

The first part is what didn't convert. Each of those resources has no step in the circuit. In its place there's a comment, like this:

```hcl
  # TODO(convert): Resource apt_update[daily] (app/recipes/default.rb line 15) is a resource the converter doesn't convert yet.
```

Apply the circuit as it stands and nothing on that line happens. That's why these set the exit code to 3.

The second part is different. Those resources did convert, and the step is there. The note is something the converter wants you to know once: a place where the step and Chef behave differently at the edges, like a handler that runs on the first apply even where Chef would have found nothing to do. Notes sit as comments above their step, and they don't change the exit code. A conversion with notes and nothing else exits 0.

Notice the `execute[…]`. The converter never shows an `execute` or `bash` title or command in a reason, because commands are where passwords hide and no pattern catches all of them. The file and line are enough to find it.

## Whole files first

One kind of item outranks the rest, and you'll know it by the words "no recipe of the run converts". Here's a second recipe in the same cookbook:

```ruby
package 'nginx'

file '/etc/app/ready' do
  content "yes\n"
  not_if { ::File.exist?('/etc/app/lock') }
end
```

```text
Converted 0 resources. 1 thing needs you; each is marked TODO(convert):
  app/recipes/block.rb line 5, recipe[app::block]: passes not_if a { } block, which is Ruby the converter doesn't run; that could add, drop or change resources in it or any recipe of the run, so the whole file, with 2 resources, is left for review, and no recipe of the run converts
```

Zero. One Ruby block and nothing converted, not even the plain `package` above it. That's on purpose: Chef compiles a recipe by running it, and the converter runs no Ruby, so it can't tell what that block might do to the resources after it. A name Chef has no resource for, a property Chef doesn't have, and a resource that converges at compile time do the same.

So clear these before anything else. Until you do, the rest of the list is about a run that hasn't converted yet. Often the fix is in the cookbook, and Chef reads it the same way. That block becomes a string guard:

```ruby
  not_if 'test -e /etc/app/lock'
```

Run it again:

```text
Converted all 2 resources.
2 notes on converted steps to act on once, also marked TODO(convert):
  app/recipes/block.rb line 3, file[/etc/app/ready]: Set mode if this file isn't meant to be 0644. The resource sets none, so Chef leaves the mode of one that's already there, and Cinc created a new one 0644 under the umask 022 it ran with; this step sets 0644.
  app/recipes/block.rb line 3, file[/etc/app/ready]: The probe runs on every plan and refresh too.
```

Exit 0. The guard is now a probe above the step, and two notes say what to check once.

## Then one resource at a time

The rest of the "needs you" list is about single resources, and each one gives you a choice: change the cookbook, or write the step yourself.

Change the cookbook when the cookbook was vague about something you meant. `execute 'clear-cache'` has no guard, so Chef runs it on every converge, and a command step runs once. If once is what you wanted all along, say so in Chef too. Adding `creates '/var/cache/app/.cleared'` (and having the command touch that file) makes the cookbook honest and lets the resource convert.

Write the step yourself when the cookbook is right and the converter just doesn't take it yet. The `version` on `package 'nginx'` and the `apt_update` are both like that. The reason tells you which case you're in: "doesn't convert yet" means the converter's limit, and "Chef runs it on every converge, a command step only once" means the two would behave differently.

When you do write a step by hand, put it where the TODO is. The comment sits exactly where the step would have gone, in the order Chef converges, so you keep that order by replacing the comment rather than adding the step somewhere convenient.

It helps to settle the cookbook changes before the hand-written ones. Each cookbook fix means converting again, and anything you've already typed into the circuit you'd then have to carry across.

## Notes last, and once

Once nothing is left to convert, read the notes. Most ask for a decision you only make once: set a `mode` if `0644` isn't right, accept that the probe runs on every plan, know that the first apply runs the nginx handler. Act on each, then delete the comment, so the next person who searches for `TODO(convert)` finds only what's still open.

## Let CI hold the line

Exit 3 is there for CI. A job that runs the conversion and fails on 3 stays red until every resource has a step, and notes alone won't hold it up. It's the same code `convert ansible`, `convert salt` and `convert puppet` use when something needs you, so one job shape covers all four.

The [convert chef reference](https://docs.conn3x.org/reference/cli/convert-chef) lists every reason the converter gives, and what's behind each. If you hit one that doesn't tell you enough to act on, [open a discussion](https://github.com/conn3xorg/conn3x/discussions). A reason you have to puzzle over is one we should rewrite.
