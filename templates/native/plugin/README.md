# {{name}}

Returns a greeting from a native Go program.
An installed copy needs System access on this device.

Start Nodi on a device in a network. From the project root, run

```sh
go run build.go
nodi plugin dev {{plugin}}
```

Leave it running. In another terminal on the same device, check `nodi plugin list`.
When {{name}} is ready, call `greet` and enter the admin password if asked. Look for
`Hello from native Go.` in the response.

```sh
nodi call . plugin.{{account}}.{{plugin}}@1 greet '{}'
```

Run `go run build.go` again after editing the Go code.
