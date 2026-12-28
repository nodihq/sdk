//go:build tinygo

package nodi

import "runtime"

const tiny = true

func drained() bool { runtime.Gosched(); return false }
