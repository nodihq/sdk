// Pure logic for the Saved Links window: untrusted record validation,
// URL scheme checking, race-free initial loading, sorting, focus recovery,
// local time formatting, and safe row population.

import { ErrorCode } from '/sdk/nodi.js';
import { TEXT } from './text.js';

export const MAX_URL_BYTES = 2048;
export const MAX_TITLE_BYTES = 200;
const LINK_KEY_RE = /^link\.[0-9a-f]{64}$/;
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

const encoder = new TextEncoder();

/** @param {string} text */
function byteLength(text) {
  return encoder.encode(text).length;
}

/**
 * Checks whether `key` is a valid Saved Links key (`link.<64 hex>`).
 * @param {unknown} key
 * @returns {key is string}
 */
export function isLinkKey(key) {
  return typeof key === 'string' && LINK_KEY_RE.test(key);
}

/**
 * Checks that `raw` is a valid http or https URL within the 2048-byte limit.
 * @param {unknown} raw
 * @returns {{ url: string, error?: undefined } | { url?: undefined, error: 'invalidUrl' | 'tooLong' }}
 */
export function checkInputUrl(raw) {
  if (typeof raw !== 'string') return { error: 'invalidUrl' };
  const trimmed = raw.trim();
  if (!trimmed || CONTROL_RE.test(trimmed)) return { error: 'invalidUrl' };
  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { error: 'invalidUrl' };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { error: 'invalidUrl' };
  }
  if (byteLength(parsed.href) > MAX_URL_BYTES) {
    return { error: 'tooLong' };
  }
  return { url: parsed.href };
}

/**
 * Re-checks an address before opening it with `nodi.openLink`.
 * @param {unknown} raw
 * @returns {string | null}
 */
export function safeOpenUrl(raw) {
  const checked = checkInputUrl(raw);
  return checked.url ?? null;
}

/**
 * Cleans an untrusted title string for plain-text display.
 * @param {unknown} text
 * @returns {string}
 */
export function cleanDisplayTitle(text) {
  if (typeof text !== 'string') return '';
  return text.replace(/[\u0000-\u001f\u007f\s]+/g, ' ').trim();
}

/**
 * Validates one untrusted record from `nodi.data`.
 * @param {unknown} key
 * @param {unknown} value
 * @returns {{ key: string, url: string, title: string, saved: string, savedMs: number } | null}
 */
export function validateLinkRecord(key, value) {
  if (!isLinkKey(key)) return null;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = /** @type {{ url?: unknown, title?: unknown, saved?: unknown }} */ (value);
  if (typeof obj.url !== 'string' || typeof obj.title !== 'string' || typeof obj.saved !== 'string') {
    return null;
  }
  const savedMs = Date.parse(obj.saved);
  if (!Number.isFinite(savedMs)) return null;

  const checked = checkInputUrl(obj.url);
  if (!checked.url || checked.url !== obj.url) return null;

  return {
    key,
    url: obj.url,
    title: cleanDisplayTitle(obj.title),
    saved: obj.saved,
    savedMs,
  };
}

/**
 * Returns validated links sorted newest first, with deterministic URL tie-break.
 * @param {Iterable<{ key: string, url: string, title: string, saved: string, savedMs: number }>} records
 */
export function sortLinks(records) {
  return [...records].sort((a, b) => {
    if (b.savedMs !== a.savedMs) return b.savedMs - a.savedMs;
    return a.url < b.url ? -1 : a.url > b.url ? 1 : 0;
  });
}

/**
 * Manages the live map of validated links backed by `nodi.data`.
 * Reads once on open; if a `data.changed` event arrives while reading, re-reads
 * instead of overwriting newer changes with a stale snapshot.
 * @param {{ list: () => Promise<string[]>, get: (key: string) => Promise<unknown> }} dataApi
 */
export function createLinkStore(dataApi) {
  /** @type {Map<string, { key: string, url: string, title: string, saved: string, savedMs: number }>} */
  const records = new Map();
  let changeVersion = 0;

  /**
   * Applies one `data.changed` update. Returns true if the key belongs to Saved Links.
   * @param {string} key
   * @param {unknown} value
   */
  function applyChange(key, value) {
    if (!isLinkKey(key)) return false;
    changeVersion += 1;
    if (value === undefined) {
      records.delete(key);
    } else {
      const parsed = validateLinkRecord(key, value);
      if (parsed) records.set(parsed.key, parsed);
      else records.delete(key);
    }
    return true;
  }

  /**
   * Reads all links once on startup. Repeats if any `applyChange` arrived mid-read.
   */
  async function loadInitial() {
    for (;;) {
      const versionBefore = changeVersion;
      const keys = (await dataApi.list()).filter(isLinkKey);
      const values = await Promise.all(keys.map((k) => dataApi.get(k)));
      if (changeVersion !== versionBefore) {
        continue;
      }
      records.clear();
      for (let i = 0; i < keys.length; i += 1) {
        const parsed = validateLinkRecord(keys[i], values[i]);
        if (parsed) records.set(parsed.key, parsed);
      }
      return;
    }
  }

  return { records, applyChange, loadInitial };
}

/**
 * Decides where focus should land after re-rendering the list when a row control was focused.
 * If the focused row still exists, keeps focus on the same control; if it was removed,
 * moves focus to the next row's Remove button, else the previous row's Remove button, else the input.
 * @param {readonly string[]} prevKeys
 * @param {readonly string[]} nextKeys
 * @param {string | null} focusKey
 * @param {string | null} focusAction
 * @returns {{ kind: 'row', key: string, action: string } | { kind: 'input' } | null}
 */
export function resolveFocusTarget(prevKeys, nextKeys, focusKey, focusAction) {
  if (!focusKey || !focusAction) return null;
  if (nextKeys.includes(focusKey)) {
    return { kind: 'row', key: focusKey, action: focusAction };
  }
  const idx = prevKeys.indexOf(focusKey);
  if (idx !== -1) {
    for (let i = idx + 1; i < prevKeys.length; i += 1) {
      if (nextKeys.includes(prevKeys[i])) {
        return { kind: 'row', key: prevKeys[i], action: 'remove' };
      }
    }
    for (let i = idx - 1; i >= 0; i -= 1) {
      if (nextKeys.includes(prevKeys[i])) {
        return { kind: 'row', key: prevKeys[i], action: 'remove' };
      }
    }
  }
  if (nextKeys.length > 0) {
    return { kind: 'row', key: nextKeys[0], action: 'remove' };
  }
  return { kind: 'input' };
}

/** @param {number} ms @param {string | undefined} timeZone */
function calendarYear(ms, timeZone) {
  return new Intl.DateTimeFormat('en-US', {
    year: 'numeric',
    ...(timeZone ? { timeZone } : {}),
  }).format(new Date(ms));
}

/**
 * Formats a saved timestamp in the viewer's local time zone.
 * Includes the year when the link was not saved in the current calendar year.
 * @param {number} savedMs
 * @param {{ locale?: string, timeZone?: string, nowMs?: number }} [options]
 */
export function formatSavedTime(savedMs, { locale = 'en-US', timeZone, nowMs = Date.now() } = {}) {
  const sameYear = calendarYear(savedMs, timeZone) === calendarYear(nowMs, timeZone);
  /** @type {Intl.DateTimeFormatOptions} */
  const opts = {
    ...(sameYear ? {} : { year: 'numeric' }),
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    ...(timeZone ? { timeZone } : {}),
  };
  return new Intl.DateTimeFormat(locale, opts).format(new Date(savedMs));
}

/**
 * Maps an SDK error code from `add` or `remove` to one concise sentence.
 * @param {unknown} code
 * @param {'add' | 'remove'} action
 */
export function describeActionError(code, action) {
  switch (code) {
    case ErrorCode.TOO_LARGE:
      return TEXT.status.full;
    case ErrorCode.TIMEOUT:
      return TEXT.status.timeout;
    case ErrorCode.UNAVAILABLE:
      return TEXT.status.unavailable;
    default:
      return action === 'add' ? TEXT.status.cannotAdd : TEXT.status.cannotRemove;
  }
}

/**
 * Builds one list row DOM element using `textContent` only (never `innerHTML`).
 * Uses `aria-disabled` instead of `disabled` while removing so keyboard focus is preserved.
 * @param {Document} doc
 * @param {{ key: string, url: string, title: string, saved: string, savedMs: number }} item
 * @param {{
 *   copied: boolean,
 *   removing: boolean,
 *   onOpen: (item: any) => void,
 *   onCopy: (item: any) => void,
 *   onRemove: (item: any) => void,
 *   formatTime?: (ms: number) => string,
 * }} options
 */
export function createLinkRow(
  doc,
  item,
  { copied, removing, onOpen, onCopy, onRemove, formatTime = formatSavedTime },
) {
  const li = doc.createElement('li');
  li.className = 'link-row';
  li.dataset.key = item.key;

  const main = doc.createElement('div');
  main.className = 'link-main';

  const titleBtn = doc.createElement('button');
  titleBtn.type = 'button';
  titleBtn.className = 'link-title';
  titleBtn.dataset.action = 'open';
  titleBtn.setAttribute('dir', 'auto');
  titleBtn.textContent = item.title || item.url;
  titleBtn.addEventListener('click', () => onOpen(item));

  const urlEl = doc.createElement('span');
  urlEl.className = 'link-url';
  urlEl.setAttribute('dir', 'ltr');
  urlEl.textContent = item.url;

  main.appendChild(titleBtn);
  main.appendChild(urlEl);

  const meta = doc.createElement('div');
  meta.className = 'link-meta';

  const timeEl = doc.createElement('time');
  timeEl.className = 'link-time';
  timeEl.setAttribute('datetime', item.saved);
  timeEl.textContent = formatTime(item.savedMs);

  const actions = doc.createElement('div');
  actions.className = 'link-actions';

  const copyBtn = doc.createElement('ui-button');
  copyBtn.setAttribute('size', 'small');
  copyBtn.dataset.action = 'copy';
  copyBtn.textContent = copied ? TEXT.actions.copied : TEXT.actions.copyAddress;
  copyBtn.addEventListener('click', () => onCopy(item));

  const removeBtn = doc.createElement('ui-button');
  removeBtn.setAttribute('size', 'small');
  removeBtn.setAttribute('variant', 'danger');
  removeBtn.dataset.action = 'remove';
  if (removing) removeBtn.setAttribute('aria-disabled', 'true');
  removeBtn.textContent = removing ? TEXT.actions.removing : TEXT.actions.remove;
  removeBtn.addEventListener('click', () => onRemove(item));

  actions.appendChild(copyBtn);
  actions.appendChild(removeBtn);

  meta.appendChild(timeEl);
  meta.appendChild(actions);

  li.appendChild(main);
  li.appendChild(meta);
  return li;
}
