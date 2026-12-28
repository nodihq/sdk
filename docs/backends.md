# Backends

## Running

Each backend runs in its own process. Nodi starts it for a call, event or timer. It stops after
60 seconds without work. A [native backend](native.md) is a program built with the Go SDK. It also requires a supported system and System access.

- Nodi keeps timers and queues calls and events until the process is ready.
- An active call, event, unanswered request or open two-way call keeps the backend running.
- Set `always_running` to keep the backend running when idle.
- Before an orderly stop a sandboxed backend gets `stop` and 2 seconds. Only an idle stop allows requests
  during `stop`. Disabling, removing or upgrading the plugin or stopping Nodi refuses them.

Keep persistent state in [Data](data.md).
Disabling, removing or upgrading a plugin stops its backend. A device waiting for the new package cannot
run the old version. Calls to the unavailable plugin there get `not_found`. Calls wait during compilation.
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

When a process ends unexpectedly, its calls end with `unavailable` and the message
`the plugin stopped; the operation may have run`. Nodi never repeats these calls. It waits 1 second before restarting, then doubles the delay up to 5 minutes.
After 5 failures in 10 minutes, the plugin stops restarting on this device. See the reason in
`nodi plugin list` or the panel. `Try again` restarts the plugin here and clears the count without a
password. A new version, a Nodi restart or 10 minutes without a failure also clears the count.

A new package of a plugin that runs from a directory stops the old process, and calls in progress end with
`unavailable`, as in an upgrade. Each rebuild starts with a fresh failure count. A native plugin run from a directory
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

A plugin handles at most 64 calls and 64 requests at once. Further calls or requests get `busy`. An event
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

**Timers** belong to the device where they were set, and are kept until they are removed. `every` is at least 1 minute, `at`
is once. A plugin has at most 100. One that was due while Nodi did not run, or while the computer slept, comes once afterwards.
To run something on one device and not on all, a plugin sets the timer on that one device only.

Use a UTC RFC 3339 time for `at`. Setting a timer with the same name replaces it. Timer names follow the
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
Invalid fields give `bad_request`. If synchronized storage is unavailable, the request gives `unavailable`.

## Logging and errors

Use `debug`, `info`, `warn` or `error`. The SDK truncates text to 4 KiB and does not wait for an answer. Log calls do not use ordinary request slots.
Nodi drops lines above 100 per minute. A handler error or panic gives `failed` for that call.
Check the error code instead of comparing messages.

Nodi uses these error codes. `bad_request`, `denied`, `not_found`, `invalid_input`, `timeout`,
`canceled`, `busy`, `too_large`, `unavailable`, `system_access_off`, `login_required`, `failed` or `internal`. Use `message` for diagnostics and write your own text for users.

## Internet access

`fetch` takes `http` and `https` addresses. Response headers have at most 64 KiB. Nodi makes the request. The body is a stream in both directions. Each plugin has at most 8 fetches running at the same time, from the request until its response body
ends. More wait in order. If the request has no `User-Agent` header (names are case-insensitive), Nodi sends
`User-Agent: nodi`. A `User-Agent` the plugin sets is used instead. Nodi checks the address of every connection after the name was
resolved, right before it connects. So redirects, names that point to a local address and every way of writing an
address are covered. These are refused with `denied`:

- Every address of this device itself.
- IPv4 ranges include 0.0.0.0/8, 10.0.0.0/8, 100.64.0.0/10, 127.0.0.0/8, 169.254.0.0/16 with 169.254.169.254 of cloud servers, 172.16.0.0/12,
  192.0.0.0/24, 192.168.0.0/16, 224.0.0.0/4 and 240.0.0.0/4.
- IPv6 addresses outside of 2000::/3, and in it 2001::/32 and 2002::/16. Mapped addresses and those in 64:ff9b::/96 are judged
  by the IPv4 address in them instead.
- IPv6 addresses in the network of an interface of this device, by the prefix of the interface but at least by its first 64 bits.
  Printers and cameras at home have public IPv6 addresses too. The interfaces are read for every connection.

198.18.0.0/15 is allowed, because proxies that take all traffic of a computer answer names with it. The proxy settings
of the environment are not used: a proxy would resolve the names itself, and nothing could be checked.

Use an address with a host and no user information. Nodi follows up to 10 redirects. It drops
`Authorization` and `Cookie` on a change of host or a downgrade from HTTPS to HTTP. Nodi sets
`Host`, `Content-Length`, `Transfer-Encoding`, `Connection`, `Proxy-Connection`, `Keep-Alive`,
`Upgrade`, `Trailer` and `TE`. Supplying any of these gives `bad_request`.

The browser opens links from `nodi.openLink`. It may reach local addresses that `fetch` refuses,
except the control panel's own address.
