package main

import (
	"context"
	"encoding/json"

	"github.com/nodihq/sdk"
)

func init() {
	if err := nodi.On("greet", greet); err != nil {
		panic(err)
	}
}

func greet(_ context.Context, _ json.RawMessage, _ nodi.Invocation) (json.RawMessage, error) {
	return json.Marshal(map[string]string{"message": "Hello from WebAssembly."})
}

func main() {}
