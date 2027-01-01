# Themes

A theme changes the colors, typography, spacing, borders, shadows, title bar layout, icons, cursors,
fonts and wallpaper of the Nodi Control Panel and all apps that use the shared styles. Themes require no
permissions.

With the [editor schemas](../README.md#editor-setup), type a key inside `values` to see
supported tokens. Hover over a token for its description. The editor flags unknown names
and suggests allowed values for choice and list tokens.

## A minimal theme

Create a directory called `paper-theme` with three files. Keep the directory outside any zip output
path.

**`paper-theme/manifest.json`**

```json
{
  "$schema": "https://raw.githubusercontent.com/nodihq/sdk/main/schema/manifest.json",
  "schema": 1,
  "id": "example.paper-theme",
  "name": "Paper Theme",
  "description": "Warm light theme for the Control Panel.",
  "version": "1.0.0",
  "icon": "icon.svg",
  "windows": {},
  "backend": null,
  "permissions": {
    "devices": false,
    "internet": false,
    "systemAccess": "none",
    "capabilities": []
  },
  "themes": {
    "light": [
      { "id": "day", "name": "Paper Day", "file": "themes/day.json" }
    ]
  }
}
```

**`paper-theme/themes/day.json`**

```json
{
  "$schema": "https://raw.githubusercontent.com/nodihq/sdk/main/schema/theme.json",
  "values": {
    "surface": "#fbf8f2",
    "surface-subtle": "#f1eadf",
    "text": "#2a241d",
    "text-secondary": "#6c6154",
    "accent": "#8a4b12",
    "on-accent": "#ffffff",
    "desktop-background": "#e9e0d2"
  }
}
```

**`paper-theme/icon.svg`**

```svg
<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="14" fill="#f1eadf"/>
  <circle cx="32" cy="32" r="16" fill="#8a4b12"/>
</svg>
```

Start Nodi on a device in a network, then pack or run the directory in development mode:

```sh
nodi plugin pack paper-theme -o paper-theme.zip
nodi plugin dev paper-theme
```

Select **Paper Day** in the Control Panel:

- Open **Settings → Appearance → Theme** and choose **Paper Day** under **Light theme**.
- Or open **Plugins → Themes**, select **Paper Theme**, and click **Use** next to **Paper Day**.
  If your appearance mode is pinned to Dark, clicking **Use** on a light theme also switches to Light
  so you see it immediately.

While `nodi plugin dev` is running, edit `themes/day.json` (for example, change `accent` to `#1d6f5c`)
and save. Nodi repacks the directory automatically and updates the Control Panel and open app
windows live—no page refresh is needed. Press `Ctrl+C` to stop `dev` and return to the built-in
**Nodi** theme.

To install the packaged theme on all devices in your network:

```sh
nodi plugin install paper-theme.zip
```

## Multiple themes, IDs and display order

A single package can declare up to 32 themes total under `themes`, grouped into optional `"light"`
and `"dark"` arrays. Here is an example with one light theme and two dark variants:

```json
"themes": {
  "light": [
    { "id": "latte", "name": "Latte", "file": "themes/latte.json" }
  ],
  "dark": [
    { "id": "frappe", "name": "Frappe", "file": "themes/frappe.json" },
    { "id": "mocha", "name": "Mocha", "file": "themes/mocha.json" }
  ]
}
```

Each entry in `"light"` or `"dark"` requires:

- `id`: stable identifier using 1 to 64 lowercase letters, digits, underscores or hyphens, starting
  and ending with a letter or digit. IDs must be unique across the whole package, including between
  `light` and `dark`. **Do not change an existing theme's `id` across upgrades**: Nodi saves the
  user's selection as `<plugin id>/<theme id>`, so renaming `name` or reordering the array keeps
  their selection intact, whereas changing `id` resets them back to the default **Nodi** theme.
- `name`: display name (1 to 40 printable characters, one line, no edge or double spaces).
- `file`: package-root path to a `.json` theme file (at most 256 KiB, not `manifest.json`, and
  outside `native/`). Multiple entries may point to the same file.

Omitting both `"light"` and `"dark"`, or leaving both as empty arrays `[]`, counts as having no
themes.

**Display order follows array order.** Nodi does not sort themes alphabetically within a package:

- In **Settings → Appearance → Theme** (`Light theme` and `Dark theme`), **Nodi** appears first,
  followed by installed theme packages sorted by plugin name (ties by plugin ID), with each
  package's themes in the exact order listed in its `"light"` or `"dark"` array.
- In **Plugins** details and CLI summaries (`nodi plugin install`, `nodi plugin dev`, `nodi plugin list --json`),
  Nodi lists `"light"` themes first and then `"dark"` themes, each in manifest array order.

## Theme settings

Add `settingsPage` to an entry in the manifest's `themes.light` or `themes.dark` array to give
that theme a **Theme settings** button. For example, a plugin that registers the
[Backgrounds page](panel-desktop.md#settings) can use this entry.

```json
{
  "id": "latte",
  "name": "Latte",
  "file": "themes/latte.json",
  "settingsPage": "settings/backgrounds"
}
```

Use a [window or window/page address](navigation.md#addresses) in the same plugin.
`settings` opens your first registered Settings page and `settings/backgrounds` selects that
sidebar item. Both require a [panel script and permission](package.md#panel). To use your own
window instead, declare it in `windows` and use an address such as `main` or `main/details`.
Nodi reserves the window name `settings`. It checks the address and window in the manifest
and looks up the page [when opened](navigation.md#missing-pages).

In **Settings → Appearance**, the button sits to the left of the selected theme's menu.
**Plugins** shows it beside each applicable theme while the plugin is enabled. Clicking it opens
and selects the destination. Omit `settingsPage` to leave out the button.

## Theme files and defaults

Each theme file is a JSON object (up to 256 KiB, `{}` is valid) with no `name` or `mode` fields.
Every section (`values`, `icons`, `apps`, `cursors`, `fonts`, `wallpaper`) is optional, and an
optional top-level string `"$schema"` is allowed and ignored (Nodi never downloads or forwards it).
Any token omitted from `values` keeps Nodi's default, and a value equal to that default counts as
omitted.

Many component tokens derive from base tokens through `var()` references. For example, changing
`accent` automatically updates primary buttons, selected list rows, switches, sliders,
progress bars, active ports, snap previews and selected menu items. Start by adjusting the base
tokens (`surface`, `surface-subtle`, `surface-hover`, `surface-active`, `border`, `text`,
`text-secondary`, `accent`, `on-accent`), and only override component tokens where you want them to
differ.

Set `focus` separately for focus indicators. Pair `accent` with `on-accent` and `danger` with
`on-danger` for text and icons on solid fills. The selected sidebar item uses `text` on `surface`.

See [Theme tokens](theme-tokens.md) for the full list and
[Default Theme](../examples/default-theme/README.md) for a complete reference package with both
`themes/light.json` and `themes/dark.json`.

## Token values

Each entry in `values` maps a token name (without the leading `--`) to a value matching its type in
[Theme tokens](theme-tokens.md):

| Type | Accepted values in a theme file | How Nodi applies it |
|---|---|---|
| `color` | CSS color string (`#8a4b12`, `rgb(…)`, `oklch(…)`, `color-mix(…)`) or `var(--name)` | CSS custom property |
| `length` | Finite number in CSS pixels (`44`) or standalone `var(--name)` | `<n>px` |
| `time` | Finite number in milliseconds (`150`) or standalone `var(--name)` | `<n>ms` |
| `number` | Finite number (`0.9`, `600`) or standalone `var(--name)` | Unitless CSS value |
| `shadow` | CSS `box-shadow` string (or `"none"`) or `var(--name)` | CSS custom property |
| `font` | CSS `font-family` stack string or `var(--name)` | CSS custom property |
| `easing` | CSS timing function (`cubic-bezier(…)`, `linear`, `steps(…)`) or `var(--name)` | CSS custom property |
| `choice` | One of the token's allowed strings (for example `"left"` or `"right"`) | Read by the Control Panel |
| `flag` | Boolean (`true` or `false`) | Read by the Control Panel |
| `list` | Array of unique allowed strings (for example `["close", "minimize", "maximize"]`) | Read by the Control Panel |

### Using `var(--name)` references

Any CSS token (`color`, `length`, `time`, `number`, `shadow`, `font`, `easing`) can reference
another CSS token with `var(--name)`:

- Numeric tokens (`length`, `time`, `number`) accept only a standalone `var(--name)` of the same
  type.
- Color and shadow strings can embed `var(--name)` inside allowed functions such as
  `color-mix(in srgb, var(--accent) 18%, transparent)`. Shadow values may reference `shadow`,
  `color` and `length` tokens.
- **Fallback values are not allowed.** Write `var(--accent)`, not `var(--accent, #0066cc)`.
- **Circular references are rejected**, including cycles through default values (for example,
  setting `text` to `var(--button-text)` when `button-text` defaults to `var(--text)`).
- Panel-only tokens (`choice`, `flag`, `list`) cannot use `var()` and cannot be referenced by
  `var()`.

### Title bar controls

`titlebar-padding` sets a minimum horizontal inset. The panel and `<ui-titlebar>` keep at least
8 px on each side and move the icon and buttons inward to clear large window corners.

`titlebar-buttons` sets whether window buttons sit on the `"left"` or `"right"`. If you set
`titlebar-buttons` to `"left"` and omit `titlebar-controls`, Nodi orders the buttons
`["close", "minimize", "maximize"]`. If you set `titlebar-controls`, Nodi shows only the listed
buttons in that exact order, with one exception: if your theme keeps the buttons on the right in the
default order and the user moves them to the left in Settings, they become
`["close", "minimize", "maximize"]`.

### Rejected syntax

Because themes require no permissions, Nodi restricts what token values can contain so a theme
cannot load external URLs or inject CSS rules:

- `null` and nested objects are rejected. Strings must be 1 to 1024 UTF-8 bytes on a single
  printable line.
- These characters are forbidden in every string value: `\`, `;`, `{`, `}`, `@`, `!`, `<` and `/*`.
- Quotes (`"` and `'`) and non-ASCII characters are allowed only in `font` tokens.
- Quotes and parentheses must be balanced. Every CSS function must be in the allowlist:
  `rgb`, `rgba`, `hsl`, `hsla`, `oklch`, `oklab`, `lab`, `lch`, `hwb`, `color`, `color-mix`, `light-dark`,
  `var`, `cubic-bezier`, `linear` and `steps`.
- Functions such as `url()`, `image-set()`, `src()`, `element()`, `attr()` and `env()` are always
  rejected. Bundle images and fonts using the dedicated theme file fields below.
- At run time, Nodi expands all `var()` references before applying them. Any value whose expanded
  string exceeds 4096 UTF-8 bytes or fails the browser's `CSS.supports()` check is ignored and falls
  back to Nodi's default, with a warning in the browser console.

## Icons, apps, cursors, fonts and wallpaper

Every asset path starts at the **package root** (not relative to the theme JSON file) without a
leading slash, must exist as a regular file in the zip, cannot contain `#`, and must stay outside
`native/`.

Here is a complete theme file (`themes/day.json`) using all five asset fields, referenced from
`manifest.json` under `"themes": { "light": [{ "id": "day", "name": "Paper Day", "file": "themes/day.json" }] }`:

```json
{
  "values": {
    "accent": "#8a4b12",
    "font": "\"Paper Sans\", sans-serif"
  },
  "icons": {
    "x": "icons/close.svg",
    "minus": "icons/minimize.svg"
  },
  "apps": {
    "files": "apps/files.svg",
    "nodi.settings": "apps/settings.svg"
  },
  "cursors": {
    "pointer": { "image": "cursors/pointer.png", "x": 6, "y": 2 }
  },
  "fonts": [
    {
      "family": "Paper Sans",
      "file": "fonts/paper-sans.woff2",
      "weight": "400 700",
      "style": "normal"
    }
  ],
  "wallpaper": {
    "image": "wallpapers/day.webp",
    "fit": "fill"
  }
}
```

### Interface icons (`icons`)

Maps `<ui-icon>` names to `.svg` files in the package. Nodi renders custom interface icons as CSS
masks using `currentColor`, so they automatically match text and button colors and never run scripts
or load external resources. If an icon fails to load, Nodi keeps the built-in icon. Unrecognized icon
names are ignored at run time.

Key names must match `^[a-z]([a-z0-9-]*[a-z0-9])?$` (at most 64 bytes). The built-in `<ui-icon>`
names are:

`app-window`, `archive`, `arrow-down`, `arrow-left`, `arrow-right`, `arrow-up`, `ban`, `bell`,
`calendar`, `camera`, `check`, `chevron-down`, `chevron-left`, `chevron-right`, `chevron-up`,
`chevrons-up-down`, `circle-alert`, `circle-check`, `circle-exclamation-point`,
`circle-question-mark`, `circle-x`, `clipboard`, `clock`, `copy`, `cpu`, `download`, `ellipsis`,
`ellipsis-vertical`, `external-link`, `eye`, `eye-off`, `file`, `file-text`, `folder`,
`folder-open`, `folder-plus`, `funnel`, `globe`, `grip-vertical`, `hard-drive`, `house`, `image`,
`images`, `info`, `key`, `laptop`, `layout-grid`, `link`, `list`, `list-checks`, `loader-circle`,
`lock`, `lock-open`, `log-in`, `log-out`, `mail`, `maximize-2`, `memory-stick`, `menu`,
`minimize-2`, `minus`, `monitor`, `moon`, `network`, `palette`, `pause`, `pencil`, `pin`, `play`,
`plug`, `plus`, `power`, `puzzle`, `redo-2`, `refresh-cw`, `rotate-ccw`, `rotate-ccw-clock`,
`save`, `scissors`, `search`, `server`, `settings`, `shapes`, `share-2`, `shield`,
`sliders-horizontal`, `smartphone`, `square`, `square-terminal`, `star`, `sun`, `tag`, `terminal`,
`trash`, `triangle-exclamation-point`, `undo-2`, `upload`, `user`, `users`, `volume-2`, `volume-x`,
`wifi`, `wifi-off`, `wrench`, `x`, `zoom-in`, `zoom-out`.

### App icons (`apps`)

Maps app IDs to `.svg`, `.png` or `.webp` files in the package. Overrides apply in the launcher,
window title bars, Plugins and notifications. If an image fails to load, Nodi keeps the app's own
icon.

Built-in app IDs:

- Apps: `clock`, `files`, `monitor`, `notes`, `terminal`
- Control Panel windows: `nodi.devices`, `nodi.notifications`, `nodi.plugins`, `nodi.settings`

You can also target any third-party plugin by its manifest `id`.

### Cursors (`cursors`)

Maps cursor names to `{ "image", "x"?, "y"? }`:

- `image`: `.svg` or `.png` file in the package.
- `x`, `y`: optional non-negative integer hotspot coordinates in pixels (default `0`).

Allowed cursor names: `default`, `pointer`, `text`, `grab`, `grabbing`, `not-allowed`, `ew-resize`,
`ns-resize`, `nesw-resize`, `nwse-resize`, `col-resize`.

### Fonts (`fonts`)

An array of bundled `.woff2` font faces loaded into both the Control Panel and app windows:

- `family`: printable font family name (1 to 100 characters, no leading or trailing spaces, no
  quotes or forbidden CSS characters).
- `file`: `.woff2` file in the package.
- `weight`: optional `"normal"` (default), `"bold"`, a number from `1` to `1000`, or an ascending
  range such as `"400 700"`.
- `style`: optional `"normal"` (default), `"italic"` or `"oblique"`.

After declaring a font face in `fonts`, reference its `family` name in `values.font`,
`values["font-mono"]` or `values["titlebar-font"]`. Fonts from both the selected light theme and the
selected dark theme are loaded.

### Wallpaper (`wallpaper`)

An optional object `{ "image", "fit"? }` that sets the theme's desktop background:

- `image`: `.svg`, `.png`, `.webp`, `.avif`, `.jpg` or `.jpeg` file in the package.
- `fit`: optional `"fill"` (default, covers the desktop), `"fit"` (shows the whole image with
  `desktop-background` behind uncovered edges), `"stretch"`, `"center"` or `"tile"`.

The **Theme** card under **Settings → Appearance → Wallpaper** previews the active theme's
wallpaper, and the desktop displays it only when **Wallpaper** is set to **Theme** (the default
when the user has not picked another wallpaper). If the user selects a built-in wallpaper or
uploads their own image, the desktop stops showing the theme's wallpaper until they select
**Theme** again. If the active theme omits `wallpaper`, **Theme** shows Nodi's default **Mist**
wallpaper.

## User settings take priority

In **Settings → Appearance**, a user's choice overrides both
[panel changes](panel-desktop.md#theme-values) and the active theme. The four choices below
sync across devices. Each starts at **Theme**. See [affected tokens](theme-tokens.md#appearance-overrides)
for the exact list, including component values set explicitly by the theme.

- **Accent color** replaces `accent`, `on-accent`, `focus` and related colors for buttons,
  controls, selections, menus, ports and snap previews. The nine presets have light and dark
  variants. **Custom** saves the color as chosen. For each mode Nodi lightens or darkens it
  only as needed to reach 3:1 contrast against that mode's `surface`, then chooses black or
  white for `on-accent` by contrast. Theme colors and presets skip this correction. Blue keeps
  Nodi's default focus and foreground colors. `danger` and `on-danger` stay independent.
- **Corners** replaces base and component radii. **Small**, **Medium** and **Large** set
  `radius-s`, `radius-m` and `radius-l` to 3/6/9, 6/10/14 and 10/16/22 px respectively.
  Checkbox radii are 2, 3 and 5 px. Pill shapes stay round and snapped and maximized windows
  have square corners. **None** sets all these radii to zero.
- **Shadows** resets component shadows to Nodi's defaults. **Light** halves their opacity,
  **Medium** keeps it and **Strong** multiplies it by 1.6. Tokens whose default is `none`
  keep their theme or panel values in these three modes. **None** removes all shadows.
- **Animations** sets `motion-fast` and `motion` to 60 and 90 ms for **Fast**, 120 and 180 ms
  for **Normal**, or zero for **Off**. The theme's `ease` still applies. A system request for
  reduced motion always sets both durations to zero. See [Motion](ui.md#motion).

On supported browsers, Nodi draws smoother curves on windows, dialogs, menus and notifications.
This affects rendering only. Radius values are still in CSS pixels and zero still means square.

Other Appearance choices also take priority.

- **Font**: chooses `Theme`, `System`, a locally installed font or a custom font name. A non-Theme
  choice replaces `font` (leaving `font-mono` untouched).
- **Font size**: chooses `Theme` or `12 px`–`18 px` for body text (`text-m`). Nodi scales all tokens
  marked as scaling in [Theme tokens](theme-tokens.md) by `userSize / themeTextM` (control and bar
  heights do not shrink below their base sizes when the scale factor is less than `1`).
- **Wallpaper**: chooses `Theme`, a built-in wallpaper (`Mist`, `Sand`, `Meadow`, `Paper`) or an
  uploaded image. Any choice other than `Theme` overrides the theme's `wallpaper`.
- **Title bar → Button position**: chooses `Theme`, `Left` or `Right`, overriding
  `titlebar-buttons`.
- **Title bar → Title position**: chooses `Theme`, `Left` or `Center`, overriding `titlebar-title`.

Choosing **Theme** releases that override. Panel changes still take priority over theme values.

## What themes do not control

- **Terminal colors**: Terminal keeps its own light and dark color palettes (background, foreground
  and 16 ANSI colors) so shell output stays legible. Its scrollbar colors and monospace font
  (`--font-mono`) still follow the theme.
- **Editor syntax highlighting**: Code syntax highlighting colors are not controlled by UI theme
  tokens.
- **Admin dialogs and the password window**: The admin confirmation dialog and the separate admin
  password input window follow light and dark mode and ignore theme tokens, icons and cursors.
  Admin dialogs also respect **Animations → Off** and system reduced motion.
- **Connection wire colors**: Wire colors are chosen per connection. Themes control wire widths,
  opacity, flowing dots and minimized wire labels.

## Packaging and compatibility

`nodi plugin pack` and `nodi plugin dev` check:

- manifest fields, `themes.light` and `themes.dark` entries (`id`, `name`, `file` and optional
  `settingsPage`), the address and target window, and uniqueness of `id` across both arrays;
- that each theme file exists, is at most 256 KiB and is valid JSON with no unknown or duplicate fields;
- every token name in `values` against Nodi's token registry, its type, `choice`/`list` values,
  `var()` target types and circular references (including cycles with default values);
- safety rules on every string value (length, characters, balanced quotes/parentheses, allowed
  functions, no `var()` fallbacks);
- that every file in `icons`, `apps`, `cursors`, `fonts` and `wallpaper` exists in the zip with an
  allowed extension and lies outside `native/`, and that archive limits pass.

When a package is installed on another version of Nodi whose token registry differs, Nodi does not
reject the plugin for unknown or changed tokens. Any token that the running version does not
recognize—or whose type or allowed values no longer match—falls back to Nodi's default with a
warning in the browser console, while all other tokens and assets apply normally. Security checks
(forbidden characters, disallowed functions such as `url()`, invalid paths) still apply on every
version.

## If a theme makes the interface unreadable

If a theme hides text or controls so you cannot switch back in Settings:

- **During `nodi plugin dev`**: press `Ctrl+C` in the terminal running `dev`. The Control Panel
  returns to the built-in **Nodi** theme immediately.
- **For an installed theme**: disable the plugin from the command line on any device in the network
  where Nodi is running:

```sh
nodi plugin disable example.paper-theme
```

You can pass either the plugin ID or its name (if unique). Nodi prompts for the admin password
(or pass `-p`). Disabling applies to all devices in the network and immediately falls back to the
built-in **Nodi** theme while leaving your saved theme selection intact. Run `nodi plugin list` if
you need to look up the plugin ID.
