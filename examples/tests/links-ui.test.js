import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { ErrorCode } from './sdk.js';
import { TEXT } from '../links/ui/text.js';

const {
  checkInputUrl,
  createLinkRow,
  createLinkStore,
  describeActionError,
  formatSavedTime,
  isLinkKey,
  resolveFocusTarget,
  safeOpenUrl,
  sortLinks,
  validateLinkRecord,
} = await import('../links/ui/model.js');

const GOOD_KEY_1 = 'link.' + 'a'.repeat(64);
const GOOD_KEY_2 = 'link.' + 'b'.repeat(64);
const GOOD_KEY_3 = 'link.' + 'c'.repeat(64);
const GOOD_KEY_4 = 'link.' + 'd'.repeat(64);

describe('Saved Links UI model', () => {
  it('validates untrusted nodi.data records and rejects bad keys, shapes, timestamps, and non-http(s) schemes', () => {
    assert.equal(isLinkKey(GOOD_KEY_1), true);
    assert.equal(isLinkKey('link.nothex'), false);
    assert.equal(isLinkKey('other.' + 'a'.repeat(64)), false);

    const valid = validateLinkRecord(GOOD_KEY_1, {
      url: 'https://example.com/page',
      title: '  Example\nTitle  ',
      saved: '2026-12-26T01:00:00.000Z',
    });
    assert.deepEqual(valid, {
      key: GOOD_KEY_1,
      url: 'https://example.com/page',
      title: 'Example Title',
      saved: '2026-12-26T01:00:00.000Z',
      savedMs: Date.parse('2026-12-26T01:00:00.000Z'),
    });

    const badValues = [
      null,
      'string',
      [],
      { url: 'javascript:alert(1)', title: 'XSS', saved: '2026-12-26T01:00:00.000Z' },
      { url: 'file:///etc/passwd', title: 'File', saved: '2026-12-26T01:00:00.000Z' },
      { url: 'data:text/html,<script>', title: 'Data', saved: '2026-12-26T01:00:00.000Z' },
      { url: 'https://example.com', title: 'Unnormalized missing slash', saved: '2026-12-26T01:00:00.000Z' },
      { url: 'https://example.com/', title: 123, saved: '2026-12-26T01:00:00.000Z' },
      { url: 'https://example.com/', title: 'Bad date', saved: 'not-a-date' },
      { url: 'https://example.com/' + 'a'.repeat(2050), title: 'Too long', saved: '2026-12-26T01:00:00.000Z' },
    ];
    for (const bad of badValues) {
      assert.equal(validateLinkRecord(GOOD_KEY_1, bad), null, `expected rejected: ${JSON.stringify(bad)}`);
    }
    assert.equal(
      validateLinkRecord('not-a-link-key', {
        url: 'https://example.com/',
        title: 'Valid value, bad key',
        saved: '2026-12-26T01:00:00.000Z',
      }),
      null,
    );
  });

  it('checks URL scheme and byte limit for input and before opening', () => {
    assert.deepEqual(checkInputUrl('https://Example.COM/a'), { url: 'https://example.com/a' });
    assert.deepEqual(checkInputUrl('http://192.0.2.1/status'), { url: 'http://192.0.2.1/status' });
    assert.deepEqual(checkInputUrl('javascript:alert(1)'), { error: 'invalidUrl' });
    assert.deepEqual(checkInputUrl('ftp://example.com/file'), { error: 'invalidUrl' });
    assert.deepEqual(checkInputUrl('example.com'), { error: 'invalidUrl' });
    assert.deepEqual(checkInputUrl('https://example.com/' + 'x'.repeat(2050)), { error: 'tooLong' });

    assert.equal(safeOpenUrl('https://example.com/a'), 'https://example.com/a');
    assert.equal(safeOpenUrl('javascript:alert(1)'), null);
    assert.equal(safeOpenUrl('file:///etc/passwd'), null);
  });

  it('sorts links newest first with deterministic URL tie-break', () => {
    const older = validateLinkRecord(GOOD_KEY_1, {
      url: 'https://example.com/old',
      title: 'Old',
      saved: '2026-12-25T10:00:00.000Z',
    });
    const newer = validateLinkRecord(GOOD_KEY_2, {
      url: 'https://example.com/new',
      title: 'New',
      saved: '2026-12-26T10:00:00.000Z',
    });
    assert.ok(older && newer);
    const sorted = sortLinks([older, newer]);
    assert.deepEqual(
      sorted.map((item) => item.url),
      ['https://example.com/new', 'https://example.com/old'],
    );
  });

  it('keeps changes that arrive during the initial load and reads the other links once', async () => {
    const backing = new Map([
      [GOOD_KEY_1, { url: 'https://example.com/one', title: 'Old Title', saved: '2026-12-26T01:00:00.000Z' }],
      [GOOD_KEY_3, { url: 'https://example.com/three', title: 'Third', saved: '2026-12-26T03:00:00.000Z' }],
      [GOOD_KEY_4, { url: 'https://example.com/four', title: 'Fourth', saved: '2026-12-26T04:00:00.000Z' }],
    ]);
    let listCalls = 0;
    let releaseFirstGet = () => {};
    let firstGetPaused = false;

    const dataApi = {
      async list() {
        listCalls += 1;
        return [...backing.keys()];
      },
      async get(key) {
        const snapshot = backing.get(key);
        if (!firstGetPaused) {
          firstGetPaused = true;
          await new Promise((resolve) => {
            releaseFirstGet = resolve;
          });
        }
        return snapshot;
      },
    };

    const store = createLinkStore(dataApi);
    const loading = store.loadInitial();

    // Wait a tick for the initial get() to pause with the stale snapshot.
    await new Promise((r) => setTimeout(r, 0));

    // Concurrent change arrives while initial load is in flight:
    // GOOD_KEY_1 gets a new title, GOOD_KEY_2 is added and GOOD_KEY_3 is removed.
    const updated1 = { url: 'https://example.com/one', title: 'New Title', saved: '2026-12-26T01:00:00.000Z' };
    const added2 = { url: 'https://example.com/two', title: 'Second', saved: '2026-12-26T02:00:00.000Z' };
    backing.set(GOOD_KEY_1, updated1);
    backing.set(GOOD_KEY_2, added2);
    store.applyChange(GOOD_KEY_1, updated1);
    store.applyChange(GOOD_KEY_2, added2);
    store.applyChange(GOOD_KEY_3, undefined);

    // Release the stale first get() and let loadInitial finish.
    releaseFirstGet();
    await loading;

    assert.equal(listCalls, 1);
    assert.equal(store.records.get(GOOD_KEY_1)?.title, 'New Title');
    assert.equal(store.records.get(GOOD_KEY_2)?.title, 'Second');
    assert.equal(store.records.has(GOOD_KEY_3), false);
    assert.equal(store.records.get(GOOD_KEY_4)?.title, 'Fourth');
  });

  it('recovers keyboard focus after row removal: next Remove, then previous Remove, then input; keeps focus while removing', () => {
    // Still present (e.g. during Removing...) -> keep focus on same row & action.
    assert.deepEqual(
      resolveFocusTarget([GOOD_KEY_1, GOOD_KEY_2], [GOOD_KEY_1, GOOD_KEY_2], GOOD_KEY_1, 'remove'),
      { kind: 'row', key: GOOD_KEY_1, action: 'remove' },
    );
    // Middle row removed -> focus moves to next row's Remove button.
    assert.deepEqual(
      resolveFocusTarget([GOOD_KEY_1, GOOD_KEY_2, GOOD_KEY_3], [GOOD_KEY_1, GOOD_KEY_3], GOOD_KEY_2, 'remove'),
      { kind: 'row', key: GOOD_KEY_3, action: 'remove' },
    );
    // Last row removed -> focus moves to previous row's Remove button.
    assert.deepEqual(
      resolveFocusTarget([GOOD_KEY_1, GOOD_KEY_2], [GOOD_KEY_1], GOOD_KEY_2, 'remove'),
      { kind: 'row', key: GOOD_KEY_1, action: 'remove' },
    );
    // Only row removed -> focus moves to the URL input.
    assert.deepEqual(
      resolveFocusTarget([GOOD_KEY_1], [], GOOD_KEY_1, 'remove'),
      { kind: 'input' },
    );
    // Focus was not inside a row -> do not steal focus.
    assert.equal(resolveFocusTarget([GOOD_KEY_1], [], null, null), null);
  });

  it('renders titles and URLs with textContent only (never innerHTML), preserves focus with aria-disabled while removing, and formats years and h23', () => {
    function makeNode(tag) {
      let text = '';
      const node = {
        tag,
        className: '',
        type: '',
        disabled: false,
        dataset: {},
        attrs: {},
        children: [],
        listeners: {},
        get textContent() { return text; },
        set textContent(v) { text = String(v); },
        get innerHTML() { throw new Error('innerHTML must not be read'); },
        set innerHTML(_v) { throw new Error('innerHTML must never be used'); },
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener(ev, fn) { this.listeners[ev] = fn; },
        appendChild(child) { this.children.push(child); return child; },
      };
      return node;
    }

    const fakeDoc = { createElement: makeNode };
    const xssItem = validateLinkRecord(GOOD_KEY_1, {
      url: 'https://example.com/?q=%3Cscript%3Ealert(1)%3C/script%3E',
      title: '<img src=x onerror=alert(1)>',
      saved: '2026-12-26T02:00:00.000Z',
    });
    assert.ok(xssItem);

    const opened = [];
    const row = createLinkRow(/** @type {any} */ (fakeDoc), xssItem, {
      copied: false,
      removing: true,
      onOpen: (it) => opened.push(it.url),
      onCopy: () => {},
      onRemove: () => {},
      formatTime: (ms) => formatSavedTime(ms, { timeZone: 'UTC', nowMs: Date.parse('2026-12-26T12:00:00Z') }),
    });

    const titleBtn = row.children[0].children[0];
    const urlSpan = row.children[0].children[1];
    const removeBtn = row.children[1].children[1].children[1];
    assert.equal(titleBtn.textContent, '<img src=x onerror=alert(1)>');
    assert.equal(urlSpan.textContent, xssItem.url);
    assert.equal(removeBtn.disabled, false, 'must use aria-disabled instead of disabled so focus stays during removal');
    assert.equal(removeBtn.attrs['aria-disabled'], 'true');
    assert.equal(removeBtn.textContent, TEXT.actions.removing);
    titleBtn.listeners.click();
    assert.deepEqual(opened, [xssItem.url]);

    // Empty title falls back to showing the URL.
    const noTitle = validateLinkRecord(GOOD_KEY_2, {
      url: 'https://example.com/plain',
      title: '',
      saved: '2026-12-26T02:00:00.000Z',
    });
    assert.ok(noTitle);
    const row2 = createLinkRow(/** @type {any} */ (fakeDoc), noTitle, {
      copied: true,
      removing: false,
      onOpen: () => {},
      onCopy: () => {},
      onRemove: () => {},
    });
    assert.equal(row2.children[0].children[0].textContent, 'https://example.com/plain');
    assert.equal(row2.children[1].children[1].children[0].textContent, TEXT.actions.copied);

    // Error mapping.
    assert.equal(describeActionError(ErrorCode.TOO_LARGE, 'add'), TEXT.status.full);
    assert.equal(describeActionError(ErrorCode.FAILED, 'add'), TEXT.status.cannotAdd);
    assert.equal(describeActionError(ErrorCode.FAILED, 'remove'), TEXT.status.cannotRemove);

    // Saved time: includes year for prior year, omits year for current year, uses h23 (00:00 at midnight).
    const now2026 = Date.parse('2026-12-26T12:00:00Z');
    const sameYear = formatSavedTime(Date.parse('2026-12-26T00:05:00Z'), { timeZone: 'UTC', nowMs: now2026 });
    const prevYear = formatSavedTime(Date.parse('2025-11-15T00:05:00Z'), { timeZone: 'UTC', nowMs: now2026 });
    assert.ok(sameYear.includes('00:05') && !sameYear.includes('2026'), `unexpected sameYear: ${sameYear}`);
    assert.ok(prevYear.includes('2025') && prevYear.includes('00:05'), `unexpected prevYear: ${prevYear}`);
    assert.notEqual(
      formatSavedTime(Date.parse('2026-12-26T00:00:00Z'), { timeZone: 'UTC', nowMs: now2026 }),
      formatSavedTime(Date.parse('2026-12-26T00:00:00Z'), { timeZone: 'Asia/Tokyo', nowMs: now2026 }),
    );
  });
});
