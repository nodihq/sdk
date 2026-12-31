# {{name}}

Returns a greeting from a Go backend compiled to WebAssembly.

Start Nodi on a device in a network. From the project root, run

```sh
go run build.go
nodi plugin dev {{plugin}}
```

Leave it running. In another terminal on the same device, check `nodi plugin list`.
When {{name}} is ready, call `greet` and enter the admin password if asked. Look for
`Hello from WebAssembly.` in the response.

```sh
nodi call . plugin.{{account}}.{{plugin}}@1 greet '{}'
```

Run `go run build.go` again after editing the Go code.
