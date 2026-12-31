# Commands and development

## Create a project

```sh
nodi plugin create
```

Enter your GitHub account and a lowercase plugin name. Choose a template by name or number.
The `javascript`, `go` and `native` templates also ask `Include a window? (Y/n)`.
Press Enter to include it or type `n` to omit it. Only these templates accept `--no-window`.
Use `-y` to accept all remaining defaults (`example.my-plugin`, `window` and a window when optional).
Without a terminal, use `-y` or supply the ID, template and `--no-window` when the window is optional.
Nodi downloads the templates from the `main` branch of [nodihq/sdk](https://github.com/nodihq/sdk).
You can create a project while Nodi is stopped.

| Template | Project |
|---|---|
| `window` | A window only |
| `javascript` | A JavaScript backend |
| `go` | A Go backend compiled to WebAssembly |
| `native` | A native Go program for all five supported platforms |
| `theme` | A light and a dark theme |
| `panel` | A desktop button in the Control Panel |

Choose `javascript` or `go` when the [sandbox](backends.md#sandbox-limits) is enough for your backend.
The backend can use only what the SDK offers. The same package runs on every supported system.

Choose [`native`](native.md) when your backend needs more than the sandbox allows.
A native backend is an ordinary program with the rights of the user who runs Nodi.
It needs a separate build for each system and processor. Once installed, it runs only on devices
with System access on.

For example, these commands create and run a Go plugin on a device in a network.

```sh
nodi plugin create Acme.my-photos --template go -y
cd my-photos
go run build.go
nodi plugin dev my-photos
```

The new directory must not already exist. It contains the editor files, a [release workflow](publishing.md)
and a directory of the same name for the plugin. Only pass the inner directory to `dev` and `pack`.
The example sets the ID to `acme.my-photos` and the display name to **My Photos**.
Edit the name in `my-photos/manifest.json`. For `go` and `native`, run `go run build.go`
from the project root after each change to the Go code.

To try just the backend, use `nodi plugin create Acme.my-photos --template go --no-window`
as the first command instead. Keep `dev` running and open another terminal on the same device.
When `nodi plugin list` shows `ready`, call the operation and enter the admin password if asked.

```sh
nodi call . plugin.acme.my-photos@1 greet '{}'
```

The response includes `Hello from WebAssembly.` Each backend's README includes its own command and result.

## Commands

```
nodi plugin create [ID] [--template NAME] [--no-window] [-y]  Create a plugin project
nodi plugin pack DIRECTORY [-o FILE]                Make a package from a directory
nodi plugin install FILE                            Install or upgrade a plugin on all devices
nodi plugin list                                    List the installed plugins
nodi plugin enable PLUGIN                           Enable a plugin on all devices
nodi plugin disable PLUGIN                          Disable a plugin on all devices
nodi plugin remove PLUGIN [--data]                  Remove a plugin from all devices
nodi plugin dev DIRECTORY                           Run a plugin from a directory on this device
```

`install`, `enable`, `disable` and `remove` ask for the
password every time. `PLUGIN` is the ID, or the name if only one has it.
`pack` checks the manifest, referenced files and archive limits, leaves out names that begin with a dot and `__MACOSX/`, and writes
`<last word of the ID>-<version>.zip` in the current directory unless `-o FILE` is given. An existing file is not
overwritten, and the package cannot be written into the plugin directory. Choose another place with `-o`.
To [publish a plugin](publishing.md), use `-o` to include the full ID in the zip name.

```
$ nodi plugin list
PLUGIN     ID            VERSION  HERE
Backup     acme.backup   2.0.0    failed: it used too much memory
Old Notes  acme.notes    1.0.0    disabled
Photos     acme.photos   1.2.0    ready
Scanner    acme.scanner  1.0.0    not for this system
Tags       acme.tags     0.4.1    getting the package
```

`HERE` is about this device: `ready`, `getting the package`, `preparing`, `failed: …`, `disabled`, `system access is off`,
`needs a newer nodi`, `not for this system`.
When a local package needs preparation, the plugin shows `preparing` while Nodi prepares the installed
version. A backend that starts on activation reaches `ready` after startup.

With `--json`, `list` gives `id`, `name`, `description`, `author`, `category`, `needs`, `icon`, `readme`,
`version`, `hash`, `package`, `enabled`, `native`, `permissions`, `uses`, `state`, `error` and (when declared) `themes`
(an array of `{ id, name, mode }` objects, `light` first then `dark` in manifest array order) for each plugin.
`native` is true for a native plugin. `package` is the hash served by this device, or empty when the package is unavailable
or the plugin is disabled. `pack` gives `{ file, hash, size }`, `install` gives the offer, and the other commands give `{}`.

Examples of errors

- `photos.zip is not a plugin: it has no manifest.json at the top`
- `the package is not valid: "backend/con.js" cannot be a file name on Windows`
- `the package is not valid: "id" in manifest.json is reserved`
- `the package is not valid: "permissions.capabilities[0].name" in manifest.json uses system.files without asking for system access`
- `this plugin needs a newer nodi`
- `no plugin acme.photos is installed`
- `this device is in no network. Create one with nodi init or join one with nodi join.`
- `At most 64 plugins can be installed. Remove one first.`

## Installing

A network has at most 64 installed plugins. An upgrade can replace a newer version or a package with
the same version. A disabled plugin stays disabled after an upgrade. Only one package can
wait for confirmation. A new one replaces it. The old offer then gives
`the package is no longer available. Choose the file again.`

A package waits for up to 10 minutes. A wrong password keeps it for another try. An upload with no data
for 30 seconds ends. A second upload at the same time gives `BUSY`.

Open `Plugins` from the launcher to see built-in apps and installed plugins. `Install plugin`, `Enable`, `Disable` and
`Remove` open the admin dialog. The password is entered in its small input window. `Try again` retries a failed plugin locally without an admin password.

Before installation the admin dialog groups the name, version, description, author, category and optional introduction
under `From the plugin`. A long introduction scrolls by mouse or keyboard inside a region up to 320 px tall.
Both the admin dialog and `nodi plugin install` show `Unknown` for a missing or empty author and `Other` for a missing or empty category.
Outside that box Nodi lists the ID, `Permissions` (`None` for no permissions), requirements and dependencies.
New permissions are marked `New`. Choose `Allow and install`, then confirm with `Install` in the input window.
The plugin is installed on every device, including devices that join later.

For a [panel plugin](panel.md), refresh open panel pages after installation, upgrade, enable,
disable or removal. If you cannot use the panel, [open it with panel plugins off](panel.md#if-the-panel-stops-working).

When the package is native and System access is off here, the page shows
`System access is off on this device.`

### Command line

```
$ nodi plugin install photos-1.2.0.zip
From the plugin:
  Photos 1.2.0
  Finds photos on all devices.
  Author: Acme
  Category: Media

Plugin ID          acme.photos
Permissions        read device information
                   use system access while the admin is logged in:
                   files, terminals and commands on devices where it is on
Uses               acme.tags (not installed)
Admin password:
Installed Photos 1.2.0.
```

- An upgrade begins with `Replaces Photos 1.1.0.` and marks what is new: `Permissions (new)`. An older version says `Replaces the newer Photos 1.3.0.`
  Other content under the same number says `Replaces Photos 1.2.0, which has the same version but other content.`
- Without permissions it says `Permissions        none`.
- When the package declares [themes](themes.md), `From the plugin:` includes a `Themes:` line listing each theme's name and mode, `light` first and then `dark` in manifest array order (for example, `Themes: Paper Day (light), Paper Night (dark)`).
- A native plugin's permissions include `do everything that you can on devices where System access is on`. The CLI also
  shows `Needs` when the plugin declares requirements and `System access is off on this device.` when the local switch is off.
- `-p` supplies the admin password and prints the same summary. With `--json` the output is the offer.

## Development mode

`nodi plugin dev DIRECTORY` runs until Ctrl+C or until Nodi ends. It prints the name, version, ID and
permissions at the start, the same way as `install`, then the log and errors of the plugin. An installed plugin with
the same ID is stopped on this device meanwhile. Its data and timers stay as they are, and it runs again when the
command ends. Only one command at a time can develop a given ID.

For a [panel plugin](panel.md), open the panel on the device running `dev`. When the panel says
`Refresh to apply plugin changes.`, click **Refresh**. This also applies after editing only a script
or style sheet, without changing the version. The panel does not reload itself. Refresh again
after stopping `dev`. Look in **Plugins** and the browser console for errors on this page.

- It watches the directory by file size, modification time and mode, and packs the directory after about 300 ms
  without a change. It skips the same names as `pack`, and a file written under a temporary name and renamed is seen.
  The next scan waits at least 150 ms and at least ten times as long as the previous scan took.
  A failed build prints an error and the previous version keeps running. Fixing them starts a new version
  without the failure count of earlier attempts. Calls in progress end with `UNAVAILABLE`.
- Other devices do not see the development plugin. Its calls to them go out as calls of this
  device, and need an admin login here. For a window call the panel prompts for login and retries
  once after login. If prompts are disabled or the retry still needs a login, the window gets
  `DENIED`. Canceling the dialog gives `CANCELED`. A backend gets `LOGIN_REQUIRED`.
  See [Missing login](permissions.md#missing-login). `dev` asks for a login if the manifest has permissions and there is none, at the start or
  on a rebuild. On this device the permissions of the manifest hold as if it were installed.
- When a rebuild adds permissions, it prints them and starts the new version at once.
- A change of the manifest ID ends the old connection and starts a new one with the new ID.
- A native plugin in development mode runs even while System access is off.
- Development data is kept across rebuilds in one session and deleted when the command ends (see [Data](data.md)).
- A log line keeps its newlines. Following lines are indented by two spaces. Tabs, carriage returns and other control
  characters, including direction controls, are escaped.
- With `--json`, each update is one line `{ id, name, version, hash, newPermissions }`, each log line is one line
  `{ plugin, level, text }`, and errors go to standard error with a code and message. An update line is printed at the
  start and when a rebuild adds permissions.

Calls from another device to the development plugin get `UNAVAILABLE`. For calls that start here,
Nodi checks the whole chain against the development permissions before sending a call to another device.
The target sees a call from this device with its admin login. If an incoming chain names the plugin,
the installed version's permissions apply.
