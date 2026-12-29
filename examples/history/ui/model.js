// Pure logic for the Device History window: range math, response parsing,
// gap-aware segmentation, stale-request tracking, and local-time formatting.

import { ErrorCode } from '/sdk/nodi.js';
import { TEXT } from './text.js';

export const CHART_WIDTH = 320;
export const CHART_HEIGHT = 72;
export const REFRESH_INTERVAL_MS = 5 * 60 * 1000;
export const CALL_TIMEOUT_MS = 15000;

export const RANGES = Object.freeze({
  '24h': 24 * 60 * 60 * 1000,
  '7d': 7 * 24 * 60 * 60 * 1000,
});

/**
 * Picks the initial device: this device first, then first online, then first in list.
 * @param {readonly { id: string, self: boolean, online: boolean }[]} devices
 * @returns {string | null}
 */
export function pickDefaultDevice(devices) {
  if (devices.length === 0) return null;
  const pick = devices.find((d) => d.self) ?? devices.find((d) => d.online) ?? devices[0];
  return pick.id;
}

/**
 * Computes the UTC query bounds for a range ending at `nowMs`.
 * @param {'24h' | '7d'} rangeId
 * @param {number} nowMs
 */
export function queryWindow(rangeId, nowMs) {
  const durationMs = RANGES[rangeId] ?? RANGES['24h'];
  const toMs = Math.floor(nowMs);
  const fromMs = toMs - durationMs;
  return {
    fromMs,
    toMs,
    from: new Date(fromMs).toISOString(),
    to: new Date(toMs).toISOString(),
  };
}

/** @param {any} value */
function parseStat(value) {
  if (!value || typeof value !== 'object') return null;
  const { avg, max } = value;
  if (typeof avg !== 'number' || !Number.isFinite(avg) || avg < 0 || avg > 100) return null;
  if (typeof max !== 'number' || !Number.isFinite(max) || max < 0 || max > 100) return null;
  return { avg, max: Math.max(avg, max) };
}

/**
 * Normalizes the `history` output, dropping any point with an unparseable time or non-finite numbers.
 * @param {any} raw
 */
export function parseHistoryOutput(raw) {
  if (!raw || typeof raw.step !== 'number' || !Number.isFinite(raw.step) || raw.step < 300 || !Array.isArray(raw.points)) {
    return null;
  }
  const points = [];
  for (const item of raw.points) {
    const at = Date.parse(item?.t);
    if (!Number.isFinite(at)) continue;
    points.push({
      at,
      cpu: parseStat(item.cpu),
      memory: parseStat(item.memory),
      disk: parseStat(item.disk),
    });
  }
  points.sort((a, b) => a.at - b.at);
  return { step: raw.step, points };
}

/**
 * Projects one metric into continuous SVG coordinate segments over the full [fromMs, toMs] range.
 * Breaks whenever adjacent samples are more than `2 * step` apart or when a point omits this metric.
 * @param {readonly { at: number, cpu: any, memory: any, disk: any }[]} points
 * @param {'cpu' | 'memory' | 'disk'} metric
 * @param {{ fromMs: number, toMs: number, stepSec: number, width?: number, height?: number }} scale
 */
export function buildMetricSegments(
  points,
  metric,
  { fromMs, toMs, stepSec, width = CHART_WIDTH, height = CHART_HEIGHT },
) {
  const windowMs = toMs - fromMs;
  if (points.length === 0 || windowMs <= 0 || stepSec <= 0) {
    return { avgSegments: [], maxSegments: [], hasPeakDiff: false, summary: null };
  }

  const maxGapMs = stepSec * 2 * 1000;
  const avgSegments = [];
  const maxSegments = [];
  let curAvg = [];
  let curMax = [];

  let prevAt = null;
  let sumAvg = 0;
  let count = 0;
  let peakMax = 0;
  let hasPeakDiff = false;

  const flush = () => {
    if (curAvg.length > 0) {
      avgSegments.push(curAvg);
      maxSegments.push(curMax);
      curAvg = [];
      curMax = [];
    }
  };

  const toY = (pct) => height - 2 - (Math.min(Math.max(pct, 0), 100) / 100) * (height - 4);
  const xPad = 3;
  const usableWidth = Math.max(width - xPad * 2, 1);

  for (const point of points) {
    if (point.at < fromMs || point.at > toMs) {
      flush();
      prevAt = null;
      continue;
    }
    if (prevAt !== null && (point.at < prevAt || point.at - prevAt > maxGapMs)) {
      flush();
    }
    const stat = point[metric];
    if (!stat) {
      flush();
      prevAt = point.at;
      continue;
    }
    const x = xPad + Math.min(Math.max((point.at - fromMs) / windowMs, 0), 1) * usableWidth;
    curAvg.push([x, toY(stat.avg)]);
    curMax.push([x, toY(stat.max)]);

    sumAvg += stat.avg;
    count += 1;
    if (count === 1 || stat.max > peakMax) peakMax = stat.max;
    if (stat.max - stat.avg >= 0.05) hasPeakDiff = true;
    prevAt = point.at;
  }
  flush();

  const summary = count > 0 ? { avg: Math.round(sumAvg / count), peak: Math.round(peakMax) } : null;
  return { avgSegments, maxSegments, hasPeakDiff, summary };
}

/**
 * Monotonic request tracker so slow answers from an earlier device or range never overwrite newer ones.
 */
export function createRequestTracker() {
  let seq = 0;
  return {
    next: () => ++seq,
    isCurrent: (id) => id === seq,
    invalidate: () => {
      seq += 1;
    },
  };
}

/**
 * Maps a `nodi.devices.call` error code to one concise user-facing sentence.
 * @param {unknown} code
 * @param {{ online: boolean } | null} device
 */
export function describeHistoryError(code, device) {
  if (!device) return TEXT.status.removed;
  switch (code) {
    case ErrorCode.NOT_FOUND:
      return TEXT.status.notAvailable;
    case ErrorCode.DENIED:
    case ErrorCode.LOGIN_REQUIRED:
      return TEXT.status.denied;
    case ErrorCode.TIMEOUT:
      return TEXT.status.timeout;
    case ErrorCode.UNAVAILABLE:
      return device.online ? TEXT.status.unavailable : TEXT.status.offline;
    default:
      return TEXT.status.failed;
  }
}

/**
 * Formats an axis timestamp in the viewer's local time zone.
 * @param {number} ms
 * @param {'24h' | '7d'} rangeId
 * @param {{ locale?: string, timeZone?: string }} [options]
 */
export function formatAxisTime(ms, rangeId, { locale = 'en-US', timeZone } = {}) {
  const opts =
    rangeId === '7d'
      ? { month: 'short', day: 'numeric', ...(timeZone ? { timeZone } : {}) }
      : {
          month: 'short',
          day: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          ...(timeZone ? { timeZone } : {}),
        };
  return new Intl.DateTimeFormat(locale, /** @type {Intl.DateTimeFormatOptions} */ (opts)).format(new Date(ms));
}
