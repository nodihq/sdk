# UI components and styles

Link `/sdk/app.css` for theme variables, thin scrollbars, notices and split views. You can also link
`/sdk/tokens.css`, `/sdk/scrollbars.css`, `/sdk/notices.css` and `/sdk/split.css` separately.
Importing `/sdk/nodi.js` or `/sdk/ui.js` enables keyboard-only focus rings. Use `var(--focus-ring)` for
the outline color of your own controls.

## Components

Load `<script type="module" src="/sdk/ui.js"></script>` to register the shared controls for both themes.
For a single control, import its module, such as `/sdk/ui/button.js`, and link `/sdk/tokens.css`.
Tag names and attributes may change before 1.0.

| Component | Shortest markup |
|---|---|
| Button | `<ui-button variant="primary">Save</ui-button>` (default `type` is `button`. `icon` with `aria-label` for icon buttons. `href` for links). Use `aria-disabled="true"` to block activation while keeping focus. |
| Progress button | `<ui-progress-button state="progress" value="42">Download</ui-progress-button>` |
| Menu button | `<ui-menu-button>More<ui-menu-item value="rename">Rename…</ui-menu-item></ui-menu-button>` (after `connect()`, listen for `click` on the item. Use `<ui-divider>` between groups.) |
| Input | `<ui-input type="search" placeholder="Filter"></ui-input>` (`size="large"` for 36 px). The inner input receives `autocapitalize` and `autocorrect`. For `type="date"` and `type="time"`, use native strings such as `2026-12-28` and `03:00` for `value`, `min` and `max`. `type="color"` shows a swatch button and always holds a lowercase `#rrggbb` value. |
| Multiline input | `<ui-textarea rows="4" value="Notes" aria-label="Notes"></ui-textarea>` (put initial text in `value` and use `area.value` for edits) |
| Select | `<ui-select value="a"><option value="a">One</option></ui-select>` |
| Cascading select | `<ui-cascader aria-label="Topic" placeholder="Choose a topic"></ui-cascader>` (set `options` to an array of `{ value, label, icon?, detail?, disabled?, expandable?, children? }` entries) |
| Slider | `<ui-slider min="0" max="1" step="0.01" value="0.8" aria-label="Volume"></ui-slider>` (read `valueAsNumber` on `input` while dragging or `change` on release. Optional `buffered` uses the same units as `value`.) |
| Switch | `<ui-switch checked>System access</ui-switch>` |
| Checkbox | `<ui-checkbox>Delete data</ui-checkbox>` |
| Segmented control | `<ui-segmented value="left"><option value="left">Left</option><option value="right">Right</option></ui-segmented>` (call `focusOption(value, options)` to focus an enabled option without selecting it) |
| Toolbar | `<ui-toolbar><ui-select>…</ui-select><ui-button slot="end">Clear</ui-button></ui-toolbar>` (`variant="subtle"` for grey bar) |
| Split view | `<ui-split width="180"><nav slot="sidebar">…</nav><main>…</main></ui-split>` |
| Tabs | `<ui-tabs aria-label="Files" value="a" addable><ui-tab value="a" closable>Notes</ui-tab><ui-tab value="b">Todo</ui-tab></ui-tabs>` |
| [Page navigation](navigation.md) | `<ui-pages><ui-page name="home">…</ui-page><ui-page name="details" label="Details">…</ui-page></ui-pages>` |
| Sidebar nav | `<ui-nav aria-label="Sections" value="a"><ui-nav-item value="a">General</ui-nav-item></ui-nav>` |
| Group card | `<ui-group heading="General">…</ui-group>` |
| Plugin card | `<ui-plugin-card><span slot="name">Photos</span><ui-button slot="action">Pin</ui-button></ui-plugin-card>` |
| Row | `<ui-row label="Theme" description="Follow system"><ui-segmented>…</ui-segmented></ui-row>` |
| Form field | `<ui-field label="Name" hint="Shown in list" error=""><ui-input></ui-input></ui-field>` |
| Dialog | `<ui-dialog heading="Rename">…<ui-button slot="actions">Cancel</ui-button></ui-dialog>` (call `showModal()` to open and wire Cancel to `close()`) |
| Divider | `<ui-divider></ui-divider>` |
| Status bar | `<ui-statusbar><span>3 items</span><span slot="end">Ready</span></ui-statusbar>` |
| List and item | `<ui-list><ui-list-item interactive selected>file.txt<span slot="end">12 KB</span></ui-list-item></ui-list>` (`compact` on `ui-list`. Check `event.target === item` to tell row clicks from `slot="end"` controls) |
| [Virtual list](#virtual-lists) | `<ui-virtual-list aria-label="Files" style="height: 15rem"></ui-virtual-list>` |
| Tree | `<ui-tree aria-label="Topics"></ui-tree>` (give its parent a height. Call `setChildren(null, items)` with `{ id, text, icon?, expandable?, detail? }` entries and unique string IDs. The optional `detail` string shows a size or count at the right edge.) |
| Badge | `<ui-badge variant="positive">Ready</ui-badge>` (`accent`, `caution`, `danger`) |
| Status dot | `<ui-status variant="positive">Direct</ui-status>` (`caution`, `danger` or omit for neutral) |
| Progress | `<ui-progress value="60"></ui-progress>` (`max` defaults to `100`, unlike native `<progress>` where it is `1`. Omit `value` for indeterminate) |
| Empty state | `<ui-empty>No items yet.<ui-button slot="actions">Add</ui-button></ui-empty>` |
| Banner | `<ui-banner variant="caution">Offline.<ui-button slot="actions" size="small">Retry</ui-button></ui-banner>` (`danger`) |
| Title bar | `<ui-titlebar label="Document"><ui-button slot="actions">Share</ui-button></ui-titlebar>` with its `window` property set to a Nodi window handle (displays the app icon and buttons according to the active theme) |
| Key-value facts | `<ui-facts><ui-fact label="Host" mono>laptop</ui-fact></ui-facts>` |
| Icon | `<ui-icon name="refresh-cw"></ui-icon>` (`size` in positive integer pixels, default `16`). Decorative unless `aria-label` is set. |
| Image | `<ui-image src="./icon.svg" alt="" style="width: 3rem; height: 3rem"></ui-image>` |

Update `state` and the text inside `ui-progress-button` as the task changes. Listen for `click` to start
in `idle` (the default) or retry in `failed`. In `idle`, `variant` accepts `primary`, `danger` or `text`.
In `progress`, the button rounds `value` to a whole percentage and limits it to 0 through 100.
Hover over it or focus it with the keyboard to show **Cancel**. Touch screens have a separate
cancel button. Listen for `cancel` directly on `ui-progress-button` to stop the task. The event
does not bubble. In `busy`, the button shows a spinner and ignores clicks. Screen readers read your
text. `disabled` blocks both actions in any state.

Give `ui-plugin-card` a `name` slot and add `icon`, `description`, `badge`, `stars` and `action` as needed.
Listen for `open` directly on the card to show details. A click, Enter or Space fires `open`, which
does not bubble. A button in `action` handles its own clicks without opening the card.

Size `ui-image` with CSS. It loads `src` when it comes into view and shows a placeholder if `src`
is empty or fails to load. Set `alt` to describe the image or use `alt=""` for decoration.
Style the image with `ui-image::part(image)` and the placeholder with `ui-image::part(placeholder)`.

`ui-tabs.value` selects the child with that value. Give each tab a unique value. Click or use Left, Right, Home
and End to switch tabs. The list has one Tab stop and scrolls to the selection. When tabs overflow, vertical wheel
scrolling moves the list horizontally and a floating thumb appears on hover, scroll or keyboard focus. A user selection fires
`change` on the bar. Setting `value` directly is silent. With `closable`, the close button, Delete and middle-click
request `close` on the tab with `event.detail.value`. With `addable`, the fixed plus button requests `add` on the
bar with the button click in `event.detail.sourceEvent`. Both requests bubble. Handle them to change the children
and update `value`. The bar leaves the children in place. These controls are independent of window grouping.

The panel displays the select, cascader, date, time and color pickers above app windows. A picker can
extend outside the frame, so styles such as `ui-cascader::part(popup)` only apply when the popup
is local. Keep using the control’s normal properties and events. The SDK opens a local popup if
the display data exceeds 1 MiB. Labels in a popup show up to 200 characters and preserve the
underlying values.

For a date or time, type in the field or use its button or Alt+Down. The picker respects `min`,
`max`, `step` and `required`. Time steps are in seconds. Steps below 60 add a seconds column.
Use the arrow keys to move, Page Up and Page Down to change months, and Shift with either key
to change years. Escape cancels.

For a color, listen for `input` to preview while the user drags and for `change` to save the released or
confirmed color. Escape restores the color from before the picker opened and sends `input`, plus `change`
if a color was already saved while it was open. Clicking outside keeps the current color.

The cascader's `value` is a path of option values, submitted as JSON. Listen for `change` when a user selects a leaf.
On `expand`, if `event.detail.loaded` is false, pass `event.detail.path` to `setChildren(path, items)` or `setError(path, message)`.
Set `fallbackLabel` to show a saved selection while its path is unavailable.

On tree `expand`, if `event.detail.loaded` is false, call `setChildren(event.detail.id, items)` or `setError(id, message)`.
Use `open` to act on a leaf, `change` to read `tree.value`, `menu` for context actions and `await tree.edit(id)` to rename.

For a dialog form, link the submit button in `slot="actions"` to the form with `form="your-form-id"`.
Handle `submit`, call `preventDefault()` and close the dialog on success. `method="dialog"` is unsupported.

Form controls wrap native HTML elements (`button`, `input`, `select`, `progress`) and work in forms with `FormData`,
`reset()`, `<fieldset disabled>` and `<label>`. Controls inside grey surfaces (`ui-group`, `ui-banner`,
`ui-toolbar[variant="subtle"]`) automatically switch to `--surface`. For an icon that is not included, place your own `<svg>` directly inside
`<ui-button>` or other components. For icon-only buttons, put `aria-label` on `<ui-button icon aria-label="…">` rather
than on the inner `<ui-icon>`. To customize appearance, override the design variables from `/sdk/tokens.css`, style
layout tags directly with normal CSS, or target exposed `::part(…)` selectors (such as `::part(control)`).

Two form details differ from plain HTML elements: when a form has several `<ui-button type="submit">` buttons, read
their `name` and `value` from `FormData` rather than `event.submitter`, which is `null`. When a form uses
`<ui-button type="submit">` and should submit on Enter, use `<ui-input>` inside the form instead of mixing native
`<input>` elements.

Import individual controls from `/sdk/ui/<name>.js`. For example, `/sdk/ui/icon.js` loads the icon data.
The [Window Controls example](../examples/window-controls/README.md) uses a custom title bar.

To put an icon after an option in `ui-segmented`, add it alongside the options with a slot named
`after-` followed by the option value. For example, `<ui-icon slot="after-right" name="circle-alert" aria-label="Needs attention"></ui-icon>`
becomes part of the label for `right`. Clicking it selects the option. Use a non-interactive element.

## Virtual lists

Use `ui-virtual-list` for long lists. Give it a height so it can scroll. In your page module,
set `renderItem(item, element, index)` to fill or update a row, then assign an array to `items`.

```js
const list = document.querySelector('ui-virtual-list');
list.itemKey = 'name';
list.renderItem = (file, element) => {
  element.textContent = file.name;
};
list.items = Array.from({ length: 1000 }, (_, i) => ({ name: `Photo ${i + 1}.jpg` }));
```

By default the list measures each row. For a fixed height in pixels, set `itemHeight` or
`item-height`. Rows far from view can be removed, so keep their state in your data. To keep
focus on the same item when the array changes, give each item a stable, unique key. Set
`itemKey` to a property name (also accepted as `item-key`) or a function that takes `(item, index)`
and returns a string or number. The default key is the index.

Use Up, Down, Page Up, Page Down, Home and End to move between rows. Call
`list.scrollToIndex(index, { align })` with a zero-based index and `start`, `center`, `end` or
`auto` (the default) to bring a row into view.

## Styles

The panel applies the active [theme](themes.md) and the user's [Appearance choices](themes.md#user-settings-take-priority). Pages
that use these CSS variables follow theme, font and light/dark changes automatically.

Avoid hardcoding pixel heights on rows, buttons or text containers—use `min-height` or the control
and row height variables (`--control-height`, `--row-height`) so text does not clip when the user
increases **Font size** in Settings.

| Use | Common variables |
|---|---|
| Backgrounds | `--surface`, `--surface-subtle`, `--surface-hover`, `--surface-active`, `--border` |
| Text | `--text`, `--text-secondary`, `--font`, `--font-mono`, `--text-xs` (11 px), `--text-s` (12 px), `--text-m` (13 px), `--text-l` (15 px), `--text-xl` (20 px) |
| Color | `--accent`, `--on-accent`, `--danger`, `--on-danger`, `--positive`, `--caution`, `--focus`, `--focus-ring` |
| Controls and rows | `--control-height`, `--control-radius`, `--row-height`, `--row-radius` |
| Scrollbars | `--scrollbar-size`, `--scrollbar-radius`, `--scrollbar-track`, `--scrollbar-thumb`, `--scrollbar-thumb-hover`, `--scrollbar-thumb-active` |
| Shadows | `--shadow-window`, `--shadow-window-selected`, `--shadow-menu` |
| Corners | `--radius-s` (6 px), `--radius-m` (10 px), `--radius-l` (14 px) |
| Spacing | `--space-1` through `--space-6` (4, 8, 12, 16, 24, 32 px) |
| Motion | `--motion-fast` (120 ms), `--motion` (180 ms), `--ease`. Both durations are zero with reduced motion. |

Default sizes shown above come from the built-in theme and can change with the active theme or user
font size. See [Theme tokens](theme-tokens.md) for the full list.

Use `--on-accent` on solid `--accent` fills and `--on-danger` on solid `--danger` fills.
A selected `<ui-nav-item>` uses `--text` on `--surface`.

## Motion

Use `var(--motion)` for transitions such as a page slide and `var(--motion-fast)` for brief
changes such as hover. For example, use `transition: opacity var(--motion-fast) var(--ease)`.
Both durations become zero when the user chooses **Animations → Off** or the system requests
reduced motion. Apply the final state even if no `transitionend` event fires.

For a scripted animation, read the computed duration in milliseconds each time the effect starts.
Skip playback at zero. See the [minimize animation](panel-windows.md#animations) for an example.

## Split views

Import `createSplit` from `/sdk/split.js` and link `/sdk/app.css`. Give the container two children,
a sidebar with an ID and a content pane. Put the sidebar's scrolling list inside it to leave room for the
separator. Call `createSplit(container, { defaultWidth, width, onChange })` with widths in CSS pixels.
The sidebar keeps its width down to 140 px, leaving at least 200 px for the content when possible.
Resizing the window never changes the saved width. Drag the separator, press Escape to cancel, or double-click
to restore the default. Left and Right move it by 16 px, Home and End take it to the limits.
`onChange(width)` runs once at the end of an adjustment. Apps and plugins can save the width with `nodi.data`,
pass changes from other windows to the returned object's `setWidth(width)`, and call `dispose()` when done.

## Notices

Include `/sdk/app.css` for their appearance. Call `nodi.notices.attach(content, restoreFocus?)` once with an element
in the page to make space for a notice above or below it. Without an attachment the notice floats at the window edge.
Settings moves the notice while keeping its buttons and their focus.

A new notice slides in from the window edge. If it closes by itself and so does the one next to it, it covers and ends that
one. Notices that stay until closed are pushed further into the window and remain visible. Showing the same `done` or
`error` again replaces an earlier one that stays.

Give `nodi.notices.show` a `kind` of `done`, `error`, `question` or `progress`, and a nonempty `text` summary.
Optional `detail` and `note` add lines. `items` is an array of `{ name, reason? }`, with `monoItems` for paths shown
in a fixed-width font. `progress` is a fraction from 0 to 1, or `null` for indeterminate progress.
Actions are `{ label, run, variant?, disabled?, title? }`, with `primary` and `danger` variants.
`run(event)` runs during the button's click event. `update` changes the given fields. Pass `undefined` to clear an optional field.

`done` and `error` notices close after five seconds of visible time. The user can choose another time and which of the two
close. An error with actions or `items` stays until closed, as do `question` and `progress`. The line at its lower edge shows the remaining time, except
with reduced motion. Hover, focus inside the notice, minimizing the window or switching browser tabs pauses the timer.
`done` and `error` include `Dismiss`.
Questions and errors are announced immediately. Progress announces its opening text without repeating progress updates.
If the notice has focus when it closes, the SDK calls `restoreFocus()` or focuses the attached element.
Use `hasFocus()` on a handle to check whether focus is inside the notice, and `focus(label)` to focus an action.
`onClose()`, when supplied, also runs on dismissal and expiry.

If a button starts a device call, invoke it directly from the action's click callback so the
[usual checks](windows.md#user-actions) apply.

## Notifications

The panel records `done`, `error` and `question` notices. A `progress` notice stays in the window. Use a single nonempty line of 1 to 200 code points
without control characters for the summary. The panel uses the plugin's name and icon. An open window
adds a history entry even behind other windows or in a background browser tab. A minimized window
or an inactive tab in a group also shows a desktop notice. Opening it selects the window.

[Backend notifications](backends.md#notifications) appear on the desktop even when the window is
open. Avoid sending one if your window already showed it. Use the same `id` on each device for a
shared reminder. Clicking opens the requested window when available. A panel opened later shows
missed notifications as unread in Notifications.

Desktop notices never take focus. The user can reach them with Tab. `done` and `error` notices close after the same time, and hover, focus
inside or a hidden browser tab pauses the timer. Questions stay until dismissed or until the window opens. History keeps the latest 200 entries per browser. Opening the window or
dismissing a notice marks it read. Opening Notifications marks all read.

If permitted, the browser shows a notification when the panel is in the background or lacks focus.
Newer notices for the same window replace older ones. Clicking one opens the panel and focuses the
window if it still exists. Opening or removing the window closes the pending browser notification.
Plugins cannot read the browser notification permission.
