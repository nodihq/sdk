# Window SDK

Import `connect` once per page. Link [the shared styles](ui.md) for the panel theme.
Call `ready()` after the first drawing. To change the desktop or other apps' windows, see [Panel plugins](panel.md).

```js
import { connect } from '/sdk/nodi.js';

const nodi = await connect();
nodi.ports.input('text', { element: field, onValue: ({ type, value, from }) => show(value) });
await nodi.ready();
```

## Page and window

See [Opening windows](#opening-windows) for tabs and titles, and [Window controls](#window-controls) for layout and close controls.

| Call | Meaning |
|---|---|
| `connect()` | Joins this page to its window. Once per page. |
| `nodi.ready()` | Shows the window's content. Call it after the first drawing. |
| `nodi.app` | `{ id, name, version }`. |
| `nodi.window` | `{ id, type, params }` of this window |
| `nodi.open(address, params?)` | Opens a [page in your plugin](navigation.md#addresses), including its Settings pages. The promise resolves without a value. |
| `nodi.window.onOpenPage(fn)` | Registers a [page handler](navigation.md#handling-requests-yourself) before `ready()`. A connected `<ui-pages>` does this for you. |
| `nodi.window.open(type, params?, { key }?)` | Opens a window of this app or returns to an existing one. Returns its ID, waiting for a new window's record to be saved even across a lost connection. |
| `nodi.window.getSession()`, `setSession(value)` | One JSON value per window (up to 256 KiB), local to this browser tab. Survives reload in sessionStorage, never synced. Returns `null` when absent or unavailable. Setting `null` or removing the window here or elsewhere clears it. |
| `nodi.window.onClose(fn)` | For `close: "ask"`, calls `fn()` when the user presses Close. Return `true` to remove the window or `false` to keep it. The answer for a single window is synchronous. See below for groups. Returns a function that unregisters the handler. |
| `nodi.window.onNavigate(fn)` | Calls `fn('back')` or `fn('forward')` on release of a mouse side button. Returns a function that ends the subscription. |
| `nodi.window.visible` | `false` when minimized or hidden by a panel plugin, when another tab of the group is current or when the browser shows another tab. A window behind others is visible. |
| `nodi.window.selected` | `true` while this window is the selected one (and uncovered for a plugin window). |
| `nodi.window.focus(element)` | Focuses `element` while this window is selected. Does nothing otherwise. |
| `nodi.window.subscribe(fn)` | Calls `fn(visible)` after a change. |
| `nodi.theme.mode` | `light` or `dark`. The SDK applies the mode and active [theme](themes.md) to the page. Most apps need nothing else. |
| `nodi.theme.subscribe(fn)` | Calls `fn(mode)` when light/dark mode, the active theme or user appearance settings change. Re-read computed CSS colors here if you draw on a `<canvas>`. |
| `nodi.notices.attach(content, restoreFocus?)` | Places notices beside the content in the window layout. |
| `nodi.notices.show({ kind, text, … })` | Adds a notice and returns a handle with `update(changes)` and `close()`. |
| `nodi.previewImage({ image, name, element? })` | [Previews one image](#image-preview) across the control panel. Resolves without a value when the preview closes. |
| `nodi.ports.output(name, { element })` | Returns `{ send(value), setAvailable(yes) }`. |
| `nodi.ports.input(name, { element, onValue, onDisconnect? })` | Calls `onValue({ type, value, from: { app, window, port } })`, and `onDisconnect({ from: { window, port } })` when a connection to this input is removed. |
| `nodi.data.get(key)`, `set(key, value)`, `remove(key)`, `list()` | The app's own data, shared by all its windows and devices. `list` returns keys. A change shows at once in all windows. The promises of `set` and `remove` settle when it is kept, which can take long without a connection, so an app does not wait for them before it goes on. |
| `nodi.data.subscribe(fn)` | Calls `fn({ key, value })` when another window or device changed something. |
| `nodi.data.device()` | Resolves to a name for this device, 32 hexadecimal digits, for keys that only this device writes. It is the same in all windows and after a restart, and different in every app. It is not the device ID and needs no permission. `UNAVAILABLE` if the panel has not reached Nodi since it was opened. |
| `nodi.call(operation, input, options?)` | Calls an operation of this plugin's own backend on this device. Short for `nodi.devices.call` with `capability: 'plugin.<id>'`, `version: 1` and no `device`. `input` is required. `options` may contain only `resource`, `timeout`, `prompt` and `signal`. |
| `nodi.page.get(key)`, `set(key, value)` | Values that all windows of this app on this page share. `null` removes one. They are in the memory of the panel only: not stored, not synced, not in the clipboard of the system, gone after a reload, and no other app can read them. |
| `nodi.page.subscribe(fn)` | Calls `fn({ key, value })` when another window changed something, with `null` for what was removed. |
| `nodi.menu.open({ x, y, items, files? })` | Shows a menu that the panel draws, after the user asked for it. Resolves to the `id` of the chosen entry, or to `null`. See [Menus](interaction.md#menus). |
| `nodi.menu.openText({ x, y, text, editable })` | Shows the text menu under the same conditions. Resolves to the action and, for Paste, the text or a denial. Resolves to `null` without a choice. See [Menus](interaction.md#menus). |
| `nodi.drag.source(element, options)` | Registers a drag source. `onStart` can include an `image` and a window to `open` on the desktop. Returns a function that ends registration. See [Dragging](interaction.md#dragging). |
| `nodi.drag.target(element, options)` | Lets the user drop something on `element`. Returns a function that ends that. See [Dragging](interaction.md#dragging). |

Every function that asks the panel for something returns a promise. `subscribe` returns a function
that ends the subscription.

A failure is a `NodiError`. Import `ErrorCode` from `/sdk/nodi.js` and compare `error.code`
with a constant such as `ErrorCode.NOT_FOUND`. See the [error code table](backends.md#error-codes).
Use `message` for diagnostics. An app writes its own text for the user.

## Window lifetime

The sandbox allows scripts, forms and fullscreen. In versions of Nodi newer than 0.1.2 it also allows
pointer lock, screen orientation lock, the Presentation API and `print()`. Use `<ui-dialog>` instead of
`alert()`, `confirm()` and `prompt()`, which some browsers block in a plugin window.
The page stays hidden until it is ready.
A window just opened here gets autoplay. A restored window or one from another computer needs a press
before `play()` succeeds. Minimizing hides the window and leaves it running.
A plugin window has no network access. The panel refuses navigation to another site. Use [a backend](backends.md) for network requests.

Plugin windows can run WebAssembly in versions of Nodi newer than 0.1.2.
Bundle the WebAssembly bytes in a JavaScript module because the window cannot use `fetch` to load
a `.wasm` file. The sandbox still blocks `eval` and `new Function`.

A frame can use bundled fonts and data URLs for fonts. To run a worker, put its source in a string
in a module and use `new Worker(URL.createObjectURL(blob))`. Workers inherit the network restrictions.
Bundle that source as a classic script, for example with `--format=iife` in esbuild. Chrome does not start
workers with `{ type: 'module' }` from a blob in a window, and its `error` event does not say why.
Call `requestFullscreen()` during a user action. The browser handles Esc.

Nodi serves package files at `/plugins/<hash>/…`. A new version has a new address. The launcher updates without a reload.
Disabling a plugin hides its windows. Enabling it brings them back. Disabling or removing it ends
its windows, two-way calls and copies at once.

A plugin run from a directory shares window records with the installed plugin. Its data stays separate.
Where the plugin is missing, including after the command ends, the windows are hidden.

## Focus

The first press on an unselected plugin window only selects it. The window cannot scroll before selection. This includes a right-click.
The panel covers unselected windows and the selected window while the launcher, port menu or admin
dialog has the keyboard. A covered window cannot receive clicks, Tab or screen reader focus.
If it takes the focus, the panel stops it and offers a reload. A load or ready timeout or navigation
to another page also stops the window. Use `nodi.window.focus(element)` only while selected.
Avoid `autofocus` and `element.focus()`. In Chromium, Ctrl+F can stop an unselected window by focusing
a match inside it.

## Opening windows

Use [`nodi.open`](navigation.md#addresses) for a page in the topmost window of a type.
Use `nodi.window.open` to supply window parameters or choose an instance by key.

**Opening by key.** For `multiple: true`, `nodi.window.open('album', { id }, { key: id })` reuses the window
of this app and type with that key, even at the 50-window limit. It keeps its position, size and original `params`.

A key is a well-formed string of 1 to 1024 UTF-16 units. An invalid key, a key on a single-instance window or an unknown option gives `BAD_REQUEST`.
With a key, missing or null `params` means `{}`.

- Only the user selects windows. `nodi.window.open` with a key from a selected window brings the target to the front without
  selecting it. From any other window it opens or restores the target behind the caller and leaves an open window
  and its current tab alone. A matching `key` keeps the original `params`, position and size.
- `nodi.window.openTab(params?)` opens the same type immediately to the right without taking selection and returns its ID.
  It requires `tabs: true` and takes no key.
- A window type with `tabs: true` can register `nodi.window.onNewTab(fn)` (preferably before `nodi.ready()`).
  The callback returns `params` or a promise for them. The subscription returns an unsubscribe function that leaves the declaration in place.
  First registration tells the panel to always show the tab bar with a `+` button on the right and short tab labels
  (the `title` part alone, or `device` when empty) for that plugin and window type. Clicking `+` asks the current tab
  for `params` and selects and focuses the new tab. Registering on a type without
  `tabs: true` is refused, and disabling, removing or changing the plugin version clears the declaration.
- `nodi.window.setTitle(title, { device }?)` sends the title and optional device name separately (each up to 200 UTF-16
  code units). The panel displays `device · title` in the window title, tooltips, screen-reader names, launcher list,
  menus, connections and notifications. If only one part is nonempty, the panel uses that part. If both are empty, it uses the default title.
- `nodi.window.focusTab()` moves keyboard focus to the active tab (or the title bar when no tab bar is shown) only
  while the window is selected and its frame has focus.

## Window controls

`nodi.window` controls this window. `await nodi.window.get(id)` gives you a handle for
another open window of this app. Use the ID returned by `nodi.window.open()`. Both handles have these controls:

| Call or property | Behavior |
|---|---|
| `startDrag(event)`, `startResize(edge, event)` | Call during a primary `pointerdown` in the app. The panel takes over when the pointer moves with the button held. Resize edges are `n`, `s`, `e`, `w`, `ne`, `nw`, `se`, `sw`. Outer desktop edges of snapped windows and all edges when maximized have no effect. Dragging uses the panel's snap previews. |
| `setBounds({ x, y, width, height })` | Moves and resizes in desktop CSS pixels. Omitted fields keep the free bounds of the window. The window becomes visible and unsnapped, and its minimum size applies within the available desktop. For a tab group, this changes the shared bounds. |
| `minimize()`, `maximize()`, `restore()`, `snap(zone)` | Change the displayed state. `restore()` shows the free rectangle. Snap zones are `left`, `right`, `full`, `top-left`, `top-right`, `bottom-left`, and `bottom-right`. |
| `setOnTop(on)`, `setFrame(frame)` | Change placement above other windows or choose a frame from the manifest values. In a tab group, the first changes the group and the second changes the individual tab's frame for when it leaves the group. |
| `openMenu({ x, y })` | Opens the panel's window menu at CSS pixel coordinates relative to the calling page. |
| `close()`, `remove()` | `close()` follows the window's close rule, like the title bar or launcher. `remove()` removes the window and its connections directly. |
| `bounds`, `state`, `onTop`, `frame`, `title`, `iconUrl`, `titlebar` | Read the displayed bounds, state (`normal`, `minimized`, `maximized`, `left`, `right`, `top-left`, `top-right`, `bottom-left`, or `bottom-right`), top placement, configured frame, display title, resolved app icon URL (`null` if none, reflecting any active theme override), and title bar state `{ buttons, centered, height, controls, icon, panelVisible }`. |
| `subscribeState(fn)` | Calls `fn({ bounds, state, onTop, frame, title, iconUrl, titlebar })` on changes. Read the handle for the initial state. Returns an unsubscribe function. A handle for another window receives `null` when that window goes away. |

An ID from another app or an unknown ID is refused. `setBounds`, `setOnTop`, `setFrame` and `restore`
leave selection and keyboard focus with the user. `resizable: false` disables edge gestures and keyboard
resizing. The plugin can still use `setBounds()`. The first press on an unselected plugin window only selects it,
so a drag started in that press does not move a window without a panel title bar.

Use `titlebar.window = nodi.window` to connect a `<ui-titlebar>`. It follows the panel's theme and
title bar settings—displaying the app icon (`iconUrl`) when `titlebar.icon` is true, placing and
ordering the buttons according to `titlebar.buttons` and `titlebar.controls`, centering the title
when `titlebar.centered` is true, and matching `titlebar.height`—and supplies drag, double-click,
right-click and keyboard window controls. It uses the window title unless given a `label` attribute.
Supply your own buttons in `slot="actions"`. Read `handle.titlebar.panelVisible` if you want to hide
your bar when the panel displays its title bar, including for groups. For a working example, see
[Window Controls](../examples/window-controls/README.md).

## Closing a window

With `"ask"`, the panel selects the window and gives it focus before calling its handler.
Return `false` to ask for confirmation in the window, then call `nodi.window.remove()` if the user agrees.
Without a handler or an answer within one second, or if the window is loading or failed, Close removes it.

**Closing a group.** With `tabs: true` and `close: "ask"`, closing a whole group calls
`fn({ phase: 'check' })` in each tab. Return `true` if idle, `false` or an activity name (a data key)
if busy. This check is synchronous and silent. Do no cleanup yet. One busy tab, preferably the current
one, then gets `fn({ phase: 'confirm', count, activities })` with the busy count and the activity names.
Ask once and return a promise that resolves to the user's answer. A refusal keeps all tabs. If the user
switches to another tab without answering, Close leads back to the question.
After approval, or if all are idle, `fn({ phase: 'commit' })` can clean up before removal.
Closing just one tab follows the ordinary single-window protocol.

## User actions

Treat `params`, shared data and port values as untrusted input. Any device can write them, even without
a grant. Check their form. Without a user action, read only what the window needs to display.
For a change such as running a command or writing a file, show what will happen and where. Wait for a
button press or key in that window. This also applies to restored windows and updates from a connection.

Use `nodi.devices.open` for two-way calls, including `exec`, `terminal` and `attach` of [`system.shell`](system.md#systemshell).
A window cannot open `read`, `write` or `copy` of `system.files` directly. Use `nodi.devices.copy` for copies
and `nodi.files.url` for media. Only the backend SDK can read device file bytes directly.

For most two-way calls the panel checks three conditions when the request arrives. The window must be
selected, its frame must have focus and the browser must report a press or a key from the user in
the last few seconds. Otherwise the call ends with `DENIED`, and no device is asked. A window that arrives from another
computer, or is there again after the page was loaded, has none of the three. The browser reports the press for the whole
page and not for one frame, and an app that takes the focus itself can use one that was meant for something else. The
check is therefore a second barrier against a mistake in an app. Wait for a trusted user action in your
own window before starting a command or terminal.

The panel skips all three checks for `system.shell` `attach` when you
[reconnect to an existing program](#reconnecting-to-a-command). See [Missing login](permissions.md#missing-login).

The panel applies the same checks to `nodi.files.open`, `nodi.devices.copy`, `mkdir`, `rename` and `remove` of `system.files` through
`nodi.devices.call`, `nodi.microphone.open`, `nodi.previewImage` and `nodi.openLink`. Only a plugin with `internet` may call `nodi.openLink`.
It opens at most one link per press or key, see [Links](#links). All of it is checked when the request arrives. An app that removes several files therefore sends all
requests in the handler of the one press, at most 200 of them. The panel holds them and has at most 4 under way at a
time for each window. Those that wait are dropped when the window is removed or fails, or when the app cancels them.

A window can open a two-way operation of its own backend with `effects: false` without a press.

Choosing from a menu and dropping something on a window count as a press. The panel selects the
window and gives it focus first. The panel and SDK each wait up to 200 ms for focus.

- The browser forgets a press after about 5 seconds, and letting go of the mouse is none. A drag can take longer. The panel has seen the
  release itself, so it notes it: for 5 seconds after a drop, the third condition is met for the window that got it, and for no other.
- A menu that ends without a choice and a drag that is canceled are no press. The press before them still counts until the browser forgets it,
  as it would without them.
- A drop from outside of the browser is a press in the window that got it, like any drop. The file manager still has the focus of the
  computer then, and Firefox reports no press at all. So for the 5 seconds after such a drop, the second condition is met if the frame has the
  focus **within the page**, also when the browser itself has none. That holds for one call only: the first `nodi.devices.copy` with the
  `files` of this drop. Another call, another ID, and `Continue` or `Replace`, which the user presses, follow the usual conditions.
  What counts is the event `drop` on the panel's own layer, made by the browser (`isTrusted`).

## Links

Call `nodi.openLink` during a [user action](#user-actions). It needs the `internet` permission.

```js
await nodi.openLink('https://example.com/');
await nodi.openLink('https://example.com/login', { size: { width: 480, height: 640 } });
await nodi.openLink('vscode://file/home/me/notes.txt');
```

An `http` or `https` page opens in a new browser tab. With `size`, in CSS pixels, it opens in a separate window.
The page gets no `window.opener`.

In versions of Nodi newer than 0.1.2, other links such as `mailto:`, `vscode:` or `steam:` open in the program for
them on the computer with the browser. `size` is for web pages only and is also newer than 0.1.2. The browser may ask
the user first. Nothing happens if no program handles the link. Your plugin cannot find out whether a program
opened, so do not report success.

A `javascript:` address is refused with `BAD_REQUEST`.

## Image preview

Call `nodi.previewImage` during a [user action](#user-actions) in the selected, focused window.
For example, let the user choose an image and press **Preview**.

```html
<input id="photo" type="file" accept="image/*" aria-label="Photo">
<button id="preview" type="button">Preview</button>
```

```js
document.querySelector('#preview').onclick = async () => {
  const file = document.querySelector('#photo').files[0];
  if (file) await nodi.previewImage({ image: file, name: file.name });
};
```

Pass a `Blob` (including a `File`) as `image`. To load it after the preview opens, pass a function
that returns a `Blob` or `Promise<Blob>`. A URL such as the result of `nodi.files.url` is invalid.
The panel uses `name` for display and download. Give one nonempty filename of at most 1024
UTF-8 bytes. It cannot be `.` or `..` or contain `/`, `\`, line breaks or control characters.
Pass a thumbnail element as `element` to animate the preview from and back to it when visible.

The user can zoom, drag an enlarged image, rotate it clockwise or press the percentage to fit
it to the window. **Download** saves the original. **Copy**, when available, copies the original
image as PNG. Esc closes the preview and returns focus to the window. Closing or minimizing
the window also closes its preview.

Invalid or extra options give `BAD_REQUEST`. The panel returns `DENIED` if the window is hidden,
the user action checks fail or an admin dialog is open. An active preview, menu or drag gives
`BUSY`. If the loader fails or returns a value other than a `Blob`, the preview shows
**Cannot open this image.** The same happens if the browser cannot display the image.
In both cases the promise resolves when the preview closes.

## Device calls

See [Files](files.md) for media, downloads, opening and copying files, [Permissions](permissions.md) for access checks
and [System capabilities](system.md) for operation inputs and outputs. Listing devices requires the `devices` permission.
The version is the last known Nodi version or `null`. The upgrade status is `null` when there is none.

| Call | Meaning |
|---|---|
| `nodi.openLink(url, { size }?)` | Asks the control panel to open a link in the browser or in another program, at most once per press or key, see [Links](#links) and [User actions](#user-actions). Only plugins with `internet` may call it. |
| `nodi.microphone.open()` | Opens the default microphone after a press in a plugin window. Returns `mic` with the sample rate in Hz (`rate`) and channel count (`channels`). |
| `mic.read()` | Resolves to the next `Int16Array` of interleaved PCM samples, or `null` when capture ends. |
| `mic.close()` | Stops capture and discards unread samples. Safe to call again. |
| `nodi.devices.list()` | Devices with `id`, `name`, `self`, `online`, `route`, `version` and `upgrade`. See [Backends](backends.md#calls-and-limits). |
| `nodi.devices.subscribe(fn)` | Calls `fn(devices)` after a change. |
| `nodi.devices.call({ device?, capability, version, operation, resource?, input?, timeout?, prompt?, signal? })` | Runs an operation on a device and resolves to its output. Without `device` it runs on this device without needing `devices` permission. `null` or `""` is `BAD_REQUEST`. `timeout` is in milliseconds, 30000 by default. With `prompt: false` the user is never asked for an admin login for this call. It ends with `DENIED` instead. That is for calls that the user did not start. `prompt` defaults to `true` where the panel [can ask for a login](permissions.md#missing-login). |
| `nodi.devices.open({ device?, capability, version, operation, input?, timeout?, signal? })` | Opens a two-way call. See [User actions](#user-actions). Without `device` it runs on this device without needing `devices` permission. Resolves to a connection once the operation has started. `timeout` counts only until then. |
| `connection.output` | The JSON output, which comes before the bytes. |
| `connection.read()` | The next bytes as a `Uint8Array`, or `null` when the operation succeeded and there are no more. Rejects if it failed, after everything that came before. One `read` at a time. |
| `connection.write(bytes)` | Resolves when all of them are on their way. It waits while the device takes none. Rejects once the call is over. `read` then says why. |
| `connection.end()` | There is no more input. |
| `connection.close()` | Cancels the call if it still runs. Safe to call again. See [Keeping a program running](system.md#keeping-a-program-running). |

**Two-way calls.** Call `read` again after processing the previous bytes. The device waits. A window has at most 256 KiB waiting, or 2 MiB for an operation that moves large data. When the user removes the window, the app fails, or the page is left, all its connections are
closed. If another device removes the window, it stays until its calls have ended. Disabling or removing
the plugin ends them immediately.

In a device call, `resource` is an absolute path such as `/photos/2026`, and leaving it out means `/`,
which is everything. It has at most 512 bytes as UTF-8, no empty, `.` or `..` segments, no backslashes and
no control characters. `input` has at most 1 MiB as JSON. `timeout` is a whole number of milliseconds, at
least 1, at most 24 hours, and 30000 by default.

The panel may ask for an admin login before starting the clock. See [Missing login](permissions.md#missing-login).
`CANCELED` then means that the user declined. An app offers a way to try again. It repeats a call by itself
only if the operation changes nothing, with `prompt: false`, and only while the window is visible.
For an interrupted shell connection, see [Reconnecting to a program](system.md#reconnecting-to-a-program).

The panel asks for a local login in the admin dialog. It shows what requested the login and on which
device. The user chooses `Continue` and enters the admin password in the input window.
If the login missing is on another device, the window shows a line below the title bar naming that device. No dialog and no link
is shown for it. A plugin window stays mounted while the dialog or its small password input window is open, and a waiting call is
sent again once when the login succeeds. The password is typed only in the top-level input window opened by the panel, so plugin
focus calls cannot reach that field. While the admin dialog is open, `nodi.openLink` is refused without opening a tab or a new
window, and the panel refuses other paths that could move the keyboard to a plugin page.

### Reconnecting to a command

Pass `follow` the original device ID and the connection from an `exec` opened with
[`keepRunning: true`](system.md#keeping-a-program-running). Call it before the first read.
Supply a `write(kind, bytes)` function for [shell output](system.md#shell-bytes) and a
`waitForTarget(device)` function that waits before each attempt. The result is the exit code.

```js
import { connect, ErrorCode, NodiError } from "/sdk/nodi.js";

const nodi = await connect();

async function follow(device, connection, write, waitForTarget) {
  const { program } = connection.output;
  let received = 0;
  for (;;) {
    let pending = new Uint8Array();
    try {
      for (;;) {
        let chunk;
        try {
          chunk = await connection.read();
        } catch (error) {
          if (error instanceof NodiError &&
              (error.code === ErrorCode.UNAVAILABLE || error.code === ErrorCode.UPGRADING)) break;
          throw error;
        }
        if (chunk === null) throw new Error("Missing exit code");
        const bytes = new Uint8Array(pending.length + chunk.length);
        bytes.set(pending);
        bytes.set(chunk, pending.length);
        const view = new DataView(bytes.buffer);
        let at = 0;
        while (at + 5 <= bytes.length) {
          const kind = bytes[at];
          const size = view.getUint32(at + 1);
          if (size === 0 || size > 16384) throw new Error("Invalid message size");
          const end = at + 5 + size;
          if (end > bytes.length) break;
          if (kind === 5 && size === 4) return view.getUint32(at + 5);
          if (kind !== 3 && kind !== 4) throw new Error("Invalid output message");
          await write(kind, bytes.subarray(at + 5, end));
          received += size;
          at = end;
        }
        pending = bytes.slice(at);
      }
    } finally {
      connection.close();
    }

    for (;;) {
      await waitForTarget(device);
      try {
        connection = await nodi.devices.open({
          device, capability: "system.shell", version: 1, operation: "attach",
          input: { program, received },
        });
        received = connection.output.offset;
        break;
      } catch (error) {
        if (!(error instanceof NodiError)) throw error;
        if (error.code !== ErrorCode.UNAVAILABLE && error.code !== ErrorCode.TIMEOUT &&
            error.code !== ErrorCode.UPGRADING) throw error;
      }
    }
  }
}
```

## Microphone

Set `"microphone": true` in `permissions` and call `open()` from a click or key handler in the
selected, focused window. The panel checks the plugin's permission even if the browser already granted the
panel access. The browser may ask the user before opening its default microphone.

```js
const mic = await nodi.microphone.open();
try {
  for (let chunk; (chunk = await mic.read()); ) {
    consume(chunk, mic.rate, mic.channels);
  }
} finally {
  mic.close();
}
```

`rate` is the sample rate in Hz. Each `Int16Array` holds `Math.round(mic.rate / 50)` frames (about 20 ms) of signed 16-bit PCM with interleaved channels.
When 50 chunks (about one second) are waiting, each new chunk replaces the oldest. Call `mic.close()` to stop.
After capture ends, including when the user revokes access or unplugs the microphone, `read()` returns `null`.

Missing permission, a missing user action or a refusal by the user gives `DENIED`.
No microphone gives `NOT_FOUND`. An unsupported browser or a panel outside a secure context (HTTPS or
localhost) gives `UNAVAILABLE`. The 30-second startup timeout begins after the browser grants access.
Losing focus to the prompt does not cancel the request.

Closing or reloading the window, disabling or replacing the plugin, or losing the window on disconnect
stops its tracks and closes its audio context. Other windows keep recording. A late grant for a closed
window is released at once. If the track ends, including on revocation or unplugging, pending and later
reads resolve to `null`.

## Ports

A port carries a current value, not a queue of events. A new connection receives the last
value at once. A value sent before `ready()` is kept and passed on as soon as the window is ready.
Sending the value that is already there does nothing, so two apps connected in a circle come to rest.
When values arrive faster than 20 a second, only the newest is passed on.

| Type | Value |
|---|---|
| `text` | a string |
| `number` | a finite number |
| `boolean` | `true` or `false` |
| `time` | a UTC time such as `2026-12-22T08:30:00.000Z` |
| `device` | `{ id, name }` |
| `<app>/<name>` | any JSON. Defined by that app |

Nothing is converted: an input receives exactly what was sent, with its type.

`element` is what the port belongs to. The SDK reports its vertical position, and the panel draws the
port on the window's edge at that height: inputs on the left, outputs on the right. An element that is
scrolled out of view keeps its port at the nearest end of the edge.

`setAvailable(false)` marks an output unavailable, for example while its device is
offline. Its connections are shown as broken and the last value is forgotten.

`onDisconnect` runs when the user removes a connection, also in another browser, or removes the window it came
from. It does not run when the other window is only not loaded or its output is not available. An input can have
several connections, so compare `from` with that of the value in use. A window that is not ready misses it.

## Limits

Window parameters have at most 4 KiB as JSON. Window SDK values have at most 64 levels of JSON nesting. A port value has at most 64 KiB as JSON. See [Data](data.md) for keys and size limits.

A plugin has at most 50 windows, and a window at most 64 requests
in progress. A `set` is in progress until its value is kept, so an app that saves while the user types
waits for one save before it sends the next. Otherwise it would soon get `BUSY` without a connection.
Calls of `mkdir`, `rename` and `remove` of `system.files` do not count among the 64. A window has at most 200 of them, those that wait included.
