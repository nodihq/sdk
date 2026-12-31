# Nodi SDK

Install [Nodi](https://github.com/nodihq/nodi-releases), put `nodi` on your path and run

```sh
nodi plugin create
```

Enter your GitHub account and a plugin name, then choose a [template](docs/commands.md#create-a-project).
For a JavaScript, Go or native backend, press Enter to include a window or type `n` to omit it.
You can also pass `--no-window`. The generated README shows how to call the backend from a terminal.
Nodi downloads the files from this repository and prints the commands to run in your terminal.
To run the plugin with `nodi plugin dev`, start Nodi on a device in a network.
The Go and native templates also need Go 1.26 or later.

This repository contains the Go package for Nodi plugins, the plugin reference and seven examples.
JavaScript backends, window pages, [panel plugins](docs/panel.md) and [themes](docs/themes.md) use
the SDK that Nodi provides.
They need no Go module.

The API can change until version 1.0.

## A Go plugin

Start in an empty directory. Keep the plugin files in `echo/` so the zip goes outside the package.

```sh
go mod init example.com/echo
go get github.com/nodihq/sdk@v0.5.0
mkdir echo
```

Save this as `echo/manifest.json`.

```json
{
  "$schema": "https://raw.githubusercontent.com/nodihq/sdk/main/schema/manifest.json",
  "schema": 1,
  "id": "example.echo",
  "name": "Echo",
  "description": "Returns the input unchanged.",
  "version": "1.0.0",
  "icon": "icon.svg",
  "windows": {},
  "permissions": {
    "devices": false,
    "internet": false,
    "systemAccess": "none",
    "capabilities": []
  },
  "backend": {
    "type": "wasm",
    "main": "main.wasm",
    "events": [],
    "alwaysRunning": false,
    "operations": {
      "echo": {
        "description": "Returns the input unchanged.",
        "input": { "type": "object" },
        "output": { "type": "object" },
        "effects": false,
        "twoWay": false,
        "public": false
      }
    }
  }
}
```

Save this as `echo/icon.svg`.

```svg
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <circle cx="32" cy="32" r="30" fill="#2458a6"/>
</svg>
```

Save this as `echo/main.go`. The SDK exports `nodi_run` for WebAssembly.

```go
package main

import (
	"context"
	"encoding/json"

	"github.com/nodihq/sdk"
)

func init() {
	if err := nodi.On("echo", echo); err != nil {
		panic(err)
	}
}

func echo(_ context.Context, input json.RawMessage, _ nodi.Invocation) (json.RawMessage, error) {
	return input, nil
}

func main() {}
```

Build and check the package. Run the directory on this device with `dev`.
Rebuild after changing the Go code. Nodi picks up the new `main.wasm`. Press Ctrl+C to stop.

```sh
GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 go build -buildmode=c-shared -o echo/main.wasm ./echo
nodi plugin pack echo -o echo-1.0.0.zip
nodi plugin dev echo
```

## Names and errors

Use camelCase for fields and methods (`systemAccess`, `addPage`). Error codes use uppercase
letters and underscores (`NOT_FOUND`). Use lowercase words joined by hyphens for other
multiword values and identifiers (`before-close`, `top-right`, `window-radius`).
See the [error code table](docs/backends.md#error-codes) for JavaScript and Go constants.

## Editor setup

Projects made with `nodi plugin create` include JavaScript completion.
For other projects, copy [jsconfig.json](jsconfig.json) and the [editor](editor/)
directory into your project root, alongside the plugin directory. For example, put them
next to `echo/` and pack only `echo/`. If you have a jsconfig already, merge its
`compilerOptions.paths` with the two mappings here. Adjust the paths if you move `editor/`.
This configuration leaves JavaScript type checking off.

In a window script, use the modules served by Nodi.

```js
import { connect, ErrorCode } from '/sdk/nodi.js';
const nodi = await connect();
```

In a JavaScript backend, use the sandbox module.

```js
import nodi, { ErrorCode } from 'nodi';
```

Type `nodi.` or `ErrorCode.` for suggestions. The files in `editor/` are only for your editor.
Nodi supplies both modules at run time.

For JSON completion and diagnostics, add a top-level `$schema` string to each file.
Use the [manifest](docs/package.md#manifest) and [theme](docs/themes.md#a-minimal-theme)
examples as templates.

| File | `$schema` |
|---|---|
| `manifest.json` | `https://raw.githubusercontent.com/nodihq/sdk/main/schema/manifest.json` |
| Each theme file | `https://raw.githubusercontent.com/nodihq/sdk/main/schema/theme.json` |

For offline use, point your editor at a local copy of [schema/](schema/). Nodi ignores
`$schema` and never downloads it. Keep `"schema": 1` in the manifest. Run `nodi plugin pack`
to check the package, including file references and cycles in theme values.

SDK maintainers can refresh the editor files, theme schema, token reference and default
theme from a Nodi checkout with these commands.

```sh
node scripts/copy-types.mjs /path/to/nodi
node scripts/generate-theme-docs.mjs /path/to/nodi/web/sdk/tokens.json
```

## Examples

Run these commands from the repository root. Only [Device History](examples/history/README.md) needs a build.
[Saved Links](examples/links/README.md) uses JavaScript. [Window Controls](examples/window-controls/README.md)
has no backend. [Default Theme](examples/default-theme/README.md) is a complete theme reference package.

The [Virtual Desktops](examples/virtual-desktops/README.md), [Desktop Files](examples/desktop-files/README.md)
and [Wallpapers](examples/wallpapers/README.md) examples run in the Control Panel. Refresh the panel after installation.

```sh
GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 go build -buildmode=c-shared -o examples/history/main.wasm ./examples/history
nodi plugin pack examples/history -o history-1.0.0.zip
nodi plugin pack examples/links -o links-1.0.0.zip
nodi plugin pack examples/window-controls -o window-controls.zip
nodi plugin pack examples/default-theme -o default-theme.zip
nodi plugin pack examples/virtual-desktops -o virtual-desktops.zip
nodi plugin pack examples/desktop-files -o desktop-files.zip
nodi plugin pack examples/wallpapers -o wallpapers.zip
```

Run `go test ./...` for the Go tests and `node --test examples/tests/*.test.js` with Node.js 24 or later
for the JavaScript tests.
With Go and `nodi` on your path, run `node --test scripts/templates.test.mjs` to build and pack
every template in [the catalog](templates/index.json).

## Reference

- [Package and manifest](docs/package.md)
- [Permissions](docs/permissions.md)
- [System capabilities](docs/system.md)
- [Backends](docs/backends.md)
- [JavaScript backend](docs/javascript.md)
- [Go backend](docs/go.md)
- [Data](docs/data.md)
- [Window SDK](docs/windows.md)
- [Page navigation](docs/navigation.md)
- [Panel plugins](docs/panel.md)
- [Themes](docs/themes.md)
- [Theme tokens](docs/theme-tokens.md)
- [Files](docs/files.md)
- [Menus and dragging](docs/interaction.md)
- [UI components and styles](docs/ui.md)
- [Native plugins](docs/native.md)
- [Commands and development](docs/commands.md)
- [Publish a plugin](docs/publishing.md)

## License

[MIT](LICENSE)
