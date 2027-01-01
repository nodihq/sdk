# JavaScript backend

Use `import nodi from "nodi"`. Use relative paths ending in `.js` for your own modules.
Import `{ ErrorCode }` from the same `nodi` module for [error codes](backends.md#error-codes).

## Environment

Nodi runs JavaScript in QuickJS-ng on WebAssembly. Ship source modules. Convert TypeScript to JavaScript
before packing. Error line numbers refer to the converted file. The total limit for all `.js` files is
32 MiB, including window code. Nodi compiles only the entry point and the modules it imports.
The WebAssembly limit is 64 MiB. QuickJS-ng has a 48 MiB heap and a 2 MiB stack. A 40 MiB allocation
and 16 MiB UTF-8 encode/decode round trips fit.

Nodi checks sources on installation and compiles them at each start. A syntax error fails the plugin at once.
An error when the modules first run counts as a failed start. Both give the file and line.
An unhandled promise rejection is logged with the plugin file and line. The process goes on.

There is no `fetch`, `Buffer`, `process`, `require`, `Intl`, `setInterval`, `clearInterval`, `WebSocket`, `XMLHttpRequest`,
`AbortController`, `performance`, `queueMicrotask`, `atob`, `btoa`, `DOMException`, `URLSearchParams`, `Blob`, `FormData`,
`Headers`, `Request` or `Response` of the usual kind. The SDK adds `console`, `setTimeout`, `clearTimeout`,
`TextEncoder`, `TextDecoder`, `URL`, `crypto.getRandomValues` and `structuredClone`. Heavy computing is slow in JavaScript, about 5 to 250
times slower than in Node.js. `nodi.hash` is there for that reason. JSON follows `JSON.stringify`, including class and
prototype `toJSON`, except that `BigInt` values are refused and lone surrogate characters are `BAD_REQUEST`. `URL` and
`URL.searchParams` follow the WHATWG URL standard, including IDNA, and support `size`, `delete(name, value)` and
`has(name, value)`.

`setTimeout` takes a delay in milliseconds up to 24 hours. At most 256 timers can wait at once.
An idle backend can stop while a timeout is pending. Use a persistent timer for work that must survive a restart.

## Handlers

Pass the bound call as the last argument to each request method.
`nodi.devices.call(params, call)`, `nodi.fetch(url, options, call)`, `nodi.local.get(key, call)` and so on. An optional
middle argument may be left out when it is not needed, as in `nodi.fetch(url, call)`. A handler registered with
`nodi.on(operation, handler)` gets `(input, call)`. Event and timer handlers registered with `nodi.onEvent(name, handler)`
and `nodi.onTimer(name, handler)` get only `(call)`. `call` has `caller.device`, `caller.plugin`, `resource` and `signal`;
for a two-way call the handler also gets `read` and `write`, and `nodi.devices.open` resolves to a connection with
`output`, `read`, `write`, `end` and `close`. Once the other side has ended the call, what it sent can still be read,
`write` rejects and `end` does nothing. `nodi.fetch` resolves as soon as the response headers are there, even if
`body` was not sent completely. The rest is sent until the response ends. `nodi.background` is a background call, for
requests that belong to no call, such as a request in a module's top-level `await`. A handler, event or timer that makes
a request after an `await` must pass its own `call` again. A call that is missing, copied (for example with
`structuredClone` or spread), or has ended sends no request and rejects with `BAD_REQUEST` or `CANCELED` respectively,
naming the plugin source position (`file:line`) of the request. `nodi.log(level, text, call?)` is the exception: an
omitted `call` uses a background call, as do `console` and the timer behind `setTimeout`.
`nodi.call(operation, input, options?, call)` requires `input`. An omitted or `undefined` input rejects with
`BAD_REQUEST` instead of becoming `{}`. For `nodi.devices.call` and `nodi.devices.open`, `timeout` and `signal` are
fields of the options object. `timeout` is a whole number of
milliseconds from 0 through 24 hours. Pass each handler’s own call to its requests.

```js
import nodi from "nodi";

nodi.on("checksum", async (input, call) => {
  const bytes = new TextEncoder().encode(input.text);
  const digest = await nodi.hash("sha256", bytes, call);
  const last = await nodi.local.get("last", call);
  await nodi.local.set("last", { digest: Array.from(digest) }, call);
  return { digest, last, caller: call.caller.plugin };
});

nodi.onEvent("devices", async (call) => {
  const devices = await nodi.devices.list(call);
  nodi.log("info", `devices: ${devices.length}`);
});

nodi.onTimer("daily", async (call) => {
  await nodi.local.remove("cache", call);
});

const settings = await nodi.local.get("settings", nodi.background);
nodi.log("info", `settings loaded: ${settings !== undefined}`);
```

## Requests

See [Backends](backends.md) for limits, events, timers and errors, [Permissions](permissions.md) for
access checks, [System capabilities](system.md) for device information, files and commands, and [Data](data.md) for
storage. A failed request rejects with a code and message.

| Call | Result |
|---|---|
| `nodi.call(operation, input, options?, call)` | Output of this plugin's operation on this device. Options include `resource`, `timeout` and `signal`. |
| `nodi.devices.list(call)` | Devices. Needs `devices`. |
| `nodi.devices.call({ device?, capability, version, operation, resource?, input?, timeout?, signal? }, call)` | Output. Omit `device` or use `null` or `""` for this device. |
| `nodi.devices.open(options, call)` | Two-way connection with the same options. |
| `nodi.files.read({ device?, path, offset?, length? }, call)` | File size and a reader. |
| `nodi.files.write({ device?, path, replace? }, call)` | Writer. Await `write(bytes)` and then `close()` to keep the file. |
| `nodi.data.get(key, call)`, `nodi.local.get(key, call)` | JSON value or `undefined` for a missing key. |
| `nodi.data.set(key, value, call)`, `nodi.data.remove(key, call)` | Store or remove a value. The same methods work on `nodi.local`. |
| `nodi.data.list(call)`, `nodi.local.list(call)` | Keys. |
| `nodi.data.device(call)` | This plugin's name for this device. |
| `await nodi.notices.show({ kind, text, window?, params?, key?, id? }, call)` | Post a [notification](backends.md#notifications). Resolves to `undefined`. |
| `nodi.timers.set(name, { at }, call)`, `nodi.timers.set(name, { every }, call)` | Set a timer. Use an RFC 3339 time or a `Date` for `at` and milliseconds for `every`. |
| `nodi.timers.remove(name, call)`, `nodi.timers.list(call)` | Remove a timer or list timers with `name` and `at` or `everyMs`. |
| `nodi.fetch(url, options?, call)` | Response with `url`, `status`, `headers`, `read()` and `close()`. Needs `internet` or `localNetwork`. |
| `nodi.websocket(url, options?, call)` | A [WebSocket](#websockets) for sending and receiving messages. Needs `internet` or `localNetwork`. |
| `nodi.hash(algorithm, bytes, call)` | Digest as a `Uint8Array`. Use `sha256`, `sha1` or `md5` and a `Uint8Array` or `ArrayBuffer`. |
| `nodi.log(level, text, call?)` | Write a log line. |

For `fetch`, use `method`, `headers`, `body` and `insecure`. Headers can be an object or an array of `[name, value]`
pairs. The response uses pairs and preserves repeated names. Send a string, bytes or a reader as the body.
Read chunks until `read()` returns `null`. Close the response when done.

Use `call.signal` for cancellation. The backend SDK accepts a signal with `aborted`, `addEventListener` and
`removeEventListener`. An already aborted signal gives `CANCELED`.
An omitted input to `nodi.devices.call` or `nodi.devices.open` defaults to `{}`.

## WebSockets

`const ws = await nodi.websocket(url, { headers, protocols, insecure }, call)` opens a connection.
All options are optional. Supply headers as for `fetch` and `protocols` as an array of strings.
`ws.protocol` is the chosen subprotocol or `""`. For either network method, `insecure: true` skips
certificate checks and restricts the request to local addresses. See [Internet access](backends.md#internet-access).

- `await ws.write(value)` sends a string as text or a `Uint8Array` as binary.
- `await ws.read()` returns a whole message of the same types, including empty messages.
  After a normal close it returns `null`. Read `ws.code` (1005 if omitted) and `ws.reason` then.
- `await ws.close(code, reason)` defaults to 1000 and an empty string. Further reads return `null`.

Retry after three seconds if opening fails or the connection drops. Stop on a normal close,
cancellation, `DENIED` or `BAD_REQUEST`. Pass your own function to handle each message.

```js
import nodi, { ErrorCode } from "nodi";

async function listen(onMessage) {
    for (;;) {
        let ws;
        try {
            ws = await nodi.websocket("wss://homeassistant.local/events", nodi.background);
            for (;;) {
                const message = await ws.read();
                if (message === null) return;
                onMessage(message);
            }
        } catch (e) {
            if (e.name !== "NodiError" || [ErrorCode.DENIED, ErrorCode.BAD_REQUEST, ErrorCode.CANCELED].includes(e.code)) throw e;
        } finally {
            await ws?.close();
        }
        await new Promise(resolve => setTimeout(resolve, 3000));
    }
}
```

## Files

Reading and writing require System access and the corresponding `read` or `write` operation of
`system.files`. A write that is canceled before completion leaves no file.

`const file = await nodi.files.read({ device, path, offset, length }, call)`
returns the whole file size in `file.size`. Await `file.read()` for successive `Uint8Array` chunks until it returns
`null`. Use `await file.close()` when finished. The device seeks to the offset in bytes and sends at most
`length` bytes. Both numbers are optional integers from 0 through 2^53−1. An invalid range is `BAD_REQUEST`.
The defaults are zero and all remaining bytes. Reading past the end gives only the bytes available.
A zero length or an offset at or beyond the end gives an empty stream. Permissions and other errors are
the same as for a whole file, including `INVALID_INPUT` for a directory.
