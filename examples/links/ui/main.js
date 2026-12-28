// Saved Links plugin window entry point.

import { connect } from '/sdk/nodi.js';
import {
  checkInputUrl,
  createLinkRow,
  createLinkStore,
  describeActionError,
  resolveFocusTarget,
  safeOpenUrl,
  sortLinks,
} from './model.js';
import { TEXT } from './text.js';

const COPY_FEEDBACK_MS = 2000;

/**
 * Copies plain text using execCommand('copy') and restores focus safely.
 * Returns false if copying fails so the caller never reports a false success.
 * @param {string} text
 * @param {any} nodi
 * @returns {boolean}
 */
function copyText(text, nodi) {
  if (!text || typeof document.execCommand !== 'function') return false;
  const previousFocus = document.activeElement;
  let area = null;
  try {
    area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    area.style.top = '0';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    area?.remove();
    if (previousFocus instanceof HTMLElement) {
      nodi.window.focus(previousFocus);
    }
  }
}

async function start() {
  const nodi = await connect();

  const form = /** @type {HTMLFormElement} */ (document.getElementById('add-form'));
  const urlInput = /** @type {HTMLInputElement} */ (document.getElementById('url-input'));
  const addBtn = /** @type {HTMLButtonElement} */ (document.getElementById('add-btn'));
  const statusLine = document.getElementById('status-line');
  const emptyState = document.getElementById('empty-state');
  const emptyText = document.getElementById('empty-text');
  const linksList = document.getElementById('links-list');

  document.title = TEXT.title;
  urlInput.setAttribute('aria-label', TEXT.form.inputLabel);
  urlInput.placeholder = TEXT.form.placeholder;
  addBtn.textContent = TEXT.form.add;

  const store = createLinkStore(nodi.data);
  const removingKeys = new Set();
  let lastRenderedKeys = [];
  let copiedKey = null;
  let copyTimer = null;

  let loading = true;
  let loadError = false;
  let adding = false;
  let status = null;

  function setStatus(text, info = false) {
    status = text ? { text, info } : null;
    statusLine.hidden = !status;
    statusLine.textContent = status ? status.text : '';
    statusLine.classList.toggle('is-info', Boolean(status?.info));
  }

  function renderComposer() {
    addBtn.disabled = adding;
    addBtn.textContent = adding ? TEXT.form.adding : TEXT.form.add;
  }

  async function handleOpen(item) {
    const safeUrl = safeOpenUrl(item.url);
    if (!safeUrl) {
      setStatus(TEXT.status.cannotOpen);
      return;
    }
    try {
      await nodi.openLink(safeUrl);
      if (status && !status.info) setStatus(null);
    } catch {
      setStatus(TEXT.status.cannotOpen);
    }
  }

  function handleCopy(item) {
    if (!copyText(item.url, nodi)) {
      setStatus(TEXT.status.cannotCopy);
      return;
    }
    copiedKey = item.key;
    if (copyTimer !== null) window.clearTimeout(copyTimer);
    copyTimer = window.setTimeout(() => {
      copyTimer = null;
      if (copiedKey === item.key) {
        copiedKey = null;
        renderList();
      }
    }, COPY_FEEDBACK_MS);
    renderList();
  }

  async function handleRemove(item) {
    if (removingKeys.has(item.key)) return;
    removingKeys.add(item.key);
    renderList();
    try {
      await nodi.call('remove', { url: item.url });
      store.records.delete(item.key);
      if (status && !status.info) setStatus(null);
    } catch (err) {
      setStatus(describeActionError(err?.code, 'remove'));
    } finally {
      removingKeys.delete(item.key);
      renderList();
    }
  }

  function renderList() {
    const active = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const activeRow = active ? active.closest('.link-row') : null;
    const focusKey = activeRow instanceof HTMLElement ? activeRow.dataset.key ?? null : null;
    const focusAction = active?.dataset?.action ?? null;

    const items = sortLinks(store.records.values());
    const nextKeys = items.map((item) => item.key);
    const focusTarget = resolveFocusTarget(lastRenderedKeys, nextKeys, focusKey, focusAction);
    lastRenderedKeys = nextKeys;

    if (items.length === 0) {
      linksList.hidden = true;
      linksList.replaceChildren();
      emptyState.hidden = false;
      emptyText.textContent = loading
        ? TEXT.status.loading
        : loadError
          ? TEXT.status.cannotLoad
          : TEXT.status.empty;
      if (focusTarget?.kind === 'input') {
        nodi.window.focus(urlInput);
      }
      return;
    }

    emptyState.hidden = true;
    linksList.hidden = false;
    linksList.replaceChildren();

    let restoreEl = null;
    for (const item of items) {
      const row = createLinkRow(document, item, {
        copied: copiedKey === item.key,
        removing: removingKeys.has(item.key),
        onOpen: handleOpen,
        onCopy: handleCopy,
        onRemove: handleRemove,
      });
      linksList.appendChild(row);
      if (focusTarget?.kind === 'row' && focusTarget.key === item.key) {
        const candidate = row.querySelector(`[data-action="${focusTarget.action}"]`);
        if (candidate instanceof HTMLElement) restoreEl = candidate;
      }
    }
    if (restoreEl) {
      nodi.window.focus(restoreEl);
    } else if (focusTarget?.kind === 'input') {
      nodi.window.focus(urlInput);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (adding) return;

    const checked = checkInputUrl(urlInput.value);
    if (!checked.url) {
      setStatus(TEXT.status[checked.error]);
      return;
    }

    adding = true;
    setStatus(TEXT.status.adding, true);
    renderComposer();

    try {
      await nodi.call('add', { url: checked.url });
      urlInput.value = '';
      setStatus(null);
    } catch (err) {
      setStatus(describeActionError(err?.code, 'add'));
    } finally {
      adding = false;
      renderComposer();
    }
  });

  // Subscribe before reading initial data so concurrent changes are never overwritten.
  nodi.data.subscribe(({ key, value }) => {
    if (!store.applyChange(key, value)) return;
    loadError = false;
    loading = false;
    renderList();
  });

  renderComposer();
  renderList();
  try {
    await store.loadInitial();
    loadError = false;
  } catch {
    loadError = true;
  } finally {
    loading = false;
    renderList();
  }
  await nodi.ready();
}

start();
