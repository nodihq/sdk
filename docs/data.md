# Data

| | `nodi.data` | `nodi.local` |
|---|---|---|
| Where | the same on all devices | on this device only |
| Size | a value 256 KiB, all 4 MiB, 4000 keys | a value 1 MiB, all 256 MiB, 100 000 keys |
| For | settings, texts, small lists | caches, indexes, and secrets such as tokens |

Use `nodi.data` for shared values. Only backends can use `nodi.local`. For values shared just on the
current page, use `nodi.page`. For one browser tab and window, use `nodi.window.getSession()` and
`setSession(value)`. See [Window SDK](windows.md) for subscriptions and [Backends](backends.md) for events.

## Keys and limits

Data keys and timer names match `[A-Za-z0-9._-]{1,128}` and cannot be `.` or `..`. Use well-formed strings
in JSON values. Half of a surrogate pair gives `bad_request`. A plugin has at most 8000 shared records,
including keys removed in the last 90 days. After that a new key gives `too_large`. Existing keys can still
change. A window can replace a value with one of the same size or smaller even if the total already exceeds 4 MiB.
A backend write must fit within 4 MiB in total.

`nodi.page` uses the same keys. It holds at most 4000 values and 4 MiB per plugin.
`nodi.data.device()` gives a name of 32 hexadecimal digits for this device. It stays the same across
restarts, differs per plugin and needs no permission. Use it for keys that only this device writes.

## Trust

Every member can write shared data, even one with no other permissions. Check its form. Never use
shared data to start an operation that changes a device. Nodi refuses System access to requests
made for a `data` event.

## Removal

Removing a plugin keeps its data. Use `--data` or the checkbox in the panel to delete it. Devices that
come back later also delete the old local data. If the plugin has been installed again, they keep
the new local data. Another device can write shared data before it receives the removal, and that
data may remain. Run `nodi plugin remove <ID> --data` again with the admin password to delete it.
The same command deletes data after a removal that kept it.

## Development

A plugin run from a directory has separate data and timers, even with the same ID as an installed
plugin. Its `nodi.data` stays on this device. Data survives rebuilds and is deleted when the command
ends and when Nodi starts.
