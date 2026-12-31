// Package nodi lets Go and TinyGo backends handle plugin calls and ask nodi
// for work. Register handlers in init; native plugins then call Main. A
// goroutine left behind by a handler runs only when nodi wakes the backend
// again.
package nodi

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"sync"
	"unicode/utf8"
)

const (
	maxMessage = 1<<20 + 64<<10
	maxID      = 1<<53 - 1
)

type envelope struct {
	Type      string          `json:"type"`
	ID        string          `json:"id,omitempty"`
	Protocol  int             `json:"protocol,omitempty"`
	Call      uint64          `json:"call,omitempty"`
	Request   uint64          `json:"request,omitempty"`
	Operation string          `json:"operation,omitempty"`
	Input     json.RawMessage `json:"input,omitempty"`
	Caller    Caller          `json:"caller,omitempty"`
	Resource  string          `json:"resource,omitempty"`
	TwoWay    bool            `json:"twoWay,omitempty"`
	Name      string          `json:"name,omitempty"`
	Timer     bool            `json:"timer,omitempty"`
	Output    json.RawMessage `json:"output,omitempty"`
	Error     *Error          `json:"error,omitempty"`
	Stream    string          `json:"stream,omitempty"`
	Data      []byte          `json:"data,omitempty"`
	Bytes     uint64          `json:"bytes,omitempty"`
}

// Error codes returned by Nodi.
const (
	CodeBadRequest      string = "BAD_REQUEST"
	CodeDenied          string = "DENIED"
	CodeNotFound        string = "NOT_FOUND"
	CodeInvalidInput    string = "INVALID_INPUT"
	CodeTimeout         string = "TIMEOUT"
	CodeCanceled        string = "CANCELED"
	CodeBusy            string = "BUSY"
	CodeTooLarge        string = "TOO_LARGE"
	CodeUnavailable     string = "UNAVAILABLE"
	CodeUpgrading       string = "UPGRADING"
	CodeSystemAccessOff string = "SYSTEM_ACCESS_OFF"
	CodeLoginRequired   string = "LOGIN_REQUIRED"
	CodeFailed          string = "FAILED"
	CodeInternal        string = "INTERNAL"
)

// Error carries the code and text of a failed request.
type Error struct {
	// Code is the stable name of the failure.
	Code string `json:"code"`
	// Message describes the failure.
	Message string `json:"message"`
}

// Error returns the code and message.
func (e *Error) Error() string { return e.Code + ": " + e.Message }

// Caller identifies the caller of an operation.
type Caller struct {
	// Device is the calling device.
	Device string `json:"device"`
	// Plugin is empty for calls outside a plugin.
	Plugin string `json:"plugin"`
}

// Invocation describes the active call.
type Invocation struct {
	// Caller identifies the origin of the call.
	Caller Caller
	// Resource names the resource of the operation.
	Resource string
	// TwoWay reports whether the caller opened a connection.
	TwoWay bool
	// Read receives bytes on a two-way call.
	Read io.Reader
	// Write sends bytes on a two-way call.
	Write io.Writer
	call  *invocation
}

// Start begins a two-way call of an OnOpen handler. The caller gets output as
// the result of opening the call; nil stands for an empty object.
func (in Invocation) Start(output any) error {
	current.mu.Lock()
	defer current.mu.Unlock()
	if in.call == nil || in.call.stream == nil {
		return errors.New("not a two-way call")
	}
	return in.call.start(output)
}

// Handler receives the call context and input and returns JSON or an error.
type Handler func(context.Context, json.RawMessage, Invocation) (json.RawMessage, error)

type callKey struct{}
type invocation struct {
	number uint64
	cancel context.CancelFunc
	stream *Stream
}

func (c *invocation) start(output any) error {
	if err := c.stream.ctx.Err(); err != nil {
		return err
	}
	if !c.stream.waiting {
		return errors.New("the call has already started")
	}
	if output == nil {
		output = struct{}{}
	}
	if err := send(map[string]any{"type": "started", "call": c.number, "output": output}); err != nil {
		return err
	}
	c.stream.waiting = false
	return nil
}

type engine struct {
	mu               sync.Mutex
	id               string
	handlers         map[string]Handler
	opens            map[string]bool // operations registered with OnOpen
	events, timers   map[string]func(context.Context) error
	calls            map[uint64]*invocation
	requests         map[uint64]*request
	next             uint64
	sleeps, ordinary int
	stop             chan struct{}
}

var current = engine{handlers: map[string]Handler{}, opens: map[string]bool{}, events: map[string]func(context.Context) error{}, timers: map[string]func(context.Context) error{}, calls: map[uint64]*invocation{}, requests: map[uint64]*request{}}

// On registers the handler for an operation.
func On(operation string, h Handler) error {
	current.mu.Lock()
	defer current.mu.Unlock()
	if operation == "" || h == nil || current.handlers[operation] != nil {
		return errors.New("invalid or duplicate operation")
	}
	current.handlers[operation] = h
	return nil
}

// OnOpen registers the handler for a two-way operation that decides itself when
// the call begins. The handler calls Invocation.Start before it reads or writes.
// An error returned before that refuses the call, and the caller gets the error
// instead of a connection. With On, a two-way call begins before the handler runs.
func OnOpen(operation string, h Handler) error {
	if err := On(operation, h); err != nil {
		return err
	}
	current.mu.Lock()
	defer current.mu.Unlock()
	current.opens[operation] = true
	return nil
}

func register(m map[string]func(context.Context) error, name string, h func(context.Context) error) error {
	current.mu.Lock()
	defer current.mu.Unlock()
	if name == "" || h == nil || m[name] != nil {
		return errors.New("invalid or duplicate handler")
	}
	m[name] = h
	return nil
}

// OnEvent registers a handler for start, data, devices or stop.
func OnEvent(name string, h func(context.Context) error) error {
	return register(current.events, name, h)
}

// OnTimer registers the handler for a named timer.
func OnTimer(name string, h func(context.Context) error) error {
	return register(current.timers, name, h)
}

var buffer = make([]byte, 4096)
var progress uint64

func run() {
	idle := 0
	for {
		before := progress
		for {
			n := hostNext(buffer)
			if n == 0 {
				break
			}
			if n < 0 {
				if -n > maxMessage || -n <= len(buffer) {
					panic("invalid message size")
				}
				buffer = make([]byte, -n)
				continue
			}
			progress++
			var m envelope
			if err := json.Unmarshal(buffer[:n], &m); err != nil {
				panic(err)
			}
			current.dispatch(m)
		}
		if drained() {
			return
		}
		if before != progress {
			idle = 0
		} else {
			idle++
		}
		if idle == 64 && tiny {
			return
		}
	}
}

func send(v any) error {
	var buf bytes.Buffer
	enc := json.NewEncoder(&buf)
	enc.SetEscapeHTML(false)
	if err := enc.Encode(v); err != nil {
		return err
	}
	data := bytes.TrimSuffix(buf.Bytes(), []byte("\n"))
	if len(data) > maxMessage {
		return &Error{Code: CodeTooLarge, Message: "message is too large"}
	}
	hostSend(data)
	progress++
	return nil
}

func (e *engine) dispatch(m envelope) {
	e.mu.Lock()
	defer e.mu.Unlock()
	switch m.Type {
	case "hello":
		e.id = m.ID
		send(map[string]any{"type": "ready", "protocol": 1})
	case "call", "event", "stop":
		ctx, cancel := context.WithCancel(context.Background())
		c := &invocation{number: m.Call, cancel: cancel}
		if m.Type == "stop" {
			m.Name = "stop"
		} else {
			e.calls[m.Call] = c
			ctx = context.WithValue(ctx, callKey{}, c)
		}
		in := Invocation{Caller: m.Caller, Resource: m.Resource, TwoWay: m.TwoWay, call: c}
		if m.TwoWay {
			c.stream = newStream(ctx, fmt.Sprintf("c%d", m.Call))
			c.stream.waiting = true
			in.Read, in.Write = c.stream, c.stream
			if !e.opens[m.Operation] {
				c.start(nil)
			}
		}
		event := e.events[m.Name]
		if m.Timer {
			event = e.timers[m.Name]
		}
		go e.handle(ctx, c, m, in, e.handlers[m.Operation], event)
	case "cancel":
		if c := e.calls[m.Call]; c != nil {
			e.finish(c)
		}
	case "result":
		if r := e.requests[m.Request]; r != nil {
			e.result(r, m)
		}
	case "bytes", "take", "end":
		e.deliver(m)
	}
}

func (e *engine) finish(c *invocation) {
	delete(e.calls, c.number)
	c.cancel()
	for _, r := range e.requests {
		if r.call == c.number {
			e.abort(r, context.Canceled)
		}
	}
}

func truncate(text string, n int) string {
	if len(text) <= n {
		return text
	}
	for n > 0 && !utf8.RuneStart(text[n]) {
		n--
	}
	return text[:n]
}

func (e *engine) handle(ctx context.Context, c *invocation, m envelope, in Invocation, h Handler, event func(context.Context) error) {
	out, err := invoke(ctx, m, in, h, event)
	e.mu.Lock()
	defer e.mu.Unlock()
	if m.Type == "stop" {
		c.cancel()
		if e.stop != nil {
			close(e.stop)
			e.stop = nil
		}
		return
	}
	if e.calls[c.number] != c {
		return
	}
	if c.stream != nil {
		if err == nil && c.stream.waiting {
			c.start(nil)
		}
		c.stream.closeWrite()
	}
	e.finish(c)
	reply := map[string]any{"type": "done", "call": c.number}
	if err != nil {
		var failure *Error
		if !errors.As(err, &failure) {
			failure = &Error{Code: CodeFailed, Message: truncate(err.Error(), 4096)}
		}
		reply["error"] = failure
	} else {
		if out == nil {
			out = json.RawMessage("{}")
		}
		reply["output"] = out
	}
	if err := send(reply); err != nil {
		send(map[string]any{"type": "done", "call": c.number, "error": &Error{Code: CodeFailed, Message: "invalid output"}})
	}
}

func invoke(ctx context.Context, m envelope, in Invocation, h Handler, event func(context.Context) error) (out json.RawMessage, err error) {
	defer func() {
		if v := recover(); v != nil {
			err = fmt.Errorf("panic: %v", v)
		}
	}()
	if m.Type == "call" {
		if h == nil {
			err = errors.New("unknown operation")
			return
		}
		return h(ctx, m.Input, in)
	} else if event != nil {
		return nil, event(ctx)
	}
	return nil, nil
}
