# Apps and windows

Put each example in the [panel entry function](panel.md#entry-point) on the desktop.
Use an async function for examples with `await`. Start with a fresh page for each one.

## Apps

```js
const apps = panel.apps.list();
console.log(apps.map(app => app.name));
const stop = panel.apps.subscribe(list => console.log(list.length));
const clock = panel.apps.open('clock');
console.log(clock === panel.windows.get(clock.id));
```

- `panel.apps.list()` returns `{ id, name, icon, category, windows }` entries in launcher order.
  Pages follow one another and each folder expands in place into its apps.
  `icon` is a URL (reflecting any active [theme](themes.md#app-icons-apps) override). `windows` is
  a copy of the [window type definitions](package.md#windows). Devices, Settings, Plugins and
  Notifications have category `system`.
- `panel.apps.subscribe(fn)` calls `fn(list)` on app, icon or order changes. Call `stop()` to unsubscribe.
- `panel.apps.open(id, type = 'main', params = null, { key }?)` opens or selects a window
  and returns its handle immediately. Opening another window from a single-window page can open
  a new browser tab and return `null` here. A browser can block the new tab.
- Omit `params` to reuse the default window. For `multiple: true`, pass a JSON object up to 4 KiB
  (even `{}`) to create another instance. A [key](windows.md#opening-windows) reuses an instance
  of that type with its original params. With a key, omitted or null params mean `{}`.
  The call throws for an unknown app or type, invalid params or key, or more than 50 windows per app.
- `panel.apps.openFolder({ device, path })` opens a new Files window at a folder and returns its
  handle like `open`. Use a device ID and a full [path](system.md#systemfiles) (string or `{ base64 }`).
  The path stays on this page. Other browsers show the synced window at the device's home folder.

## Finding windows

```js
const stop = panel.windows.each(win => {
  console.log('Opened', win.id, win.title);
  win.subscribe(current => {
    if (!current) console.log('Gone', win.id);
  });
});
const changes = panel.windows.subscribe(list => {
  console.log(list.filter(win => win.visible).map(win => win.title));
});
```

| Member | Result |
|---|---|
| `panel.windows.list()` | A new array from bottom to top, including hidden and minimized windows and inactive tabs. |
| `panel.windows.get(id)` | A handle or `null` if absent here. The same live window gives the same object. A reopened window can reuse the ID with a new handle. |
| `panel.windows.selected` | The selected window or `null`. |
| `panel.windows.each(fn)` | Calls `fn(win)` now for each window and once for each new one. Returns a function that stops future visits. |
| `panel.windows.subscribe(fn)` | Calls `fn(list)` on changes, including opens and removals. Changes in one turn are combined. Returns an unsubscribe function. |
| `win.subscribe(fn)` | Calls `fn(win)` on changes to this window, then `fn(null)` once when it goes away. Returns an unsubscribe function. |

Stopping `each` leaves anything you already added to a window in place. Stop subscriptions you
created inside the callback separately.

| Property | Value |
|---|---|
| `id`, `app`, `type`, `params` | Window ID, app ID, window type and a copy of the opening parameters or `null`. |
| `title`, `icon` | Current display title and icon URL (including any active theme override). |
| `bounds` | Displayed `{ x, y, width, height }` in CSS pixels from the top left of the desktop. |
| `state` | `normal`, `minimized`, `maximized` or a snap zone other than `full`. |
| `onTop`, `frame` | Whether the group stays above ordinary windows, and this tab's configured frame. |
| `selected`, `visible` | Whether selected here and whether displayed on this desktop. A window behind others still counts as visible. An inactive tab, hidden group or minimized window does not. |
| `hidden` | Whether a panel plugin hid this group here. Independent of minimization. |
| `moving` | True during a user's move or resize, including a shared edge resize. |
| `tabs` | Ordered window IDs of the group, including this window. A lone window has `[win.id]`. |
| `current` | Whether this is the current tab of its group, also while the group is hidden or minimized. A lone window gives `true`. |
| `element`, `content` | The outer window element and its content area in the panel. For an app frame, use [injection](#scripts-in-apps) to work inside the app. |

## Window actions

```js
const win = panel.apps.open('clock');
await win.place({ x: 24, y: 24, width: 350, height: 240 });
panel.shortcuts.add('Ctrl+Alt+7', () => win.hidden ? win.show() : win.hide());
panel.shortcuts.add('Ctrl+Alt+8', () => win.place(null));
```

These methods return promises. A resolved promise need not mean a record has synced, an animation
has ended or an app has agreed to close. Actions on a window that has gone away have no effect.

| Method | Effect |
|---|---|
| `select()` | Shows the group, brings it forward, selects this tab and focuses its content. |
| `hide()`, `show()` | Hide or reveal the group on this page. `show()` leaves a minimized group minimized. Hidden apps keep running, see `visible: false` and send notices as if minimized. Their wires disappear but still work. |
| `place(bounds)` | Overrides the displayed rectangle here. `place(null)` returns to the saved layout. Ignored during a move or resize. |
| `setBounds(bounds)` | Saves a free rectangle, clears local placement, unsnaps and unminimizes. For both rectangle methods, omitted fields use the saved free bounds. Minimum sizes apply. |
| `minimize()`, `maximize()`, `restore()` | Minimize, fill the work area or return to free bounds. |
| `snap(zone)` | Snap to `left`, `right`, `full`, `top-left`, `top-right`, `bottom-left` or `bottom-right`. `full` gives state `maximized`. |
| `setOnTop(boolean)`, `setFrame(frame)` | Change the group stacking preference or set this window's frame to `default`, `borderless` or `none`. A tab group uses the panel frame while grouped. |
| `startDrag(event)`, `startResize(edge, event)` | Call during a real primary `pointerdown` on a panel element. Pass the event itself. Use `n`, `s`, `e`, `w`, `ne`, `nw`, `se` or `sw`. [Resize restrictions](windows.md#window-controls) apply. |
| `openMenu({ x, y })` | Requests the window menu at panel coordinates, for example `event.clientX` and `event.clientY`. |
| `close()`, `remove()` | Follow the app's [close rule](windows.md#closing-a-window), including group close, or remove this window and its connections directly. |

**What syncs.** Window records sync, including opens, removals, moves, sizes, state, stacking
and frame changes. Focus and menus are local. Selection can still change the shared stacking order,
current tab or minimized state. `hide`, `show` and `place` affect only this page and reset on reload.
Placement survives minimization, a tab switch and changes from other browsers. A manual move
or resize commits the new layout and ends placement. Snapping, maximizing and
restoring also clear placement. A single-window tab ignores `place`, `setBounds`, gestures and the window menu.

**Virtual desktops.** Keep the active desktop local. Remember membership by window ID.
Use `each` to apply it at startup and assign new windows. A move, hide or placement affects the
whole group. Process the window whose `current` is true in each group and update all IDs in `tabs`
when tabs join or split.
Selecting a hidden window shows it, including from the launcher. Use `windows.subscribe` to
follow that selection. Use `hidden` to tell this case from a minimized window or an inactive tab.

## Initial placement and snapping

```js
const rule = panel.windows.arrange({
  open({ app, bounds }) {
    if (app === 'clock') return { ...bounds, x: 32, y: 32 };
  },
  snap({ win, x }) {
    if (win.app !== 'clock') return;
    if (x > 40) return null;
    const area = panel.desktop.workArea;
    return { ...area, width: Math.round(area.width / 3) };
  },
});
```

Open a new Clock and drag it to the left edge. Both callbacks are optional and synchronous.

- `open({ app, type, bounds })` receives the app ID, window type and proposed rectangle for a
  new window. Return a rectangle or leave it unchanged by returning nothing. An existing window
  or a window positioned by a drop skips this step.
- `snap({ win, x, y })` receives the window and pointer position during a drag. Return a rectangle
  to preview it. Releasing saves that rectangle as free bounds. Return `null` for no snapping,
  or nothing for the usual zones.
- `rule.remove()` withdraws both callbacks and their preview. It leaves saved positions alone.
  Each callback overrides the previous one independently.

For tiling, use `place`. Writing shared bounds from a change listener in two browsers can make
them continually move each other's windows. Watch `moving` change from true to false before
rearranging. Watch the [work area](panel-desktop.md#layers-and-space) for size changes too.

## Title bars

```js
const win = panel.apps.open('clock');
const hidden = win.titlebar.hide('minimize');
const pin = win.titlebar.addButton({
  icon: 'pin', label: 'Always on top',
  onClick: () => win.setOnTop(!win.onTop),
});
function update() {
  pin.update({ label: win.onTop ? 'Stop keeping on top' : 'Always on top' });
}
update();
win.subscribe(current => { if (current) update(); });
```

- `win.titlebar.addButton({ icon, label, onClick, place?, iconColor?, disabled?, hidden? })`
  returns `{ update, remove }`. `label` is the tooltip and accessible name. Clicking calls
  `onClick(event)`. `update(changes)` merges any of the options. `remove()` deletes the button.
- Use a built-in icon name such as `pin` or `star`, or a URL such as `panel.url('icon.svg')`.
  An SVG URL follows the text color unless `iconColor` is `'original'`. `place` is `'before'`
  (left of the built-in buttons) or `'after'` (right). `disabled` and `hidden` default to false.
- `win.titlebar.hide(part)` hides `icon`, `title`, `minimize`, `maximize` or `close` in addition to
  any parts hidden by the active theme. `hidden.remove()` releases your request. Other plugins may
  still hide that part.
- Read `buttons` (`left` or `right`), `centered`, `height` in CSS pixels (including active theme
  and font-size scaling), `controls` (array of visible built-in control names in display order, such
  as `['minimize', 'maximize', 'close']`), `icon` (boolean, whether the app icon is shown) and
  `panelVisible` on `win.titlebar`. These values follow the active [theme](themes.md) and user
  overrides in **Settings → Appearance → Title bar**. Each tab has its own title bar. Only the
  current one shows.

To draw the entire bar, use `win.titlebar.replace(render)`. The panel calls `render(element)`
when your replacement takes over. Return a cleanup function synchronously. It runs when another
bar takes over, the window goes away or you call `bar.remove()` while active. The previous renderer
runs again when restored. The built-in buttons and additions reappear with the original bar.

```js
const win = panel.apps.open('clock');
const bar = win.titlebar.replace(element => {
  const title = document.createElement('ui-titlebar');
  title.window = win;
  title.setAttribute('label', 'Local time');
  element.append(title);
  return () => title.remove();
});
```

`ui-titlebar` follows `win.titlebar` (including `buttons`, `centered`, `height`, `controls` and
`icon`), displays `win.icon` when `win.titlebar.icon` is true, updates live when the theme or title
bar settings change, and handles dragging, double-click, right-click and keyboard controls.
Use `slot="actions"` for extra buttons.

## Scripts in apps

Add `notes.js` to the package as shown below. Open Notes. This hides **New note**.
The selector belongs to Notes and can change.

```js
panel.windows.each(win => {
  if (win.app !== 'notes' || win.type !== 'main') return;
  const page = win.inject({ script: 'notes.js', data: { id: 'new-note', hide: true } });
  page.onMessage(hidden => console.log('New note hidden', hidden));
  page.send(true);
});
```

**`notes.js`** runs in the app document.

```js
export default function ({ data, send, onMessage }) {
  const button = document.getElementById(data.id);
  if (!button) return;
  const original = button.hidden;
  button.hidden = data.hide;
  const stop = onMessage(hidden => {
    button.hidden = hidden;
    send(button.hidden);
  });
  return () => {
    stop();
    button.hidden = original;
  };
}
```

- `win.inject({ script?, style?, data? })` takes one or both file paths from your package root.
  Pass package file names. Omitting both paths or giving an invalid package path throws.
  It returns `{ send, onMessage, remove }` immediately.
  The style sheet applies inside this frame. The module's default function can be async.
  It runs once per registration, even when the module itself is already loaded.
- On both sides, `send(value)` posts a message, and `onMessage(fn)` calls `fn(value)` for each
  incoming message and returns an unsubscribe function. Use structured-cloneable data and messages.
  Panel messages wait for the app-side entry and style sheet. A load failure discards the queue.
- The panel reapplies the registration with the original `data` when the app page reloads.
  It does not replay delivered messages. Put initial state in `data` if it must survive a reload.
  App startup continues. For an early injection, the panel waits up to one extra second to reveal
  the ready app. An already visible app stays visible.
- `page.remove()` ends messaging and future injections, removes the style sheet and calls the
  returned cleanup function in the live app page. Undo your own DOM changes there.
  On disable, upgrade or uninstall, existing code can stay until refresh. New and reloaded app
  pages stop receiving that package's injections.
- The app must use `connect()` from `/sdk/nodi.js` to receive scripts, styles and shortcuts.
  Injection throws for a closed window or a panel view such as `nodi.settings`, `nodi.plugins`,
  `nodi.devices` or `nodi.notifications`. Use `win.content` for those views. The admin input
  window is separate. Loading, entry and message errors are reported against the panel plugin.

## Shortcuts

```js
const shortcut = panel.shortcuts.add('Ctrl+Alt+8', () => panel.apps.open('clock'));
```

`panel.shortcuts.add(keys, fn)` calls `fn()` on matching keydown events, including in SDK app
frames. Use `Ctrl`, `Alt`, `Shift`, `Meta` or `Mod` (Command on Mac, Ctrl elsewhere), joined by
`+` and followed by a key such as `ArrowRight`. Modifiers must match exactly. Key names match
`event.key` without regard to case. Letters and digits also match the physical key as a fallback.
Composition events are skipped. An invalid modifier or missing key throws.

The shortcut takes priority over input in apps, including Terminal. A bare letter takes that
character away from typing in every participating window. Panel dialogs and the admin input
window block shortcuts. The browser can keep its own keys. `shortcut.remove()` releases the
binding or restores the previous one.

## Animations

```js
const fade = panel.animations.replace('minimize', ({ element }) => {
  const duration = parseFloat(getComputedStyle(element).getPropertyValue('--motion'));
  if (duration > 0) {
    return element.animate([{ opacity: 1 }, { opacity: 0 }], duration).finished;
  }
});
```

`panel.animations.replace(kind, fn)` calls `fn({ win, element, from, to })` with the window,
its outer element and two rectangles in desktop pixels.

| Kind | From | To |
|---|---|---|
| `open` | `undefined` | New window |
| `close` | Closing window | `undefined` |
| `minimize` | Window | [Launcher target](panel-desktop.md#launcher) |
| `restore` | Launcher target | Window leaving minimization |
| `move` | Old bounds | New bounds when maximizing, snapping or restoring size |

Return a promise that settles at the end. Returning nothing skips the animation.
The panel continues after one second. A new transition can interrupt the old one.
For close, the app connection has ended. The element stays until the animation ends.
The browser may still update the frame. Nodi skips the callback when the system requests reduced
motion or `motion` is zero, including **Animations → Off**. Follow the
[motion settings](ui.md#motion) for your own effects too.
`fade.remove()` restores the previous behavior for future animations.
