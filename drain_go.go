//go:build !tinygo

package nodi

import (
	"runtime"
	"runtime/metrics"
)

const tiny = false

var runnable = []metrics.Sample{{Name: "/sched/goroutines/runnable:goroutines"}}

func drained() bool {
	runtime.Gosched()
	metrics.Read(runnable)
	return runnable[0].Value.Uint64() == 0
}
