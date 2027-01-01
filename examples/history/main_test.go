package main

import (
	"encoding/json"
	"testing"
	"time"
)

func TestRecordSample(t *testing.T) {
	now := time.Date(2026, 12, 26, 10, 0, 0, 0, time.UTC)
	state := historyState{Points: []point{}}
	recordSample(&state, metrics{
		Run:    "run-1",
		CPU:    &cpuReading{BusyMS: 100, TotalMS: 400},
		Memory: &memoryReading{Total: 1000, Available: 600},
		Disks: []diskReading{
			{Path: "/tmp", Total: new(int64(100)), Available: new(int64(50))},
			{Path: "/", Total: new(int64(200)), Available: new(int64(50))},
		},
	}, now)
	if len(state.Points) != 1 {
		t.Fatalf("points = %+v", state.Points)
	}
	first := state.Points[0]
	if first.Time != "2026-12-26T10:00:00Z" || first.CPU != nil || first.Memory == nil || *first.Memory != 40 || first.Disk == nil || *first.Disk != 75 {
		t.Fatalf("first point = %+v", first)
	}
	if state.Last == nil || state.Last.Run != "run-1" || state.Last.BusyMS != 100 || state.Last.TotalMS != 400 {
		t.Fatalf("last = %+v", state.Last)
	}

	recordSample(&state, metrics{
		Run:    "run-1",
		CPU:    &cpuReading{BusyMS: 150, TotalMS: 600},
		Memory: &memoryReading{Total: 1000, Available: 500},
	}, now.Add(5*time.Minute))
	second := state.Points[1]
	if second.Time != "2026-12-26T10:05:00Z" || second.CPU == nil || *second.CPU != 25 || second.Memory == nil || *second.Memory != 50 || second.Disk != nil {
		t.Fatalf("second point = %+v", second)
	}
	if state.Last.BusyMS != 150 || state.Last.TotalMS != 600 {
		t.Fatalf("last after second = %+v", state.Last)
	}
}

func TestRecordSampleCPUReset(t *testing.T) {
	now := time.Date(2026, 12, 26, 10, 0, 0, 0, time.UTC)
	cases := []struct {
		name    string
		last    *counters
		cpu     *cpuReading
		wantCPU *float64
		wantSet *counters
	}{
		{"first", nil, &cpuReading{BusyMS: 100, TotalMS: 400}, nil, &counters{Run: "r", BusyMS: 100, TotalMS: 400}},
		{"new run", &counters{Run: "old", BusyMS: 10, TotalMS: 20}, &cpuReading{BusyMS: 100, TotalMS: 400}, nil, &counters{Run: "r", BusyMS: 100, TotalMS: 400}},
		{"same run", &counters{Run: "r", BusyMS: 100, TotalMS: 400}, &cpuReading{BusyMS: 250, TotalMS: 1000}, new(25.0), &counters{Run: "r", BusyMS: 250, TotalMS: 1000}},
		{"no progress", &counters{Run: "r", BusyMS: 100, TotalMS: 400}, &cpuReading{BusyMS: 100, TotalMS: 400}, nil, &counters{Run: "r", BusyMS: 100, TotalMS: 400}},
		{"lower busy", &counters{Run: "r", BusyMS: 100, TotalMS: 400}, &cpuReading{BusyMS: 90, TotalMS: 500}, nil, &counters{Run: "r", BusyMS: 90, TotalMS: 500}},
		{"missing cpu", &counters{Run: "r", BusyMS: 100, TotalMS: 400}, nil, nil, &counters{Run: "r", BusyMS: 100, TotalMS: 400}},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			state := historyState{Last: tc.last, Points: []point{}}
			recordSample(&state, metrics{Run: "r", CPU: tc.cpu}, now)
			got := state.Points[0].CPU
			if tc.wantCPU == nil && got != nil || tc.wantCPU != nil && (got == nil || *got != *tc.wantCPU) {
				t.Fatalf("cpu = %v, want %v", got, tc.wantCPU)
			}
			if state.Last == nil || *state.Last != *tc.wantSet {
				t.Fatalf("last = %+v, want %+v", state.Last, tc.wantSet)
			}
		})
	}
}

func TestRecordSamplePercentsAndDisk(t *testing.T) {
	now := time.Date(2026, 12, 26, 10, 0, 0, 0, time.UTC)
	state := historyState{Points: []point{}}
	recordSample(&state, metrics{
		Memory: &memoryReading{Total: 3, Available: 2},
		Disks: []diskReading{
			{Path: "/data", Total: new(int64(100)), Available: new(int64(25))},
			{Path: "/incomplete", Total: new(int64(100))},
			{Path: "/zero", Total: new(int64(0)), Available: new(int64(0))},
		},
	}, now)
	p := state.Points[0]
	if p.Memory == nil || *p.Memory != 33.33 {
		t.Fatalf("memory = %v", p.Memory)
	}
	if p.Disk == nil || *p.Disk != 75 {
		t.Fatalf("disk = %v", p.Disk)
	}
	empty := historyState{Points: []point{}}
	recordSample(&empty, metrics{Disks: []diskReading{{Path: "/", Total: new(int64(100))}}}, now)
	if empty.Points[0].Memory != nil || empty.Points[0].Disk != nil {
		t.Fatalf("missing parts became values: %+v", empty.Points[0])
	}
}

func TestRecordSamplePrunes(t *testing.T) {
	now := time.Date(2026, 12, 26, 10, 0, 0, 0, time.UTC)
	state := historyState{Points: []point{
		{Time: now.Add(-keepFor - time.Second).Format(time.RFC3339), Memory: new(10.0)},
		{Time: now.Add(-keepFor).Format(time.RFC3339), Memory: new(20.0)},
		{Time: "bad", Memory: new(30.0)},
	}}
	recordSample(&state, metrics{Memory: &memoryReading{Total: 100, Available: 50}}, now)
	if len(state.Points) != 2 {
		t.Fatalf("points = %+v", state.Points)
	}
	if *state.Points[0].Memory != 20 || *state.Points[1].Memory != 50 {
		t.Fatalf("points = %+v", state.Points)
	}
}

func TestRecordSampleDropsFuturePoints(t *testing.T) {
	now := time.Date(2026, 12, 26, 10, 0, 0, 0, time.UTC)
	state := historyState{Points: []point{
		{Time: now.Add(-time.Minute).Format(time.RFC3339), Memory: new(20.0)},
		{Time: now.Add(time.Minute).Format(time.RFC3339), Memory: new(90.0)},
		{Time: now.Add(time.Hour).Format(time.RFC3339), Memory: new(80.0)},
	}}
	recordSample(&state, metrics{Memory: &memoryReading{Total: 100, Available: 50}}, now)
	if len(state.Points) != 2 || *state.Points[0].Memory != 20 || *state.Points[1].Memory != 50 {
		t.Fatalf("points = %+v", state.Points)
	}
}

func TestRecordSampleKeepsBoundedHistory(t *testing.T) {
	now := time.Date(2026, 12, 26, 10, 0, 0, 0, time.UTC)
	state := historyState{Points: []point{}}
	for i := range maxStored + 10 {
		p := point{Time: now.Add(time.Duration(i-maxStored-10) * time.Minute).Format(time.RFC3339), Memory: new(float64(i % 100))}
		state.Points = append(state.Points, p)
	}
	recordSample(&state, metrics{Memory: &memoryReading{Total: 100, Available: 50}}, now)
	if len(state.Points) != maxStored {
		t.Fatalf("len = %d, want %d", len(state.Points), maxStored)
	}
	for i := 1; i < len(state.Points); i++ {
		if state.Points[i-1].Time > state.Points[i].Time {
			t.Fatalf("points out of order at %d", i)
		}
	}
	if state.Points[len(state.Points)-1].Time != now.Format(time.RFC3339) {
		t.Fatalf("newest point = %+v", state.Points[len(state.Points)-1])
	}
}

func TestQueryHistoryRange(t *testing.T) {
	from := time.Date(2026, 12, 26, 9, 0, 0, 0, time.UTC)
	to := time.Date(2026, 12, 26, 10, 0, 0, 0, time.UTC)
	points := []point{
		{Time: from.Add(-time.Second).Format(time.RFC3339), Memory: new(1.0)},
		{Time: from.Format(time.RFC3339), Memory: new(10.0), CPU: new(20.0), Disk: new(70.0)},
		{Time: from.Add(30 * time.Minute).Format(time.RFC3339), Memory: new(30.0)},
		{Time: to.Format(time.RFC3339), Memory: new(50.0)},
		{Time: to.Add(time.Second).Format(time.RFC3339), Memory: new(99.0)},
	}
	result := queryHistory(points, from, to)
	got := result.Points
	if result.Step != 300 {
		t.Fatalf("step = %v, want 300", result.Step)
	}
	if len(got) != 3 {
		t.Fatalf("points = %+v", got)
	}
	if got[0].Time != "2026-12-26T09:00:00Z" || got[0].CPU == nil || *got[0].CPU != (stat{20, 20}) || *got[0].Disk != (stat{70, 70}) || *got[0].Memory != (stat{10, 10}) {
		t.Fatalf("first = %+v", got[0])
	}
	if got[1].CPU != nil || got[1].Memory == nil || *got[1].Memory != (stat{30, 30}) {
		t.Fatalf("middle = %+v", got[1])
	}
	if got[2].Time != "2026-12-26T10:00:00Z" || got[2].Memory == nil || *got[2].Memory != (stat{50, 50}) {
		t.Fatalf("last = %+v", got[2])
	}
	none := queryHistory(points, to.Add(time.Hour), to.Add(2*time.Hour))
	if none.Points == nil || len(none.Points) != 0 || none.Step != 300 {
		t.Fatalf("empty = %#v, want empty points and step 300", none)
	}
}

func TestQueryHistoryMerges(t *testing.T) {
	from := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC)
	to := from.Add(120 * time.Minute)
	var points []point
	for i := 0; i <= 120; i++ {
		points = append(points, point{
			Time:   from.Add(time.Duration(i) * time.Minute).Format(time.RFC3339),
			CPU:    new(float64(i)),
			Memory: new(float64(100 - i%100)),
		})
	}
	result := queryHistory(points, from, to)
	got := result.Points
	if len(got) != 120 {
		t.Fatalf("len = %d, want 120", len(got))
	}
	if result.Step != 300 {
		t.Fatalf("step = %v, want 300", result.Step)
	}
	if got[0].Time != from.Format(time.RFC3339) || got[0].CPU == nil || *got[0].CPU != (stat{0.5, 1}) {
		t.Fatalf("first bucket = %+v", got[0])
	}
	if got[0].Memory == nil || *got[0].Memory != (stat{99.5, 100}) {
		t.Fatalf("first bucket memory = %+v", got[0].Memory)
	}
	last := got[len(got)-1]
	if last.CPU == nil || *last.CPU != (stat{120, 120}) || last.Memory == nil || *last.Memory != (stat{80, 80}) {
		t.Fatalf("last bucket = %+v", last)
	}
	for _, p := range got {
		if p.CPU != nil && p.CPU.Max < p.CPU.Avg {
			t.Fatalf("max below avg: %+v", p)
		}
		if p.Memory != nil && p.Memory.Max < p.Memory.Avg {
			t.Fatalf("max below avg: %+v", p)
		}
	}
}

func TestQueryHistoryMergesLongRangeSetsStep(t *testing.T) {
	from := time.Date(2026, 12, 26, 0, 0, 0, 0, time.UTC)
	to := from.Add(24 * time.Hour)
	var points []point
	for i := 0; i <= 120; i++ {
		points = append(points, point{
			Time: from.Add(time.Duration(i) * 12 * time.Minute).Format(time.RFC3339),
			CPU:  new(float64(i % 100)),
		})
	}
	result := queryHistory(points, from, to)
	if len(result.Points) != 120 || result.Step != 720 {
		t.Fatalf("points = %d, step = %v, want 120 points and step 720", len(result.Points), result.Step)
	}
}

func TestQueryHistoryMergesBelowOneSecondBuckets(t *testing.T) {
	from := time.Date(2026, 12, 26, 10, 0, 0, 500_000_000, time.UTC)
	to := from.Add(130 * 10 * time.Millisecond)
	var points []point
	for i := 0; i <= 130; i++ {
		points = append(points, point{
			Time: from.Add(time.Duration(i) * 10 * time.Millisecond).Format(time.RFC3339Nano),
			CPU:  new(float64(i % 100)),
		})
	}
	result := queryHistory(points, from, to)
	got := result.Points
	if len(got) == 0 || len(got) > maxPoints || result.Step != 300 {
		t.Fatalf("got %d points and step %v", len(got), result.Step)
	}
	seen := make(map[string]bool)
	for i, p := range got {
		at, err := time.Parse(time.RFC3339Nano, p.Time)
		if err != nil {
			t.Fatalf("point %d time %q: %v", i, p.Time, err)
		}
		if at.Before(from) || at.After(to) || seen[p.Time] {
			t.Fatalf("point %d time %q is outside the range or repeated", i, p.Time)
		}
		seen[p.Time] = true
		if i > 0 && at.Before(mustTime(t, got[i-1].Time)) {
			t.Fatalf("point %d time %q is before the previous point", i, p.Time)
		}
	}
}

func mustTime(t *testing.T, value string) time.Time {
	t.Helper()
	at, err := time.Parse(time.RFC3339Nano, value)
	if err != nil {
		t.Fatal(err)
	}
	return at
}

func TestParseRange(t *testing.T) {
	from, to, err := parseRange(json.RawMessage(`{"from":"2026-12-26T18:00:00+08:00","to":"2026-12-26T11:00:00Z"}`))
	if err != nil {
		t.Fatal(err)
	}
	if !from.Equal(time.Date(2026, 12, 26, 10, 0, 0, 0, time.UTC)) || !to.Equal(time.Date(2026, 12, 26, 11, 0, 0, 0, time.UTC)) {
		t.Fatalf("range = %v %v", from, to)
	}
	bad := []string{
		`{"from":"yesterday","to":"2026-12-26T10:00:00Z"}`,
		`{"from":"2026-12-26T10:00:00Z","to":"today"}`,
		`{"from":"2026-12-26T11:00:00Z","to":"2026-12-26T10:00:00Z"}`,
		`[]`,
	}
	for _, raw := range bad {
		if _, _, err := parseRange(json.RawMessage(raw)); err == nil {
			t.Fatalf("%s accepted", raw)
		}
	}
}

func TestDecodeState(t *testing.T) {
	if state, err := decodeState(nil); err != nil || state.Points == nil || len(state.Points) != 0 || state.Last != nil {
		t.Fatalf("nil = %+v, %v", state, err)
	}
	if state, err := decodeState(json.RawMessage(`{"points":{}}`)); err == nil {
		t.Fatalf("unreadable data gave %+v", state)
	}
	raw := json.RawMessage(`{"last":{"run":"r","busyMs":1,"totalMs":2},"points":[{"t":"2026-12-26T10:00:00Z","cpu":12.5}]}`)
	state, err := decodeState(raw)
	if err != nil || state.Last == nil || state.Last.Run != "r" || len(state.Points) != 1 || state.Points[0].CPU == nil || *state.Points[0].CPU != 12.5 {
		t.Fatalf("state = %+v, %v", state, err)
	}
}
