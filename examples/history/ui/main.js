// Device History plugin window entry point.

import { connect } from '/sdk/nodi.js';
import { renderMetricChart } from './chart.js';
import {
  CALL_TIMEOUT_MS,
  CHART_HEIGHT,
  CHART_WIDTH,
  REFRESH_INTERVAL_MS,
  buildMetricSegments,
  createRequestTracker,
  describeHistoryError,
  formatAxisTime,
  parseHistoryOutput,
  pickDefaultDevice,
  queryWindow,
} from './model.js';
import { TEXT } from './text.js';

const METRICS = /** @type {const} */ (['cpu', 'memory', 'disk']);

async function start() {
  const nodi = await connect();

  const deviceSelect = /** @type {HTMLElement & { value: string, disabled: boolean }} */ (document.getElementById('device-select'));
  const rangeGroup = document.getElementById('range-group');
  const noticeBar = document.getElementById('notice-bar');
  const noticeText = document.getElementById('notice-text');
  const noticeRetry = /** @type {HTMLElement} */ (document.getElementById('notice-retry'));
  const stateView = document.getElementById('state-view');
  const stateText = document.getElementById('state-text');
  const stateRetry = /** @type {HTMLElement} */ (document.getElementById('state-retry'));
  const chartsBody = document.getElementById('charts-body');
  const legendEl = document.getElementById('legend');
  const cardTemplate = /** @type {HTMLTemplateElement} */ (document.getElementById('metric-card'));

  document.title = TEXT.title;
  deviceSelect.setAttribute('aria-label', TEXT.controls.deviceLabel);
  rangeGroup.setAttribute('aria-label', TEXT.controls.rangeLabel);
  rangeGroup.children[0].textContent = TEXT.controls.range24h;
  rangeGroup.children[1].textContent = TEXT.controls.range7d;
  noticeRetry.textContent = TEXT.controls.retry;
  stateRetry.textContent = TEXT.controls.retry;
  document.getElementById('legend-avg').textContent = TEXT.metrics.average;
  document.getElementById('legend-peak').textContent = TEXT.metrics.peak;

  const charts = Object.fromEntries(
    METRICS.map((metric) => {
      const card = /** @type {DocumentFragment} */ (cardTemplate.content.cloneNode(true));
      const root = card.firstElementChild;
      root.dataset.metric = metric;
      root.querySelector('.card-title').textContent = TEXT.metrics[metric];
      root.querySelector('.chart-top').textContent = TEXT.metrics.topLabel;
      const view = {
        summary: root.querySelector('.card-summary'),
        svg: root.querySelector('.chart-svg'),
        start: root.querySelector('.axis-start'),
        mid: root.querySelector('.axis-mid'),
        end: root.querySelector('.axis-end'),
      };
      chartsBody.appendChild(card);
      return [metric, view];
    }),
  );

  let devices = [];
  let selectedDeviceId = null;
  let selectedRange = /** @type {'24h' | '7d'} */ ('24h');
  let visible = nodi.window.visible;
  let lastTitle = '';
  let lastSelectKey = '';

  let loadedData = null;
  let loading = false;
  let errorState = null;

  const tracker = createRequestTracker();
  let activeAbort = null;
  let refreshTimer = null;

  const currentDevice = () => (selectedDeviceId ? devices.find((d) => d.id === selectedDeviceId) ?? null : null);

  function clearTimer() {
    if (refreshTimer !== null) {
      window.clearTimeout(refreshTimer);
      refreshTimer = null;
    }
  }

  function abortInFlight() {
    if (activeAbort) {
      activeAbort.abort();
      activeAbort = null;
    }
  }

  function scheduleRefresh() {
    clearTimer();
    const dev = currentDevice();
    if (!visible || !dev || !dev.online) return;
    refreshTimer = window.setTimeout(() => {
      refreshTimer = null;
      const latest = currentDevice();
      if (visible && latest?.online) void loadHistory({ prompt: false });
    }, REFRESH_INTERVAL_MS);
  }

  function syncDeviceSelect() {
    const dev = currentDevice();
    const nextTitle = dev ? dev.name : TEXT.title;
    if (nextTitle !== lastTitle) {
      lastTitle = nextTitle;
      nodi.window.setTitle(nextTitle).catch(() => {});
    }

    const selectKey = JSON.stringify([selectedDeviceId, Boolean(dev), devices.map((d) => [d.id, d.name])]);
    if (selectKey === lastSelectKey) return;
    lastSelectKey = selectKey;

    deviceSelect.replaceChildren();
    if (devices.length === 0) {
      const opt = document.createElement('option');
      opt.value = '';
      opt.textContent = TEXT.controls.chooseDevice;
      deviceSelect.appendChild(opt);
      deviceSelect.disabled = true;
      return;
    }

    deviceSelect.disabled = false;
    if (!dev) {
      const missing = document.createElement('option');
      missing.value = '';
      missing.textContent = TEXT.controls.chooseDevice;
      missing.disabled = true;
      deviceSelect.appendChild(missing);
    }
    for (const d of devices) {
      const opt = document.createElement('option');
      opt.value = d.id;
      opt.textContent = d.name;
      deviceSelect.appendChild(opt);
    }
    deviceSelect.value = dev?.id ?? '';
  }

  function activeNotice() {
    if (devices.length === 0) return { message: TEXT.status.noDevices, canRetry: false };
    const dev = currentDevice();
    if (!dev) return { message: TEXT.status.removed, canRetry: false };
    if (!dev.online) return { message: TEXT.status.offline, canRetry: false };
    return errorState;
  }

  function render() {
    syncDeviceSelect();

    const notice = activeNotice();
    const hasPoints = Boolean(loadedData?.points.some((p) => p.cpu || p.memory || p.disk));

    if (!hasPoints) {
      chartsBody.hidden = true;
      noticeBar.hidden = true;
      stateView.hidden = false;
      if (notice) {
        stateText.textContent = notice.message;
        stateRetry.hidden = !notice.canRetry;
      } else if (loading) {
        stateText.textContent = TEXT.status.loading;
        stateRetry.hidden = true;
      } else {
        stateText.textContent = TEXT.status.noData;
        stateRetry.hidden = false;
      }
      return;
    }

    stateView.hidden = true;
    chartsBody.hidden = false;
    chartsBody.classList.toggle('is-stale', Boolean(notice));

    const { step, points, fromMs, toMs } = loadedData;
    const startLabel = formatAxisTime(fromMs, selectedRange);
    const midLabel = formatAxisTime(fromMs + (toMs - fromMs) / 2, selectedRange);
    const endLabel = formatAxisTime(toMs, selectedRange);

    let anyPeakDiff = false;
    for (const metric of METRICS) {
      const view = charts[metric];
      const segs = buildMetricSegments(points, metric, {
        fromMs,
        toMs,
        stepSec: step,
        width: CHART_WIDTH,
        height: CHART_HEIGHT,
      });
      if (segs.hasPeakDiff) anyPeakDiff = true;
      view.summary.textContent = segs.summary
        ? TEXT.metrics.summary(segs.summary.avg, segs.summary.peak)
        : TEXT.metrics.missing;
      view.start.textContent = startLabel;
      view.mid.textContent = midLabel;
      view.end.textContent = endLabel;
      renderMetricChart(view.svg, segs, { width: CHART_WIDTH, height: CHART_HEIGHT });
    }
    legendEl.hidden = !anyPeakDiff;

    noticeBar.hidden = !notice;
    noticeText.textContent = notice ? notice.message : '';
    noticeRetry.hidden = !(notice && notice.canRetry);
  }

  async function loadHistory({ prompt, clearError = false }) {
    const dev = currentDevice();
    if (!dev || !dev.online) {
      abortInFlight();
      clearTimer();
      loading = false;
      render();
      return;
    }

    abortInFlight();
    clearTimer();
    const reqId = tracker.next();
    const controller = new AbortController();
    activeAbort = controller;

    const win = queryWindow(selectedRange, Date.now());
    loading = true;
    if (clearError) errorState = null;
    render();

    try {
      const raw = await nodi.devices.call({
        device: dev.id,
        capability: 'plugin.examples.history',
        version: 1,
        operation: 'history',
        input: { from: win.from, to: win.to },
        timeout: CALL_TIMEOUT_MS,
        prompt,
        signal: controller.signal,
      });
      if (!tracker.isCurrent(reqId)) return;
      activeAbort = null;
      loading = false;

      const parsed = parseHistoryOutput(raw);
      if (!parsed) {
        errorState = { message: TEXT.status.failed, canRetry: true };
      } else {
        loadedData = { ...parsed, fromMs: win.fromMs, toMs: win.toMs };
        errorState = null;
      }
      render();
      scheduleRefresh();
    } catch (err) {
      if (!tracker.isCurrent(reqId)) return;
      activeAbort = null;
      loading = false;

      const latestDev = currentDevice();
      errorState = {
        message: describeHistoryError(err?.code, latestDev),
        canRetry: Boolean(latestDev?.online),
      };
      render();
      scheduleRefresh();
    }
  }

  function resetSelection({ prompt }) {
    tracker.invalidate();
    abortInFlight();
    clearTimer();
    loadedData = null;
    errorState = null;
    loading = false;
    render();
    const dev = currentDevice();
    if (visible && dev?.online) void loadHistory({ prompt, clearError: true });
  }

  deviceSelect.addEventListener('change', () => {
    if (!deviceSelect.value || deviceSelect.value === selectedDeviceId) return;
    selectedDeviceId = deviceSelect.value;
    resetSelection({ prompt: true });
  });

  rangeGroup.addEventListener('change', () => {
    selectedRange = rangeGroup.value === '7d' ? '7d' : '24h';
    resetSelection({ prompt: true });
  });

  const retry = () => void loadHistory({ prompt: true, clearError: true });
  noticeRetry.addEventListener('click', retry);
  stateRetry.addEventListener('click', retry);

  nodi.devices.subscribe((nextDevices) => {
    const wasOnline = Boolean(currentDevice()?.online);
    devices = nextDevices;

    if (selectedDeviceId === null) {
      selectedDeviceId = pickDefaultDevice(devices);
      resetSelection({ prompt: false });
      return;
    }

    const nextDev = currentDevice();
    if (!nextDev || !nextDev.online) {
      tracker.invalidate();
      abortInFlight();
      clearTimer();
      loading = false;
      errorState = null;
      render();
      return;
    }
    if (!wasOnline && nextDev.online) {
      errorState = null;
      render();
      if (visible) void loadHistory({ prompt: false, clearError: true });
      return;
    }
    render();
  });

  nodi.window.subscribe((nextVisible) => {
    const wasVisible = visible;
    visible = nextVisible;
    if (!visible) {
      clearTimer();
    } else if (!wasVisible && currentDevice()?.online) {
      void loadHistory({ prompt: false });
    }
  });

  try {
    devices = await nodi.devices.list();
  } catch {
    devices = [];
  }
  selectedDeviceId = pickDefaultDevice(devices);
  render();
  await nodi.ready();

  if (visible && currentDevice()?.online) {
    void loadHistory({ prompt: false });
  }
}

start();
