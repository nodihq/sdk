//go:build !wasip1

package nodi

// Main sets hostSend. Only the sandbox and tests use hostNext.
var hostNext func([]byte) int
var hostSend func([]byte)
