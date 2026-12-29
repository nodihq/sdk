import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ErrorCode } from './sdk.js';
import { TEXT } from '../history/ui/text.js';

const {
  CHART_HEIGHT,
  CHART_WIDTH,
  buildMetricSegments,
  createRequestTracker,
  describeHistoryError,
  formatAxisTime,
  parseHistoryOutput,
  pickDefaultDevice,
  queryWindow,
} = await import('../history/ui/model.js');
const { areaPath, linePath, pointPath, renderMetricChart } = await import('../history/ui/chart.js');

describe('Device History UI model', () => {
  it('breaks lines across gaps larger than 2 * step and keeps adjacent points at or below 2 * step connected', () => {
    const base = Date.parse('2026-12-26T00:00:00Z');
    const stepSec = 300;
    const fromMs = base;
    const toMs = base + 3600 * 1000;

    const points = [
      { at: base + 0 * 1000, cpu: { avg: 10, max: 10 }, memory: { avg: 40, max: 40 }, disk: { avg: 50, max: 50 } },
      // Exactly 2 * step (600s) -> stays connected.
      { at: base + 600 * 1000, cpu: { avg: 20, max: 25 }, memory: { avg: 42, max: 42 }, disk: { avg: 50, max: 50 } },
      // 601s (> 2 * step) -> must break!
      { at: base + 1201 * 1000, cpu: { avg: 30, max: 45 }, memory: { avg: 44, max: 44 }, disk: { avg: 51, max: 51 } },
      // 300s -> stays connected to previous segment.
      { at: base + 1501 * 1000, cpu: { avg: 35, max: 50 }, memory: { avg: 45, max: 45 }, disk: { avg: 51, max: 51 } },
    ];

    const cpu = buildMetricSegments(points, 'cpu', { fromMs, toMs, stepSec });
    assert.equal(cpu.avgSegments.length, 2);
    assert.equal(cpu.avgSegments[0].length, 2);
    assert.equal(cpu.avgSegments[1].length, 2);
    assert.equal(cpu.maxSegments.length, 2);
    assert.equal(cpu.hasPeakDiff, true);
    assert.deepEqual(cpu.summary, { avg: 24, peak: 50 });
  });

  it('breaks lines whenever a point omits a metric', () => {
    const base = Date.parse('2026-12-26T00:00:00Z');
    const points = [
      { at: base, cpu: { avg: 15, max: 15 }, memory: { avg: 50, max: 50 }, disk: null },
      { at: base + 300_000, cpu: null, memory: { avg: 52, max: 52 }, disk: null },
      { at: base + 600_000, cpu: { avg: 25, max: 25 }, memory: { avg: 54, max: 54 }, disk: null },
    ];
    const cpu = buildMetricSegments(points, 'cpu', {
      fromMs: base,
      toMs: base + 3600_000,
      stepSec: 300,
    });
    assert.equal(cpu.avgSegments.length, 2);
    assert.equal(cpu.avgSegments[0].length, 1);
    assert.equal(cpu.avgSegments[1].length, 1);

    const mem = buildMetricSegments(points, 'memory', {
      fromMs: base,
      toMs: base + 3600_000,
      stepSec: 300,
    });
    assert.equal(mem.avgSegments.length, 1);
    assert.equal(mem.avgSegments[0].length, 3);

    const disk = buildMetricSegments(points, 'disk', {
      fromMs: base,
      toMs: base + 3600_000,
      stepSec: 300,
    });
    assert.equal(disk.avgSegments.length, 0);
    assert.equal(disk.summary, null);
  });

  it('scales X across the full selected range (never zooming to data) and renders a visible mark for a single point', () => {
    const toMs = Date.parse('2026-12-26T12:00:00Z');
    const win = queryWindow('24h', toMs);
    // Point is 1 hour before end of 24h range -> x should be ~23/24 of chart width.
    const singleAt = toMs - 60 * 60 * 1000;
    const points = [{ at: singleAt, cpu: { avg: 50, max: 50 }, memory: null, disk: null }];
    const res = buildMetricSegments(points, 'cpu', {
      fromMs: win.fromMs,
      toMs: win.toMs,
      stepSec: 300,
    });
    assert.equal(res.avgSegments.length, 1);
    assert.equal(res.avgSegments[0].length, 1);
    const [x] = res.avgSegments[0][0];
    const expectedX = 3 + (23 / 24) * (CHART_WIDTH - 6);
    assert.ok(Math.abs(x - expectedX) < 0.01, `x=${x} expected ~${expectedX}`);

    // Chart renderer emits a visible dot path for a single isolated point.
    const children = [];
    const fakeSvg = {
      replaceChildren() { children.length = 0; },
      appendChild(el) { children.push(el); },
    };
    const fakeDoc = {
      createElementNS(_ns, tag) {
        const attrs = {};
        return { tag, attrs, setAttribute(k, v) { attrs[k] = v; } };
      },
    };
    renderMetricChart(fakeSvg, res, { doc: /** @type {any} */ (fakeDoc) });
    assert.ok(children.some((c) => c.tag === 'path' && c.attrs.class === 'chart-dot' && c.attrs.d === pointPath(res.avgSegments[0][0])));
    assert.equal(linePath([[1, 2], [3, 4]]), 'M1.0 2.0L3.0 4.0');
    assert.equal(areaPath([[1, 2], [3, 4]], CHART_HEIGHT), `M1.0 2.0L3.0 4.0L3.0 ${CHART_HEIGHT}L1.0 ${CHART_HEIGHT}Z`);
  });

  it('prevents stale responses from overwriting newer device/range queries', () => {
    const tracker = createRequestTracker();
    const first = tracker.next();
    assert.equal(tracker.isCurrent(first), true);

    const second = tracker.next();
    assert.equal(tracker.isCurrent(first), false);
    assert.equal(tracker.isCurrent(second), true);

    tracker.invalidate();
    assert.equal(tracker.isCurrent(second), false);
  });

  it('validates backend output, picks self device by default, formats local times, and maps error codes', () => {
    assert.equal(parseHistoryOutput(null), null);
    assert.equal(parseHistoryOutput({ step: 100, points: [] }), null);
    const parsed = parseHistoryOutput({
      step: 300,
      points: [
        { t: '2026-12-26T02:00:00Z', cpu: { avg: 20, max: 30 } },
        { t: '2026-12-26T01:00:00Z', cpu: { avg: 10, max: 10 }, memory: { avg: 40, max: 40 } },
        { t: 'bad-time', cpu: { avg: 5, max: 5 } },
      ],
    });
    assert.ok(parsed);
    assert.equal(parsed.points.length, 2);
    assert.ok(parsed.points[0].at < parsed.points[1].at);

    assert.equal(
      pickDefaultDevice([
        { id: 'peer-1', self: false, online: true },
        { id: 'self-1', self: true, online: true },
      ]),
      'self-1',
    );
    assert.equal(pickDefaultDevice([]), null);

    // Distinct error sentences per condition.
    assert.equal(describeHistoryError(ErrorCode.NOT_FOUND, { online: true }), TEXT.status.notAvailable);
    assert.equal(describeHistoryError(ErrorCode.NOT_FOUND, null), TEXT.status.removed);
    assert.equal(describeHistoryError(ErrorCode.DENIED, { online: true }), TEXT.status.denied);
    assert.equal(describeHistoryError(ErrorCode.UNAVAILABLE, { online: false }), TEXT.status.offline);
    assert.equal(describeHistoryError(ErrorCode.UNAVAILABLE, { online: true }), TEXT.status.unavailable);
    assert.equal(describeHistoryError(ErrorCode.TIMEOUT, { online: true }), TEXT.status.timeout);
    assert.equal(describeHistoryError(ErrorCode.FAILED, { online: true }), TEXT.status.failed);

    // Axis time respects viewer timezone and uses h23 (00:00 at midnight).
    const t = Date.parse('2026-12-26T00:00:00Z');
    const utcStr = formatAxisTime(t, '24h', { timeZone: 'UTC' });
    const tokyoStr = formatAxisTime(t, '24h', { timeZone: 'Asia/Tokyo' });
    assert.ok(utcStr.includes('00:00'), `expected 00:00 in h23, got ${utcStr}`);
    assert.notEqual(utcStr, tokyoStr);
  });
});
