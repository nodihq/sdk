package nodi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"strings"
	"testing"
	"time"
	"unicode/utf8"
)

func TestRequestEndClosesInputAndReleasesSlot(t *testing.T) {
	transport(t)
	for range 65 {
		r, err := current.begin(t.Context(), "devices.open", struct{}{}, true, true)
		if err != nil {
			t.Fatal(err)
		}
		current.dispatch(envelope{Type: "result", Request: r.number, Output: json.RawMessage("{}")})
		current.dispatch(envelope{Type: "bytes", Stream: r.stream.name, Data: []byte("x")})
		current.dispatch(envelope{Type: "end", Stream: r.stream.name})
		if _, err := r.stream.Write([]byte("late")); !errors.Is(err, io.ErrClosedPipe) {
			t.Fatalf("write after end: %v", err)
		}
		got, err := io.ReadAll(r.stream)
		if string(got) != "x" || err != nil {
			t.Fatalf("read after end: %q, %v", got, err)
		}
	}
}

func transport(t *testing.T) chan []byte {
	t.Helper()
	data := make(chan []byte, 1024)
	hostSend = func(b []byte) { data <- b }
	t.Cleanup(func() {
		current.mu.Lock()
		defer current.mu.Unlock()
		for _, r := range current.requests {
			current.abort(r, context.Canceled)
		}
		hostSend = nil
	})
	return data
}

func TestLimits(t *testing.T) {
	data := transport(t)
	ctx := t.Context()
	var pending []*request
	for _, method := range []string{"devices.list", "sleep"} {
		count := 64
		if method == "sleep" {
			count = 256
		}
		for range count {
			r, err := current.begin(ctx, method, struct{}{}, false, false)
			if err != nil {
				t.Fatal(err)
			}
			pending = append(pending, r)
		}
		if _, err := current.begin(ctx, method, struct{}{}, false, false); err == nil {
			t.Fatal(method)
		}
	}
	canceled, cancel := context.WithCancel(ctx)
	cancel()
	if err := Log(canceled, "info", strings.Repeat("a", 4095)+"\u597d"); err != nil {
		t.Fatal(err)
	}
	for range len(pending) {
		<-data
	}
	var q struct{ Params struct{ Text string } }
	if err := json.Unmarshal(<-data, &q); err != nil || len(q.Params.Text) != 4095 || !utf8.ValidString(q.Params.Text) {
		t.Fatal(err)
	}
	for _, r := range pending {
		current.dispatch(envelope{Type: "result", Request: r.number, Output: json.RawMessage("{}")})
	}
	if current.sleeps != 0 || current.ordinary != 0 {
		t.Fatal("unreleased slot")
	}
	current.next = maxID - 1
	defer func() { current.next = 0 }()
	if err := Log(ctx, "info", "last"); err != nil {
		t.Fatal(err)
	}
	if err := Log(ctx, "info", "new"); err == nil {
		t.Fatal("reused number")
	}
}

func TestCanceledRequest(t *testing.T) {
	data := transport(t)
	for range 300 {
		ctx, cancel := context.WithCancel(t.Context())
		r, err := current.begin(ctx, "sleep", map[string]any{"ms": 1}, false, false)
		if err != nil {
			t.Fatal(err)
		}
		<-data
		cancel()
		current.dispatch(envelope{Type: "result", Request: r.number, Output: json.RawMessage("{}")})
		if _, err := r.wait(); err != nil && !errors.Is(err, context.Canceled) {
			t.Fatal(err)
		}
	}
	current.mu.Lock()
	defer current.mu.Unlock()
	if current.sleeps != 0 || len(current.requests) != 0 {
		t.Fatal("leaked sleep")
	}
}

func TestHashNil(t *testing.T) {
	data := transport(t)
	done := make(chan error, 1)
	go func() {
		b, err := Hash(t.Context(), "sha256", nil)
		if err == nil && len(b) != 0 {
			err = errors.New("wrong digest")
		}
		done <- err
	}()
	var req struct {
		Type    string
		Method  string
		Request uint64
	}
	if err := json.Unmarshal(<-data, &req); err != nil || req.Type != "request" || req.Method != "hash" {
		t.Fatal(err, req)
	}
	var end envelope
	select {
	case b := <-data:
		if err := json.Unmarshal(b, &end); err != nil || end.Type != "end" || end.Stream != fmt.Sprintf("r%d", req.Request) {
			t.Fatal(err, end)
		}
	case <-time.After(time.Second):
		t.Fatal("no end")
	}
	current.dispatch(envelope{Type: "result", Request: req.Request, Output: json.RawMessage(`{"digest":""}`)})
	select {
	case err := <-done:
		if err != nil {
			t.Fatal(err)
		}
	case <-time.After(time.Second):
		t.Fatal("hash waited")
	}
}

func TestWithTimeoutClamp(t *testing.T) {
	data := transport(t)
	_, cancel := WithTimeout(t.Context(), maxSleepMS+1)
	defer cancel()
	var req struct {
		Type   string
		Method string
		Params struct{ MS uint64 }
	}
	select {
	case b := <-data:
		if err := json.Unmarshal(b, &req); err != nil || req.Type != "request" || req.Method != "sleep" || req.Params.MS != maxSleepMS {
			t.Fatal(err, req)
		}
	case <-time.After(time.Second):
		t.Fatal("no clamped sleep")
	}
}

func TestSetNoEscape(t *testing.T) {
	data := transport(t)
	set := func(value any) json.RawMessage {
		t.Helper()
		done := make(chan error, 1)
		go func() { done <- Local.Set(t.Context(), "key", value) }()
		var raw []byte
		select {
		case raw = <-data:
		case err := <-done:
			t.Fatal("Local.Set:", err)
		case <-time.After(time.Second):
			t.Fatal("no request")
		}
		var q struct {
			Type    string
			Method  string
			Request uint64
			Params  struct{ Value json.RawMessage }
		}
		if err := json.Unmarshal(raw, &q); err != nil || q.Type != "request" || q.Method != "local.set" {
			t.Fatal(err, q)
		}
		current.dispatch(envelope{Type: "result", Request: q.Request, Output: json.RawMessage(`{}`)})
		select {
		case err := <-done:
			if err != nil {
				t.Fatal(err)
			}
		case <-time.After(time.Second):
			t.Fatal("set waited")
		}
		return q.Params.Value
	}
	value := strings.Repeat("<", 1<<20)
	want := append(append([]byte{'"'}, value...), '"')
	if got := set(value); !bytes.Equal(got, want) {
		t.Fatalf("value was escaped: %.64s", got)
	}
	rawValue := json.RawMessage(`{"text":"<&>"}`)
	if got := set(rawValue); !bytes.Equal(got, rawValue) {
		t.Fatalf("raw value changed: %s", got)
	}
	if err := Local.Set(t.Context(), "key", strings.Repeat("<", maxMessage)); err == nil {
		t.Fatal("oversized value was sent")
	} else {
		var e *Error
		if !errors.As(err, &e) || e.Code != CodeTooLarge {
			t.Fatal(err)
		}
	}
	if len(data) != 0 {
		t.Fatal("oversized message was sent")
	}
}

func TestDeviceAndOpen(t *testing.T) {
	data := transport(t)
	done := make(chan error, 1)
	go func() {
		name, err := Data.Device(t.Context())
		if err == nil && name != "abc" {
			err = errors.New("wrong name")
		}
		done <- err
	}()
	var q envelope
	if err := json.Unmarshal(<-data, &q); err != nil {
		t.Fatal(err)
	}
	current.dispatch(envelope{Type: "result", Request: q.Request, Output: json.RawMessage(`{"device":"abc"}`)})
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	go func() {
		_, s, err := Devices.Open(t.Context(), DeviceCall{Capability: "plugin.test", Version: 1, Operation: "open"})
		if err == nil {
			err = s.Close()
		}
		done <- err
	}()
	var request struct {
		Request uint64
		Params  map[string]any
	}
	if err := json.Unmarshal(<-data, &request); err != nil || len(request.Params) != 3 {
		t.Fatal(err, request)
	}
	current.dispatch(envelope{Type: "result", Request: request.Request, Output: json.RawMessage("{}")})
	if err := <-done; err != nil {
		t.Fatal(err)
	}
}

func TestOnOpenStartsOrRefusesTheCall(t *testing.T) {
	data := transport(t)
	t.Cleanup(func() {
		for _, name := range []string{"open", "plain"} {
			delete(current.handlers, name)
			delete(current.opens, name)
		}
	})
	if err := OnOpen("open", func(_ context.Context, input json.RawMessage, in Invocation) (json.RawMessage, error) {
		if _, err := in.Write.Write([]byte("early")); err == nil {
			t.Error("wrote before the call started")
		}
		switch string(input) {
		case `"refuse"`:
			return nil, &Error{Code: CodeNotFound, Message: "no microphone"}
		case `"return"`:
			return nil, nil
		}
		if err := in.Start(map[string]int{"rate": 48000}); err != nil {
			return nil, err
		}
		if err := in.Start(nil); err == nil {
			t.Error("started twice")
		}
		_, err := in.Write.Write([]byte("x"))
		return nil, err
	}); err != nil {
		t.Fatal(err)
	}
	if err := On("plain", func(_ context.Context, _ json.RawMessage, in Invocation) (json.RawMessage, error) {
		if err := in.Start(nil); err == nil {
			t.Error("On left the start to the handler")
		}
		return nil, errors.New("late")
	}); err != nil {
		t.Fatal(err)
	}
	for i, c := range []struct {
		operation, input, want string
	}{
		{"open", `"start"`, `started {"rate":48000} | bytes | end | done {}`},
		{"open", `"return"`, `started {} | end | done {}`},
		{"open", `"refuse"`, "done " + CodeNotFound},
		{"plain", `{}`, "started {} | end | done " + CodeFailed},
	} {
		current.dispatch(envelope{Type: "call", Call: uint64(i + 1), Operation: c.operation, Input: json.RawMessage(c.input), TwoWay: true})
		var got []string
		for {
			var m envelope
			if err := json.Unmarshal(<-data, &m); err != nil {
				t.Fatal(err)
			}
			text := m.Type
			if m.Error != nil {
				text += " " + m.Error.Code
			} else if m.Output != nil {
				text += " " + string(m.Output)
			}
			got = append(got, text)
			if m.Type == "done" {
				break
			}
		}
		if text := strings.Join(got, " | "); text != c.want {
			t.Errorf("%s %s sends %q, want %q", c.operation, c.input, text, c.want)
		}
	}
}

func TestFetchEarlyResponse(t *testing.T) {
	data := transport(t)
	type fetched struct {
		response FetchResponse
		stream   *Stream
		err      error
	}
	done := make(chan fetched, 1)
	body := bytes.NewReader(make([]byte, 300<<10))
	go func() {
		response, stream, err := Fetch(t.Context(), "https://example.test/upload", FetchOptions{Method: "POST", Body: body})
		done <- fetched{response, stream, err}
	}()
	decode := func(raw []byte) envelope {
		t.Helper()
		var m envelope
		if err := json.Unmarshal(raw, &m); err != nil {
			t.Fatal(err)
		}
		return m
	}
	var req struct {
		Type    string
		Method  string
		Request uint64
	}
	select {
	case raw := <-data:
		if err := json.Unmarshal(raw, &req); err != nil {
			t.Fatal(err)
		}
	case <-time.After(time.Second):
		t.Fatal("no request")
	}
	if req.Type != "request" || req.Method != "fetch" || req.Request == 0 {
		t.Fatalf("request = %+v", req)
	}
	stream := fmt.Sprintf("r%d", req.Request)
	sent := 0
	for sent < 256<<10 {
		select {
		case raw := <-data:
			m := decode(raw)
			if m.Type == "bytes" && m.Stream == stream {
				sent += len(m.Data)
			}
		case <-time.After(time.Second):
			t.Fatalf("upload stopped after %d bytes", sent)
		}
	}
	// The server answered before the body was sent, and the response is
	// complete. The SDK must return it even though the body is still blocked
	// on credit.
	current.dispatch(envelope{Type: "result", Request: req.Request,
		Output: json.RawMessage(`{"url":"https://example.test/answer","status":413,"headers":[]}`)})
	current.dispatch(envelope{Type: "bytes", Stream: stream, Data: []byte("full")})
	current.dispatch(envelope{Type: "end", Stream: stream})
	var got fetched
	select {
	case got = <-done:
	case <-time.After(time.Second):
		t.Fatal("Fetch did not return the early response")
	}
	if got.err != nil || got.response.Status != 413 || got.response.URL != "https://example.test/answer" || got.stream == nil {
		t.Fatalf("Fetch = %+v, %v", got.response, got.err)
	}
	gotBody, err := io.ReadAll(got.stream)
	if string(gotBody) != "full" || err != nil {
		t.Fatalf("response body = %q, %v", gotBody, err)
	}
	deadline := time.Now().Add(time.Second)
	for {
		current.mu.Lock()
		pending := len(current.requests)
		current.mu.Unlock()
		if pending == 0 {
			break
		}
		if time.Now().After(deadline) {
			t.Fatal("request was not released after the early response")
		}
		time.Sleep(time.Millisecond)
	}
}

func TestTimerKeepsFractionsOfASecond(t *testing.T) {
	data := transport(t)
	at := time.Date(2030, 1, 2, 3, 4, 5, 678_000_000, time.UTC)
	done := make(chan error, 1)
	go func() { done <- Timers.Set(t.Context(), "once", TimerSpec{At: at}) }()
	var q struct {
		Request uint64
		Params  struct{ At time.Time }
	}
	if err := json.Unmarshal(<-data, &q); err != nil {
		t.Fatal(err)
	}
	current.dispatch(envelope{Type: "result", Request: q.Request, Output: json.RawMessage("{}")})
	if err := <-done; err != nil {
		t.Fatal(err)
	}
	if !q.Params.At.Equal(at) {
		t.Errorf("the timer is set to %v, want %v", q.Params.At, at)
	}
}
