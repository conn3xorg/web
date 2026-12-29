---
title: conn3x fmt
description: Rewrite configuration files, circuits included, in the standard style.
---

`conn3x fmt` rewrites configuration files in the standard layout: consistent indentation, aligned `=` signs, and spacing. It changes layout only, never meaning.

## Usage

```sh
conn3x fmt [options] [PATH...]
```

With no `PATH`, it formats the current directory. A directory formats the files in it, a file formats that file, and `-` reads from standard input and writes the result to standard output.

## What Conn3x changes

`fmt` formats `.circuit.hcl` files along with `.tf`, `.tofu`, `.tfvars`, `.tftest.hcl` and `.tofutest.hcl` files. A directory scan picks them up, and you can name one directly:

```sh
conn3x fmt web.circuit.hcl
```

So `conn3x fmt -check -recursive` in CI covers your circuits as well.

`fmt` aligns the `=` signs of arguments that sit together and indents each block two spaces, inside steps and module blocks too. It doesn't add or remove blank lines between blocks, reorder arguments or change a value. JSON files, `.tf.json` and `.tfvars.json`, aren't touched.

## Options

| Option | Description |
| --- | --- |
| `-check` | Change nothing, and exit 3 if any file needs formatting. Lists the files that do. |
| `-diff` | Print the changes as a diff. |
| `-write=false` | Don't write to the files. Use it with `-diff` to preview. |
| `-list=false` | Don't print the names of the files that changed. |
| `-recursive` | Format subdirectories too. |
| `-no-color` | Don't use terminal colors. |

See [OpenTofu's `fmt` page](https://opentofu.org/docs/cli/commands/fmt/) for more.

## Examples

Format everything under the current directory:

```sh
conn3x fmt -recursive
```

Fail CI when a file isn't formatted:

```sh
conn3x fmt -check -recursive
```

Preview the changes, here to a circuit in a subdirectory and a `main.tf`:

```text
$ conn3x fmt -recursive -diff -write=false
circuits/web.circuit.hcl
--- old/circuits/web.circuit.hcl
+++ new/circuits/web.circuit.hcl
@@ -5,8 +5,8 @@
   }
   step "nginx" {
     package {
-    name = "nginx"
-    state="present"
+      name  = "nginx"
+      state = "present"
     }
   }
 }
main.tf
--- old/main.tf
+++ new/main.tf
@@ -1,3 +1,3 @@
 variable "region" {
-type=string
+  type = string
 }
```

Format a snippet from standard input, as an editor does on save:

```text
$ printf 'x=1\nyy  =  2\n' | conn3x fmt -
x  = 1
yy = 2
```

## Without -recursive

With no `-recursive`, `fmt` looks only at the directory you give it. In the layout above, `conn3x fmt -check` lists `main.tf` and exits 3 without reading `circuits/web.circuit.hcl`. Pass `-recursive` in CI, or name each directory.

## Errors

| Message | Cause |
| --- | --- |
| `Invalid file extension` | A file named on the command line that `fmt` doesn't handle, such as `.yaml` or `.tf.json`. The message lists `.tf`, `.tofu`, `.tfvars`, `.tftest.hcl` and `.tofutest.hcl`; `.circuit.hcl` works too. |
| `Invalid file or directory path` | Nothing at the path you gave. |
| A syntax error, such as `Missing expression` | The file doesn't parse. `fmt` changes nothing in it and exits 2. |

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success. With `-check`, every file is formatted. |
| 2 | An error, such as a syntax error or a file type `fmt` doesn't handle. |
| 3 | Only with `-check`: some files need formatting. |
