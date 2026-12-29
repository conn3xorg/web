---
title: EOS device facts
description: "Read an Arista EOS switch's model, version, serial, port status and LLDP neighbours at plan time, with the conn3x_eos_device data source, and refuse a switch a circuit wasn't written for. Experimental, since v0.9.0."
---

:::note
`conn3x_eos_device` is in Conn3x since v0.9.0, and reads `interfaces` and `lldp_neighbors` since v0.20.0. Earlier releases don't have them.
:::

Experimental. `conn3x_eos_device` reads facts about an Arista EOS switch over SSH when you plan, so a circuit can refuse a switch it wasn't written for: the wrong model, an EOS release you haven't tested, a port that's down or cabled to the wrong neighbour.

```hcl
data "conn3x_eos_device" "leaf1" {
  ssh {
    host             = "10.0.0.11"
    user             = "ops"
    private_key_file = "~/.ssh/id_ed25519"
  }
}

output "leaf1_version" {
  value = data.conn3x_eos_device.leaf1.version
}
```

It takes the same `ssh` block as a circuit, with `host` set to the switch's address, and checks the host key the same way. The login has to start privileged, or set `become` to go through `enable`; see [The login](/network-devices#the-login).

## Attributes

| Name | Type | Description |
| --- | --- | --- |
| `hostname` | string | The switch's hostname. |
| `model` | string | The model, such as `DCS-7050SX3-48YC8`, or `cEOSLab`. |
| `version` | string | The EOS version as `show version` prints it, such as `4.37.0F`, or `4.37.0F-51574443.4370F.1` for an engineering build. |
| `serial` | string | The serial number. cEOS-lab reports a made-up one. |
| `system_mac` | string | The system MAC address. |
| `interfaces` | list of object | Each port, sorted by name, with `name`, `status` (EOS's link status, such as `connected`) and `description`. |
| `lldp_neighbors` | list of object | Each LLDP neighbour, sorted by local port, with `local_port`, `neighbor_name` and `neighbor_port`. |

## What it runs

Each read sends four commands, each with `| json`, and reads EOS's JSON answer rather than the text a person sees:

| Command | Fills |
| --- | --- |
| `show version` | `model`, `version`, `serial`, `system_mac` |
| `show hostname` | `hostname` |
| `show interfaces status` | `interfaces` |
| `show lldp neighbors` | `lldp_neighbors` |

All four only read. Nothing is configured, and no config session is opened.

The first two must work, or the plan fails with `conn3x_eos_device:` and the reason. A switch that answers with something other than JSON fails with `the switch didn't answer with JSON`, which usually means the address isn't an EOS switch. The last two are extras: if the switch or the account refuses either one, the data source still reads, with that list empty. So a check over `interfaces` or `lldp_neighbors` should check the list's length too, or an account without the rights passes it by reading nothing.

## Refuse the wrong switch

A `postcondition` on the data source stops the plan before any step reaches the switch:

```hcl
data "conn3x_eos_device" "leaf1" {
  ssh {
    host             = "10.0.0.11"
    user             = "ops"
    private_key_file = "~/.ssh/id_ed25519"
  }

  lifecycle {
    postcondition {
      condition     = startswith(self.version, "4.37.")
      error_message = "leaf1 runs EOS ${self.version}; this circuit is tested on 4.37."
    }
    postcondition {
      condition     = anytrue([for n in self.lldp_neighbors : n.local_port == "Ethernet49/1" && n.neighbor_name == "spine1"])
      error_message = "leaf1's Ethernet49/1 isn't cabled to spine1."
    }
  }
}
```

The second check passes only when the list holds that neighbour on that port. `anytrue` of an empty list is false, so a switch that refused `show lldp neighbors` fails it too, as it should.

List the ports that aren't up, for a report or an output:

```hcl
output "leaf1_down" {
  value = [for i in data.conn3x_eos_device.leaf1.interfaces : i.name if i.status != "connected"]
}
```

## When it reads

Like any data source, it reads on every plan and every refresh, including [`conn3x drift`](/reference/cli/drift). A value only changes the plan when something reads it, such as a postcondition or a step's argument.

## The other vendors

Junos, VyOS and Cisco IOS have their own data sources, `conn3x_junos_device`, `conn3x_vyos_device` and `conn3x_ios_device`, which read the host name and version, and the model on Junos and IOS. See [Network devices](/network-devices) for them, and for the [`eos_config`](/modules/eos_config), [`eos_hostname`](/modules/eos_hostname), [`eos_interface`](/modules/eos_interface), [`eos_vlan`](/modules/eos_vlan), [`eos_static_route`](/modules/eos_static_route) and [`eos_user`](/modules/eos_user) modules that change a switch.
