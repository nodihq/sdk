# Device History

`examples.history` keeps seven days of processor, memory and disk usage on each device. The window
lists devices and calls `history` on the selected device's copy of the plugin.

Permissions: `devices`, and `system.metrics` version 1, operation `read`.

## Operation `history`

Input:

```json
{ "from": "2026-12-25T10:00:00Z", "to": "2026-12-26T10:00:00Z" }
```

`from` and `to` are RFC 3339 times in UTC, with `from <= to`. The answer contains the stored points
of this device between them, inclusive.

Output:

```json
{
  "step": 300,
  "points": [
    {
      "t": "2026-12-26T10:00:00Z",
      "cpu": { "avg": 12.5, "max": 12.5 },
      "memory": { "avg": 41.2, "max": 41.2 },
      "disk": { "avg": 63.75, "max": 63.75 }
    }
  ]
}
```

- `points` has at most 120 entries, oldest first, with UTC times in `t`.
- `step` is the number of seconds between adjacent points: 300 when points are not merged, otherwise
  the bucket width in seconds or 300, whichever is larger.
- If two neighboring points are more than twice `step` apart, there is no data in between and the
  line must break.
- A metric is a percentage from 0 to 100, rounded to two decimal places. A missing metric is omitted.
- With at most 120 stored points in the range, each point keeps its time and has `avg = max`.
- With more points, the range `from` to `to` is split into 120 equal buckets. Each bucket has the
  average and maximum of its points, and `t` is the bucket start. Empty buckets are omitted.
- An invalid time or `from > to` ends the call with `bad_request`.

## Data on this device (`nodi.local`)

One key, `history`:

```json
{
  "last": { "run": "K7Q...", "busy_ms": 120000, "total_ms": 400000 },
  "points": [
    { "t": "2026-12-26T10:00:00Z", "cpu": 12.5, "memory": 41.2, "disk": 63.75 }
  ]
}
```

- `points` is sorted by `t` and holds the samples of the last seven days, at most 2017 of them.
- `cpu` is the share of processor time between this sample and the previous one, from the counters of
  `system.metrics` while `run` is unchanged. The first sample after nodi starts has no `cpu`.
- `memory` is `(total - available) / total` of the `memory` part.
- `disk` uses the disk mounted at `/`, or the first disk that reports both `total` and `available`.
- `last` holds the processor counters of the previous sample that had them.
- The timer `sample` runs every 5 minutes. A sample is also taken when the plugin starts, is enabled
  or is upgraded. Missed samples while the device slept or was off are not filled in.

The window shows times in the user's time zone and breaks each line wherever a point has no value.

## Build, test and pack

```sh
GOOS=wasip1 GOARCH=wasm CGO_ENABLED=0 go build -buildmode=c-shared -o examples/history/main.wasm ./examples/history
go test ./examples/history
nodi plugin pack examples/history -o history-1.0.0.zip
```

`main.wasm` is built and not committed.
