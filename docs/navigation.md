# Page navigation

Use `<ui-navigation>` for a list and its detail pages in one window. Use an address such as
`main/details` to reach a page from another window or a panel script. Both work within your
plugin and leave the browser URL and history alone.

## A list and a detail page

Save this as `index.html` for the [main window](package.md#windows). Give the navigation a
height so each page can scroll independently. Here it fills the window.

```html
<!doctype html>
<link rel="stylesheet" href="/sdk/app.css">
<link rel="stylesheet" href="style.css">
<script type="module" src="main.js"></script>
<ui-navigation>
  <ui-page name="home">
    <ui-button id="paper">Paper</ui-button>
  </ui-page>
  <ui-page name="details" label="Details">
    <p id="description"></p>
  </ui-page>
</ui-navigation>
```

In `style.css`, set the height and add space around the content.

```css
ui-navigation { height: 100vh; }
#paper, #description { margin: var(--space-3); }
```

In `main.js`, register the page's listener before connecting the navigation to the window.
A request for this page can arrive as soon as you set `navigation.window`.

```js
import '/sdk/ui.js';
import { connect } from '/sdk/nodi.js';

const nodi = await connect();
const navigation = document.querySelector('ui-navigation');
const details = document.querySelector('ui-page[name="details"]');
details.addEventListener('enter', event => {
  const { params } = event.detail;
  document.querySelector('#description').textContent = params?.title ?? 'Untitled';
});
document.querySelector('#paper').onclick = () => navigation.push('details', { title: 'Paper' });
navigation.window = nodi.window;
await nodi.ready();
```

Click **Paper** and then **Back**. Each page belongs to its nearest `<ui-navigation>`,
even through layout elements such as `<ui-split>`. The first page is home. Give each page
a unique `name` within its navigation. A detail page has a Back button and a title from
its `label`. Change the label while the page is open or put content in `slot="header"` to
replace the title after Back. A custom header also works on home.

| Member | Behavior |
|---|---|
| `navigation.push(name, params?)` | Shows a page and returns `true`. An unknown name returns `false` and leaves the current page alone. Pushing home clears the stack above it. |
| `navigation.pop()` | Goes back one page and returns `true`, or returns `false` at home. |
| `navigation.current` | The current `{ name, params }`, or `null` with no pages. |
| `enter` on the page | Fires before sliding in, with `event.detail.params`. Pushing the current page replaces its parameters and fires `enter` again without a slide or another stack entry. Going back skips `enter`. |
| `change` on the navigation | Fires when the current page changes. `event.detail` gives the new `{ name, params }`. |

In the focused window, pushing a detail page moves focus to Back. Going back restores the scroll
position and focus, falling back to the page if the control is gone. Inactive pages stay mounted
and out of the tab order. Slides use `--motion` and `--ease` and follow [motion settings](ui.md#motion).

Set `navigation.window = nodi.window` to handle addresses and the mouse Back button. For a stack
inside a panel's [Settings page](panel-desktop.md#settings), leave `window` unset. The component
handles mouse Back inside its own area.

## Nested navigation and wide layouts

Connect only the outer navigation to `nodi.window`. The Back button goes back one level
starting from its own page. At the inner home page it can take you back in the outer
navigation. Mouse Back goes back one page in the innermost visible navigation that can
go back. When the outer navigation is wide, the search includes every visible pane.

```html
<ui-navigation id="outer">
  <ui-split>
    <ui-page name="folders" slot="sidebar">
      <div slot="header">Folders</div>
      <ui-button id="inbox">Inbox</ui-button>
    </ui-page>
    <ui-page name="mail">
      <ui-navigation id="inner">
        <ui-split>
          <ui-page name="list" slot="sidebar">
            <div slot="header">Inbox</div>
            <ui-button id="letter">Welcome</ui-button>
          </ui-page>
          <ui-page name="message" label="Welcome">Your first message</ui-page>
        </ui-split>
      </ui-navigation>
    </ui-page>
  </ui-split>
</ui-navigation>
```

Use this script with the markup above. Link the same stylesheets as in the first example
and set `#outer { height: 100vh; }` in `style.css`. In a narrow navigation, a direct `ui-split` puts both
panes in one grid cell and hides the divider. The styles for this come from
`/sdk/split.css`, included by `/sdk/app.css`. Link `/sdk/split.css` yourself if you omit
`/sdk/app.css`.

```js
import '/sdk/ui.js';
import { connect } from '/sdk/nodi.js';

const nodi = await connect();
const outer = document.querySelector('#outer');
const inner = document.querySelector('#inner');
document.querySelector('#inbox').onclick = () => outer.push('mail');
document.querySelector('#letter').onclick = () => inner.push('message');
function layout() {
  outer.wide = window.innerWidth >= 700;
  inner.wide = window.innerWidth >= 440;
}
layout();
window.addEventListener('resize', layout);
outer.window = nodi.window;
await nodi.ready();
```

Set the `wide` attribute or boolean property to show all pages in their layout.
`push` and `pop` still update `current` and send their usual events, including `enter` on
push and `change` on a page switch. A wide navigation adds no Back button and leaves focus
and scroll positions alone. It skips slides. Clearing `wide` shows the current page immediately.

## Addresses

An address is a window type, optionally followed by `/` and a page name. Each part uses 1 to 64
lowercase letters, digits, underscores or hyphens and starts and ends with a letter or digit.
`settings` is reserved for your plugin's pages in Settings.

| Address | Destination |
|---|---|
| `main` | Home in your plugin's main window |
| `main/details` | The page named `details` in that window, with only home below it |
| `settings` | Your first registered Settings page |
| `settings/backgrounds` | Your Settings page with `id: 'backgrounds'` |

From a window, call `nodi.open(address, params?)` after connecting.

```js
await nodi.open('main/details', { title: 'Paper' });
```

From your [panel script](panel.md#entry-point), call `panel.open(address, params?)`.
This example uses the [Backgrounds page](panel-desktop.md#settings).

```js
await panel.open('settings/backgrounds', { wallpaper: 'sand' });
```

Both calls return a promise that resolves without a value. They use the topmost window of the
requested type or open one if needed. Neither call selects the target. A click on
Nodi's [Theme settings](themes.md#theme-settings) button selects the destination.

The optional JSON value goes to the page. It does not choose a window or change
`nodi.window.params`. Page requests stay in this browser and are not replayed on reload.
To open a particular instance or get a window ID, use
[`nodi.window.open`](windows.md#opening-windows). Backends have no page-opening API.

## Handling requests yourself

If you draw your own pages, register one synchronous handler before `nodi.ready()`. In this
example the window has a `<p id="description">` and no navigation component.

```js
const stop = nodi.window.onOpenPage(({ name, params }) => {
  if (name !== '' && name !== 'details') return false;
  document.querySelector('#description').textContent =
    name === '' ? 'Home' : params?.title ?? 'Untitled';
  return true;
});
```

A window-only address supplies an empty `name` for home. Registering the handler delivers queued
requests immediately and replaces any previous handler, including one installed by
`navigation.window`. Call `stop()` to unregister it.

## Missing pages

Both calls reject with `BAD_REQUEST` for a malformed address, an undeclared window or a
`settings` address without a panel script. Nodi checks page names at run time. Settings waits
for the panel script to finish loading before reporting a missing page.

The destination briefly shows **Page not found** when a page is missing. This also happens if
your handler returns `false` or a named request has no handler by `nodi.ready()`. The hint stays
out of Notifications. A new window stays at home and an open window keeps its current page.
