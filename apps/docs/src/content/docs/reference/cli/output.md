---
title: conn3x output
description: Print the output values from state, and how sensitive step values such as a command's stdout come out.
---

`conn3x output` prints the root module's output values, as recorded in state by the last apply. It doesn't connect to the cloud or the hosts, so it's quick and safe to run from a script. Conn3x doesn't change this command.

## Usage

```sh
conn3x output [options] [NAME]
```

With no `NAME`, it prints every output, sorted by name.

## Options

| Option | Description |
| --- | --- |
| `-json` | Print JSON. With no `NAME`, each output's value, type and whether it's sensitive. With `NAME`, only the value, on one line. |
| `-json-into=FILE` | Write the same JSON to `FILE`, and print the text form as usual. |
| `-raw` | Print a single string, number or boolean output without quotes or formatting. Needs `NAME`. |
| `-show-sensitive` | Show sensitive values instead of `<sensitive>`. |
| `-no-color` | Don't use terminal colors. |

For the remaining options, see [OpenTofu's `output` page](https://opentofu.org/docs/cli/commands/output/).

## Examples

Here the configuration has a server address, a list of names and a database password marked `sensitive`:

```text
$ conn3x output
db_password = <sensitive>
web_ip = "203.0.113.10"
web_names = [
  "web1",
  "web2",
]
```

Use a value in a script:

```sh
ssh "root@$(conn3x output -raw web_ip)"
```

A list or map can't be printed with `-raw`. Ask for JSON instead, which `jq` can read:

```text
$ conn3x output -json web_names
["web1","web2"]
```

Every output at once, with its type:

```text
$ conn3x output -json
{
  "db_password": {
    "sensitive": true,
    "type": "string",
    "value": "s3cret"
  },
  "web_ip": {
    "sensitive": false,
    "type": "string",
    "value": "203.0.113.10"
  },
  "web_names": {
    "sensitive": false,
    "type": [
      "tuple",
      [
        "string",
        "string"
      ]
    ],
    "value": [
      "web1",
      "web2"
    ]
  }
}
```

## Outputs from host steps

A step's read-only attributes can be outputs too. Some of them are sensitive: a [`command`](/modules/command) or [`windows_powershell`](/modules/windows_powershell) step's `stdout` and `stderr`, since a command can print anything, and a [`uri`](/modules/uri) step's `response`, since an API's answer often holds a token. An output that uses one must say `sensitive = true`:

```hcl
output "migrate_log" {
  value     = conn3x_command.app__migrate["web1"].stdout
  sensitive = true
}
```

Leave it out and the plan stops with `Error: Output refers to sensitive values`. The step's [address](/reference/circuits/addresses) is `conn3x_MODULE.CIRCUIT__STEP["HOST"]`, and its module's page lists what it records under **Read-only attributes**.

## Sensitive values

Only the list you get with no `NAME` hides a sensitive output, as `<sensitive>`. Everything else prints it:

- `conn3x output NAME` and `-raw NAME` print the value itself, since you named it.
- `-json`, with or without `NAME`, prints every value, with `"sensitive": true` beside the ones that are.

So don't send `-json` output to a CI log you wouldn't paste a password into.

## Errors

| Message | Cause |
| --- | --- |
| `Output "NAME" not found` | No output by that name in state. A new output appears only after `conn3x apply`. |
| `Unsupported value for raw output` | `-raw` with a list, map or object. Use `-json`. |
| `Warning: No outputs found` | State has no outputs yet. It's a warning, and the exit code is 0. |

## Exit codes

| Code | Meaning |
| --- | --- |
| 0 | Success, including when there are no outputs. |
| 1 | An error, such as an output that isn't in state. |
