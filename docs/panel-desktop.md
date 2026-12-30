# Desktop

Try each example separately in the [panel entry function](panel.md#entry-point) on the desktop.
Use an async function for examples with `await`. All coordinates and sizes are in CSS pixels.

## Layers and space

```js
const layer = panel.desktop.addLayer({ above: true });
const space = panel.desktop.reserve({ bottom: 40 });
const button = document.createElement('ui-button');
Object.assign(button.style, { position: 'absolute', bottom: '4px', left: '8px' });
layer.element.append(button);
function resize() {
  const { width, height } = panel.desktop.workArea;
  button.textContent = width + ' × ' + height;
}
resize();
const stop = panel.desktop.subscribe(resize);
button.onclick = () => {
  stop();
  space.remove();
  layer.remove();
};
```

Maximize a window. It leaves room for the button. Press the button to give the space back.

- `panel.desktop.addLayer()` puts a full-size layer below windows and wires.
  `addLayer({ above: true })` puts it above them and below menus and dialogs.
  Append children to the returned `element`. Only the children take pointer events.
  `remove()` removes the layer and all its children.
- `panel.desktop.reserve({ top?, right?, bottom?, left? })` reserves edge widths.
  Values round to whole pixels. Negative values count as zero. Reservations add up.
  `update(changes)` changes the supplied edges. Set an edge to zero to release it.
  `remove()` releases the whole reservation. Removing a layer does not release space.
- `panel.desktop.bounds` is the whole desktop. `panel.desktop.workArea` is what remains,
  at least one pixel on each axis. Both give `{ x, y, width, height }`.
  `panel.desktop.subscribe(fn)` calls `fn()` when either changes. Read both again.
- Maximized and snapped windows and the initial positions of new windows use the work area.
  The user can still move a window over a reservation. These layers and reservations are local.

**Leave empty space clickable.** Direct children of a layer receive pointer events by default.
A full-screen container or canvas blocks the desktop context menu and drops on empty space.
Set `pointer-events: none` on the container or canvas and `pointer-events: auto` on the icons
that should respond to clicks and [drops](panel.md#dragging).

## Wallpaper

This example uses the icon from the starter package as a tile. It remembers the choice for the
next load. To try it, right-click the desktop and choose **Tile clocks**.

```js
function tile() {
  panel.desktop.setWallpaper({
    image: panel.url('icon.svg'), fit: 'tile',
    onUserChange: () => panel.data.remove('tile'),
  });
}
if (await panel.data.get('tile') === true) tile();
panel.menus.change('desktop', items => [
  ...items,
  { label: 'Tile clocks', onClick() {
    tile();
    return panel.data.set('tile', true);
  } },
]);
```

- `panel.desktop.wallpaper` returns:
  - `{ name }` for built-in wallpapers (`mist`, `sand`, `meadow` or `paper`);
  - `{ name, image, fit, x, y, zoom }` for `theme` and `upload`, where `image` is a URL or `null`
    (when the active theme has no wallpaper image or an uploaded image has not arrived on this
    device yet; for `theme`, `x` and `y` are `0.5` and `zoom` is `1`);
  - `{ image, fit }` (with no `name`) when a panel plugin has set its own image on this page.
- `panel.desktop.setWallpaper({ name, onUserChange? })` changes the shared setting and returns
  a promise for the save. Names are `theme`, `mist`, `sand`, `meadow`, `paper` and `upload`.
  Passing `upload` throws an error when no image has been uploaded yet.
- `panel.desktop.setWallpaper({ image, fit?, onUserChange? })` takes an image URL and changes
  only this page. Settings leaves all wallpaper cards unchecked. It returns a handle. `remove()`
  shows the saved wallpaper again and does nothing once another wallpaper has replaced the image.
  Save a package path or choice and reapply it at startup. `panel.data` shares that choice.
  Use local storage for a browser-only preference.
- The most recent setter wins. If the user chooses a wallpaper, uploads an image or changes
  fit or framing in **Settings → Appearance**—even re-selecting the previously saved wallpaper—the
  current `onUserChange()` runs once. A change in another browser also counts. Switching themes or
  another plugin replacing the wallpaper does not call `onUserChange()`.

| `fit` | Result |
|---|---|
| `fill` (default) | Cover the desktop, cropping as needed. |
| `fit` | Show the whole image, preserving proportions. |
| `stretch` | Scale each axis to fill the desktop. |
| `center` | Center at the original size. |
| `tile` | Repeat from the top left at the original size. |

## Settings

Call `panel.settings.addPage` once for each page your plugin needs. Right-click the desktop
and choose **Backgrounds** to open this page with a suggested wallpaper.

```js
const page = panel.settings.addPage({
  id: 'backgrounds', name: 'Backgrounds', icon: 'images',
  render(element, { params }) {
    const button = document.createElement('ui-button');
    const sand = params?.wallpaper === 'sand';
    button.textContent = sand ? 'Use Sand' : 'Use Meadow';
    button.onclick = () => panel.desktop.setWallpaper({ name: sand ? 'sand' : 'meadow' });
    element.append(button);
    return () => button.remove();
  },
});
panel.menus.change('desktop', items => [
  ...items, { label: 'Backgrounds', onClick: () => panel.open('settings/backgrounds') },
]);
```

- `panel.settings.addPage({ id, name?, icon?, render })` requires a unique `id` within your plugin.
  Use the [window name rules](navigation.md#addresses). An invalid or duplicate ID throws.
  Omit `name` or `icon` to use the plugin's name or icon. Supply a built-in icon name or a URL
  such as `panel.url('icon.svg')`.
- `panel.open('settings')` opens your first registered page. Pass an
  [address and optional parameters](navigation.md#addresses) to open a specific page.
  For example, passing `{ wallpaper: 'sand' }` as the second argument changes the button to **Use Sand**.
- `render(element, { params })` runs when the page opens. Choosing it in the sidebar gives
  `undefined` for `params`. Reopening the active page renders it again if either request supplied
  parameters. Append [UI components](ui.md) and optionally return a cleanup function. Rendering
  may be async. Nodi calls the cleanup function on a new render, on leaving the page, when the
  Settings view goes away or when you remove the page. Minimizing Settings keeps the page mounted.
- `page.remove()` unregisters the page. If it was current, Settings returns to Appearance.

## Theme values

Use `panel.theme.change(values)` to try a color or change the look of the panel and its app
windows together. This example adds two desktop menu items to adjust and undo the change.

```js
const change = panel.theme.change({ accent: '#c2410c', 'window-radius': 4 });
const menu = panel.menus.change('desktop', items => [
  ...items,
  { label: 'Use teal', onClick: () => change.update({ accent: 'light-dark(#0f766e, #4fd1c5)' }) },
  { label: 'Undo changes', onClick() { change.remove(); menu.remove(); } },
]);
```

Pass the [theme file's `values` object](themes.md#token-values) directly. Use `light-dark()` for
separate light and dark colors. Only [theme tokens](theme-tokens.md) are accepted. For images,
use [wallpaper](#wallpaper). Icons, cursors and font files belong in a theme file.

- `change.update(values)` replaces the whole set. **Use teal** also releases the window radius.
  An invalid name or value throws synchronously and leaves the previous set intact.
- For each token, [Appearance choices](themes.md#user-settings-take-priority) take priority,
  followed by the most recently added change, the selected theme and Nodi's defaults.
  Updating a change keeps its place in that order.
- `change.remove()` releases the whole set. Nodi also releases it when the plugin stops, including
  on disable or upgrade. Changes are local to this panel page and its windows. They do not sync
  or affect admin dialogs. A panel script can apply them again on each load.

## Menus

```js
const menu = panel.menus.change('window', (items, { win }) => [
  ...items.filter(item => item.id !== 'minimize'),
  { separator: true },
  { label: 'Place at top left', onClick: () => win.place({ x: 0, y: 0 }) },
]);
panel.menus.change('file', (items, { files }) => [
  ...items,
  { label: 'Count selection', onClick: () => console.log(files.length) },
]);
```

`panel.menus.change(place, fn)` calls `fn(items, context)` just before opening a menu. Return an
array synchronously. Filter, reorder, edit or add items. An empty array suppresses the menu.
Each function gets the previous one's result, in registration order. `menu.remove()` stops future
calls. IDs depend on the available actions.

| Place | Context | Built-in IDs |
|---|---|---|
| `desktop` | `{}` | `launcher`, `wallpaper`, `settings` |
| `launcher` | `{}` | `launcher`, `settings` |
| `window` | `{ win }` | `maximize` (also Restore), `minimize`, `always-on-top`, `browser-tab`, `before-join`, `join:<window ID>`, `before-close`, `close` |
| `tab` | `{ win }` for the clicked tab | `detach`, `before-join`, `join:<window ID>`, `before-close`, `close-tab` |
| `file` | `{ win, files }` | Files uses `open`, `open-tab`, `open-with`, `copy`, `download`, `paste`, `rename`, `delete`, `new-directory`, `refresh`. Other apps choose their own. |

`before-join` and `before-close` are separators. Each `join:` suffix is the destination window ID.
Use `{ separator: true }` for your own separators. Leading, trailing and repeated separators are removed.
An action has `label` and `onClick()`. Optional fields are `id`, `checked`, `danger`, `disabled`
and `shortcut`. The shortcut is display text. [Register the keys](panel-windows.md#shortcuts) separately.

The `file` menu applies when an app supplies [`files`](interaction.md#menus). Each entry is
`{ device, path, dir }`. Files sends full paths, including `{ base64 }` paths, and `[]` for empty
space. Treat the selection as app input. Choosing an item with your `onClick` gives the app `null`.
Keep the original ID and omit `onClick` to let the app handle its own action.

For your own desktop items, use `panel.menus.open({ x, y, items })`. It returns `true` if it opened
and `false` if busy or empty. The action runs on selection. Canceling runs no action.

```js
const layer = panel.desktop.addLayer();
const button = document.createElement('button');
button.textContent = 'Apps';
button.onclick = () => panel.launcher.open();
button.oncontextmenu = event => {
  event.preventDefault();
  event.stopPropagation();
  panel.menus.open({
    x: event.clientX, y: event.clientY,
    items: [{ label: 'Open Notes', onClick: () => panel.apps.open('notes') }],
  });
};
layer.element.append(button);
```

## Launcher

```js
const layer = panel.desktop.addLayer({ above: true });
const button = document.createElement('button');
Object.assign(button.style, { position: 'absolute', left: '16px', bottom: '16px' });
button.onclick = () => panel.launcher.open();
layer.element.append(button);
const launcher = panel.launcher.replace({ button });
function update() {
  button.textContent = panel.notices.unread ? 'Apps •' : 'Apps';
  launcher.update();
}
update();
const stop = panel.notices.subscribe(update);
```

- `panel.launcher.open()` opens the current launcher and returns nothing.
- `panel.launcher.replace({ button?, open?, target? })` uses the most recent replacement's
  `open` and `target`. Without `button`, it keeps the most recent button still registered,
  or the built-in button. If you supply a button, mount it and handle clicks yourself.
- Supply `open()` to draw your own launcher using [the app list](panel-windows.md#apps).
  The launcher options in Settings apply only to the built-in launcher, which opens when
  you omit `open`.
- `target(win)` returns an HTML element for this window's minimize animation and wire endpoints.
  Returning `null` or omitting `target` uses the current button. On minimize, focus goes to
  the target, then to the button if the target cannot take focus. Wire labels at different
  targets may overlap.
- Call `launcher.update()` after moving a button or changing targets. `launcher.remove()` restores
  the previous launcher. Call `stop()` and `layer.remove()` to remove your listener and button.
  Draw your own unread indicator. A single-window page ignores launcher calls.

To change only where Clock minimizes, keep the launcher button and add a separate Clock button.

```js
const layer = panel.desktop.addLayer({ above: true });
const clock = document.createElement('button');
clock.textContent = 'Clock';
clock.onclick = () => panel.apps.open('clock');
layer.element.append(clock);
const launcher = panel.launcher.replace({
  target: win => win.app === 'clock' ? clock : null,
});
```

## Wires

```js
function report(wires) {
  for (const wire of wires) console.log(wire.from.window, wire.to.window, wire.status);
}
report(panel.wires.list());
const stop = panel.wires.subscribe(report);
const lines = panel.wires.hide();
panel.shortcuts.add('Ctrl+Alt+9', () => {
  lines.remove();
  stop();
});
```

- `panel.wires.list()` returns `{ id, from, to, color, status }` entries. Each end has
  `{ window, port, x, y }`. `window` is a window ID, `port` a port name, and `x` and `y` the
  current line endpoint or `null` when it cannot be drawn. `color` is a CSS color.
  `status` is `flowing`, `idle` or `broken`.
- `panel.wires.subscribe(fn)` calls `fn(list)` on changes, including movement and status changes.
  Updates are grouped by animation frame.
- `panel.wires.hide()` hides built-in wires and labels locally. Port dots, the draft wire and
  data flow remain. `lines.remove()` releases the request.
- `await panel.wires.connect(from, to)` saves a connection and returns its ID. Pass
  `{ window, port }` at each end, output first. Use [compatible ports](windows.md#ports) on
  different windows. Missing ports, wrong directions, incompatible types and duplicates reject.
  `await panel.wires.remove(id)` deletes a connection. Both changes sync.
  A single-window page lists no wires and ignores writes. Both methods still return promises.

## Notifications

```js
const layer = panel.desktop.addLayer({ above: true });
const cards = panel.notices.replace(notice => {
  const button = document.createElement('button');
  button.textContent = notice.text;
  button.onclick = () => notice.open();
  layer.element.append(button);
  return () => button.remove();
});
panel.notices.show({
  kind: 'done', text: 'Open Clock', onClick: () => panel.apps.open('clock'),
});
```

- `panel.notices.show({ kind, text, onClick? })` posts a desktop card and adds a history entry
  for your plugin. It returns nothing. Use `done`, `error` or `question` and nonempty text.
  `onClick()` runs when the user opens the notice on this page. It does not survive reload.
- `panel.notices.replace(fn)` calls `fn(notice)` for active and new desktop cards, including
  short panel hints. It leaves in-window and browser system notices alone. Choose where to put
  cards, how many to show and when to dismiss them. Return a cleanup function to remove each card
  when it ends, its window opens or the renderer changes. Rendering may be async. A failed render
  falls back to the built-in card. `cards.remove()` restores the previous renderer for active and
  future cards. Remove your own layer separately.
- `panel.notices.list()` returns up to 200 history entries, newest first. History and read state
  are local to this browser and shared across tabs of the same origin when storage is available.
  `panel.notices.unread` is true if any entry is unread. `panel.notices.markRead(id)` marks one read
  without dismissing it. `panel.notices.subscribe(fn)` calls `fn()` when history or read state changes.
- Both the renderer and the list give `{ id, kind, text, app, win, read, open, dismiss }`.
  `app` has `{ id, name, icon }`. Its icon may be `null`. `win` is a live handle or `null`.
  `read` is a boolean. Short panel hints have `app: null` and stay out of history.
- `notice.open()` removes the card, marks it read and opens its window, follows its target or
  runs its click action if available. `notice.dismiss()` removes it and marks it read.
  Both leave the history entry in place.
