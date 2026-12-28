package nodi

import (
	"context"
	"encoding/json"
	"time"
)

// Data stores values synchronized across devices.
var Data = dataAPI{store{"data."}}

// Local stores values on this device alone.
var Local = localAPI{store{"local."}}

type store struct{ prefix string }
type dataAPI struct{ store }
type localAPI struct{ store }

// Get returns a JSON value or nil if the key is absent.
func (s store) Get(ctx context.Context, key string) (json.RawMessage, error) {
	var out struct{ Value json.RawMessage }
	err := query(ctx, s.prefix+"get", map[string]any{"key": key}, &out)
	return out.Value, err
}

// Set stores a JSON value for the key.
func (s store) Set(ctx context.Context, key string, value any) error {
	return query(ctx, s.prefix+"set", map[string]any{"key": key, "value": value}, nil)
}

// Remove deletes the key.
func (s store) Remove(ctx context.Context, key string) error {
	return query(ctx, s.prefix+"remove", map[string]any{"key": key}, nil)
}

// Device returns the app-specific name for this device.
func (dataAPI) Device(ctx context.Context) (string, error) {
	var out struct{ Device string }
	err := query(ctx, "data.device", struct{}{}, &out)
	return out.Device, err
}

// List returns the synchronized keys.
func (dataAPI) List(ctx context.Context) ([]string, error) {
	var out struct{ Keys []string }
	err := query(ctx, "data.list", struct{}{}, &out)
	return out.Keys, err
}

// List returns the local keys in order, reading one page at a time.
func (localAPI) List(ctx context.Context) ([]string, error) {
	var keys []string
	params := map[string]any{}
	for {
		var page struct {
			Keys []string
			More bool
		}
		if err := query(ctx, "local.list", params, &page); err != nil {
			return nil, err
		}
		keys = append(keys, page.Keys...)
		if !page.More {
			return keys, nil
		}
		if len(page.Keys) == 0 || len(keys) >= 100000 {
			return nil, &Error{Code: "failed", Message: "invalid key list"}
		}
		params["after"] = keys[len(keys)-1]
	}
}

// TimerSpec sets either a one-shot or a repeating timer.
type TimerSpec struct {
	// At is the time of a one-shot timer.
	At time.Time
	// Every is the interval of a repeating timer.
	Every time.Duration
}

// Timer describes a timer set on this device.
type Timer struct {
	// Name identifies the timer.
	Name string `json:"name"`
	// At is the UTC time of a one-shot timer.
	At string `json:"at,omitempty"`
	// EveryMS is the repeating interval in milliseconds.
	EveryMS uint64 `json:"every_ms,omitempty"`
}

// Timers manages the plugin's timers on this device.
var Timers timersAPI

type timersAPI struct{}

// Set schedules the named timer, replacing its previous schedule.
func (timersAPI) Set(ctx context.Context, name string, spec TimerSpec) error {
	params := map[string]any{"name": name}
	if !spec.At.IsZero() {
		params["at"] = spec.At.UTC().Format(time.RFC3339Nano)
	} else {
		params["every_ms"] = spec.Every.Milliseconds()
	}
	return query(ctx, "timers.set", params, nil)
}

// Remove cancels a timer.
func (timersAPI) Remove(ctx context.Context, name string) error {
	return query(ctx, "timers.remove", map[string]any{"name": name}, nil)
}

// List returns the timers on this device.
func (timersAPI) List(ctx context.Context) ([]Timer, error) {
	var out struct{ Timers []Timer }
	err := query(ctx, "timers.list", struct{}{}, &out)
	return out.Timers, err
}
