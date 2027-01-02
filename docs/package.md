# Package and manifest

A plugin is one zip file. It can include windows, a backend, a [panel script](panel.md) and
[themes](themes.md) in any combination. Use [`nodi plugin pack`](commands.md#commands) to check the package.
A sandboxed backend uses JavaScript or WebAssembly. A [native plugin](native.md) uses a program built with the Go SDK and runs with the rights of the user who runs Nodi.

## Manifest

Put `manifest.json` at the top of the zip. This plugin has a JavaScript backend.

```json
{
  "$schema": "https://raw.githubusercontent.com/nodihq/sdk/main/schema/manifest.json",
  "schema": 1,
  "id": "acme.photos",
  "name": "Photos",
  "author": "Acme",
  "category": "media",
  "description": "Finds photos on all devices.",
  "version": "1.2.0",
  "icon": "icon.svg",
  "windows": {},
  "permissions": {
    "devices": true,
    "internet": false,
    "localNetwork": false,
    "microphone": false,
    "systemAccess": "login",
    "capabilities": [
      { "name": "system.files", "version": 1, "operations": ["list", "read"] },
      { "name": "plugin.acme.tags", "version": 1, "operations": ["find"] }
    ]
  },
  "backend": {
    "type": "javascript",
    "main": "backend/main.js",
    "events": ["start"],
    "alwaysRunning": false,
    "operations": {
      "search": {
        "description": "Finds photos by name",
        "input": { "type": "object" },
        "output": { "type": "object" },
        "effects": false,
        "twoWay": false,
        "public": true
      }
    }
  }
}
```

For a plugin with windows, use a `windows` object like this one.

```json
{
  "windows": {
    "main": {
      "page": "index.html",
      "size": { "width": 320, "height": 220 },
      "minSize": { "width": 240, "height": 180 },
      "multiple": false,
      "close": "minimize",
      "ports": {
        "time": { "direction": "output", "label": "Time", "type": "time" }
      }
    }
  }
}
```

### Top-level fields

Unknown and duplicate fields are refused. Set `backend` to `null` for a plugin without a backend
and `windows` to `{}` for a plugin without windows. Include at least one window, a backend, `panel`
or `themes`.

- The optional `$schema` string enables [editor hints](../README.md#editor-setup). Nodi ignores it.
- Set `schema` to `1`. It covers the manifest and the SDK. A package with a higher schema is refused with the advice to update Nodi.
- `id` is 1 to 64 bytes. Use lowercase letters, digits and hyphens. Separate parts with dots.
  The first part can start with a letter or digit and can be all digits. Each later part must start with a letter.
  Nodi refuses `nodi`, IDs that begin with `nodi.`, and the IDs of its built-in apps.
- `name` has 1 to 40 characters and `description` 1 to 200. Both are one line without characters that cannot be
  printed or that change the direction of text. Nodi removes the spaces around a name. A description
  neither starts nor ends with a space. A name that matches a built-in app, `Nodi`, `Devices`, `Settings`, `Plugins` or `Notifications` after Unicode NFKC and
  case folding is refused.
- If `author` is omitted or set to `""`, Nodi shows `Unknown`. A nonempty author follows the same rules for length,
  characters and spaces as `name`. A plugin cannot use `Nodi` after the same normalization. The author is self-reported.
- `category` is one of `productivity`, `utilities`, `system`, `developer-tools`, `media` or `other`. If omitted or set to
  `""`, it defaults to `other`.
- `version` is three numbers from 0 to 999999 without leading zeros, joined by dots. Nodi can install older versions and different packages with the same version.
- `icon` names a file in the package without `#`. In a native plugin keep it outside `native/`.
  Use SVG, PNG, JPEG, GIF, WebP or ICO, preferably SVG or a square PNG.
  Nodi shows only the first frame of an animated icon.

### Windows

- A plugin with windows has a `main` type. The launcher opens it. Window and port names have 1 to 64 lowercase
  letters, digits, underscores or hyphens. Start and end with a letter or digit.
  The window type `settings` is reserved for [Settings addresses](navigation.md#addresses).
- `page`, `size`, `minSize`, `multiple` and `ports` are required.
- `page` names a file in the package without `#`. Keep it outside `native/` in a native plugin.
- `size` and `minSize` are positive finite widths and heights in CSS pixels. The minimum cannot exceed the size.
- Set `multiple` to allow more windows of that type with their own `params`.
- Optional `close` is `"remove"` (the default), `"minimize"` or `"ask"`.
- Optional `tabs: true` allows grouping windows of the same plugin and type. It requires `multiple: true` and defaults to `false`.
- Optional `opens` lists the file types a window can receive. A non-empty list requires `multiple: true`. Each of
  at most 100 entries is a lowercase extension without a dot matching `^[a-z0-9_-]{1,32}$`, `.none` (files without
  an extension) or `*` (any file). List only what the window can open. Each entry may occur only once in the app.
  The default is an empty list.
  See [Opening files](files.md#opening-files) for the startup arguments.
- Optional `dropped: true` receives files dropped from outside the browser. It requires a nonempty `opens` list and defaults to `false`.
  Invalid `opens` and `dropped` declarations reject the package.
- Optional `frame` is `"default"` for the panel title bar, `"borderless"` for an outline without a title bar,
  or `"none"` for a transparent frame without decoration.
- Optional `resizable: false` disables edge resizing and `onTop: true` starts above other windows. Their defaults are
  `true` and `false`, respectively.
- Use `"ports": {}` for no ports. An output has a `type`. An input has a nonempty `accepts` list of types.
  Both have a nonblank `label` of at most 100 characters. See [Ports](windows.md#ports).

### Panel

Add `"panel": { "script": "panel.js", "style": "panel.css" }` at the top level to run code
in the Control Panel page. `script` is a required `.js` module. `style` is an optional `.css` file.
Both paths start at the package root and must name files in the zip. Leave out the leading slash.
Neither path may contain `#`. Keep both outside `native/` in a native plugin.

Set `"panel": true` inside `permissions` too. Without it Nodi refuses the package.
See [a complete package](panel.md#a-desktop-button) and [what the permission allows](permissions.md#changing-the-control-panel).

### Themes

Add `"themes"` at the top level to provide up to 32 light or dark themes for the Control Panel and
apps. Group references under `"light"` and/or `"dark"` arrays, where each entry has `"id"`, `"name"`
and `"file"` pointing to a `.json` theme file (at most 256 KiB, not `manifest.json`, and outside
`native/`). Each theme file may include `values`, `icons`, `apps`, `cursors`, `fonts`, `wallpaper`
and an optional ignored `"$schema"` string.

Each theme entry can also specify a [Theme settings](themes.md#theme-settings) address such as
`"settingsPage": "settings/backgrounds"` or `"settingsPage": "main/details"`. Use `settings`
only with a [panel script](#panel). Other window types must be declared in `windows`. Nodi
checks the address and window in the manifest and looks up the page when the user opens it.

Themes need no permissions. A theme-only package sets `"windows": {}` and `"backend": null`, omits
`panel`, and appears in **Plugins → Themes** without an **Open** button or launcher icon.
See [Themes](themes.md) and [Theme tokens](theme-tokens.md) for the schema, asset rules and full
token list.

### Permissions

- `localNetwork`, `microphone` and `panel` are optional booleans and default to `false`. All other fields in `permissions` are required.
- Set `systemAccess` to `none`, `login` or `always`.
- `permissions.capabilities` lists what the plugin calls. Its entries must agree with the permissions the user
  sees. `system.info` and `system.metrics` need `devices`. `system.files` and `system.shell` need `systemAccess`.
  See [System capabilities](system.md) for their operations. The other allowed names are `plugin.<id>` for another plugin, shown as `Uses`.
  Calls to the plugin's own operations need no entry.
- A capability name has at most 128 characters. Each capability has a positive integer version up to 2^53−1
  and at least one operation. A plugin can use at most 32 other plugins. Each operation name is one lowercase word
  of at most 128 bytes. Start with a letter and use letters, digits and hyphens. See [Permissions](permissions.md).

### Backend

- `type` is `javascript`, `wasm` or `native`. A backend also needs `main`, `events`, `alwaysRunning` and
  `operations`. Use empty lists or objects where applicable.
- For `javascript`, `main` ends in `.js`. For `wasm`, it names the module file. For `native`, it maps supported platforms
  to commands for the compiled Go backend. See [Native plugins](native.md).
- The events are `start`, `data`, `devices` and `stop`.
- Each of at most 64 operations has a nonempty `description`, `input` and `output` schemas, and `effects`,
  `twoWay` and `public` flags. Use self-contained JSON Schema objects (draft 2020-12), at most 16 KiB each.
  Nodi checks both. Set `effects` for operations that change something and `twoWay` for a two-way call.
  Set `public` to allow other plugins to call the operation. Otherwise it is available to windows and backends of this
  plugin on any device, and to the admin. See [Backends](backends.md).

## Zip files

**Limits.** The zip has at most 64 MiB, its content 256 MiB, and with a native backend 512 MiB and 1 GiB. It
has at most 2000 entries, the manifest 256 KiB, each theme file 256 KiB and a `.wasm` file or WebAssembly backend 32 MiB.
For a JavaScript backend, all `.js` files together have at most 32 MiB, including window code.

Nodi checks the zip before asking for the admin password. It refuses these entries and archives.

- methods other than stored and deflated, encryption, and entries that are neither a file nor a directory, such as
  links;
- a name that is not UTF-8, is absolute, has an empty, `.` or `..` segment, a backslash, a colon, one of `<>"|?*` or
  a control character, or a segment that ends with a dot or a space;
- a segment that Windows takes for a device, such as `con`, `nul.txt` or `com1`, more than 100 bytes in a segment or
  180 in a path;
- two names that are the same after Unicode NFC and case folding, or a file whose name is also a directory;
- more bytes than an entry or the limits say. What is counted is what comes out, not what the zip claims.

Nodi leaves out `__MACOSX/` and paths with a dot at the start of any segment.
These entries still count toward the archive limits. The headers must agree, and the zip cannot contain bytes outside
its declared entries and file list.

## Introducing your plugin

Put `README.md` at the root of the package. Start with a sentence about what the plugin
does, a screenshot and a few common tasks. Keep build instructions at the end or in a separate file such as
`DEVELOPMENT.md`. No manifest field is needed. The admin dialog and Plugins omit the introduction
if the file is missing or larger than 1 MiB.
For a [published plugin](publishing.md), commit `README.md` and any screenshots before tagging the release.

- Use `![A saved link](images/links.png)` or `<p align="center"><img src="images/links.png" width="400" alt="A saved link"></p>`.
  Local paths start at the package root, with or without a leading slash. Query strings and fragments are ignored.
  Use PNG, JPEG (`.jpg` or `.jpeg`), GIF, WebP, AVIF, SVG or ICO. Files under `native/` are never served. Paths cannot leave
  the package. HTTPS images load without a referrer. Other remote images, data URLs and broken images are hidden.
- HTTP and HTTPS links open in a new tab without a referrer or an opener. Other links, including headings and
  relative paths, keep just their text.
- Markdown includes tables and fenced code. The HTML elements allowed are `h1` through `h6`, `p`, `br`, `hr`, `div`,
  `span`, `strong`, `b`, `em`, `i`, `s`, `del`, `sup`, `sub`, `kbd`, `code`, `pre`, `blockquote`, `ul`, `ol`, `li`, `table`,
  `thead`, `tbody`, `tr`, `th`, `td`, `a` and `img`. Attributes are limited to `title`, `align`, `start`, `alt`, link
  `href`, and image `src` and `width`. Scripts, event handlers, inline styles, forms, embedded pages, inline SVG and
  custom elements are removed before display.
