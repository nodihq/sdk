# Panel plugins

A panel plugin runs in the Control Panel page. It can add a desktop button, change the way windows
move or run a script inside an app. Only install one you trust with [the whole panel](permissions.md#changing-the-control-panel).

## A desktop button

Make a directory called `clock-button`. Put these three files in it.

**`manifest.json`**

```json
{
  "$schema": "https://raw.githubusercontent.com/nodihq/sdk/main/schema/manifest.json",
  "schema": 1,
  "id": "example.clock-button",
  "name": "Clock Button",
  "description": "Opens Clock from the desktop.",
  "version": "1.0.0",
  "icon": "icon.svg",
  "windows": {},
  "backend": null,
  "panel": { "script": "panel.js" },
  "permissions": {
    "panel": true,
    "devices": false,
    "internet": false,
    "systemAccess": "none",
    "capabilities": []
  }
}
```

**`icon.svg`**

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="48" height="48" viewBox="0 0 48 48">
  <circle cx="24" cy="24" r="22" fill="#2458a6"/>
  <path d="M24 9v15l10 6" fill="none" stroke="white" stroke-width="4"/>
</svg>
```

**`panel.js`**

```js
export default function (panel) {
  if (panel.view !== 'desktop') return;
  const layer = panel.desktop.addLayer();
  const button = document.createElement('ui-button');
  button.textContent = 'Open Clock';
  button.style.margin = '16px';
  button.onclick = () => panel.apps.open('clock');
  layer.element.append(button);
}
```

Start Nodi on a device in a network. Open the Control Panel. Run these commands from the parent
directory and enter the admin password when asked.

```sh
nodi plugin pack clock-button -o clock-button.zip
nodi plugin install clock-button.zip
```

Choose **Refresh** in the panel. Click **Open Clock** at the top left of the desktop.
This plugin has no window of its own, so it has no launcher entry.
While editing, run [`nodi plugin dev clock-button`](commands.md#development-mode) and refresh after each change.

## If the panel stops working

Open the same panel at `/?panel-plugins=off`. If the address already has a query, add
`&panel-plugins=off` before any `#`. This also works with `window=`. The page says
`Panel plugins are off on this page.` Only this page skips panel scripts and styles.

Open **Plugins** from the launcher. Disable or remove the broken plugin, then click **Turn on**
to reload without the parameter. For a development plugin, stop `dev` with Ctrl+C.
Reload other open panel tabs too. You can also [disable a plugin from the command line](commands.md#commands).

## Entry point

[Declare the module and optional style sheet](package.md#panel) in the manifest.
Export a function as the default. It receives `panel` once per page load. It may be async.
The panel already has the [UI components](ui.md#components). There is no need to call `connect` or `ready`.

- `panel.plugin` is `{ id, name, version }` from the manifest.
- `panel.view` is `'desktop'` or `'window'`. In a separate browser tab for one window, only that
  window is present. There is no launcher, wire display or desktop context menu. Registrations
  for those have no effect. Check the view before adding desktop controls.
- `panel.url(path)` returns the address of a file in this version of the package. Start at the
  package root, without a leading slash. Save the path and make a fresh URL after a reload.

The following snippets go **inside** `export default async function (panel) { … }`, one at a time,
unless a file is named. Try them on the desktop with the package above.

```js
console.log(panel.plugin.name, panel.view, panel.url('icon.svg'));
```

The panel starts loading packages in ID order. Each starts as soon as its module and style sheet
are ready. The entry functions can finish in any order. Apps load meanwhile. The desktop shows
only its background color until all entries finish or one second passes. Late changes still apply.
Restore local layout in the entry function to avoid a flash of the old layout.

The browser console and **Plugins** show load and entry errors and errors in callbacks invoked by
the panel. Errors belong to this page. A failed callback leaves the plugin running. Handle errors
in your own event listeners. Reload to try again.

After installation, upgrade, enable, disable or removal, choose **Refresh** when the panel asks.
The old script and styles can keep working in the page until then. When the package changes or
goes away, its data and device calls stop. Its drag registrations, file URLs and dropped files
also expire.

## Using the API

- See [Apps and windows](panel-windows.md) for window groups, layout, title bars, scripts in apps,
  shortcuts and animations.
- See [Desktop](panel-desktop.md) for layers, reserved space, wallpaper, Settings, menus, the
  launcher, wires and notifications.
- [Data and files](#data-and-files) and [dragging](#dragging) cover the parts shared with window pages.

A subscription returns a function. Call it to stop listening. Read the initial value yourself
unless the method says otherwise. A registration returns a handle with `remove()`. Removing it twice
is safe. When several plugins replace one thing, the last registration wins. Removing it restores
the previous one. Additions can coexist. Removing a registration does not undo actions it already took.

Controls, callbacks and visual changes belong to this page. The panel syncs window records,
connections, built-in wallpaper choices and plugin data across browsers. Hiding a window, placing
it with `place` and setting an image wallpaper last only on this page. Keep a local choice in
memory or in `sessionStorage` under a key that includes the plugin ID if it must survive a reload.

## Data and files

Use the following window APIs with `panel` in place of `nodi`. The arguments, results and errors
are the same except as noted here.

- [`panel.data`, `panel.call` and `panel.theme`](windows.md#page-and-window). The plugin and its
  windows share [data](data.md). A subscription sees writes by others, including the plugin's
  windows. It does not echo your own writes. `panel.call` calls this plugin's local backend.
- [`panel.devices`](windows.md#device-calls) and [`panel.files`](files.md). Use the plugin's own
  [permissions](permissions.md#calls). Nodi can ask for an admin login.
- For calls that require a [user action](windows.md#user-actions), make the call from a click or key
  on your panel control. The browser must have the panel page focused, with focus outside app frames
  and a recent user action. Use panel coordinates for `files.open` with `choose`.

To list files on the desktop, set `devices` to `true`, `systemAccess` to `"login"` and
`capabilities` to `[{ "name": "system.files", "version": 1, "operations": ["list"] }]`.
Turn on System access on the target device. This example lists the first page of a `Documents`
folder under the local home directory. Double-click a file to open it. Use a directory that exists.
An installed app must list the file's extension in [`opens`](package.md#windows). Otherwise `files.open` returns `null`.

```js
const { id: device } = (await panel.devices.list()).find(d => d.self);
const { path, entries } = await panel.devices.call({
  device, capability: 'system.files', version: 1, operation: 'list',
  input: { path: 'Documents' },
});
const layer = panel.desktop.addLayer();
const slash = path.startsWith('/') ? '/' : '\\';
for (const entry of entries) {
  if (entry.kind !== 'file' || typeof entry.name !== 'string') continue;
  const button = document.createElement('button');
  button.textContent = entry.name;
  button.ondblclick = async () => {
    const open = [{ device, path: path + slash + entry.name }];
    const id = await panel.files.open({ open });
    if (!id) console.log('No file opened');
  };
  layer.element.append(button);
}
```

Use the device's ID even for local files. To show a folder in Files, call
[`panel.apps.openFolder({ device, path })`](panel-windows.md#apps).
See [directory pages and byte names](system.md#metadata-and-changes), [file associations and path
limits](files.md#opening-files) and [right-click menus](panel-desktop.md#menus).

## Dragging

Use `panel.drag.source(element, options)` and `panel.drag.target(element, options)` as for
[dragging between windows](interaction.md#dragging). Both return functions that unregister them.
Drag the first button onto the second.

```js
const layer = panel.desktop.addLayer();
const source = document.createElement('button');
const target = document.createElement('button');
source.textContent = 'Drag me';
target.textContent = 'Drop here';
layer.element.append(source, target);
const stopSource = panel.drag.source(source, {
  onStart: () => ({ type: 'text', value: 'Hello', count: 1, label: 'Greeting' }),
});
const stopTarget = panel.drag.target(target, {
  accepts: ['text'],
  onOver: () => ({ copy: 'Show greeting' }),
  onDrop: ({ value, from }) => {
    target.textContent = value;
    console.log(from.window);
  },
});
```

- Coordinates are relative to the panel page. A panel target does not activate a window or
  draw a window border. `scroll` and `tab` have no effect.
- When a panel plugin is the source, `from.window` is `"panel:<plugin ID>"`. It identifies the
  plugin and does not refer to a window.
- A registered target whose `accepts` omits the type lets the panel check what's underneath.
  Returning `null` from `onOver` declines a drop on a matching target.
- Files uses the type `files/entries` with the value `{ device, paths }`. Offer or accept the same to exchange
  files with it. Before copying, check [`from.files`](interaction.md#dragging), then call
  [`panel.devices.copy`](files.md#copies) with `from: { device, paths }`.
- For `browser-files`, only the recipient of that drop can use its ID. Use
  [`panel.files.dropped(value.files)`](files.md#dropped-files) to read it or
  [`panel.devices.copy`](files.md#copies) with `from: { files: value.files }` to copy it.
  The same permissions, `onReading` callback and [user action rules](windows.md#user-actions)
  apply. Another plugin or a different window cannot use the ID.

## Styles and network access

Use the manifest style sheet, individual `element.style` properties or `adoptedStyleSheets`.
The panel blocks inline `<style>` blocks and `style="…"` in HTML. Scope your selectors to your own
elements. The style sheet applies to the whole panel. App frames need [their own styles](panel-windows.md#scripts-in-apps).

Bundle scripts, styles, fonts and media. The panel allows data URLs for fonts and images, blob URLs
for images and media, and HTTPS images. You cannot fetch outside URLs or open external WebSockets
directly, even with `internet`. Use [your backend](backends.md#internet-access) for network requests.

Scripts in the Control Panel cannot run WebAssembly. If you need it, run it in a
[plugin window](windows.md#window-lifetime).

## Unstable APIs

`panel.unstable` exposes objects the panel uses itself. **They may change or disappear at any time.**
The same applies to DOM structure and CSS selectors for parts such as tab strips, port dots and menus.

```js
console.log(Object.keys(panel.unstable));
```

The current names are `store`, `node`, `registry`, `host`, `appViews`, `windowManager`, `launcher`,
`connections`, `ports`, `router`, `desktopNotices`, `noticeHistory`, `browserNotices`, `menus`,
`contextMenu`, `drags`, `theme` and `devices`. In a single-window tab, `launcher` and `connections` are `null`.
