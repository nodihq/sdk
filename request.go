package nodi

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
)

type request struct {
	number, call uint64
	method       string
	stream       *Stream
	output       json.RawMessage
	err          error
	ready        chan struct{}
	stop         func() bool
}

func (e *engine) begin(ctx context.Context, method string, params any, in, out bool) (*request, error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	c, _ := ctx.Value(callKey{}).(*invocation)
	var call uint64
	if c != nil {
		if e.calls[c.number] != c {
			return nil, context.Canceled
		}
		call = c.number
	}
	if method != "log" && ctx.Err() != nil {
		return nil, ctx.Err()
	}
	if e.next >= maxID {
		return nil, &Error{Code: CodeBusy, Message: "request numbers exhausted"}
	}
	if method == "sleep" && e.sleeps >= 256 || method != "sleep" && method != "log" && e.ordinary >= 64 {
		return nil, &Error{Code: CodeBusy, Message: "too many requests"}
	}
	e.next++
	r := &request{number: e.next, call: call, method: method, ready: make(chan struct{})}
	err := send(map[string]any{"type": "request", "call": call, "request": r.number, "method": method, "params": params})
	if err != nil {
		return nil, err
	}
	if method == "log" {
		return r, nil
	}
	if in || out {
		r.stream = newStream(ctx, fmt.Sprintf("r%d", r.number))
		r.stream.sent = !in
		r.stream.received = !out
		r.stream.request = r
	}
	e.requests[r.number] = r
	if method == "sleep" {
		e.sleeps++
	} else {
		e.ordinary++
	}
	r.stop = context.AfterFunc(ctx, func() { e.cancel(r, ctx.Err()) })
	return r, nil
}

func (e *engine) cancel(r *request, err error) {
	e.mu.Lock()
	defer e.mu.Unlock()
	if e.requests[r.number] == r {
		send(map[string]any{"type": "cancel", "request": r.number})
		e.abort(r, err)
	}
}

func (e *engine) release(r *request) {
	if e.requests[r.number] != r {
		return
	}
	delete(e.requests, r.number)
	r.stop()
	if r.method == "sleep" {
		e.sleeps--
	} else {
		e.ordinary--
	}
}

func (e *engine) abort(r *request, err error) {
	e.release(r)
	if r.stream != nil {
		r.stream.err = err
		r.stream.wake()
	}
	if r.output == nil {
		r.err = err
		close(r.ready)
	}
}

func (e *engine) result(r *request, m envelope) {
	if m.Error != nil {
		e.abort(r, m.Error)
		return
	}
	r.output = m.Output
	close(r.ready)
	if r.stream == nil || r.stream.sent && r.stream.received {
		e.release(r)
	}
}

func (r *request) wait() (json.RawMessage, error) {
	<-r.ready
	return r.output, r.err
}

func ask(ctx context.Context, method string, params any) (json.RawMessage, error) {
	r, err := current.begin(ctx, method, params, false, false)
	if err != nil {
		return nil, err
	}
	return r.wait()
}

const maxSleepMS = 24 * 60 * 60 * 1000

// Sleep waits for nodi to wake this backend after ms milliseconds.
func Sleep(ctx context.Context, ms uint64) error {
	if ms > maxSleepMS {
		return errors.New("sleep exceeds one day")
	}
	_, err := ask(ctx, "sleep", map[string]any{"ms": ms})
	return err
}

// WithTimeout returns a context canceled after ms milliseconds by nodi.
// Values above one day are treated as one day. If 256 sleeps are already
// waiting, the context is canceled immediately. Call cancel when the work
// finishes to release the timer.
func WithTimeout(parent context.Context, ms uint64) (context.Context, context.CancelFunc) {
	if ms > maxSleepMS {
		ms = maxSleepMS
	}
	ctx, cancel := context.WithCancel(parent)
	go func() { Sleep(ctx, ms); cancel() }()
	return ctx, cancel
}

// Log sends a line immediately, even if the call context was canceled.
// nodi limits the rate and the SDK truncates the text to 4 KiB.
func Log(ctx context.Context, level, text string) error {
	_, err := current.begin(ctx, "log", map[string]any{"level": level, "text": truncate(text, 4096)}, false, false)
	return err
}
