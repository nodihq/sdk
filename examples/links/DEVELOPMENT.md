# Saved Links

`examples.links` saves web addresses and their page titles in `nodi.data`, so every device sees the
same list. The window reads `nodi.data` directly and calls `add` and `remove`.

Permission: `internet`.

## Operations

### `add`

Input `{ "url": "https://example.com/page" }`. The address must use `http` or `https` and has at most
2048 bytes as UTF-8 after normalization. Output:

```json
{ "url": "https://example.com/page", "title": "Example page", "saved": "2026-12-26T10:00:00.000Z" }
```

`add` stores the link, then fetches the page and fills in the title if one is found. Fetching and
reading the page has a timeout of 8 seconds. A failed fetch, a timeout, a non-HTML response, a non-UTF-8
response or a missing `<title>` does not fail the call: the title stays `""`, or the title already
stored for that address remains. Only the first 256 KiB of the page are read. The charset comes from
the `Content-Type` header, else a byte order mark, else the first `<meta>` charset in the first
1024 bytes; only UTF-8 is decoded, and undeclared bytes must be valid UTF-8. The title has basic
HTML entities decoded, whitespace collapsed and at most 200 bytes. Adding an address that is
already stored updates it and moves it to the front.

### `remove`

Input `{ "url": "https://example.com/page" }`. Output `{ "removed": true }`, or `{ "removed": false }`
if no such address is stored. The address is normalized the same way as in `add`.

An invalid address or one with another scheme fails with `Only http and https links can be saved.`
An address over 2048 bytes fails with `The link is too long.` If `nodi.data` has no room, the call
fails with `There is no room for more links. Remove some first.`

## Data in `nodi.data`

Each link is one key `link.<hex>`, where `<hex>` is the lowercase SHA-256 of the normalized address
as UTF-8. There are no other keys. A deterministic key means the same address is never duplicated
and removing and adding it again reuses its key instead of leaving an extra removed record.

Each value is an object:

```json
{ "url": "https://example.com/page", "title": "Example page", "saved": "2026-12-26T10:00:00.000Z" }
```

- `url` is the normalized absolute address (`URL.href`) with scheme `http` or `https`, at most 2048
  bytes. The window sorts links by `saved`, newest first, and shows `title`, or `url` when `title` is
  empty.
- `saved` is the UTC time of the last `add`, in RFC 3339 with milliseconds.
- Every network member may write `nodi.data`, so the window treats every key and value as untrusted:
  it ignores malformed records, shows `url` and `title` as text only, and checks that `url` has scheme
  `http` or `https` again before opening it. It refreshes on `nodi.data.subscribe`.

`nodi.data` allows 1000 keys, 256 KiB per value and 1 MiB in total. The layout also remembers removed
keys for 90 days, up to 2000 records. Keys are derived from the address, so re-adding a removed
address reuses its record; distinct removed addresses still count toward the limit.

## Pack and test

```sh
node --test examples/tests/links.test.js
nodi plugin pack examples/links -o links-1.0.0.zip
```
