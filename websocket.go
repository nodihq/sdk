package nodi

import (
	"bytes"
	"context"
	"encoding/binary"
	"encoding/json"
	"io"
	"sync"
	"unicode/utf8"
)

// WebSocketOptions selects the handshake headers and offered subprotocols.
type WebSocketOptions struct {
	Headers   Headers
	Protocols []string
	// Insecure skips certificate verification and only allows local addresses.
	Insecure bool
}

// MessageType identifies the contents of a WebSocket message.
type MessageType byte

const (
	TextMessage         MessageType = 1
	BinaryMessage       MessageType = 2
	closeMessage        MessageType = 8
	moreSegments        MessageType = 0x80
	maxSegment                      = 32 << 10
	maxWebSocketMessage             = 8 << 20
)

// WebSocket carries complete text and binary messages. One goroutine can
// read while another writes. Cancel the opening context to interrupt both.
type WebSocket struct {
	stream      *Stream
	protocol    string
	read, write sync.Mutex
	code        int
	reason      string
	closing     bool
}

// OpenWebSocket opens a ws or wss connection for the lifetime of ctx.
func OpenWebSocket(ctx context.Context, url string, opt WebSocketOptions) (*WebSocket, error) {
	params := map[string]any{"url": url}
	if opt.Headers != nil {
		params["headers"] = opt.Headers
	}
	if opt.Protocols != nil {
		params["protocols"] = opt.Protocols
	}
	if opt.Insecure {
		params["insecure"] = true
	}
	r, err := current.begin(ctx, "websocket", params, true, true)
	if err != nil {
		return nil, err
	}
	raw, err := r.wait()
	if err != nil {
		return nil, err
	}
	var out struct{ Protocol string }
	if err := json.Unmarshal(raw, &out); err != nil {
		current.cancel(r, err)
		return nil, err
	}
	return &WebSocket{stream: r.stream, protocol: out.Protocol}, nil
}

// Protocol returns the negotiated subprotocol or an empty string.
func (ws *WebSocket) Protocol() string { return ws.protocol }

// CloseCode returns the peer's code after Read returns io.EOF, or 1005 if omitted.
func (ws *WebSocket) CloseCode() int {
	ws.read.Lock()
	defer ws.read.Unlock()
	return ws.code
}

// CloseReason returns the peer's reason after Read returns io.EOF.
func (ws *WebSocket) CloseReason() string {
	ws.read.Lock()
	defer ws.read.Unlock()
	return ws.reason
}

func (ws *WebSocket) fail(code, message string) error {
	err := &Error{Code: code, Message: message}
	current.cancel(ws.stream.request, err)
	return err
}

// Read receives one message, or io.EOF after a normal close.
func (ws *WebSocket) Read() (MessageType, []byte, error) {
	ws.read.Lock()
	defer ws.read.Unlock()
	var data bytes.Buffer
	var kind MessageType
	var header [5]byte
	for {
		if _, err := io.ReadFull(ws.stream, header[:]); err != nil {
			return 0, nil, err
		}
		t := MessageType(header[0])
		n := binary.BigEndian.Uint32(header[1:])
		if t == closeMessage {
			return 0, nil, ws.readClose(n)
		}
		next := t &^ moreSegments
		if n > maxSegment || (next != TextMessage && next != BinaryMessage) || (kind != 0 && kind != next) {
			return 0, nil, ws.fail(CodeBadRequest, "invalid WebSocket message segment")
		}
		if data.Len()+int(n) > maxWebSocketMessage {
			return 0, nil, ws.fail(CodeTooLarge, "the WebSocket message exceeds 8 MiB")
		}
		data.Grow(int(n))
		part := data.AvailableBuffer()[:n]
		if _, err := io.ReadFull(ws.stream, part); err != nil {
			return 0, nil, err
		}
		data.Write(part)
		kind = next
		if t == kind {
			return kind, data.Bytes(), nil
		}
	}
}

func (ws *WebSocket) readClose(n uint32) error {
	if n == 1 || n > 125 {
		return ws.fail(CodeBadRequest, "invalid WebSocket close message")
	}
	data := make([]byte, n)
	if _, err := io.ReadFull(ws.stream, data); err != nil {
		return err
	}
	ws.code = 1005
	if n != 0 {
		ws.code = int(binary.BigEndian.Uint16(data))
		ws.reason = string(data[2:])
	}
	// Wait for end so this request's place is free on return.
	var extra [1]byte
	if _, err := ws.stream.Read(extra[:]); err != nil {
		return err
	}
	return ws.fail(CodeBadRequest, "unexpected data after WebSocket close")
}

// Write sends one message, up to 8 MiB.
func (ws *WebSocket) Write(kind MessageType, data []byte) error {
	ws.write.Lock()
	defer ws.write.Unlock()
	if ws.closing {
		return io.ErrClosedPipe
	}
	if kind != TextMessage && kind != BinaryMessage {
		return &Error{Code: CodeBadRequest, Message: "invalid WebSocket message type"}
	}
	if len(data) > maxWebSocketMessage {
		return ws.fail(CodeTooLarge, "the WebSocket message exceeds 8 MiB")
	}
	return ws.send(kind, data)
}

func (ws *WebSocket) send(kind MessageType, data []byte) error {
	buf := make([]byte, 5+min(len(data), maxSegment))
	for {
		n := min(len(data), maxSegment)
		buf[0] = byte(kind)
		if n < len(data) {
			buf[0] |= byte(moreSegments)
		}
		binary.BigEndian.PutUint32(buf[1:], uint32(n))
		copy(buf[5:], data[:n])
		if _, err := ws.stream.Write(buf[:5+n]); err != nil {
			return err
		}
		data = data[n:]
		if len(data) == 0 {
			return nil
		}
	}
}

// Close sends a close message and waits for the connection to end.
// A zero code means 1000. Unread messages are discarded.
func (ws *WebSocket) Close(code int, reason string) error {
	if code == 0 {
		code = 1000
	}
	if code < 1000 || code > 4999 || code == 1004 || code == 1005 || code == 1006 || code > 1014 && code < 3000 || len(reason) > 123 || !utf8.ValidString(reason) {
		return &Error{Code: CodeBadRequest, Message: "invalid WebSocket close code or reason"}
	}
	ws.write.Lock()
	if !ws.closing {
		ws.closing = true
		data := make([]byte, 2+len(reason))
		binary.BigEndian.PutUint16(data, uint16(code))
		copy(data[2:], reason)
		if err := ws.send(closeMessage, data); err != nil && err != io.ErrClosedPipe {
			ws.write.Unlock()
			return err
		}
	}
	ws.write.Unlock()
	for {
		_, _, err := ws.Read()
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
	}
}
