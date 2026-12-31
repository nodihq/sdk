# System capabilities

Declare each capability and operation in `permissions.capabilities`. All operations on this page use version 1.
Use [device calls](windows.md#device-calls) from a window, or the device methods of the
[JavaScript](javascript.md#requests) or [Go](go.md#requests) backend SDK. Use `/` as the call resource.
For `system.files` and `system.shell`, `/` is the only resource. A file path goes in the input.

`system.info` and `system.metrics` require `devices`. `system.files` and `system.shell` require System access.
See [Permissions](permissions.md) for the switch, login and call-chain rules, and [Calls and limits](backends.md#calls-and-limits)
for timeouts and concurrency. The JSON objects below contain only the listed fields. Fields are required unless
marked optional. A call can fail before the operation starts. For a two-way call also check reads and writes after it
starts. Use error codes to handle refusals, invalid input, timeouts and lost connections.

## system.info

`read` is an ordinary call without effects. Send `{}`. The result is:

| Field | Type and meaning |
|---|---|
| `hostname` | String. The host name reported by the target operating system. |
| `os` | String. Go operating system name, for example `linux`, `darwin` or `windows`. |
| `arch` | String. Go architecture name, for example `amd64` or `arm64`. |
| `cpus` | Positive integer. Number of logical CPUs available to Nodi. |

Failure to read the host name fails the call.

## system.metrics

`read` is an ordinary call without effects. Send `{}`. Unavailable measurements are omitted. Empty lists of disks or interfaces are also omitted.

| Field | Type and meaning |
|---|---|
| `run` | String of 1 to 64 characters. Changes when Nodi restarts. |
| `timeMs` | Nonnegative integer. Milliseconds since Nodi started, from a monotonic clock. |
| `uptimeSeconds` | Optional nonnegative integer. Seconds since the device started. |
| `cpu` | Optional object. `busyMs` and `totalMs` are nonnegative integer millisecond counters across all CPUs since the device started. Time spent waiting for a disk is excluded from busy time. |
| `memory` | Optional object. `total` and `available` are nonnegative integers in bytes. Available memory includes caches the system can reclaim. |
| `swap` | Optional object. `total` and `available` are nonnegative integers in bytes. A device without swap can report zero for both. |
| `disks` | Optional array of up to 64 objects. Each has a nonempty string `path` and optional nonnegative integer `total` and `available` in bytes. `available` is what the user running Nodi can use. |
| `networks` | Optional array of up to 64 objects. Each has a nonempty string `name` and nonnegative integer `received` and `sent` byte counters. Interfaces that are down, loopback interfaces and names starting with `veth` are left out. |

Disk paths identify local file systems. Network mounts, virtual file systems, container layers and read-only images
are left out. A volume mounted several times is listed at its shortest path. On macOS, `/` represents the system
disk. A disk that has not answered within 1 second can appear without its sizes.

Compute a rate only from two samples with the same `run`, increasing `timeMs` and a counter that has not decreased.
For network rates match the interface by `name` and divide the byte difference by the elapsed seconds. For CPU load
divide the increase in `busyMs` by the increase in `totalMs` when the latter is positive.

## system.files

Paths are on the target device. Pass an absolute path or a path relative to the home directory of the user running
Nodi. An omitted or empty `path` means home where `path` is optional. `~` and `~/name` refer to that home.
`~name` is refused. If the home directory is unknown, use an absolute path. A path has at most 32 KiB and no NUL.

On Linux and macOS the separator is `/`. A path or name that is valid UTF-8 is a JSON string. For other byte
sequences use an object with one string field, `base64`, in standard padded Base64. Pass these objects through
unchanged. On Windows paths must be valid UTF-8 and may use either slash. Use a full drive path such as
`C:\Pictures` or a UNC path such as `\\server\share\Pictures`. Drive-relative paths such as `C:Pictures`,
paths relative to the current drive root such as `\Pictures`, and device paths beginning with `\\.\` or `\\?\` are refused.

### Metadata and changes

These are ordinary calls. From a window, `mkdir`, `rename` and `remove` also require a
[user action](windows.md#user-actions).

| Operation | Effects | Input | Output and behavior |
|---|---|---|---|
| `stat` | No | Optional `path`. | `{ path, info }`. The full path and its entry information. Follows a link at the named path. |
| `list` | No | Optional `path`, `after` (entry name) and `limit` (integer 1 to 500, default 500). | `{ path, entries, more }`. The full path, an array of entry information and a boolean. Entries are ordered by name bytes. If `more` is true, pass the last returned `name` unchanged as `after` to request the next page. A page can be shorter because output is limited to 1 MiB or entries disappear while it is read. |
| `roots` | No | `{}`. | `{ home, roots }`. The home path, empty if unknown, and an array of root paths. On Linux and macOS it contains `/`. On Windows it lists fixed, removable, CD-ROM and RAM drives, without network drives. |
| `mkdir` | Yes | Optional `path`. | `{}`. Creates one directory. Its parent must exist and its name must be free. |
| `rename` | Yes | Optional `path`, required `to` (the complete destination path, in the path format above). | `{}`. Renames or moves an entry on the same file system without replacing an existing entry. A directory cannot be moved into itself. |
| `remove` | Yes | Optional `path`. | `{}`. Removes a file, link or empty directory. It removes the named link itself. |

`rename` and `remove` refuse the home directory and root paths. Each `info` object and each member of `entries`
has the following fields.

| Field | Type and meaning |
|---|---|
| `name` | Entry name in the path format above. For `stat` on a root, the root path. |
| `kind` | String. `file`, `dir`, `link` or `other`. |
| `size` | Integer. File size in bytes, zero for other kinds. |
| `time` | Integer. Modification time in Unix milliseconds. |
| `mode` | Optional integer. Unix permission bits. Omitted on Windows. |
| `to` | Optional string. A link's resolved kind, one of `file`, `dir` or `other`. Omitted if its target cannot be resolved. |

`list` shows links as links. An entry it cannot inspect can appear as `other` with zero size and time.
The `after` name has the same 32 KiB limit as a path. Handle `NOT_FOUND` for missing entries,
`INVALID_INPUT` for malformed paths or an invalid request, and `FAILED`
for conditions such as access denied by the file system, an existing name, a nonempty directory or a full disk.
An entry that cannot fit on a page fails the call.

This JavaScript backend function lists the first page of the caller's chosen device directory. Pass the handler's
`call` object and a directory path in the format above. Declare `system.files` version 1 with `list` and request System access in the manifest.

```js
import nodi from "nodi";

async function listDirectory(device, path, call) {
  return nodi.devices.call({
    device,
    capability: "system.files",
    version: 1,
    operation: "list",
    input: { path, limit: 100 },
  }, call);
}
```

### Read and write

Both are two-way operations. `read` has no effects. `write` has effects. Use the SDK file methods to exchange raw
file bytes:

- **Go backend.** Use `nodi.Files.Read` or [`nodi.Files.ReadRange`](go.md#requests) for a reader and the
  whole file size in bytes. Use `nodi.Files.Write(ctx, device, path, replace)` for a writer.
- **JavaScript backend.** Use [`nodi.files.read`](javascript.md#files) with `{ device?, path, offset?, length? }`.
  It returns `size` in bytes for the whole file, `read()` for successive `Uint8Array` chunks or `null` at the end,
  and `close()`. Use `nodi.files.write` with `{ device?, path, replace? }`. Await `write(bytes)` for each chunk.
- **Window.** Use the [file display and download methods](files.md#displaying-a-file) for reads and
  [`nodi.devices.copy`](files.md#copies) for writes.

Backend file methods take a string `path` and work on one regular file. An omitted or empty device refers to this
device. A read range uses a byte offset and length from 0 through 2^53−1. Offset defaults to 0 and length to the
bytes remaining. A zero length reads no bytes. Go uses length `-1` to read through the end. A malformed range
or a directory fails the request.

`replace` is a boolean. In JavaScript it defaults to `false`. Close the writer to finish the write and check the
close error. On cancellation before completion, the writer does not install the new file. Handle errors at open,
during the transfer and at close, including a missing path or parent, a name conflict, a changed source and a full disk.

### Copy

`copy` has effects and is two-way. In a window use [`nodi.devices.copy`](files.md#copies) for its result, progress
and cancellation. Use the backend's Go `nodi.Devices.Open` or JavaScript `nodi.devices.open` for a same-device
copy. Send `{ path, to, name?, replace? }` and read the connection without writing to it. Sending bytes fails the call with `BAD_REQUEST`.

- `path` is the source file or directory. It must be nonempty, with a final name other than `.` or `..`.
  `to` is the destination directory. Both use the path format above.
- Optional `name` replaces the source's final name in the destination. It uses the same JSON encoding as a path,
  must be a single nonempty entry name and cannot be combined with `replace: true`. Entry names in a transfer
  have at most 1024 bytes. The directory depth limit is 256.
- Optional `replace` is a boolean, default `false`. If true, the copy can replace files with different content.
  The initial output is `{ path }`, the intended full destination path. Bad paths and access failures can refuse the call before it starts.

The stream consists of newline-delimited JSON, at most 64 KiB per line including the newline. Each line carries
one of these fields. Numeric fields are integers. Paths use the JSON path format above.

| Field | Contents |
|---|---|
| `progress` | `{ path, bytes, size, checking?, copied, sent }`. Current entry, bytes processed and its total size, optional boolean for a comparison in progress, count of copied files and total bytes sent. At most four updates per second. |
| `item` | `{ path, reason?, skipped? }` for a failed or skipped entry. The optional reason is a [copy reason](files.md#copy-reasons). `skipped` is an optional boolean, false when absent. Up to 200 items. |
| `end` | `{ summary, exists, more }`. The summary has counts `copied`, `same`, `failed`, `skipped` and `bytes` sent, plus optional `partial` (the name a directory kept) and `reason`. `exists` counts name conflicts and `more` counts failed or skipped entries beyond the 200 listed. |

Check `end` for individual failures even after a successful call. An interrupted copy can end without `end`.
Nodi keeps completed files.

## system.shell

`exec` and `terminal` both have effects and are two-way. Use `devices.open` (`nodi.Devices.Open` in Go). A window
requires a [user action](windows.md#user-actions). Both operations start in the home directory of the user
running Nodi, with the root of the drive or file system as fallback. By default both return `{}` before
streaming bytes and the program ends with the call.

| Operation | Input and behavior |
|---|---|
| `exec` | `{ command, keepRunning? }`. `command` is a nonempty array of strings. The first is the program, the remaining strings are its arguments. NUL is refused. Arguments are passed literally. Windows batch files run under Command Prompt. A bare name is searched in the absolute directories of `PATH`. A relative name with a separator is resolved from the starting directory. Windows also uses `PATHEXT` and has special restrictions on batch files. |
| `terminal` | `{ columns, rows, term?, keepRunning? }`. `columns` and `rows` are integer character counts clamped to 1 through 1000, including later resizes. On Linux and macOS Nodi uses `SHELL`, then the account's shell, then `/bin/sh`, as a login shell. Optional `term` sets `TERM`. It must be 1 to 64 ASCII letters, digits or characters from `+ - . _`, without spaces. Otherwise the default is `xterm-256color`. Windows ignores `term`, tries PowerShell 7, Windows PowerShell and then Command Prompt, and requires pseudo-console support (Windows 10 version 1809 or later). |

On Linux and macOS the program inherits the environment of Nodi. If no locale is set, it uses a UTF-8
character locale. On Windows it gets the current user environment. Programs run as the Nodi user.

A missing program gives `NOT_FOUND` with `program not found`. Invalid command or terminal input gives
`INVALID_INPUT` with a message such as `invalid command` or `invalid terminal settings`. An oversized operating system argument list can give `the command is too long`. A Windows
`.bat` or `.cmd` command rejects arguments containing a double quote, percent sign or line break, and paths
containing a percent sign or caret. Launch errors use `FAILED` with an operating system error or a more specific
message such as `its interpreter was not found` or `this version of Windows is too old for a terminal`.

### Keeping a program running

Set `keepRunning: true` on `exec` or `terminal` to keep the program running through a Nodi upgrade
or while nobody is connected. The initial output is `{ "program": "0123456789abcdef0123456789abcdef" }`.
The connection is ready to use. Closing it, closing the window or losing the connection leaves the program
running. To end it, call `stop`.

Declare each operation you use in `permissions.capabilities`. For example, a plugin that uses both commands
and terminals can include this entry.

```json
{
  "name": "system.shell",
  "version": 1,
  "operations": ["exec", "terminal", "attach", "list", "stop"]
}
```

Only the same plugin on the device that made the original shell call can list, attach to or stop the
program. Its windows and backend share access. Programs opened by another plugin or from another
device are absent from `list` and give `NOT_FOUND` on `attach` or `stop`. With `nodi plugin dev`, these
operations and `keepRunning: true` are available only on this device.

| Operation | Method | Input | Output and behavior |
|---|---|---|---|
| `list` | `devices.call` | `{}` | `{ programs }`. The `programs` array includes running programs and those that exited with output or an exit code still to read. Returns `{ "programs": [] }` when empty. No effects. |
| `attach` | `devices.open` | `{ program, received }` for a command. For a terminal also pass the current `columns` and `rows`. | `{ offset }`, then the same [shell bytes](#shell-bytes) as on the first connection. Replaces any previous connection. |
| `stop` | `devices.call` | `{ program }` | `{}`. Stops the program and discards unread output and the exit code, even if the program has already exited. |

Each entry in `programs` has these fields.

| Field | Type and meaning |
|---|---|
| `program` | String. The program ID, 32 lowercase hexadecimal digits. |
| `operation` | String. `exec` or `terminal`. |
| `started` | String. Start time in UTC, in RFC 3339 format. |
| `running` | Boolean. True until the program exits. |
| `exitCode` | Unsigned 32-bit integer. Present only after exit, including for code 0. |

Save the program ID with the target device ID in your [plugin data](data.md) as soon as the program starts.
Use the saved ID to recognize it later. The list omits commands and arguments. Do not log program IDs.
See [Backends](backends.md#events-and-timers) for recovery on startup and the
[Go and JavaScript examples](#keeping-a-command-from-a-backend) below.

There is no time limit for reading the remaining output and exit code after a program exits.
Nodi keeps them until you read them, call `stop` or Nodi removes the program for one of the
reasons below. Call `stop` if you no longer need the result.

- Nodi stops it if the plugin is disabled, removed or loses permission. A plugin update alone leaves it running.
- Turning off System access on the target or removing either device from the network stops the program.
- Stopping or restarting Nodi on the target outside an upgrade ends the program.
- If the program depends on an admin login, see [Long-running shell programs](permissions.md#long-running-shell-programs)
  for what happens at expiry or logout.

### Reconnecting to a program

The SDK does not reconnect automatically. For a program opened with `keepRunning: true`, a read can
fail with `UNAVAILABLE` if the connection drops or `UPGRADING` during a Nodi upgrade. In either case,
wait for the target to become available and open `attach` on the original device with the saved program ID.
You can retry `attach` after `UNAVAILABLE`, `TIMEOUT` or `UPGRADING`.
Stop trying on `NOT_FOUND` or a permission error. Never rerun the command automatically.

Both `received` and `offset` are nonnegative integers. Start `received` at 0. Add the payload bytes
of each complete standard output or standard error message to the same count. Exclude headers and the
exit code. Discard any partial message when the connection ends. If you do not know the count, pass 0
to read all the output Nodi still has.

Nodi keeps only the last 1 MiB per program, so `offset` can be greater than `received`. Set the count
to the returned `offset` before counting more bytes. See the [window example](windows.md#reconnecting-to-a-command).

### Shell bytes

Each message starts with a one-byte kind and a four-byte unsigned big-endian payload length. Read the whole header
and payload even if split across multiple SDK reads. Byte payloads have 1 to 16,384 bytes. Terminal output and command
output may contain control characters or partial text sequences. Keep the bytes until your application decodes them.

| Kind | Direction | Payload |
|---|---|---|
| 1 | To the device | Input bytes for the command or terminal. |
| 2 | To the device, terminal only | Four bytes. Two unsigned big-endian 16-bit integers, columns then rows. |
| 3 | From the device | Standard output bytes for `exec`, or combined terminal output for `terminal`. |
| 4 | From the device, `exec` only | Standard error bytes. |
| 5 | From the device | Four-byte unsigned big-endian exit code. Sent once after all output. |

There is no ordering guarantee between standard output and standard error. A nonzero exit code is a result from
the program. On Unix a signal exit is 128 plus the signal number. A refusal to start or a stream failure can leave no
exit message. Handle premature end or invalid messages as errors. An invalid message sent to the device ends the call.

To end command input and keep reading, use `end()` in a window or JavaScript backend, or `Stream.Close()` in Go.
This closes standard input even with `keepRunning: true`.
Ending input alone has no effect on a terminal. To cancel, use `close()` in JavaScript or cancel the context in Go.
Cancellation ends the program and its session unless you set [`keepRunning`](#keeping-a-program-running)
to true. A background program in the session does not keep the call open.

### Go example

Declare `system.shell` version 1 with `exec` and request System access. Call this function with the handler's
context and a Linux or macOS device, or use an empty device ID to run locally. The command exits without waiting
for input. Pass separate writers such as two `bytes.Buffer` values for standard output and standard error.

```go
package main

import (
	"context"
	"encoding/binary"
	"fmt"
	"io"

	nodi "github.com/nodihq/sdk"
)

func runCommand(ctx context.Context, device string, stdout, stderr io.Writer) (uint32, error) {
	ctx, cancel := context.WithCancel(ctx)
	defer cancel()
	_, stream, err := nodi.Devices.Open(ctx, nodi.DeviceCall{
		Device:     device,
		Capability: "system.shell",
		Version:    1,
		Operation:  "exec",
		Input:      map[string][]string{"command": {"printf", "%s\n", "Hello"}},
	})
	if err != nil {
		return 0, err
	}
	if err := stream.Close(); err != nil {
		return 0, err
	}

	var header [5]byte
	var payload [16 * 1024]byte
	for {
		if _, err := io.ReadFull(stream, header[:]); err != nil {
			return 0, err
		}
		kind, size := header[0], binary.BigEndian.Uint32(header[1:])
		if size == 0 || size > uint32(len(payload)) {
			return 0, fmt.Errorf("invalid shell message size %d", size)
		}
		data := payload[:size]
		if _, err := io.ReadFull(stream, data); err != nil {
			return 0, err
		}
		switch kind {
		case 3:
			_, err = stdout.Write(data)
		case 4:
			_, err = stderr.Write(data)
		case 5:
			if size == 4 {
				return binary.BigEndian.Uint32(data), nil
			}
			return 0, fmt.Errorf("invalid exit message size %d", size)
		default:
			return 0, fmt.Errorf("unexpected shell message kind %d", kind)
		}
		if err != nil {
			return 0, err
		}
	}
}

func main() {}
```

### Keeping a command from a backend

These examples run `sleep 60` on a Linux or macOS device. Declare `exec`, `list`, `attach` and `stop`
and request System access. Call `startSleep` with the target device ID, then `finishSleep` while the command
is running. Pass the current handler's context or bound call each time. Each example saves one command at
a time in [local data](data.md), disconnects without reading and uses the saved ID to find it again.
If it has already exited, the example discards the unread result.

#### Go backend

```go
package main

import (
	"context"
	"encoding/json"
	"time"

	nodi "github.com/nodihq/sdk"
)

type savedCommand struct {
	Device  string `json:"device"`
	Program string `json:"program"`
}

type listOutput struct {
	Programs []struct {
		Program   string    `json:"program"`
		Operation string    `json:"operation"`
		Started   time.Time `json:"started"`
		Running   bool      `json:"running"`
		ExitCode  *uint32   `json:"exitCode,omitempty"`
	} `json:"programs"`
}

type stopInput struct {
	Program string `json:"program"`
}

func shell(device, operation string, input any) nodi.DeviceCall {
	return nodi.DeviceCall{
		Device: device, Capability: "system.shell", Version: 1,
		Operation: operation, Input: input,
	}
}

func startSleep(ctx context.Context, device string) error {
	openCtx, disconnect := context.WithCancel(ctx)
	defer disconnect()
	out, _, err := nodi.Devices.Open(openCtx, shell(device, "exec", map[string]any{
		"command": []string{"sleep", "60"}, "keepRunning": true,
	}))
	if err != nil {
		return err
	}
	saved := savedCommand{Device: device}
	if err := json.Unmarshal(out, &saved); err != nil {
		return err
	}
	return nodi.Local.Set(ctx, "sleep", saved)
}

func finishSleep(ctx context.Context) error {
	data, err := nodi.Local.Get(ctx, "sleep")
	if err != nil || data == nil {
		return err
	}
	var saved savedCommand
	if err := json.Unmarshal(data, &saved); err != nil {
		return err
	}
	out, err := nodi.Devices.Call(ctx, shell(saved.Device, "list", struct{}{}))
	if err != nil {
		return err
	}
	var list listOutput
	if err := json.Unmarshal(out, &list); err != nil {
		return err
	}
	for _, p := range list.Programs {
		if p.Program != saved.Program {
			continue
		}
		if p.Running {
			input := map[string]any{"program": p.Program, "received": 0}
			openCtx, disconnect := context.WithCancel(ctx)
			defer disconnect()
			if _, _, err := nodi.Devices.Open(openCtx, shell(saved.Device, "attach", input)); err != nil {
				return err
			}
		}
		_, err = nodi.Devices.Call(ctx, shell(saved.Device, "stop", stopInput{Program: p.Program}))
		if err != nil {
			return err
		}
		break
	}
	return nodi.Local.Remove(ctx, "sleep")
}

func main() {}
```

#### JavaScript backend

```js
import nodi from "nodi";

/**
 * @typedef {{ program: string, operation: "exec" | "terminal", started: string,
 *             running: boolean, exitCode?: number }} Program
 * @typedef {{ programs: Program[] }} ListOutput
 * @typedef {{ program: string }} StopInput
 */

const shell = { capability: "system.shell", version: 1 };

async function startSleep(device, call) {
  const connection = await nodi.devices.open({
    ...shell, device, operation: "exec",
    input: { command: ["sleep", "60"], keepRunning: true },
  }, call);
  try {
    await nodi.local.set("sleep", { device, program: connection.output.program }, call);
  } finally {
    connection.close();
  }
}

async function finishSleep(call) {
  const saved = await nodi.local.get("sleep", call);
  if (!saved) return;
  const { device, program } = saved;
  /** @type {ListOutput} */
  const { programs } = await nodi.devices.call({ ...shell, device, operation: "list", input: {} }, call);
  const entry = programs.find(p => p.program === program);
  if (entry) {
    if (entry.running) {
      const connection = await nodi.devices.open({
        ...shell, device, operation: "attach", input: { program, received: 0 },
      }, call);
      connection.close();
    }
    /** @type {StopInput} */
    const input = { program };
    await nodi.devices.call({ ...shell, device, operation: "stop", input }, call);
  }
  await nodi.local.remove("sleep", call);
}
```
