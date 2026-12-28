//go:build !wasip1 && !tinygo

package nodi

import (
	"bufio"
	"context"
	"encoding/binary"
	"encoding/json"
	"fmt"
	"io"
	"os"
	"slices"
	"sync"
	"testing"
	"time"
)

// TestMainServesConcurrentRequests runs Main over two pipes. A native plugin
// has real threads, so its requests must not mix, and what a handler prints
// must not get between the messages.
func TestMainServesConcurrentRequests(t *testing.T) {
	const parallel = 50
	pluginIn, hostOut := pipe(t)
	hostIn, pluginOut := pipe(t)
	logged, stderr := pipe(t)
	stdin, stdout, oldStderr := os.Stdin, os.Stdout, os.Stderr
	os.Stdin, os.Stdout, os.Stderr = pluginIn, pluginOut, stderr
	t.Cleanup(func() {
		os.Stdin, os.Stdout, os.Stderr = stdin, stdout, oldStderr
		hostSend = nil
		delete(current.handlers, "many")
		delete(current.events, "stop")
	})
	if err := On("many", func(ctx context.Context, _ json.RawMessage, _ Invocation) (json.RawMessage, error) {
		fmt.Println("printed by the handler")
		errs := make([]error, parallel)
		var wg sync.WaitGroup
		for i := range parallel {
			wg.Go(func() {
				got, err := Local.Get(ctx, fmt.Sprint(i))
				if err == nil && string(got) != fmt.Sprintf(`"%d"`, i) {
					err = fmt.Errorf("key %d has %s", i, got)
				}
				errs[i] = err
			})
		}
		wg.Wait()
		if i := slices.IndexFunc(errs, func(err error) bool { return err != nil }); i >= 0 {
			return nil, errs[i]
		}
		return json.RawMessage(`{"ok":true}`), nil
	}); err != nil {
		t.Fatal(err)
	}
	stopped := false
	if err := OnEvent("stop", func(context.Context) error { stopped = true; return nil }); err != nil {
		t.Fatal(err)
	}
	done := make(chan error, 1)
	go func() { done <- Main() }()

	write := func(m map[string]any) {
		t.Helper()
		data, err := json.Marshal(m)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := hostOut.Write(append(binary.BigEndian.AppendUint32(nil, uint32(len(data))), data...)); err != nil {
			t.Fatal(err)
		}
	}
	type sent struct {
		Type, Method string
		Request      uint64
		Params       struct{ Key string }
		Output       json.RawMessage
		Error        *Error
	}
	read := func() (m sent) {
		t.Helper()
		var size [4]byte
		if _, err := io.ReadFull(hostIn, size[:]); err != nil {
			t.Fatal(err)
		}
		n := binary.BigEndian.Uint32(size[:])
		if n > maxMessage {
			t.Fatalf("message of %d bytes", n)
		}
		data := make([]byte, n)
		if _, err := io.ReadFull(hostIn, data); err != nil {
			t.Fatal(err)
		}
		if err := json.Unmarshal(data, &m); err != nil {
			t.Fatalf("message %q: %v", data, err)
		}
		return m
	}

	write(map[string]any{"type": "hello", "protocol": 1})
	if m := read(); m.Type != "ready" {
		t.Fatalf("first message %+v", m)
	}
	write(map[string]any{"type": "call", "call": 1, "operation": "many", "input": map[string]any{}})
	requests := make([]sent, parallel)
	for i := range requests {
		if requests[i] = read(); requests[i].Method != "local.get" {
			t.Fatalf("message %+v, want a request", requests[i])
		}
	}
	slices.Reverse(requests)
	for _, r := range requests {
		write(map[string]any{"type": "result", "request": r.Request, "output": map[string]any{"value": r.Params.Key}})
	}
	if m := read(); m.Type != "done" || m.Error != nil || string(m.Output) != `{"ok":true}` {
		t.Fatalf("answer %+v", m)
	}
	write(map[string]any{"type": "stop"})
	select {
	case err := <-done:
		if err != nil || !stopped {
			t.Fatalf("Main returned %v, stop handler ran: %v", err, stopped)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("Main did not return after stop")
	}
	if line, err := bufio.NewReader(logged).ReadString('\n'); err != nil || line != "printed by the handler\n" {
		t.Fatalf("standard error has %q, %v", line, err)
	}
}

func pipe(t *testing.T) (r, w *os.File) {
	t.Helper()
	r, w, err := os.Pipe()
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { w.Close(); r.Close() }) // writing end first, so a waiting reader ends
	return r, w
}
