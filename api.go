package nodi

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"time"
)

// DeviceCall gives the target of a device operation.
type DeviceCall struct {
	// Device is empty for this device.
	Device string `json:"device,omitempty"`
	// Capability names the service, for example plugin.example.
	Capability string `json:"capability"`
	// Version is 1 for plugin capabilities.
	Version int `json:"version"`
	// Operation names the operation to run.
	Operation string `json:"operation"`
	// Resource scopes the operation.
	Resource string `json:"resource,omitempty"`
	// Input is the JSON input.
	Input any `json:"input,omitempty"`
	// Timeout limits the time until the operation starts or returns.
	Timeout time.Duration `json:"-"`
}

func (c DeviceCall) params() any {
	return struct {
		DeviceCall
		Timeout uint64 `json:"timeout_ms,omitempty"`
	}{c, uint64(max(0, c.Timeout.Milliseconds()))}
}

// Option changes a local call.
type Option func(*DeviceCall)

// WithResource selects the resource for a call.
func WithResource(resource string) Option { return func(c *DeviceCall) { c.Resource = resource } }

// WithCallTimeout sets the time limit of a call.
func WithCallTimeout(d time.Duration) Option { return func(c *DeviceCall) { c.Timeout = d } }

// Call invokes an operation of this plugin on this device.
func Call(ctx context.Context, operation string, input any, options ...Option) (json.RawMessage, error) {
	current.mu.Lock()
	id := current.id
	current.mu.Unlock()
	c := DeviceCall{Capability: "plugin." + id, Version: 1, Operation: operation, Input: input}
	for _, opt := range options {
		opt(&c)
	}
	return Devices.Call(ctx, c)
}

// Device describes a member of the network.
type Device struct {
	// ID identifies the device.
	ID string `json:"id"`
	// Name is the display name.
	Name string `json:"name"`
	// Self reports whether this is the current device.
	Self bool `json:"self"`
	// Online reports whether the device is reachable.
	Online bool `json:"online"`
	// Route is direct or relayed, or nil for this device or an offline one.
	Route *string `json:"route"`
}

// Devices provides device information and operations.
var Devices devicesAPI

type devicesAPI struct{}

func query(ctx context.Context, method string, params, out any) error {
	data, err := ask(ctx, method, params)
	if err != nil || out == nil {
		return err
	}
	return json.Unmarshal(data, out)
}

// List returns the devices in the network.
func (devicesAPI) List(ctx context.Context) ([]Device, error) {
	var out struct{ Devices []Device }
	err := query(ctx, "devices.list", struct{}{}, &out)
	return out.Devices, err
}

// Call runs a device operation and returns its output.
func (devicesAPI) Call(ctx context.Context, c DeviceCall) (json.RawMessage, error) {
	return ask(ctx, "devices.call", c.params())
}

// Open starts a two-way operation and returns its initial output and connection.
func (devicesAPI) Open(ctx context.Context, c DeviceCall) (json.RawMessage, *Stream, error) {
	r, err := current.begin(ctx, "devices.open", c.params(), true, true)
	if err != nil {
		return nil, nil, err
	}
	out, err := r.wait()
	if err != nil {
		return nil, nil, err
	}
	return out, r.stream, nil
}

// Files reads or writes a file on a device.
var Files filesAPI

type filesAPI struct{}

type fileParams struct {
	Device  string `json:"device,omitempty"`
	Path    string `json:"path"`
	Replace bool   `json:"replace,omitempty"`
	Offset  int64  `json:"offset,omitempty"`
	Length  *int64 `json:"length,omitempty"`
}

// Read opens a file for reading and returns its size. An empty device selects this device.
func (filesAPI) Read(ctx context.Context, device, path string) (*Stream, uint64, error) {
	return Files.ReadRange(ctx, device, path, 0, -1)
}

// ReadRange reads up to length bytes from offset and returns the whole file size.
// A length of -1 reads to the end. A length of 0 requests the size alone.
func (filesAPI) ReadRange(ctx context.Context, device, path string, offset, length int64) (*Stream, uint64, error) {
	if offset < 0 || offset >= 1<<53 || length < -1 || length >= 1<<53 {
		return nil, 0, &Error{Code: "bad_request", Message: "invalid file range"}
	}
	p := fileParams{Device: device, Path: path, Offset: offset}
	if length >= 0 {
		p.Length = &length
	}
	r, err := current.begin(ctx, "files.read", p, false, true)
	if err != nil {
		return nil, 0, err
	}
	data, err := r.wait()
	if err != nil {
		return nil, 0, err
	}
	var out struct{ Size uint64 }
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, 0, err
	}
	return r.stream, out.Size, nil
}

// Write opens a file for writing. Close the returned stream to keep the file.
func (filesAPI) Write(ctx context.Context, device, path string, replace bool) (*Stream, error) {
	r, err := current.begin(ctx, "files.write", fileParams{Device: device, Path: path, Replace: replace}, true, false)
	if err != nil {
		return nil, err
	}
	return r.stream, nil
}

// Headers preserves the order and repeated names of HTTP headers.
type Headers [][2]string

// FetchOptions specifies the HTTP request.
type FetchOptions struct {
	// Method defaults to GET.
	Method string
	// Headers are sent in order.
	Headers Headers
	// Insecure skips certificate verification and only allows local addresses.
	Insecure bool
	// Body is sent while waiting for the response headers. If a response
	// arrives before Body ends, Fetch returns it and stops sending Body.
	Body io.Reader
}

// FetchResponse describes the HTTP response.
type FetchResponse struct {
	// URL is the final address.
	URL string `json:"url"`
	// Status is the HTTP status code.
	Status int `json:"status"`
	// Headers are the response headers.
	Headers Headers `json:"headers"`
}

func upload(ctx context.Context, method string, params any, body io.Reader, out bool) (*request, error) {
	r, err := current.begin(ctx, method, params, body != nil, out)
	if err != nil {
		return nil, err
	}
	if body != nil {
		if _, err := io.Copy(r.stream, body); err != nil {
			current.cancel(r, err)
			return nil, err
		}
		if err := r.stream.Close(); err != nil {
			current.cancel(r, err)
			return nil, err
		}
	}
	return r, nil
}

// Fetch sends an HTTP request and returns its headers and readable response body.
func Fetch(ctx context.Context, url string, opt FetchOptions) (FetchResponse, *Stream, error) {
	var response FetchResponse
	params := map[string]any{"url": url}
	if opt.Insecure {
		params["insecure"] = true
	}
	if opt.Method != "" {
		params["method"] = opt.Method
	}
	if opt.Headers != nil {
		params["headers"] = opt.Headers
	}
	if opt.Body != nil {
		params["body"] = true
	}
	r, err := current.begin(ctx, "fetch", params, opt.Body != nil, true)
	if err != nil {
		return response, nil, err
	}
	if opt.Body != nil {
		uploaded := make(chan error, 1)
		go func() {
			_, err := io.Copy(r.stream, opt.Body)
			if err == nil {
				err = r.stream.Close()
			}
			uploaded <- err
		}()
		select {
		case <-r.ready:
		case err := <-uploaded:
			if err != nil {
				select {
				case <-r.ready:
				default:
					current.cancel(r, err)
					return response, nil, err
				}
			} else {
				<-r.ready
			}
		}
	} else {
		<-r.ready
	}
	data, err := r.wait()
	if err != nil {
		return response, nil, err
	}
	if err := json.Unmarshal(data, &response); err != nil {
		return response, nil, err
	}
	return response, r.stream, nil
}

// Hash asks nodi to digest the input using sha256, sha1 or md5.
// A nil src is an empty input.
func Hash(ctx context.Context, algorithm string, src io.Reader) ([]byte, error) {
	if src == nil {
		src = bytes.NewReader(nil)
	}
	r, err := upload(ctx, "hash", map[string]any{"algorithm": algorithm}, src, false)
	if err != nil {
		return nil, err
	}
	data, err := r.wait()
	if err != nil {
		return nil, err
	}
	var out struct{ Digest string }
	if err := json.Unmarshal(data, &out); err != nil {
		return nil, err
	}
	return base64.StdEncoding.DecodeString(out.Digest)
}
