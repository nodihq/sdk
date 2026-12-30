# Native plugins

Write a native backend with the [Go SDK](go.md). The resulting program has the rights of the user who runs Nodi.
Supply a command for each supported system and processor, a fallback command or both.

```json
{
  "type": "native",
  "main": {
    "linux/amd64": ["native/linux-amd64/photos"],
    "windows/amd64": ["native/windows-amd64/photos.exe"],
    "any": ["acme-photos"]
  },
  "needs": "The fallback needs acme-photos on PATH.",
  "events": [],
  "alwaysRunning": false,
  "operations": {}
}
```

- `main` is keyed by system and processor as Go names them. `any` is for the others. The value is a list of arguments, and no shell
  sees it. Any word that begins with `native/` must exactly name a file in the package. A first word that does not begin
  with `native/` is looked up in the `PATH` of Nodi. It must be nonempty and contain no slash, backslash or colon.
  Other arguments may have any text without NUL. `needs` is a text of at most 200 characters for the user, or empty.
  A plugin that finds its compiled Go backend on `PATH` can omit the `native/` directory.
- `systemAccess` must be `login` or `always`, because the native program has the rights of the user who runs Nodi.
- **A native plugin runs on a supported device only while System access is on there.** Turning the switch off ends it.
  A device with no matching command shows `Not for this system`.
- The current directory contains the unpacked programs. The environment is that of
  Nodi without its own variables, plus [`NODI_PLUGIN_DATA_DIR`](backends.md#running). Standard error goes to the log.
- Register the Go handlers in `init` and call `nodi.Main()` from `main`. Exit when it returns. Standard
  input and output belong to the SDK, so `nodi.Main` sends what the program prints to standard error instead.
  A two-way call begins before its handler runs. A handler registered with `nodi.OnOpen` begins it itself with `call.Start(output)`,
  and an error returned before that refuses the call. Until `Start`, reading and writing fail.
- Starting, stopping, idling and failing are as in [Backends](backends.md), except for this: there is no limit for memory or computing, `stop` leaves
  10 seconds, and the process ends together with everything that it started, as a [system command](system.md#systemshell) does.
- For calls to Nodi and to other devices it has the declared permissions, like every other plugin. For what the program does
  by itself on its device there is no limit. It can read the device key of Nodi there, so permissions do not protect against it.
- On Windows, while the user has turned on *Run as administrator*, which is off by default, native plugins have administrator
  rights like Nodi. Their programs lie in the data directory, which the user can write, so another program of the same user can
  replace one and get these rights. Nodi does not protect against this: with the setting on, such a program can do the same
  through system access or by replacing the data directory, and the user is told so when turning it on.

See [Go backend](go.md) for handlers and [Development mode](commands.md#development-mode) for running
a native plugin from a directory.
