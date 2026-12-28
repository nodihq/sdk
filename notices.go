package nodi

import "context"

// Notices sends notifications to control panels across the network.
var Notices noticesAPI

type noticesAPI struct{}

// Notice describes a notification and the window to open when clicked.
type Notice struct {
	// Kind is "done", "error" or "question".
	Kind string `json:"kind"`
	// Text is a single line of up to 200 code points.
	Text string `json:"text"`
	// Window defaults to "main" for plugins with windows.
	Window string `json:"window,omitempty"`
	// Params is a JSON object for a window that allows multiple instances.
	Params any `json:"params,omitempty"`
	// Key reuses an open instance of that type with the same key.
	Key string `json:"key,omitempty"`
	// ID identifies the same notification sent by multiple devices.
	ID string `json:"id,omitempty"`
}

// Show posts a notification even when the plugin has no open window.
func (noticesAPI) Show(ctx context.Context, notice Notice) error {
	return query(ctx, "notices.show", notice, nil)
}
