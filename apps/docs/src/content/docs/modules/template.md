---
title: template
description: "A file rendered from a template on your machine, then written to the host."
---

A file whose content is rendered from a template with Terraform's `templatefile` syntax, `${var}` and `%{ if }`. It renders on your machine, so only the finished file travels to the host, and the plan shows the diff of the rendered result.

```hcl
step "config" {
  template {
    source      = "${path.module}/nginx.conf.tftpl"
    destination = "/etc/nginx/nginx.conf"
    vars        = { server_name = each.key }
  }
}
```

## Arguments

| Name | Type | Required | Description |
| --- | --- | --- | --- |
| `source` | string | Yes | Path to the template file. |
| `destination` | string | Yes | Absolute path of the file on the host. |
| `vars` | map | No | Values the template can use. |
| `mode` | string | No | Four octal digits, such as `"0644"`. |
| `owner` | string | No | Owner of the file. |
| `group` | string | No | Group of the file. |
| `on_remove` | string | No | `"forget"` (default) leaves the file, `"delete"` removes it. |
| `write_only` | bool | No | `true` keeps the rendered file out of the plan and state, which record only an HMAC. Use it when `vars` hold secrets. A literal `true` or `false`. See [secrets in files](/concepts#secrets-in-files). |
| `validate` | string | No | A command that checks the rendered file before it replaces the old one, such as `"nginx -t -c %s"`. `%s` stands for the temporary file; write it bare, not quoted. See [Validating](/modules/file#how-it-works). |
| `backup` | bool | No | `true` copies the file, before a change replaces it, beside itself as `NAME.conn3x-<UTC time>.<n>~`, keeping its mode and owner. The `~` keeps `cron.d`, `logrotate.d` and the like from loading the copy. Old copies stay until you remove them. Can't go with `write_only`, since each copy would keep the secret it replaced. The step's `backup_file` then holds the newest copy's path (v0.27.0). New in v0.26.0. |
| `backup_keep` | number | No | With `backup`, keeps only this many of the newest copies, removing older ones each time a new one is made. Unset keeps them all. New in v0.27.0. |
| `confirm_after` | string | No | For a change that could lock Conn3x out, such as `"60s"`: the host puts the old file back by itself unless Conn3x logs in again over a new connection in time. See [Confirming](/modules/file#how-it-works). |
| `reload` | string | No | With `confirm_after`: a command that makes the new file take effect, such as `"systemctl reload sshd"`, run after writing and again after a revert. |

A template step is a [file](/modules/file) step whose content is `templatefile(source, vars)`, so it becomes a `conn3x_file` resource. With `write_only = true`, the rendered file becomes its `content_wo`. `validate` passes straight through to the file step, so a rendered file that fails it never replaces the one on the host. `confirm_after` and `reload` pass through the same way, so a rendered `sshd_config` can be guarded like a file step. It reads the file on the host the same way, so if the login user can't read it, the plan stops with the error described under [Reading](/modules/file#how-it-works).

**Unicode.** OpenTofu composes every string to Unicode NFC, and that includes what `templatefile()` renders. So an `e` followed by a combining accent (U+0301) in the template or in `vars` reaches the host as one `é` (U+00E9): the text looks the same, but the bytes differ. Most text is already NFC. If the bytes have to stay exactly as written, put the file on the host and copy it with a [file](/modules/file) step's `source_path`, which copies bytes as they are.

## Deciding at apply

A `template` step takes `only_if` beside `when`. Use it when whether the step should run depends on something the plan can't know yet, such as the exit code of a probe that reads the host after an earlier step has changed it. When `only_if` is true the step runs as usual. When it's false the step does nothing on the host, records `skipped = true` and manages nothing until `only_if` is true again. While the answer isn't known, the plan shows the step as one that may change. See [Steps that depend on what an earlier step found](/reference/circuits/steps#steps-that-depend-on-what-an-earlier-step-found).
