// All interface text for the Device History plugin window.

export const TEXT = Object.freeze({
  title: 'Device History',
  controls: Object.freeze({
    deviceLabel: 'Device',
    chooseDevice: 'Choose a device',
    rangeLabel: 'Time range',
    range24h: '24 hours',
    range7d: '7 days',
    retry: 'Try again',
  }),
  metrics: Object.freeze({
    cpu: 'Processor',
    memory: 'Memory',
    disk: 'Disk',
    topLabel: '100%',
    average: 'Average',
    peak: 'Peak',
    missing: '-',
    summary: (avg, peak) => `Avg ${avg}% · Peak ${peak}%`,
  }),
  status: Object.freeze({
    loading: 'Loading…',
    noDevices: 'No devices in this network.',
    noData: 'No history recorded for this period.',
    offline: 'Device is offline.',
    removed: 'Device is no longer in the network.',
    notAvailable: 'Device History is not ready on this device.',
    denied: 'Access denied.',
    timeout: 'Request timed out.',
    unavailable: 'Cannot reach device.',
    failed: 'Cannot load history.',
  }),
});
