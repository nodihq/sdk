# Go backend

Import `github.com/nodihq/sdk` as `nodi`. Register handlers in `init`. For a WebAssembly backend, use an
empty `main` and build as in the [Go example](../README.md#a-go-plugin). For a native Go program, see [Native plugins](native.md).

## Handlers

`nodi.On(operation, handler)` registers a `nodi.Handler`. It takes a `context.Context`, the input as
`json.RawMessage` and a `nodi.Invocation`. Return a `json.RawMessage` and an error. The invocation gives
`Caller.Device`, `Caller.Plugin` (empty outside a plugin), `Resource` and `TwoWay`.

For two-way calls, use `Read` and `Write` on the invocation. With `On`, the connection starts before the
handler runs. With `OnOpen`, call `in.Start(output)` first. A nil output stands for an empty object.
Returning an error before `Start` refuses the connection. Reading and writing fail before `Start`.

`nodi.OnEvent(name, handler)` and `nodi.OnTimer(name, handler)` take a `func(context.Context) error`.
Registration returns an error for an empty name, a nil handler or a duplicate registration.

## Requests

Pass the handler's context to requests. See [Backends](backends.md) for limits, events, timers and errors,
and [System capabilities](system.md) for device information, files and commands.
A `*nodi.Error` has `Code` and `Message`. See the [error code table](backends.md#error-codes).

| Call | Result |
|---|---|
| `nodi.Call(ctx, operation, input, options...)` | JSON output of this plugin's operation here. Use `nodi.WithResource(path)` or `nodi.WithCallTimeout(duration)`. |
| `nodi.Devices.List(ctx)` | `[]nodi.Device` with `ID`, `Name`, `Self`, `Online` and `Route`. Needs `devices`. |
| `nodi.Devices.Call(ctx, call)` | JSON output. |
| `nodi.Devices.Open(ctx, call)` | Initial JSON output and a `*nodi.Stream` for reading and writing. |
| `nodi.Files.Read(ctx, device, path)` | Reader and whole file size. |
| `nodi.Files.Write(ctx, device, path, replace)` | Writer. Close it to keep the file. |
| `nodi.Data.Get(ctx, key)`, `nodi.Local.Get(ctx, key)` | JSON value or nil when missing. |
| `nodi.Data.Set(ctx, key, value)`, `nodi.Data.Remove(ctx, key)` | Store or remove a value. The same methods work on `nodi.Local`. |
| `nodi.Data.List(ctx)`, `nodi.Local.List(ctx)` | Keys. |
| `nodi.Data.Device(ctx)` | This plugin's name for this device. |
| `nodi.Notices.Show(ctx, nodi.Notice{Kind: "done", Text: "Backup complete"})` | Post a [notification](backends.md#notifications). Returns an error on failure. Optional fields are `Window`, `Params`, `Key` and `ID`. |
| `nodi.Timers.Set(ctx, name, spec)` | Set a timer with `nodi.TimerSpec{At: timeValue}` or `nodi.TimerSpec{Every: duration}`. |
| `nodi.Timers.Remove(ctx, name)`, `nodi.Timers.List(ctx)` | Remove a timer or list `nodi.Timer` values with `Name` and `At` or `EveryMS`. |
| `nodi.Fetch(ctx, url, options)` | `nodi.FetchResponse` and a readable `*nodi.Stream`. Needs `internet` or `localNetwork`. |
| `nodi.OpenWebSocket(ctx, url, options)` | A [`*nodi.WebSocket`](#websockets). Needs `internet` or `localNetwork`. |
| `nodi.Hash(ctx, algorithm, src)` | Digest bytes from an `io.Reader`. Use `sha256`, `sha1` or `md5`. A nil reader is empty input. |
| `nodi.Log(ctx, level, text)` | Log a line even after cancellation. |
| `nodi.Sleep(ctx, ms)` | Wait for Nodi to wake the backend. |
| `nodi.WithTimeout(ctx, ms)` | Context and cancel function. Call cancel when finished. |

Use `nodi.DeviceCall` with `Device`, `Capability`, `Version`, `Operation`, `Resource`, `Input` and
`Timeout` (a `time.Duration`). An empty device means this device. A `*nodi.Stream` has `Read`, `Write`
and `Close`. For an open device call, `Close` ends the sending side. Cancel the context to stop the call.
For a file writer, `Close` waits for the result of the write.

For `nodi.FetchOptions`, set `Method` (default GET), `Headers`, `Body` (an `io.Reader`) and `Insecure`.
The response has `URL`, `Status` and `Headers`. Both use `nodi.Headers`, ordered pairs with repeated names.
If the response arrives before the body ends, `Fetch` returns it and stops sending the body.

Reading and writing need System access and the corresponding [file operation](system.md#read-and-write).

Go backends can use `nodi.Files.ReadRange(ctx, device, path, offset, length)` with two `int64` arguments.
It returns `(*Stream, uint64, error)` with the whole size. Use length `-1` to read through the end.
Offset and nonnegative length each range from 0 through 2^53−1. A zero length requests only the size.
`nodi.Files.Read(ctx, device, path)` still reads the whole file.

## WebSockets

`nodi.OpenWebSocket(ctx, url, nodi.WebSocketOptions{...})` accepts `Headers` (`nodi.Headers`),
`Protocols` (`[]string`) and `Insecure`. All are optional. For both `Fetch` and `OpenWebSocket`,
`Insecure: true` skips certificate checks and allows only local addresses.
See [Internet access](backends.md#internet-access).

- `ws.Protocol()` returns the selected subprotocol or `""`.
- `ws.Write(kind, data)` sends one `[]byte` message. Use `nodi.TextMessage` or `nodi.BinaryMessage`.
- `kind, data, err := ws.Read()` receives one complete message, including an empty one.
  `kind` is a `nodi.MessageType`. After a normal close `err` is `io.EOF`. Read `ws.CloseCode()`
  (1005 if omitted) and `ws.CloseReason()` then.
- `ws.Close(code, reason)` closes both directions. Use `ws.Close(1000, "")` for a normal close.

Retry after three seconds if opening fails or the connection drops. Stop on a normal close,
cancellation, `DENIED` or `BAD_REQUEST`. Use `context.Background()` for a listener that runs
independently of any one call.

```go
func listen(ctx context.Context, receive func(nodi.MessageType, []byte)) error {
    for {
        ws, err := nodi.OpenWebSocket(ctx, "wss://homeassistant.local/events", nodi.WebSocketOptions{})
        for err == nil {
            var kind nodi.MessageType
            var data []byte
            kind, data, err = ws.Read()
            if err == nil {
                receive(kind, data)
            }
        }
        if err == io.EOF {
            return nil
        }
        var e *nodi.Error
        if !errors.As(err, &e) || e.Code == nodi.CodeDenied || e.Code == nodi.CodeBadRequest || e.Code == nodi.CodeCanceled {
            return err
        }
        if err := nodi.Sleep(ctx, 3000); err != nil {
            return err
        }
    }
}
```

## WebAssembly

Build with `GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 go build -buildmode=c-shared`. Each call has a
goroutine. A goroutine left behind by a handler runs only when Nodi wakes the backend again.

- **TinyGo** (`-target=wasi -buildmode=c-shared`): each call has a goroutine. The SDK
  yields until 64 rounds have passed without activity. Calls that wait need `-stack-size`, by default 64 KB each.

- `time.Sleep` and the timers of a context cannot wake a module. The SDK has `nodi.Sleep` and `nodi.WithTimeout`, for which Nodi
  keeps the time. For code that uses the others anyway, Nodi wakes the module every 50 ms while a call is being
  handled.

A sleep takes 0 through 24 hours in milliseconds. Up to 256 sleeps can wait at once, apart from ordinary
requests. A sleep outside a call does not keep an idle process alive. `WithTimeout` caps the delay at one
day and cancels immediately if all 256 places are in use. A panic in a goroutine you started ends the process.
