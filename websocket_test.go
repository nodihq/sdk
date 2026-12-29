package nodi

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"testing"
)

func openSocket(t *testing.T) (*WebSocket, chan []byte) {
	t.Helper()
	sent := transport(t)
	ready := make(chan *WebSocket, 1)
	go func() {
		ws, err := OpenWebSocket(t.Context(), "wss://homeassistant.local", WebSocketOptions{
			Headers: Headers{{"X-Test", "yes"}}, Protocols: []string{"events"}, Insecure: true,
		})
		if err != nil {
			t.Error(err)
		}
		ready <- ws
	}()
	var q struct {
		Request uint64
		Method  string
		Params  struct {
			URL       string
			Headers   Headers
			Protocols []string
			Insecure  bool
		}
	}
	if err := json.Unmarshal(<-sent, &q); err != nil || q.Method != "websocket" || q.Params.URL != "wss://homeassistant.local" || !q.Params.Insecure ||
		len(q.Params.Headers) != 1 || q.Params.Headers[0] != [2]string{"X-Test", "yes"} || len(q.Params.Protocols) != 1 || q.Params.Protocols[0] != "events" {
		t.Fatalf("open: %+v, %v", q, err)
	}
	current.dispatch(envelope{Type: "result", Request: q.Request, Output: json.RawMessage(`{"protocol":"events"}`)})
	ws := <-ready
	if ws == nil || ws.Protocol() != "events" {
		t.Fatal("wrong protocol")
	}
	return ws, sent
}

func TestWebSocketMessages(t *testing.T) {
	ws, sent := openSocket(t)
	input := bytes.Repeat([]byte("abc"), 20000)
	if err := ws.Write(BinaryMessage, input); err != nil {
		t.Fatal(err)
	}
	if err := ws.Write(TextMessage, nil); err != nil {
		t.Fatal(err)
	}
	var got []byte
	for len(sent) > 0 {
		var m envelope
		if err := json.Unmarshal(<-sent, &m); err != nil || m.Type != "bytes" {
			t.Fatal(m, err)
		}
		got = append(got, m.Data...)
	}
	want := append([]byte{130, 0, 0, 128, 0}, input[:32768]...)
	want = append(want, 2, 0, 0, 106, 96)
	want = append(want, input[32768:]...)
	want = append(want, 1, 0, 0, 0, 0)
	if !bytes.Equal(got, want) {
		t.Fatal("wrong segment boundaries")
	}
	// Deliver many segments together and split the close header.
	r := ws.stream.request
	for _, part := range [][]byte{got[:2], got[2:], {8, 0, 0}, {0, 0}} {
		current.dispatch(envelope{Type: "bytes", Stream: r.stream.name, Data: part})
	}
	current.dispatch(envelope{Type: "end", Stream: r.stream.name})
	if kind, p, err := ws.Read(); err != nil || kind != BinaryMessage || !bytes.Equal(p, input) {
		t.Fatalf("binary: %d, %d bytes, %v", kind, len(p), err)
	}
	if kind, p, err := ws.Read(); err != nil || kind != TextMessage || len(p) != 0 {
		t.Fatalf("empty: %d, %d bytes, %v", kind, len(p), err)
	}
	if _, _, err := ws.Read(); err != io.EOF || ws.CloseCode() != 1005 || ws.CloseReason() != "" {
		t.Fatalf("close: %v, %d, %s", err, ws.CloseCode(), ws.CloseReason())
	}
}

func TestWebSocketBadSegment(t *testing.T) {
	for _, part := range [][]byte{{3, 0, 0, 0, 0}, {1, 0, 0, 128, 1}, {8, 0, 0, 0, 1}, {129, 0, 0, 0, 0, 2, 0, 0, 0, 0}} {
		t.Run(fmt.Sprint(part), func(t *testing.T) {
			ws, sent := openSocket(t)
			current.dispatch(envelope{Type: "bytes", Stream: ws.stream.name, Data: part})
			_, _, err := ws.Read()
			var e *Error
			if !errors.As(err, &e) || e.Code != CodeBadRequest {
				t.Fatal(err)
			}
			var m envelope
			for len(sent) > 0 {
				if err := json.Unmarshal(<-sent, &m); err != nil {
					t.Fatal(err)
				}
			}
			if m.Type != "cancel" {
				t.Fatalf("last message: %+v", m)
			}
		})
	}
}
