//go:build wasip1

package nodi

import "unsafe"

//go:wasmimport nodi next
func wasmNext(ptr, cap uint32) int32

//go:wasmimport nodi send
func wasmSend(ptr, length uint32)

func hostNext(dst []byte) int {
	if len(dst) == 0 {
		return 0
	}
	n := wasmNext(uint32(uintptr(unsafe.Pointer(&dst[0]))), uint32(len(dst)))
	if n < 0 {
		return int(n)
	}
	return int(n)
}
func hostSend(data []byte) {
	if len(data) == 0 {
		return
	}
	wasmSend(uint32(uintptr(unsafe.Pointer(&data[0]))), uint32(len(data)))
}

// NodiRun is called by nodi to run pending SDK work. It is exported from a
// wasm backend as the `nodi_run` function.
//
//go:wasmexport nodi_run
func NodiRun() { run() }
