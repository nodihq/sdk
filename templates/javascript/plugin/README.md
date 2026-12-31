# {{name}}

Returns a greeting from a JavaScript backend.

Start Nodi on a device in a network. From the project root, run

```sh
nodi plugin dev {{plugin}}
```

Leave it running. In another terminal on the same device, check `nodi plugin list`.
When {{name}} is ready, call `greet` and enter the admin password if asked. Look for
`Hello from JavaScript.` in the response.

```sh
nodi call . plugin.{{account}}.{{plugin}}@1 greet '{}'
```
