# Files

See [System files](system.md#systemfiles) for metadata operations and backend file access.

## Opening files

An app with `opens` gets `null` as `nodi.window.params` from the launcher. A file manager
opens a new window with `{ open: [{ device, path }, …] }`, unless the same app and type already have
that exact ordered list. Then the panel selects the existing window. The panel brings it to the front
and focuses its content in either case. The whole object must fit in 4 KiB. No list is truncated.

For files dropped from outside the browser, a window type also declares `"dropped": true`. Its window
gets `{ open: [{ dropped: '<32 hexadecimal digits>' }] }` instead of device paths. The ID names the
drop held by the panel and works only in that window. Use `nodi.files.dropped(id)`.
Without `dropped: true` a type cannot open such a drop, and a dropped open is never mixed with device
paths.

Window records with file arguments sync and survive a reload. Before giving `open` to a frame, the panel
requires a nonempty array of pairs. Each has a device ID in the network (even for this device) and a full
string path in that device's syntax. The path starts with `/` or a drive letter and `:\`, has a name,
does not begin with two separators, and has no zero byte or segment `.`, `..` or `??` using either
separator. Invalid arguments give no `open`. Shares and names outside UTF-8 cannot be opened this way.
A dropped open has exactly one `{ dropped }` pair with a valid drop ID. A fake or foreign ID is refused
when the window opens or when `nodi.files.dropped` is called. Any member can write the record. A viewer
can read and display files automatically. It must never write, delete, rename or run anything on account
of these arguments.

| Call | Meaning |
|---|---|
| `nodi.files.url({ device?, path })` | Returns a private `/files/<token>` string for an image, audio or video element. Requires `system.files` read and system access. |
| `nodi.files.open({ open, choose? })` | For file managers with `system.files` list. Opens the given files with the default app, or asks the user when `choose: { x, y }` is present. Returns the window ID or `null`. |
| `nodi.files.download({ device?, paths, name? })` | Downloads device files and folders through the browser. Requires `system.files` read, system access and a user action. `paths` has 1 to 200 strings or `{ base64 }` paths. |
| `nodi.files.download({ name, content })` | Downloads generated content (`Blob` or string) after a user action. Needs no file permission. |
| `nodi.files.dropped(files)` | Returns an async iterable over the files and folders of the drop `files` received by this window: `{ path, file }` or `{ path, error }`. |

Only file managers with `system.files` `list` can call `nodi.files.open`. Pass `open` as above. The window must be selected, focused and have a recent
user action. For a chooser, pass `choose` with frame coordinates as for `menu.open`. Only the panel
offers and saves a default. Canceling or having no suitable app returns `null`. Oversize arguments
give `TOO_LARGE`.

Double-click a file or use Enter or `Open` on the selection to open it with the
default app. Files calls `nodi.files.open` with the device and full path for each file. The panel
selects and focuses the window. If no window type accepts all selected files, nothing
opens. The same holds for network shares and names outside UTF-8. If the list would exceed 4 KiB,
Files asks the user to select fewer files.

The extension is the lowercase part after the last dot in the name. For `a.tar.gz` it is `gz`. A name
without a dot, with its last dot at the start (`.bashrc`) or with a trailing dot has no extension.
`.none` and `*` match those files. Among ready apps, a saved choice takes precedence, then an explicit
extension or `.none`, then `*`. Ties favor built-in apps, then the smaller app ID in lexical order. A saved choice
for a disabled, removed or unavailable app applies again when that app is ready.

`Open with…` opens a second menu of matching apps, marking the default. Choose one to open all the
files together. For one extension, the menu also offers to save an app as the default and open the
files. With several extensions, a saved choice applies if they all name the same matching app. A
specific match must cover them all in one window type. A selection containing a folder has no chooser.

## Displaying a file

Use `image.src = await nodi.files.url({ device, path })` to display a file without reading bytes in
JavaScript. Omit `device` for this device. Use `system.files` `read` and System access. The address works only for `img`, `audio` and `video` in the
window sandbox. A canvas drawing the image is tainted. Read bytes in the backend if needed. The call
checks permission and can ask for an admin login without a press. It does no file lookup. Handle the
element's `error` event and use `system.files` `stat` through `nodi.devices.call` for details if permitted.
A window gets up to 10,000 distinct addresses. The same file keeps its address until the window, page
connection or plugin version ends, including when the plugin is disabled or removed. Each load checks
access again. Invalid parameters give `BAD_REQUEST`, missing permission gives `DENIED`, a canceled
login gives `CANCELED` and exceeding the window limit gives `TOO_LARGE`. Browsers share about six connections
across the panel. Load only visible thumbnails, up to four at a time. Remove `src` and call `load()` on
unused audio and video elements to release their connections.

## Downloads

`nodi.files.download` asks the panel for a `/files/<token>` URL and clicks a hidden
`<a download>` for it. It returns once the browser has been handed the URL. There is no progress API.
Device files need `system.files` read and system access, and report errors like `files.url`: bad
arguments `BAD_REQUEST`, missing permission or user action `DENIED`, missing first path `NOT_FOUND`,
offline device `UNAVAILABLE`, canceled login `CANCELED`, and four downloads already streaming `BUSY`.
A single file downloads as itself. One folder as `<folder>.zip`. Several paths as
`files_<date>_<time>.zip`. `name` replaces that name and must be one plain file name of at most 1024
UTF-8 bytes without `/`, `\`, NUL, `.` or `..`. Generated content is wrapped in an
`application/octet-stream` Blob by the panel. Its URL is revoked after one minute. A download that
fails or skips files after it has started is reported by a panel notice naming the archive, path,
device name and reason (or how many links and special files were skipped). Canceled downloads say
nothing. Closing the window, reloading or closing the page does not stop a transfer that has started;
the admin login ending, disabling or removing the plugin, or Nodi stopping does. The address still
expires when the page connection goes.

## Dropped files

[Panel plugins](panel.md#dragging) can also read or copy files dropped on their own targets.

`nodi.files.dropped(files)` takes the 32-hexadecimal ID from `onDrop` or a
`{ open: [{ dropped }] }` window argument and returns an async iterable:

```js
for await (const { path, file, error } of nodi.files.dropped(value.files)) {
  if (error) continue;
  await file.text();
}
```

It needs no permission and no new user action. Paths use `/` between parts and are relative to the
dropped items, for example `photos/2026/a.jpg`. Folders themselves are not yielded. A directory or
file that cannot be read is yielded as `{ path, error }` with `missing`, `denied`, `name` or `failed`
and iteration continues. Pages hold at most 256 items and are read only when the app asks for the
next one. The drop limit is 200 top-level items and 100,000 entries below them. Exceeding the latter
ends with `TOO_LARGE`. Stopping the loop closes the port. The ID is valid only in the window that
received the drop and only until the next drop, window removal or reload. Another window or a later
page gets `NOT_FOUND`. An iteration that already started and files it already yielded keep working.

The browser gives you a `File`. Reading it can fail if the original changed or disappeared.
See [Dragging](interaction.md#dragging) for the drop arguments.

## Copies

| Call | Meaning |
|---|---|
| `nodi.devices.copy({ from: { device, paths }, to: { device, path, names? }, replace?, keepBoth?, signal? })` | Copies files and directories into the directory `to.path`, after the user asked for it, see [User actions](windows.md#user-actions). Any two devices, also twice the same. Files whose names exist are not copied, unless `replace` replaces them or `keepBoth` gives the new ones another name. Resolves to a copy once the first path was answered, whatever the answer was. `signal` counts only until then. |
| `nodi.devices.copy({ from: { text }, to: { device, path, names: [name] }, signal? })` | Creates a text file with this content and name. |
| `nodi.devices.copy({ from: { files, indexes? }, to: { device, path, names? }, replace?, keepBoth?, signal? })` | Copies what was dropped on this window from outside of the browser. `files` is the ID from `onDrop` and `indexes` selects items from the drop. Needs the permission for `write` of `system.files`. Optional `onReading(name)` reports the directory whose names are being read, and `null` once that is done. |
| `copy.onProgress(fn)` | Calls `fn({ index, path, bytes, size, checking, copied, sent })`: which of `paths` it is at, the file, how many files are done, and the bytes that this copy has written so far, for the speed. At most 4 times a second. Returns a function that ends it. |
| `copy.done` | A promise of the result when it is over, also when files failed. Rejects if it ended early. `error.result` is then what was done until then, if the program could still say it, and `error.device` the device that it is about, if it is about one. |
| `copy.cancel()` | Ends it. `done` rejects with `CANCELED`. Safe to call again. |

The app needs `read`, `write` and `copy` of `system.files` in its list, and for a text file or `files` from outside of the browser only `write`. The program copies, not the page, so an
app never waits for bytes and never sees any.

- `paths` has 1 to 200 paths. `names` gives the copies other names, one for each path or dropped item. Each is a single name: an empty one, `.`, `..` and one with a separator are `BAD_REQUEST`. A text has 1 byte to 1 MiB as UTF-8.
- Only the name decides whether a file exists, not its size, time or content. A directory goes into one with the same name.
  With `keepBoth` a new file whose name is taken becomes `report (2).pdf`, `report (3).pdf` and so on, also in directories
  below. It excludes `replace`, and a text file takes neither: its name always gets such a number.
- Choose `keepBoth` for the first copy. A directory that was copied once and is copied again with `keepBoth` ends up with a second
  one of every file that the first copy brought.
- A path or a name is a string, or `{ base64 }` if it is not valid UTF-8. An app passes it on as it came and never makes a string of it for
  anything but showing it.
- A copy from `files` takes the whole drop by default. To copy a subset, pass `from.indexes` with the zero-based indexes of the dropped
  items, for example `exists.indexes` from the first copy. Progress and result indexes count from zero in the order of this copy's items.
- Paths and names that together do not fit into the request are `TOO_LARGE`, and nothing is sent.
- The result is `{ copied, same, failed, skipped, bytes, exists, items, more, name?, unreadable? }`. `items` has the first 200 names that did not come
  across, each `{ index, path, reason, skipped }`, and `more` says how many others there are. An item for a path that could not be opened at all has `message`, a sentence, instead of `reason`. An item for a
  directory whose files arrived but which could not get its name has `partial`, the name that it has instead, besides `reason`.
- `exists` is `{ count, indexes }`: how many names were taken, and which of `paths` they belong to. It is complete also when `items` is
  not. `name` is there for a text file only: the name that it got. `unreadable` is `true` only for `from.files`, when the browser could not
  read any dropped item.
- When the user removes the window, the app fails, or the page is left, its copies end. What was copied stays, and the same copy again goes on
  from there.

A copy from a window always requires an admin login and ends with it. See [Permissions](permissions.md).

### Copy reasons

| `reason` | Meaning |
|---|---|
| `exists` | Another entry already has the destination name. |
| `in-use` | Another transfer or program is using the file or directory. |
| `changed` | The source changed while it was being copied. |
| `missing` | The entry no longer exists. |
| `denied` | The file system denied access. |
| `no-space` | The destination disk or quota is full, which stops the transfer. |
| `name` | The destination file system cannot use the name. |
| `same-name` | The destination file system treats the name as the same as another entry's name. |
| `depth` | The directory tree exceeds the depth limit. |
| `no-rename` | The destination file system does not support the rename needed to finish the copy. |
| `damaged` | The received content differs from the source. |
| `parent` | The parent directory failed. |
| `failed` | The entry failed for another reason. |
| `link` | A source link was skipped, or a destination link is in the way. |
| `partial` | A partial file from another transfer was skipped. |
| `special` | The entry is neither a regular file nor a directory and was skipped. |
