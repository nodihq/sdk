package nodi

import (
	"bytes"
	"context"
	"errors"
	"io"
	"strconv"
	"sync"
)

// Stream transfers bytes in both directions. Closing the writing side
// leaves the reading side open. Cancel the context to stop both.
type Stream struct {
	ctx            context.Context
	name           string
	request        *request
	read, write    sync.Mutex
	changed        chan struct{}
	data           bytes.Buffer
	credit         int
	sent, received bool
	waiting        bool // the call has not started, so nothing may be sent
	err, endErr    error
}

func newStream(ctx context.Context, name string) *Stream {
	return &Stream{ctx: ctx, name: name, credit: 256 << 10, changed: make(chan struct{})}
}

func (s *Stream) wake() {
	close(s.changed)
	s.changed = make(chan struct{})
}

func (s *Stream) wait() {
	ch := s.changed
	current.mu.Unlock()
	select {
	case <-s.ctx.Done():
	case <-ch:
	}
	current.mu.Lock()
}

func (s *Stream) check() error {
	if s.err != nil {
		return s.err
	}
	if err := s.ctx.Err(); err != nil {
		return err
	}
	if s.waiting {
		return errors.New("the call has not started")
	}
	return nil
}

func (e *engine) deliver(m envelope) {
	if len(m.Stream) < 2 {
		return
	}
	n, _ := strconv.ParseUint(m.Stream[1:], 10, 64)
	var s *Stream
	if m.Stream[0] == 'c' {
		if c := e.calls[n]; c != nil {
			s = c.stream
		}
	} else if r := e.requests[n]; r != nil {
		s = r.stream
	}
	if s == nil {
		return
	}
	switch m.Type {
	case "bytes":
		s.data.Write(m.Data)
	case "take":
		s.credit += int(m.Bytes)
	case "end":
		s.received = true
		if m.Error != nil {
			s.endErr = m.Error
		}
		if s.request != nil && s.request.output != nil {
			s.sent = true
			e.release(s.request)
		}
	}
	s.wake()
}

// Read receives the next bytes, or io.EOF after the other side ends.
func (s *Stream) Read(p []byte) (int, error) {
	if len(p) == 0 {
		return 0, nil
	}
	s.read.Lock()
	defer s.read.Unlock()
	current.mu.Lock()
	defer current.mu.Unlock()
	for s.data.Len() == 0 && !s.received && s.check() == nil {
		s.wait()
	}
	if err := s.check(); err != nil {
		return 0, err
	}
	if s.data.Len() == 0 {
		if s.endErr != nil {
			return 0, s.endErr
		}
		return 0, io.EOF
	}
	n, _ := s.data.Read(p)
	if !s.received {
		send(map[string]any{"type": "take", "stream": s.name, "bytes": n})
	}
	return n, nil
}

// Write sends data, waiting for the receiver to make room.
func (s *Stream) Write(p []byte) (int, error) {
	s.write.Lock()
	defer s.write.Unlock()
	current.mu.Lock()
	defer current.mu.Unlock()
	written := 0
	for len(p) > 0 {
		for s.credit == 0 && !s.sent && s.check() == nil {
			s.wait()
		}
		if err := s.check(); err != nil {
			return written, err
		}
		if s.sent {
			return written, io.ErrClosedPipe
		}
		n := min(s.credit, len(p), 32<<10)
		if err := send(map[string]any{"type": "bytes", "stream": s.name, "data": p[:n]}); err != nil {
			return written, err
		}
		s.credit -= n
		written += n
		p = p[n:]
	}
	return written, nil
}

func (s *Stream) closeWrite() error {
	if err := s.check(); err != nil {
		return err
	}
	if s.sent {
		return nil
	}
	s.sent = true
	s.wake()
	if s.request != nil && s.received && s.request.output != nil {
		current.release(s.request)
	}
	return send(map[string]any{"type": "end", "stream": s.name})
}

// Close ends the sending side. For a file it waits for nodi to confirm
// that the file was kept, and returns the error if it was not.
func (s *Stream) Close() error {
	current.mu.Lock()
	err := s.closeWrite()
	current.mu.Unlock()
	if err == nil && s.request != nil && s.request.method == "files.write" {
		_, err = s.request.wait()
	}
	return err
}
