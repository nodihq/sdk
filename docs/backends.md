# Backends

## Running

Each backend runs in its own process. Nodi starts it for a call, event or timer. It stops after
60 seconds without work. A [native backend](native.md) is a program built with the Go SDK. It also requires a supported system and System access.

Nodi sets `NODI_PLUGIN_DATA_DIR` for native backends only. Your plugin creates this directory if needed. Its
absolute path stays the same across updates. Nodi deletes it with the plugin’s local data. Development sessions
use a separate directory that is deleted when the session ends.

- Nodi keeps timers and queues calls and events until the process is ready.
- An active call, event, unanswered request or open two-way call keeps the backend running.
- Set `alwaysRunning` to keep the backend running when idle.
- Before an orderly stop a sandboxed backend gets `stop` and 2 seconds. Only an idle stop allows requests
  during `stop`. Disabling, removing or upgrading the plugin or stopping Nodi refuses them.

Keep persistent state in [Data](data.md).
Disabling, removing or upgrading a plugin stops its backend. A device waiting for the new package cannot
run the old version. Calls to the unavailable plugin there get `NOT_FOUND`. Calls wait during compilation.
If a device would have less than 256 MiB free after receiving a package, `nodi plugin list` shows an error.
A device removed from the network stops all plugins.

## Sandbox limits

| Limit | Value | What happens |
|---|---|---|
| all memory of the process | 256 MiB | the process is ended |
| memory of the WebAssembly module | 64 MiB | the plugin gets an error or fails |
| compiling | 60 s | the plugin has failed on this device |
| starting, with the compiled code | 10 s | the process is ended |
| computing without a break | 60 s | the process is ended. For JavaScript, the running function first gets an error with its line after 55 s |
| computing on after a call was canceled or ran out of time | 10 s | the process is ended, so that the calls behind it need not wait |

Waiting for Nodi does not count as computing. The call timeout still applies. The 10-second limit after
cancellation applies only to work for that call. A call waiting behind another one does not count.

Sandboxed code has no direct access to files or the network. Use the SDK. See [JavaScript](javascript.md)
and [Go](go.md) for the APIs and [Native plugins](native.md) for the exceptions.

## Failures

When a process ends unexpectedly, its calls end with `UNAVAILABLE` and the message
`the plugin stopped; the operation may have run`. Nodi never repeats these calls. It waits 1 second before restarting, then doubles the delay up to 5 minutes.
After 5 failures in 10 minutes, the plugin stops restarting on this device. See the reason in
`nodi plugin list` or the panel. `Try again` restarts the plugin here and clears the count without a
password. A new version, a Nodi restart or 10 minutes without a failure also clears the count.

A new package of a plugin that runs from a directory stops the old process, and calls in progress end with
`UNAVAILABLE`, as in an upgrade. Each rebuild starts with a fresh failure count. A native plugin run from a directory
does not use the system access switch.

## WebAssembly

The SDK exports `nodi_run() -> ()`. A trap ends the process.

Before compiling, Nodi checks the imports of a `.wasm`. It may import `nodi.send`, `nodi.next` and the functions of
`wasi_snapshot_preview1`, because compilers name many of them whether they are used or not. Only `clock_time_get`, `random_get`,
`sched_yield`, `poll_oneoff` for clocks, `proc_exit`, and `fd_write` for standard output and error, which go to the log, do
something. The others are functions of Nodi that answer that there are no arguments, no environment and no files. Any
other import is refused. The feature `reference-types` is off, because with it a module can use memory that no limit covers.

## Calls and limits

An operation has JSON input and output, checked against its schemas. The input has at most 1 MiB.
See [System capabilities](system.md) for device information, files and commands. A device call uses `/` as its
default resource. Nodi drops a single trailing slash. A resource is an absolute path of at most 512 UTF-8 bytes,
without empty, `.` or `..` segments, backslashes or control characters.

A backend timeout is in milliseconds. It defaults to 30000, also for 0, and has a maximum of 24 hours.
It is shortened to the time left for the calling operation. For an open connection it applies only through
the start. A call without a deadline can still be canceled.

A plugin handles at most 64 calls and 64 requests at once. Further calls or requests get `BUSY`. An event
or timer counts as a call and waits for a free place. Nodi stops a plugin that leaves 16,384 answers unread.
At most 8 calls to each other device can be in progress at once. The rest wait in order and the waiting
time counts toward the timeout. Local calls do not count toward this limit. Two-way calls and file requests
free their place when the operation starts.

Pass the context or bound call to each request. A request outside of a call belongs to the plugin itself.
Canceling a call cancels its requests. Other calls can run while one waits. A chain of more than 8 plugins
ends a circle. Each side of a two-way call can have 256 KiB of unread bytes waiting.

A device has `id`, `name`, `self`, `online` and `route` (`direct`, `relayed` or `null` for this device or an
offline device). The window SDK also gives `version` and `upgrade` (an object with `to` and `text` or `null`).

## Events and timers

**Events** wake the plugin only if `backend.events` names them, so that not every plugin starts whenever a device comes
online. `start` comes after Nodi has started, and after the plugin was installed, enabled or upgraded. `data` comes when
something in `nodi.data` was changed elsewhere, and `devices`, which needs the permission `devices`, when a device came, went or
was renamed. Several that wait become one.

The backend stops with Nodi on this device. To resume a [shell program](system.md#keeping-a-program-running)
after an upgrade, include `start` in `backend.events`. In the handler, call `system.shell` `list` on the saved
target and `attach` to the matching program. If the target is still offline, keep the saved ID and try later.
Returning from the handler cancels requests made for that event.

**Timers** belong to the device where they were set, and are kept until they are removed. `every` is at least 1 minute, `at`
is once. A plugin has at most 100. One that was due while Nodi did not run, or while the computer slept, comes once afterwards.
To run something on one device and not on all, a plugin sets the timer on that one device only.

Use an RFC 3339 time for `at`, in UTC or with an offset. Setting a timer with the same name replaces it. Timer names follow the
[data key rules](data.md#keys-and-limits). A plugin gets `stop` before an orderly shutdown.

## Notifications

A backend can notify the user without a window or any permission. For example, a timer handler can
send a reminder to every control panel on the network.

```js
await nodi.notices.show({
  kind: "question", text: "Review the monthly report", id: "review-2026-12",
  window: "report", params: { month: "2026-12" }, key: "2026-12"
}, call);
```

In Go, use `nodi.Notices.Show(ctx, nodi.Notice{Kind: "done", Text: "Report ready"})`.
The same rules apply to native plugins.

- Use `done`, `error` or `question` for `kind`. Write one line of 1 to 200 Unicode code points in
  `text`. It must contain more than whitespace and cannot contain control characters, U+2028 or U+2029.
- Clicking opens your `window` type (default `main`). Omit it if the plugin has no windows.
  In that case the notification cannot be opened.
- Only a type with `multiple: true` accepts `params` (a JSON object of at most 4 KiB) or `key`
  (1 to 1024 UTF-16 code units). As with `nodi.window.open`, a matching key reuses the open window.
  A key without params supplies `{}`.
- If several devices may send the same reminder, give it the same `id` on each device. Use 1 to 128
  ASCII letters, digits, dots, underscores or hyphens. Each browser shows it once per plugin.
  Use a different ID for the next reminder.

An open panel shows a desktop notification even when the target window is open. Avoid sending one
if the window already showed the same notice. Each device keeps the latest 20 per plugin and syncs
them on reconnection. Opening a panel adds missed notifications to its unread history without
popping them up. See [Notifications](ui.md#notifications) for browser behavior.
Invalid fields give `BAD_REQUEST`. If synchronized storage is unavailable, the request gives `UNAVAILABLE`.

## Logging and errors

Use `debug`, `info`, `warn` or `error`. The SDK truncates text to 4 KiB and does not wait for an answer. Log calls do not use ordinary request slots.
Nodi drops lines above 100 per minute. An unclassified handler error or panic gives `FAILED` for that call.
Check the error code instead of comparing messages.

## Error codes

Compare `error.code` with a member of `ErrorCode` in JavaScript. Import it from `/sdk/nodi.js`
in a window or from `nodi` in a backend. In Go, compare `(*nodi.Error).Code` with a string
constant such as `nodi.CodeNotFound`. Use the message for diagnostics and write your own
text for users.

| Code | JavaScript | Go | Meaning |
|---|---|---|---|
| `BAD_REQUEST` | `ErrorCode.BAD_REQUEST` | `nodi.CodeBadRequest` | The request is malformed. |
| `DENIED` | `ErrorCode.DENIED` | `nodi.CodeDenied` | The caller lacks permission or a required user action. |
| `NOT_FOUND` | `ErrorCode.NOT_FOUND` | `nodi.CodeNotFound` | The requested resource does not exist. |
| `INVALID_INPUT` | `ErrorCode.INVALID_INPUT` | `nodi.CodeInvalidInput` | The operation cannot accept this input. |
| `TIMEOUT` | `ErrorCode.TIMEOUT` | `nodi.CodeTimeout` | The time limit expired. |
| `CANCELED` | `ErrorCode.CANCELED` | `nodi.CodeCanceled` | The caller or user canceled the request. |
| `BUSY` | `ErrorCode.BUSY` | `nodi.CodeBusy` | A concurrency limit was reached. |
| `TOO_LARGE` | `ErrorCode.TOO_LARGE` | `nodi.CodeTooLarge` | The request or result exceeds a size limit. |
| `UNAVAILABLE` | `ErrorCode.UNAVAILABLE` | `nodi.CodeUnavailable` | The device, service or connection is unavailable. |
| `UPGRADING` | `ErrorCode.UPGRADING` | `nodi.CodeUpgrading` | A Nodi upgrade interrupted the connection. See [Reconnecting to a program](system.md#reconnecting-to-a-program). |
| `SYSTEM_ACCESS_OFF` | `ErrorCode.SYSTEM_ACCESS_OFF` | `nodi.CodeSystemAccessOff` | System access is off on the target device. |
| `LOGIN_REQUIRED` | `ErrorCode.LOGIN_REQUIRED` | `nodi.CodeLoginRequired` | A backend request needs an admin login. |
| `FAILED` | `ErrorCode.FAILED` | `nodi.CodeFailed` | The operation ran and reported a failure. |
| `INTERNAL` | `ErrorCode.INTERNAL` | `nodi.CodeInternal` | Nodi encountered an internal fault. |

## Internet access

Both `fetch` and WebSockets use the [permissions](permissions.md) of the backend. Use an address with
a host and no user information. Nodi connects directly, ignoring proxy settings. It checks the actual
destination after name resolution, just before connecting. Each redirect gets a fresh check.
A destination without the corresponding permission gives `DENIED`.

- `localNetwork` covers IPv4 ranges 10.0.0.0/8, 172.16.0.0/12, 192.168.0.0/16, 100.64.0.0/10 and
  127.0.0.0/8, and IPv6 ranges ::1, fc00::/7 and fe80::/10. It also covers this device's own addresses
  and public IPv6 addresses on its local networks. Nodi reads the interfaces at each connection and uses
  the shorter of the interface prefix and /64. A printer at home can have a public IPv6 address.
- Neither permission allows 0.0.0.0/8, 169.254.0.0/16, 192.0.0.0/24, 224.0.0.0/4 or 240.0.0.0/4.
  Nodi also blocks the cloud metadata addresses 100.100.100.200, fd00:ec2::254 and fd20:ce::254
  even with `localNetwork`. Nonlocal IPv6 addresses must be in 2000::/3 and outside 2001::/32
  and 2002::/16.
- `internet` covers the remaining addresses, including 198.18.0.0/15, which some proxies return
  for public host names. For IPv4-mapped addresses and 64:ff9b::/96, the embedded IPv4 address decides.

For a local device with a self-signed certificate you can set `insecure: true` (`Insecure: true` in Go).
This skips certificate verification. Use it only when you trust the network. The request then needs
`localNetwork` and cannot reach the internet, even on a redirect or with `internet`.

Nodi sends `User-Agent: nodi` unless you set the header yourself. It sets `Host`, `Content-Length`,
`Transfer-Encoding`, `Connection`, `Proxy-Connection`, `Keep-Alive`, `Upgrade`, `Trailer` and `TE`.
Supplying any of these gives `BAD_REQUEST`.

### HTTP

`fetch` takes `http` and `https` addresses. The request and response bodies are streams.
Response headers have at most 64 KiB. Each plugin has eight places, held until the response body
ends. More requests wait in order. Nodi follows up to ten redirects. It drops `Authorization` and
`Cookie` on a change of host or a downgrade from HTTPS to HTTP.

`nodi.openLink` still requires `internet`. It opens links in the browser or in other programs. Its rules are
separate, see [Links](windows.md#links).

### WebSockets

Use `ws` or `wss`. You can set `Origin` and offer subprotocols. Leave `Sec-WebSocket-*` headers to Nodi.
Nodi follows no redirects. The handshake times out after 30 seconds with `TIMEOUT`. An HTTP refusal gives
`FAILED` with the status code. See [JavaScript](javascript.md#websockets) and [Go](go.md#websockets).

A plugin can have 32 connections, including handshakes. They count toward the 64 ordinary requests
and leave all eight HTTP places free. An extra connection gets `BUSY` immediately. An open connection
keeps the backend running. Each text or binary message can have up to 8 MiB, including in the sending
direction. A larger message gives `TOO_LARGE` and disconnects.

Nodi sends a ping every 30 seconds. After 75 seconds without a reply or other traffic it reports a lost
connection. Waiting for the plugin to read does not count. If the peer closes normally you can read its
code and reason. A lost connection gives `FAILED`. Your plugin decides when to reconnect.
Closing waits up to five seconds for a reply. Canceling the call or context disconnects immediately.
A connection opened for a call ends with the call. For a connection that outlives a call, use
`nodi.background` in JavaScript or `context.Background()` in Go.
