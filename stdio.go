//go:build !wasip1 && !tinygo

package nodi

import (
	"bufio"
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
)

// Main serves a native plugin over its standard input and output. Register the
// handlers before calling it from main:
//
//	func main() {
//		if err := nodi.Main(); err != nil {
//			log.Fatal(err)
//		}
//	}
//
// Main returns nil when nodi closes the connection and after the stop handler
// finishes. The process should then end. Main points os.Stdout to standard
// error, so what the plugin prints goes to the log.
func Main() error {
	out := os.Stdout
	os.Stdout = os.Stderr
	// send holds the lock of the engine, so messages do not mix. If nodi is
	// gone, reading ends as well, so an error here needs no handling.
	hostSend = func(data []byte) {
		frame := binary.BigEndian.AppendUint32(make([]byte, 0, 4+len(data)), uint32(len(data)))
		_, _ = out.Write(append(frame, data...))
	}
	stop := make(chan struct{})
	current.mu.Lock()
	current.stop = stop
	current.mu.Unlock()

	messages := make(chan envelope)
	failures := make(chan error, 1)
	go func() {
		in := bufio.NewReaderSize(os.Stdin, 64<<10)
		for {
			var frame [4]byte
			if _, err := io.ReadFull(in, frame[:]); err != nil {
				failures <- err
				return
			}
			size := binary.BigEndian.Uint32(frame[:])
			if size == 0 || size > maxMessage {
				failures <- fmt.Errorf("invalid message size %d", size)
				return
			}
			data := make([]byte, size)
			if _, err := io.ReadFull(in, data); err != nil {
				failures <- err
				return
			}
			var m envelope
			if err := json.Unmarshal(data, &m); err != nil {
				failures <- fmt.Errorf("invalid message: %w", err)
				return
			}
			messages <- m
		}
	}()
	for {
		select {
		case err := <-failures:
			if errors.Is(err, io.EOF) || errors.Is(err, io.ErrUnexpectedEOF) {
				return nil
			}
			return err
		case m := <-messages:
			current.dispatch(m)
		case <-stop:
			return nil
		}
	}
}
