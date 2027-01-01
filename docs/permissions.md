# Permissions

| Permission | What the user reads | What it allows |
|---|---|---|
| `devices` | Read device information | the list of devices, `system.info`, `system.metrics` |
| `internet` | Use the internet and open links, including in other apps | `fetch` and WebSockets to the internet, see [Internet access](backends.md#internet-access), and `nodi.openLink`, see [Links](windows.md#links) |
| `local-network`, from `"localNetwork": true` | Use the local network of every device where the plugin runs: routers, printers and other devices there, and services on the device itself | `fetch` and WebSockets to local addresses |
| `microphone` | Use the microphone in the browser | `nodi.microphone.open()` after a press in a window, see [Microphone](windows.md#microphone) |
| `panel` | Change the control panel | See and change everything in app windows and do everything the user can do in the panel, including files and terminals while the admin is logged in. |
| `system-access`, from `"systemAccess": "login"` | Use system access while the admin is logged in: files, terminals and commands on devices where it is on | `system.files` and `system.shell`, on devices where system access is on, as long as the admin is logged in on the device where the plugin runs |
| `system-access-always`, from `"always"` | Use files, terminals and commands on all devices where System access is on, without an admin login | `system.files` and `system.shell` from any member device to any member device with System access on, under the call rules below |

Computing, displaying content in a plugin's own windows and storing plugin data need no permission.
There are no permissions for single operations or websites. The device where the plugin runs checks
the operations in the manifest. The user approves the permissions above.

Nodi installs a plugin on all your devices. With `localNetwork` it can contact devices on each one's
local network and services on that device itself, including services listening only on loopback.
Routers and printers often trust everyone on the same network. This is why `internet` and
`localNetwork` are separate. Declare either or both. Neither requires System access or an admin
login to make connections. Installation still asks for the admin password. Native plugins still
need System access to run.

## Changing the control panel

`"panel": true` lets a [panel plugin](panel.md) run in the Control Panel page.
**Only approve it for code you trust with everything you can do in the panel.**

- It can read and change the contents of every app window. It can intercept data between apps and
  Nodi, including terminal output and file contents.
- It can obtain the credentials this browser uses to open the panel.
- While the admin is logged in, it can use the panel's access to read and write files, use
  terminals and run commands on devices with System access on.
- The real admin input window is separate. Panel code cannot read or edit its contents.
  It can draw a fake prompt or replace the popup with a fake page.

The [plugin APIs](panel.md#data-and-files) check the plugin's declared permissions.
Those checks do not limit what code running in the panel can do through the panel itself.
See [how to start without panel plugins](panel.md#if-the-panel-stops-working).

## Calls

The calling device checks the manifest first. A call without permission gets `DENIED` without asking for a login.
The target checks the operation and the permissions again. See [System capabilities](system.md) for the operations you can declare.

- Both devices must be members. Every plugin in the chain must be enabled, including the provider.
  At most 8 plugins can take part, counting repeated calls.
- The plugin making the call needs the permission for the capability. To call another plugin, put it in
  `permissions.capabilities` and use a public operation. The capability `plugin.<id>` always has version 1.
- For System access, every plugin in the chain needs `login` or `always`. The admin must be logged in on the
  calling device unless every plugin has `always`. The target must have System access on.
- The switch also applies to every native operation. A call from another device needs an admin login there
  unless the native plugin has `always`. A local call can use the native backend without a login if no earlier
  device in the chain lacked one. A native plugin with `always` needs no login for its own operations.

## Long-running shell programs

For a [shell program](system.md#keeping-a-program-running) that must run without an admin login, request
`system-access-always` with `"systemAccess": "always"` in the manifest. Every plugin in the call chain
needs `always` for this. Otherwise the program depends on the admin login on the device that made the
shell call. When that login expires or the admin logs out, Nodi stops the program.

Only online devices receive the logout notification. If the target is offline at logout, the program
can run until the login expires. With **Until logout** there is no expiry, so the program can keep
running until one of the [other reasons to stop](system.md#keeping-a-program-running) applies.

## Passing on a call

A call that starts here, from a window, the command line, a timer or an event, can use this device's login.
A call made while handling another call inherits its restrictions, even on this device.

Each incoming call from another device needs a valid admin login or an enabled calling plugin with `always`.
If neither holds, System access is refused for the rest of the chain, even for a call allowed by a grant.
To use the local login, the incoming call must itself have a valid admin login and no earlier device may
have lacked access. Otherwise every plugin in the chain needs `always` and no device may have lacked access.

When the login ends without renewal or the caller loses `always`, Nodi checks again. If access narrows,
requests that no longer qualify end, along with all calls to other plugin operations made for that call.
The same rule applies on each device along the chain.

## Missing login

- When a window or panel plugin call needs a local admin login, only the Control Panel receives
  `PASSPHRASE_REQUIRED`. The operation has yet to start. The panel prompts for login and retries
  the call once after login. The plugin gets `DENIED` if it set `prompt: false` or the retry still
  needs a login. Canceling the dialog gives `CANCELED`. The panel never prompts for `attach`, `list`
  or `stop` of `system.shell`. These operations use the calling device's current access.
- For a backend request blocked only by a missing login, Nodi returns `LOGIN_REQUIRED` and names the device. `Admin login required on laptop. Log in there and try again.`
  A backend may have already changed something, so **neither Nodi nor the panel sends the operation again**. The user logs in
  and decides whether to retry.

A handler that does not catch the error passes it on. When an incoming call already carries a device that needs to log in,
Nodi can name that device in a downstream refusal. If the incoming call had no valid admin login, that caller can also be
the device that needs to log in before a backend can pass on System access. Nodi accepts the error from a plugin only when
it already issued the error for that call, and uses its own text.

A plugin window needs System access even for local files. A copy needs permission at both ends and always
needs an admin login, including for a plugin with `always`. It ends when the login ends or when a change
to the plugin takes away permission.

## One plugin calls another

Each plugin works with its own permissions. A plugin with `devices` can return what it read to a caller
without `devices`. System access requires permission throughout the chain. A caller without it gets
`DENIED` without a login prompt.

See [Development mode](commands.md#development-mode) for calls from a directory.

## Trust

Use the original call or context for every request. Check [data](data.md) and [window input](windows.md#user-actions) before use.

- A compromised member device can pose as any installed plugin. Without an admin login it can use capabilities available
  without a login, including device information and sandboxed plugin operations. It can use plugins with `system-access-always`
  to reach every device where System access is on, including native plugin operations. Devices that join later are included.
- A plugin can put aside what such a call asks for and do it later, from a timer for example, in its own name. Nodi cannot see
  that. Authors must not let anything that came with a call lead to a change later.
- A plugin with system access that wants to help one without it can do so: it can put the request aside and carry it out
  later in its own name. Approving system access means trusting the plugin not to do that.
- All calls that a plugin handles share its memory. It can make a request in the name of the wrong one of them. Its own
  permissions are therefore always the limit, and the list can only narrow them.
- A plugin with `internet` can send away everything it can read.
- On a computer where a proxy answers names with addresses from 198.18.0.0/15, Nodi does not see where a name really leads.
  There, a name that points to the local network can get through.
- A process of a sandboxed plugin runs as the same user as Nodi. It protects against hanging and against using up
  memory. If somebody breaks out of the WebAssembly runtime itself, it does not protect the data of Nodi.
