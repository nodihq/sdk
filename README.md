# Nodi SDK

This repository contains the Go package for Nodi plugins, the plugin reference and seven examples.
JavaScript backends, window pages, [panel plugins](docs/panel.md) and [themes](docs/themes.md) use
the SDK that Nodi provides.
They need no Go module.

Nodi itself has not been released yet. The API can change until version 1.0.

Install Nodi and put `nodi` on your path. For a Go backend, install Go 1.26 or later.
To run a plugin with `nodi plugin dev`, start Nodi on a device in a network.

## A Go plugin

Start in an empty directory. Keep the plugin files in `echo/` so the zip goes outside the package.

```sh
go mod init example.com/echo
go get github.com/nodihq/sdk@v0.2.0
mkdir echo
```

Save this as `echo/manifest.json`.

```json
{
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
    "system_access": "none",
    "capabilities": []
  },
  "backend": {
    "type": "wasm",
    "main": "main.wasm",
    "events": [],
    "always_running": false,
    "operations": {
      "echo": {
        "description": "Returns the input unchanged.",
        "input": { "type": "object" },
        "output": { "type": "object" },
        "effects": false,
        "two_way": false,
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

## License

[MIT](LICENSE)
