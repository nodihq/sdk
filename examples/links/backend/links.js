// Core of the Saved Links backend. It does not import "nodi": the caller passes
// the SDK object, so the tests can run these functions with a fake one.

export const MAX_URL_BYTES = 2048;
export const MAX_TITLE_BYTES = 200;
export const MAX_READ_BYTES = 256 * 1024;
export const TITLE_TIMEOUT_MS = 8000;
export const LINK_PREFIX = "link.";

const encoder = new TextEncoder();
const lenientDecoder = new TextDecoder("utf-8");

function byteLength(text) {
  return encoder.encode(text).length;
}

function truncateUTF8(text, maxBytes) {
  const bytes = encoder.encode(text);
  if (bytes.length <= maxBytes) return text;
  let end = maxBytes;
  while (end > 0 && (bytes[end] & 0xc0) === 0x80) end--;
  return lenientDecoder.decode(bytes.subarray(0, end));
}

export function normalizeURL(raw) {
  if (typeof raw !== "string") throw new Error("Only http and https links can be saved.");
  let parsed;
  try {
    parsed = new URL(raw);
  } catch (err) {
    throw new Error("Only http and https links can be saved.");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Only http and https links can be saved.");
  }
  if (byteLength(parsed.href) > MAX_URL_BYTES) throw new Error("The link is too long.");
  return parsed.href;
}

export function linkKey(digest) {
  let hex = "";
  for (let i = 0; i < digest.length; i++) hex += digest[i].toString(16).padStart(2, "0");
  return LINK_PREFIX + hex;
}

export function cleanTitle(text) {
  if (typeof text !== "string") return "";
  let title = text.replace(/[\u0000-\u001f\u007f\s]+/g, " ").trim();
  if (!title) return "";
  if (byteLength(title) > MAX_TITLE_BYTES) title = truncateUTF8(title, MAX_TITLE_BYTES).trim();
  return title;
}

export function parseRecord(value) {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  if (typeof value.url !== "string" || typeof value.title !== "string" || typeof value.saved !== "string") return null;
  if (!Number.isFinite(Date.parse(value.saved))) return null;
  let url;
  try {
    url = normalizeURL(value.url);
  } catch (err) {
    return null;
  }
  if (url !== value.url) return null;
  return { url: value.url, title: cleanTitle(value.title), saved: value.saved };
}

function mapDataError(err) {
  if (err && err.code === "too_large") return new Error("There is no room for more links. Remove some first.");
  return err;
}

async function setRecord(data, key, record, call) {
  try {
    await data.set(key, record, call);
  } catch (err) {
    throw mapDataError(err);
  }
}

function headerValue(headers, name) {
  for (let i = 0; i < headers.length; i++) {
    if (headers[i][0].toLowerCase() === name) return headers[i][1];
  }
  return "";
}

export function isHTMLContentType(headers) {
  const value = headerValue(headers, "content-type").trim();
  if (!value) return true;
  const media = value.split(";")[0].trim().toLowerCase();
  return media === "text/html" || media === "application/xhtml+xml";
}

export function isUTF8Charset(label) {
  const s = String(label).trim().toLowerCase().replace(/^["']|["']$/g, "");
  return s === "utf-8" || s === "utf8" || s === "unicode-1-1-utf-8";
}

function charsetFromHeader(headers) {
  const value = headerValue(headers, "content-type");
  const match = /;\s*charset\s*=\s*("([^"]*)"|[^;\s]*)/i.exec(value);
  if (!match) return "";
  return (match[2] !== undefined ? match[2] : match[1]).trim().toLowerCase();
}

function charsetFromMeta(bytes) {
  let head = "";
  const end = Math.min(bytes.length, 1024);
  for (let i = 0; i < end; i++) head += bytes[i] < 128 ? String.fromCharCode(bytes[i]) : " ";
  const tags = head.match(/<meta\b[^>]*>/gi) || [];
  for (let i = 0; i < tags.length; i++) {
    const match = /charset\s*=\s*["']?\s*([a-z0-9._:-]+)/i.exec(tags[i]);
    if (match) return match[1].toLowerCase();
  }
  return "";
}

export function decodeUTF8(bytes, truncated) {
  let start = 0;
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  const body = bytes.subarray(start);
  const drops = truncated ? 3 : 0;
  for (let drop = 0; drop <= drops; drop++) {
    const end = body.length - drop;
    if (end < 0) break;
    try {
      return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(body.subarray(0, end));
    } catch (err) {}
  }
  return null;
}

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#[0-9]+|amp|lt|gt|quot|apos|nbsp);/gi, function (whole, entity) {
    const name = entity.toLowerCase();
    if (name === "amp") return "&";
    if (name === "lt") return "<";
    if (name === "gt") return ">";
    if (name === "quot") return "\"";
    if (name === "apos") return "'";
    if (name === "nbsp") return " ";
    let cp = NaN;
    if (name.startsWith("#x")) cp = parseInt(name.slice(2), 16);
    else if (name.startsWith("#")) cp = parseInt(name.slice(1), 10);
    if (!Number.isFinite(cp) || cp < 0 || cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) return " ";
    try {
      return String.fromCodePoint(cp);
    } catch (err) {
      return " ";
    }
  });
}

export function extractTitle(bytes, headers, truncated) {
  const headerCharset = charsetFromHeader(headers);
  if (headerCharset) {
    if (!isUTF8Charset(headerCharset)) return "";
  } else {
    if (bytes.length >= 2 && ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff))) return "";
    const bom = bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
    if (!bom) {
      const metaCharset = charsetFromMeta(bytes);
      if (metaCharset && !isUTF8Charset(metaCharset)) return "";
    }
  }
  const text = decodeUTF8(bytes, truncated);
  if (text === null) return "";
  const match = /<title\b[^>]*>([\s\S]*?)<\/title\s*>/i.exec(text);
  if (!match) return "";
  return cleanTitle(decodeEntities(match[1]));
}

async function withTimeout(promise, ms) {
  if (!(ms > 0)) return promise;
  let timer;
  const timeout = new Promise(function (_, reject) {
    timer = setTimeout(function () { reject(new Error("title request timed out")); }, ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

async function fetchTitle(url, nodi, call, timeoutMs) {
  let response;
  let stopped = false;
  const read = (async () => {
    const res = await nodi.fetch(url, { headers: [["Accept", "text/html"]] }, call);
    if (stopped) {
      res.close();
      return "";
    }
    response = res;
    if (response.status < 200 || response.status >= 300) return "";
    if (!isHTMLContentType(response.headers)) return "";
    const chunks = [];
    let total = 0;
    let truncated = false;
    for (;;) {
      if (total >= MAX_READ_BYTES) {
        truncated = true;
        break;
      }
      const chunk = await response.read();
      if (chunk === null) break;
      const take = Math.min(chunk.length, MAX_READ_BYTES - total);
      if (take > 0) {
        chunks.push(chunk.subarray(0, take));
        total += take;
      }
      if (take < chunk.length) {
        truncated = true;
        break;
      }
    }
    const all = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < chunks.length; i++) {
      all.set(chunks[i], offset);
      offset += chunks[i].length;
    }
    return extractTitle(all, response.headers, truncated);
  })();
  try {
    return await withTimeout(read, timeoutMs);
  } finally {
    stopped = true;
    if (response) response.close();
  }
}

export async function addLink(input, call, nodi, options = {}) {
  const url = normalizeURL(input && input.url);
  const digest = await nodi.hash("sha256", encoder.encode(url), call);
  const key = linkKey(digest);
  const old = parseRecord(await nodi.data.get(key, call));
  const current = options.now ? options.now() : new Date();
  let stored = { url, title: old ? old.title : "", saved: current.toISOString() };
  await setRecord(nodi.data, key, stored, call);

  let title = "";
  try {
    title = await fetchTitle(url, nodi, call, options.fetchTimeoutMS === undefined ? TITLE_TIMEOUT_MS : options.fetchTimeoutMS);
  } catch (err) {
    title = "";
  }
  if (title) {
    const latest = parseRecord(await nodi.data.get(key, call));
    if (latest) {
      const updated = { url: latest.url, title, saved: latest.saved };
      try {
        await nodi.data.set(key, updated, call);
        stored = updated;
      } catch (err) {
        if (err.code !== "too_large") throw err;
      }
    }
  }
  return stored;
}

export async function removeLink(input, call, nodi) {
  const url = normalizeURL(input && input.url);
  const digest = await nodi.hash("sha256", encoder.encode(url), call);
  const key = linkKey(digest);
  if ((await nodi.data.get(key, call)) === undefined) return { removed: false };
  await nodi.data.remove(key, call);
  return { removed: true };
}
