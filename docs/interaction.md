# Menus and dragging

Menus and dragging need no permission. The [user action](windows.md#user-actions) rules apply.
Use only what the user drops on your window and only for actions your plugin may take.

## Menus

`nodi.menu.open({ x, y, items, files? })` resolves to the `id` of the chosen entry, or to `null`. `x` and `y` are those of the event
`contextmenu`, whose default the app prevents, in pixels of its own page. For a menu that a key opened, the app gives the place of what has the
focus: browsers give different ones. A place outside of the frame is moved to its nearest edge.

- An entry is `{ id, label, shortcut?, danger?, disabled? }` or `{ separator: true }`. There are 1 to 30, at least one of them no separator. A
  label has 1 to 100 characters and a shortcut 1 to 20. Both are shown as plain text, on one line and without control characters, and one that
  is too long for the menu is cut. `id` is a string of 1 to 100 characters that is there once. Anything else, `icon` and `items` too, is
  `BAD_REQUEST`.
- The three conditions of [User actions](windows.md#user-actions) hold for opening one, so an app cannot show a menu by itself. Otherwise it is `DENIED`. There is one
  menu or drag of an app on the page at a time, and another request ends with `BUSY`.
- The menu opens at the point and turns to the other side at an edge of the page. If it is higher than the page it scrolls. It is above all
  windows and below the prompt for a login. The window it belongs to stays the selected one. The first entry that is not off has the focus.
- The main button of the mouse, Enter and Space choose. The arrows, Home and End move. The press has to begin on the entry: on Linux the menu
  is there while the right button is still held, and it is let go on the first entry. An entry that is off can be reached with the arrows and
  does nothing.
- Esc, Tab, a press anywhere else, the focus going anywhere else and the browser losing it end the menu without a choice. So do a change of
  the size of the page, and the window being minimized, removed or no longer the selected one, or its app failing.
- While it is open, a transparent layer lies over the page and all frames. A press on it ends the menu and does nothing else: no app and no
  button gets it. The focus goes back into the frame. If the press was on another window, that window is selected instead, as by a press on
  its title bar. The layer also keeps the menu of the browser away.
- An app that takes the focus while the menu is open ends it. The panel does not take the focus back then.

**File menus.** Include `files` to let [panel plugins](panel-desktop.md#menus) change a file menu.
Pass an array of `{ device, path, dir }` for the selection, or `[]` for empty space. Use the device ID,
a full [path](system.md#systemfiles) (string or `{ base64 }`) and a boolean for `dir`.
Omit `files` for other menus. Choosing a panel plugin's action returns `null` to the app.

**Text menus.** The SDK handles `contextmenu` unless the app has already prevented its default action. It opens a text menu
in a text field or on selected text and suppresses the browser menu elsewhere. In Firefox, Shift with the right mouse button opens the browser's menu.

`nodi.menu.openText({ x, y, text, editable })` uses the same position, admission and dismissal rules as `menu.open`.
Pass the selected text or an empty string. Copy appears for a nonempty selection. Select all is always available.

- `editable: true` adds Paste and, for a nonempty selection, Cut. `false` is read-only. `"paste"` adds Paste without Cut.
- The panel writes the text to the clipboard when the user chooses Cut or Copy and returns `{ action: 'cut' }` or
  `{ action: 'copy' }`. A failed write returns `null`. Select all returns `{ action: 'selectAll' }`.
- Only choosing Paste reads the clipboard. The result is `{ action: 'paste', text }` or `{ action: 'paste', denied: true }`
  if the browser refused the read. On denial the SDK shows `Press Ctrl+V to paste` (`Press Cmd+V to paste` on Mac)
  for a few seconds in the window. The hint stays local and is excluded from notification history. Canceling returns `null`.
- The SDK restores the selection and focus, then applies the choice. Cut and Paste fire `input` and can be undone.
  Password fields offer neither Cut nor Copy and their contents never go to the panel.

The window stays selected and uncovered while its menu has focus. If the plugin takes focus, the menu
closes without a choice. The window stays open. After a choice, focus returns to the window.

## Dragging

Use the SDK for dragging between windows. For desktop elements, see [Dragging in panel plugins](panel.md#dragging).

```js
nodi.drag.source(row, {
  onStart: (event) => ({ type: 'files/entries', value: { device, paths }, count: 3, label: '3 items', movesIn: device }), // or null
  onEnd: ({ action }) => {},                         // 'copy', 'move', 'open' or null for canceled
});
nodi.drag.target(list, {
  accepts: ['files/entries', 'text'],
  scroll: true,
  onOver: ({ type, count, x, y, element }) => ({ copy: 'Copy 3 items to …', move: 'Move 3 items to …', movesIn: device }), // or null
  onLeave: () => {},
  onDrop: async ({ type, value, count, action, x, y, element, from }) => {},   // from is { app, name, window, files } or null
});
```

- The types are those of [ports](windows.md#ports) and mean the same. `<app>/<name>` is defined by that app, and any app may offer it. The panel
  checks the values of the basic types. The others come as they are, and the target checks them like any input from outside.
- A target can list at most 20 types in `accepts`. A value has at most 1 MiB as JSON, a `text` 1 byte to 1 MiB as UTF-8. `count` is an integer from 1 to 100,000. `label` and `movesIn` have 1 to 100
  characters, `copy`, `move` and `cannotMove` 1 to 200. What is shown is plain text on one line without control characters, as in a menu, and is cut
  if it is too long. Anything else is `BAD_REQUEST`.
- A drag begins when the user holds the main button on the element and moves by more than 5 pixels, never earlier, and with a mouse or a pen
  only. Until then it is an ordinary press, and the click of it still comes. Once it has begun, no click comes, no text gets selected, and the browser starts no drag of its own. The
  [user action](windows.md#user-actions) rules hold for it. An app cannot begin one without the mouse and cannot drop for the user. There is one menu or drag on
  the page at a time. Another request ends with `BUSY`.
- **Before the drop a target knows the type, the number and the place, and nothing else.** A window that nothing is dropped on gets no value. An
  app that does not accept the type is not told of the drag at all. The value goes only to the window of the drop, with the source named by the panel.
  A source is a target like any other.
- For a drop from an app the panel supplies the app ID (`from.app`), its name (`from.name`) and the window ID (`from.window`).
  It sets `from.files` to `true` only when the source manifest lists all three operations `read`, `write` and `copy` of
  `system.files` version 1, as required for copying paths with `nodi.devices.copy`. Otherwise it sets it to `false`.
  Nothing in `value` affects these fields.
- `onOver` answers what would happen there, in words for the user, or `null`. The panel shows the text at the pointer. It asks again only when
  the last answer has come, with the newest place, and every 250 ms while the pointer rests, because a list may have scrolled below it. An answer to an
  older question, or from a window that the pointer has left, is dropped.
- **Copy or move.** `movesIn` is any string of the source and of the target. Only if both have given the same one, and the target gave a text for
  `move`, does Shift move.
  Neither learns the string of the other. The panel decides, shows the text that fits, and passes on what it showed as
  `action`. If Shift is held and it cannot move, `copy` is shown with the app's `cannotMove` text after it, if it gave one.
  For `files/entries` with `from.files` false, the panel ignores the source's `movesIn` and the target's `cannotMove`,
  so Shift still shows only `copy`. Pressing or letting go of Shift changes the text at once, and what counts is the moment
  of the release.
- `onEnd` of the source comes when the promise of `onDrop` has settled, or the window of the drop is gone, so a source can load again what was moved.
  It does not say where. Something else can be dragged in the meantime.

**Opening on the desktop.** An app can offer a window of its own with the drag.

```js
nodi.drag.source(cover, {
  onStart: () => ({
    type: 'photos/album', value: { id }, count: 1, label: 'Summer',
    image: cover.querySelector('img'),
    open: { type: 'album', params: { id }, key: id },
  }),
});
```

`open` is optional. Its fields follow `window.open` in [Window SDK](windows.md). An invalid declaration gives `BAD_REQUEST` before the drag begins.
On the bare desktop the panel shows `Open window`, with or without Shift. A verified release opens the window
at its default size with the title bar centered on the pointer, moved inward to fit the desktop margins.
An existing window stays in place. The panel selects the window and focuses its content, also for plugins.
Only the panel decides where the release landed. It asks no app and tells the source only `{ action: 'open' }`
on success or `{ action: null }` on failure. At the window limit only an existing window can be opened.

A file manager with [`system.files` `list`](system.md#metadata-and-changes) may pass `open: { files: [{ device, path }, …] }`.
Files does this when it drags files and no folder is selected. The panel does not guess what is dragged.
The release opens the default app at the pointer, or selects and focuses an existing window whose
arguments are that exact ordered list, as with `nodi.files.open`. If no app opens all of them, the
panel shows `No app can open this file.` (or `No app can open these files.`). A selection containing a
folder omits `open`, so dragging it to the desktop does nothing.

**Picture.** An optional `image` is an `<img>` or `<canvas>`. The card shows it above the label, at most 96 px
on its longer side, keeping the proportions and never enlarging it. An unloaded or unusable picture is omitted. Other element types give a `TypeError`.
Images from `nodi.files.url()` for this window and from the app's own package work too.

**What the user sees.** At the pointer the label of the source, and below it the action or the sign that it cannot be dropped here. The
window below the pointer that would take it has a border in the accent color. The app marks the row. A window that is covered comes to the front when the
pointer rests on it for 700 ms. With `scroll`, the list scrolls near its upper and lower edge, also while the pointer rests there. It stops scrolling when the button is released, so the drop lands where the last check was answered.

Resting on a different tab for the same 700 ms brings it forward without moving keyboard focus into the frame.
For drags between apps, a target with `tab: true` also accepts drops on the tab itself. Its `onOver` and
`onDrop` get `tab: true` instead of a hit inside the element. The panel still verifies the release and asks
again. Files uses the current directory of that tab, with no row or scrolling.

**These cancel it**, change nothing and say nothing: Esc, a release on the desktop without an available `open`, on a title bar, the launcher, a notice, a port, a wire, a window or a part of one that takes
nothing, or outside of the browser, the browser losing the focus, and the end or the minimizing of the source window. The window that was selected stays
selected, and its frame gets the focus back, unless the browser has lost it. While the pointer is outside of the page nothing is shown at it. A release out
there is noticed when it comes back at the latest. A target that is gone or does not answer takes nothing. A prompt for a login does not end a drag, but
nothing can be dropped on it.

The panel checks the release against the last reported place. A difference of more than 4 pixels cancels
the drag. The panel waits at most 500 ms for a release and at most 500 ms for the target's final answer.
It selects and focuses the target before `onDrop`. A move that is no longer available is canceled.
If no action was shown yet, the last answer and the Shift key at release decide.

**From outside of the browser.** An app takes them with the type `browser-files` in `accepts`. No app can offer that type: drag sources, ports and manifests refuse it.

- The panel finds the window below the pointer, asks it with `onOver`, shows its text at the pointer,
  brings a covered window to the front and scrolls as for any drag. The picture of the files is that of the browser. `count` is missing until the drop.
- It is always a copy. Shift changes nothing, and `move` in an answer is ignored.
- `dropEffect` is `copy` while the last answer has a text for this place, otherwise `none`, and then the browser reports no drop.
- Over the bare desktop the pointer shows `Open` and `dropEffect` is `copy`. A release there chooses an app
  by the dropped file names as in [Opening files](files.md#opening-files), restricted to window types with `"dropped": true`. Several
  files must all fit one such window type. It always opens a new window at the pointer with
  `{ open: [{ dropped: '<id>' }] }`, and binds the ID to that window before its page loads. A folder, too
  many items or no suitable app opens nothing and shows the panel notice
  `No app can open this file. Drop it on Files to copy it to a device.` For multiple items the notice reads
  `No app can open these files. Drop them on Files to copy them to a device.` For a folder it reads
  `No app can open this folder. Drop it on Files to copy it to a device.`
- The panel asks the target once more, selects the window and gives the focus to its frame.
- `onDrop` gets `value` as `{ files, items: [{ name?, dir }] }` and `count`, with `from: null`. `files` is an ID of 32 hexadecimal digits, made for this drop.
  `items` has at most 200. With more, nothing is held, `files` is missing, and the app says that it is too many.
- The panel keeps what was dropped for the window, so that a copy can go on or replace. It is gone with the next drop on that window, when the
  window is removed or fails, and with the page. The ID is worth nothing in another window.
- An item that gives no entry, such as a picture dragged out of another web page in Chromium, is not copied and is listed as one that the browser cannot
  read. It never spoils the rest of the drop. In Firefox such a picture has no type `Files`, so it is not taken at all.
- A missing login opens the [admin prompt](windows.md#device-calls), as for other copies.

For an unselected target the panel brings it forward and keeps it covered until the drop.
If the source takes focus during the drag, the panel cancels it. See [Dropped files](files.md#dropped-files)
for reading the files.
