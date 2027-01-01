import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { describe, it } from "node:test";
import { ErrorCode } from "./sdk.js";

const {
  MAX_READ_BYTES,
  MAX_TITLE_BYTES,
  TITLE_TIMEOUT_MS,
  addLink,
  extractTitle,
  linkKey,
  normalizeURL,
  removeLink,
} = await import("../links/backend/links.js");

const encoder = new TextEncoder();

function bytes(text) {
  return encoder.encode(text);
}

function fakeNodi({ fetchImpl, setError } = {}) {
  const store = new Map();
  const calls = { fetch: 0, hash: 0, get: 0, set: 0, remove: 0 };
  const nodi = {
    data: {
      async get(key, call) {
        calls.get++;
        assert.ok(call);
        return store.has(key) ? structuredClone(store.get(key)) : undefined;
      },
      async set(key, value, call) {
        calls.set++;
        assert.ok(call);
        if (setError) throw setError;
        store.set(key, structuredClone(value));
      },
      async remove(key, call) {
        calls.remove++;
        assert.ok(call);
        store.delete(key);
      },
    },
    async hash(algorithm, input, call) {
      calls.hash++;
      assert.equal(algorithm, "sha256");
      assert.ok(call);
      return new Uint8Array(createHash("sha256").update(input).digest());
    },
    async fetch(url, options, call) {
      calls.fetch++;
      assert.ok(call);
      if (!fetchImpl) throw new Error("network failed");
      return fetchImpl(url, options, call);
    },
  };
  return { nodi, store, calls };
}

function page({ status = 200, headers = [["Content-Type", "text/html; charset=utf-8"]], chunks = [], close = () => {} } = {}) {
  let index = 0;
  return {
    status,
    headers,
    async read() {
      if (index >= chunks.length) return null;
      return chunks[index++];
    },
    close,
  };
}

const call = { caller: { device: "a", plugin: "" }, resource: "/", signal: {} };
/** Lets a title request start, then checks that it ends at the timeout and not before. */
async function addAfterTimeout(t, url, nodi, calls) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let ended = false;
  const adding = addLink({ url }, call, nodi, { now: fixedNow }).finally(() => { ended = true; });
  while (calls.fetch === 0) await new Promise(setImmediate);
  await new Promise(setImmediate);
  t.mock.timers.tick(TITLE_TIMEOUT_MS - 1);
  await new Promise(setImmediate);
  assert.equal(ended, false, "ended before the timeout");
  t.mock.timers.tick(1);
  return adding;
}

const fixedNow = () => new Date("2026-12-26T10:00:00.000Z");

describe("normalizeURL", () => {
  it("accepts http and https and returns the normalized address", () => {
    assert.equal(normalizeURL("https://Example.COM"), "https://example.com/");
    assert.equal(normalizeURL("http://example.com:80/a b"), "http://example.com/a%20b");
    assert.equal(normalizeURL("  https://example.com/x?y=1#z  "), "https://example.com/x?y=1#z");
  });

  it("rejects other schemes, invalid text and overlong addresses", () => {
    for (const value of ["", "example.com", "javascript:alert(1)", "ftp://example.com", "file:///etc/passwd", "mailto:user@example.com", "data:text/plain,hi", "https://", null, 42]) {
      assert.throws(() => normalizeURL(value), /Only http and https links can be saved\./, String(value));
    }
    const long = "https://example.com/" + "a".repeat(2048);
    assert.throws(() => normalizeURL(long), /The link is too long\./);
  });
});

describe("extractTitle", () => {
  it("reads UTF-8 with the charset from the header and decodes entities and whitespace", () => {
    const html = bytes("<html><head><meta charset='windows-1252'><title>  Hello &amp;\n World &#65;&#x42; </title></head></html>");
    assert.equal(extractTitle(html, [["Content-Type", "text/html; charset=UTF-8"]], false), "Hello & World AB");
  });

  it("uses the meta charset when the header has none", () => {
    assert.equal(extractTitle(bytes("<meta charset='utf-8'><title>Über</title>"), [], false), "Über");
    assert.equal(extractTitle(bytes("<meta charset='windows-1252'><title>Größe</title>"), [], false), "");
    assert.equal(extractTitle(bytes("<meta http-equiv='content-type' content='text/html; charset=latin1'><title>Hi</title>"), [], false), "");
    assert.equal(
      extractTitle(bytes("<meta http-equiv='content-type' content='text/html; charset=utf-8'><title>Hi</title>"), [], false),
      "Hi",
    );
  });

  it("rejects declared and undeclared non-UTF-8 bytes", () => {
    const latin1Title = Uint8Array.from([...bytes("<title>caf"), 0xe9, ...bytes("</title>")]);
    assert.equal(extractTitle(latin1Title, [], false), "");
    assert.equal(extractTitle(bytes("<title>café</title>"), [["Content-Type", "text/html; charset=iso-8859-1"]], false), "");
    assert.equal(extractTitle(Uint8Array.from([0xff, 0xfe, ...bytes("<title>Hi</title>")]), [], false), "");
    assert.equal(extractTitle(Uint8Array.from([0xef, 0xbb, 0xbf, ...bytes("<title>Hi</title>")]), [], false), "Hi");
    assert.equal(extractTitle(bytes("<title>café</title>"), [], false), "café");
  });

  it("returns no title when the page has none", () => {
    assert.equal(extractTitle(bytes("<title>Hi</title>"), [], false), "Hi");
    assert.equal(extractTitle(bytes("<body>no title</body>"), [], false), "");
  });

  it("handles a truncated tail and limits the title to 200 bytes", () => {
    const withTail = Uint8Array.from([...bytes("<title>ok</title>"), 0xc3]);
    assert.equal(extractTitle(withTail, [], true), "ok");
    assert.equal(extractTitle(withTail, [], false), "");
    assert.equal(extractTitle(Uint8Array.from([...bytes("<title>ok</title>"), 0xff]), [], true), "");
    const long = extractTitle(bytes(`<title>${"é".repeat(150)}</title>`), [], false);
    assert.equal(bytes(long).length, MAX_TITLE_BYTES);
    assert.equal(long, "é".repeat(100));
    assert.equal(extractTitle(bytes("<title>   </title>"), [], false), "");
  });
});

describe("addLink", () => {
  it("stores one deterministic record and fills in the fetched title", async () => {
    const { nodi, store, calls } = fakeNodi({
      fetchImpl: async () => page({ chunks: [bytes("<title>Example page</title>")] }),
    });
    const out = await addLink({ url: "https://Example.com/page" }, call, nodi, { now: fixedNow });
    assert.deepEqual(out, { url: "https://example.com/page", title: "Example page", saved: "2026-12-26T10:00:00.000Z" });
    const key = "link." + createHash("sha256").update("https://example.com/page").digest("hex");
    assert.deepEqual([...store.keys()], [key]);
    assert.equal(linkKey(new Uint8Array(createHash("sha256").update("https://example.com/page").digest())), key);
    assert.deepEqual(store.get(key), out);
    assert.equal(calls.fetch, 1);
  });

  it("does not duplicate an address, moves it to the front and keeps its title when the fetch fails", async () => {
    let fail = false;
    const { nodi, store } = fakeNodi({
      fetchImpl: async () => {
        if (fail) throw new Error("offline");
        return page({ chunks: [bytes("<title>First</title>")] });
      },
    });
    await addLink({ url: "https://example.com/a" }, call, nodi, { now: () => new Date("2026-12-26T10:00:00Z") });
    await addLink({ url: "https://example.com/b" }, call, nodi, { now: () => new Date("2026-12-26T10:01:00Z") });
    fail = true;
    const again = await addLink({ url: "HTTPS://EXAMPLE.COM/a" }, call, nodi, { now: () => new Date("2026-12-26T10:02:00Z") });
    assert.equal(store.size, 2);
    assert.deepEqual(again, { url: "https://example.com/a", title: "First", saved: "2026-12-26T10:02:00.000Z" });
  });

  it("succeeds without a title when the fetch fails, is not HTML or is not 2xx", async () => {
    const cases = [
      () => {
        throw new Error("offline");
      },
      async () => page({ headers: [["Content-Type", "application/json"]], chunks: [bytes('{"title":"no"}')] }),
      async () => page({ status: 404, chunks: [bytes("<title>Not found</title>")] }),
    ];
    for (let i = 0; i < cases.length; i++) {
      const { nodi, store } = fakeNodi({ fetchImpl: cases[i] });
      const out = await addLink({ url: `https://example.com/${i}` }, call, nodi, { now: fixedNow });
      assert.equal(out.title, "");
      assert.equal(store.size, 1);
    }
  });

  it("times out while waiting for the response and succeeds without a title", { timeout: 5000 }, async (t) => {
    const { nodi, store, calls } = fakeNodi({ fetchImpl: () => new Promise(() => {}) });
    const out = await addAfterTimeout(t, "https://example.com/silent", nodi, calls);
    assert.equal(out.title, "");
    assert.equal(store.size, 1);
  });

  it("times out during a body read, succeeds without a title and closes the response", { timeout: 5000 }, async (t) => {
    let closed = 0;
    const body = {
      status: 200,
      headers: [["Content-Type", "text/html"]],
      read: () => new Promise(() => {}),
      close: () => closed++,
    };
    const { nodi, store, calls } = fakeNodi({ fetchImpl: async () => body });
    const out = await addAfterTimeout(t, "https://example.com/stalled", nodi, calls);
    assert.equal(out.title, "");
    assert.equal(store.size, 1);
    assert.equal(closed, 1);
  });

  it("reads at most 256 KiB and closes the response early", async () => {
    assert.equal(MAX_READ_BYTES, 256 * 1024);
    let closed = 0;
    let reads = 0;
    const head = bytes("<title>Big</title>");
    const filler = new Uint8Array(256 * 1024);
    const body = page({ chunks: [head, filler, bytes("tail")], close: () => closed++ });
    const read = body.read;
    body.read = async () => {
      reads++;
      return read();
    };
    const { nodi } = fakeNodi({ fetchImpl: async () => body });
    const out = await addLink({ url: "https://example.com/big" }, call, nodi, { now: fixedNow });
    assert.equal(out.title, "Big");
    assert.equal(reads, 2);
    assert.equal(closed, 1);
  });

  it("passes on the code for a full data store and runs no fetch", async () => {
    const { nodi, store, calls } = fakeNodi({
      setError: Object.assign(new Error("too large"), { code: ErrorCode.TOO_LARGE }),
      fetchImpl: async () => page({ chunks: [bytes("<title>Hi</title>")] }),
    });
    await assert.rejects(addLink({ url: "https://example.com/" }, call, nodi), { code: ErrorCode.TOO_LARGE });
    assert.equal(store.size, 0);
    assert.equal(calls.fetch, 0);
  });

  it("rejects an invalid address before touching data or the network", async () => {
    const { nodi, store, calls } = fakeNodi();
    await assert.rejects(addLink({ url: "ftp://example.com/file" }, call, nodi), /Only http and https links can be saved\./);
    assert.equal(store.size, 0);
    assert.equal(calls.hash, 0);
    assert.equal(calls.fetch, 0);
    assert.equal(calls.set, 0);
  });

  it("replaces a malformed stored record with a valid one", async () => {
    const { nodi, store } = fakeNodi({ fetchImpl: async () => page({ chunks: [bytes("<title>Good</title>")] }) });
    const key = linkKey(new Uint8Array(createHash("sha256").update("https://example.com/bad").digest()));
    store.set(key, { url: "javascript:alert(1)", title: 7, saved: "yesterday" });
    const out = await addLink({ url: "https://example.com/bad" }, call, nodi, { now: fixedNow });
    assert.deepEqual(store.get(key), out);
    assert.equal(out.title, "Good");
  });

  it("keeps the stored link if adding its fetched title has no room", async () => {
    let sets = 0;
    let attemptedTitle;
    const { nodi, store } = fakeNodi({
      fetchImpl: async () => page({ chunks: [bytes("<title>New title</title>")] }),
    });
    const originalSet = nodi.data.set.bind(nodi.data);
    nodi.data.set = async (key, value, c) => {
      sets++;
      if (sets === 2) {
        attemptedTitle = value.title;
        throw Object.assign(new Error("too large"), { code: ErrorCode.TOO_LARGE });
      }
      return originalSet(key, value, c);
    };
    const out = await addLink({ url: "https://example.com/title" }, call, nodi, { now: fixedNow });
    assert.equal(sets, 2);
    assert.equal(attemptedTitle, "New title");
    assert.equal(out.title, "");
    assert.equal(store.size, 1);
    assert.equal(store.get([...store.keys()][0]).title, "");
  });
});

describe("removeLink", () => {
  it("removes a saved address and reports whether it was there", async () => {
    const { nodi, store } = fakeNodi({ fetchImpl: async () => page({ chunks: [bytes("<title>Hi</title>")] }) });
    await addLink({ url: "https://example.com/a" }, call, nodi, { now: fixedNow });
    assert.deepEqual(await removeLink({ url: "HTTPS://EXAMPLE.COM/a" }, call, nodi), { removed: true });
    assert.equal(store.size, 0);
    assert.deepEqual(await removeLink({ url: "https://example.com/a" }, call, nodi), { removed: false });
  });

  it("reuses the same key when an address is removed and added again", async () => {
    const { nodi, store } = fakeNodi({ fetchImpl: async () => page({ chunks: [bytes("<title>Hi</title>")] }) });
    await addLink({ url: "https://example.com/a" }, call, nodi, { now: fixedNow });
    const key = [...store.keys()][0];
    await removeLink({ url: "https://example.com/a" }, call, nodi);
    await addLink({ url: "https://example.com/a" }, call, nodi, { now: fixedNow });
    assert.deepEqual([...store.keys()], [key]);
  });

  it("rejects an invalid address before reading or removing data", async () => {
    const { nodi, store, calls } = fakeNodi();
    store.set("link.keep", { url: "https://example.com/", title: "", saved: "2026-12-26T10:00:00.000Z" });
    await assert.rejects(removeLink({ url: "javascript:alert(1)" }, call, nodi), /Only http and https links can be saved\./);
    assert.equal(store.size, 1);
    assert.equal(calls.hash, 0);
    assert.equal(calls.get, 0);
    assert.equal(calls.remove, 0);
  });
});
