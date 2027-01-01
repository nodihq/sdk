// Package main is the Device History plugin backend.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"math"
	"time"

	"github.com/nodihq/sdk"
)

const (
	storageKey  = "history"
	timerName   = "sample"
	sampleEvery = 5 * time.Minute
	keepFor     = 7 * 24 * time.Hour
	maxStored   = 2017
	maxPoints   = 120
)

func main() {}

// historyState is the value of the local key "history".
type historyState struct {
	Last   *counters `json:"last,omitempty"`
	Points []point   `json:"points"`
}

// counters are the processor counters of the previous sample.
type counters struct {
	Run     string `json:"run"`
	BusyMS  int64  `json:"busyMs"`
	TotalMS int64  `json:"totalMs"`
}

// point is one stored sample. Values are percentages from 0 to 100.
type point struct {
	Time   string   `json:"t"`
	CPU    *float64 `json:"cpu,omitempty"`
	Memory *float64 `json:"memory,omitempty"`
	Disk   *float64 `json:"disk,omitempty"`
}

// metrics is the part of system.metrics that the plugin uses.
type metrics struct {
	Run    string         `json:"run"`
	CPU    *cpuReading    `json:"cpu"`
	Memory *memoryReading `json:"memory"`
	Disks  []diskReading  `json:"disks"`
}

type cpuReading struct {
	BusyMS  int64 `json:"busyMs"`
	TotalMS int64 `json:"totalMs"`
}

type memoryReading struct {
	Total     int64 `json:"total"`
	Available int64 `json:"available"`
}

type diskReading struct {
	Path      string `json:"path"`
	Total     *int64 `json:"total"`
	Available *int64 `json:"available"`
}

type historyInput struct {
	From string `json:"from"`
	To   string `json:"to"`
}

type stat struct {
	Avg float64 `json:"avg"`
	Max float64 `json:"max"`
}

type outputPoint struct {
	Time   string `json:"t"`
	CPU    *stat  `json:"cpu,omitempty"`
	Memory *stat  `json:"memory,omitempty"`
	Disk   *stat  `json:"disk,omitempty"`
}

type historyOutput struct {
	Points []outputPoint `json:"points"`
	Step   float64       `json:"step"`
}

func init() {
	if err := nodi.On("history", history); err != nil {
		panic(err)
	}
	if err := nodi.OnEvent("start", start); err != nil {
		panic(err)
	}
	if err := nodi.OnTimer(timerName, timer); err != nil {
		panic(err)
	}
}

func start(ctx context.Context) error {
	if err := nodi.Timers.Set(ctx, timerName, nodi.TimerSpec{Every: sampleEvery}); err != nil {
		return err
	}
	if err := takeSample(ctx, time.Now()); err != nil {
		_ = nodi.Log(ctx, "warn", "cannot record history: "+err.Error())
	}
	return nil
}

func timer(ctx context.Context) error {
	if err := takeSample(ctx, time.Now()); err != nil {
		_ = nodi.Log(ctx, "warn", "cannot record history: "+err.Error())
	}
	return nil
}

func takeSample(ctx context.Context, now time.Time) error {
	raw, err := nodi.Local.Get(ctx, storageKey)
	if err != nil {
		return err
	}
	metrics, err := readMetrics(ctx)
	if err != nil {
		return err
	}
	state, err := decodeState(raw)
	if err != nil {
		return err
	}
	recordSample(&state, metrics, now)
	data, err := json.Marshal(state)
	if err != nil {
		return err
	}
	return nodi.Local.Set(ctx, storageKey, json.RawMessage(data))
}

func readMetrics(ctx context.Context) (metrics, error) {
	raw, err := nodi.Devices.Call(ctx, nodi.DeviceCall{
		Capability: "system.metrics",
		Version:    1,
		Operation:  "read",
		Input:      struct{}{},
	})
	if err != nil {
		return metrics{}, err
	}
	var result metrics
	if err := json.Unmarshal(raw, &result); err != nil {
		return metrics{}, err
	}
	return result, nil
}

// decodeState fails for data it cannot read, so that the next sample does not
// replace it.
func decodeState(raw json.RawMessage) (historyState, error) {
	var state historyState
	if len(raw) > 0 {
		if err := json.Unmarshal(raw, &state); err != nil {
			return historyState{}, fmt.Errorf("cannot read the stored history: %w", err)
		}
	}
	if state.Points == nil {
		state.Points = []point{}
	}
	return state, nil
}

// recordSample appends one point and removes points older than seven days or
// later than now.
func recordSample(state *historyState, m metrics, now time.Time) {
	now = now.UTC()
	p := point{Time: now.Format(time.RFC3339)}
	if m.CPU != nil {
		if state.Last != nil && state.Last.Run == m.Run {
			total := m.CPU.TotalMS - state.Last.TotalMS
			busy := m.CPU.BusyMS - state.Last.BusyMS
			if total > 0 && busy >= 0 {
				p.CPU = percent(busy, total)
			}
		}
		state.Last = &counters{Run: m.Run, BusyMS: m.CPU.BusyMS, TotalMS: m.CPU.TotalMS}
	}
	if m.Memory != nil && m.Memory.Total > 0 {
		p.Memory = percent(m.Memory.Total-m.Memory.Available, m.Memory.Total)
	}
	if disk, ok := systemDisk(m.Disks); ok {
		p.Disk = percent(*disk.Total-*disk.Available, *disk.Total)
	}
	cutoff := now.Add(-keepFor)
	kept := state.Points[:0]
	for _, old := range state.Points {
		t, err := time.Parse(time.RFC3339, old.Time)
		if err != nil || t.Before(cutoff) || t.After(now) {
			continue
		}
		kept = append(kept, old)
	}
	kept = append(kept, p)
	if len(kept) > maxStored {
		kept = kept[len(kept)-maxStored:]
	}
	state.Points = kept
}

func percent(used, total int64) *float64 {
	if total <= 0 {
		return nil
	}
	v := float64(used) / float64(total) * 100
	if v < 0 {
		v = 0
	} else if v > 100 {
		v = 100
	}
	v = round2(v)
	return &v
}

func systemDisk(disks []diskReading) (diskReading, bool) {
	var first *diskReading
	for i := range disks {
		d := &disks[i]
		if d.Total == nil || d.Available == nil || *d.Total <= 0 {
			continue
		}
		if d.Path == "/" {
			return *d, true
		}
		if first == nil {
			first = d
		}
	}
	if first != nil {
		return *first, true
	}
	return diskReading{}, false
}

func round2(v float64) float64 {
	return math.Round(v*100) / 100
}

func history(ctx context.Context, input json.RawMessage, _ nodi.Invocation) (json.RawMessage, error) {
	from, to, err := parseRange(input)
	if err != nil {
		return nil, err
	}
	raw, err := nodi.Local.Get(ctx, storageKey)
	if err != nil {
		return nil, err
	}
	state, err := decodeState(raw)
	if err != nil {
		return nil, err
	}
	data, err := json.Marshal(queryHistory(state.Points, from, to))
	if err != nil {
		return nil, err
	}
	return data, nil
}

func parseRange(input json.RawMessage) (time.Time, time.Time, error) {
	var in historyInput
	if err := json.Unmarshal(input, &in); err != nil {
		return time.Time{}, time.Time{}, &nodi.Error{Code: nodi.CodeBadRequest, Message: "from and to must be RFC 3339 times"}
	}
	from, err := time.Parse(time.RFC3339Nano, in.From)
	if err != nil {
		return time.Time{}, time.Time{}, &nodi.Error{Code: nodi.CodeBadRequest, Message: "from must be an RFC 3339 time"}
	}
	to, err := time.Parse(time.RFC3339Nano, in.To)
	if err != nil {
		return time.Time{}, time.Time{}, &nodi.Error{Code: nodi.CodeBadRequest, Message: "to must be an RFC 3339 time"}
	}
	if from.After(to) {
		return time.Time{}, time.Time{}, &nodi.Error{Code: nodi.CodeBadRequest, Message: "from must not be after to"}
	}
	return from.UTC(), to.UTC(), nil
}

type sample struct {
	at time.Time
	p  point
}

type statistic struct {
	sum, max float64
	n        int
}

func queryHistory(points []point, from, to time.Time) historyOutput {
	var selected []sample
	for _, p := range points {
		at, err := time.Parse(time.RFC3339, p.Time)
		if err != nil || at.Before(from) || at.After(to) {
			continue
		}
		selected = append(selected, sample{at: at, p: p})
	}
	out := make([]outputPoint, 0, min(len(selected), maxPoints))
	if len(selected) <= maxPoints {
		for _, s := range selected {
			out = append(out, outputPoint{
				Time:   s.at.UTC().Format(time.RFC3339Nano),
				CPU:    single(s.p.CPU),
				Memory: single(s.p.Memory),
				Disk:   single(s.p.Disk),
			})
		}
		return historyOutput{Points: out, Step: 300}
	}
	type accumulator struct {
		cpu, memory, disk statistic
	}
	add := func(v *float64, s *statistic) {
		if v == nil {
			return
		}
		s.sum += *v
		if s.n == 0 || *v > s.max {
			s.max = *v
		}
		s.n++
	}
	span := to.Sub(from) / maxPoints
	width := span + 1
	buckets := make([]accumulator, maxPoints)
	for _, s := range selected {
		index := int(s.at.Sub(from) / width)
		add(s.p.CPU, &buckets[index].cpu)
		add(s.p.Memory, &buckets[index].memory)
		add(s.p.Disk, &buckets[index].disk)
	}
	for i, bucket := range buckets {
		cpu, memory, disk := merged(bucket.cpu), merged(bucket.memory), merged(bucket.disk)
		if cpu == nil && memory == nil && disk == nil {
			continue
		}
		out = append(out, outputPoint{
			Time:   from.Add(time.Duration(i) * width).UTC().Format(time.RFC3339Nano),
			CPU:    cpu,
			Memory: memory,
			Disk:   disk,
		})
	}
	return historyOutput{Points: out, Step: max(300, span.Seconds())}
}

func single(v *float64) *stat {
	if v == nil {
		return nil
	}
	return &stat{Avg: *v, Max: *v}
}

func merged(s statistic) *stat {
	if s.n == 0 {
		return nil
	}
	return &stat{Avg: round2(s.sum / float64(s.n)), Max: round2(s.max)}
}
