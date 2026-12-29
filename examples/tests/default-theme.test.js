import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const MANIFEST_PATH = join(ROOT, 'examples', 'default-theme', 'manifest.json');
const DOC_PATH = join(ROOT, 'docs', 'theme-tokens.md');

function parseDocTokens(markdown) {
  const names = [];
  for (const line of markdown.split('\n')) {
    const match = /^\|\s*`([a-z0-9-]+)`\s*\|/.exec(line);
    if (match) names.push(match[1]);
  }
  return names;
}

test('default-theme manifest and theme-tokens.md list the same complete token set', () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const doc = readFileSync(DOC_PATH, 'utf8');

  const docTokens = parseDocTokens(doc);
  assert.ok(docTokens.length > 0, 'theme-tokens.md must list tokens');
  assert.equal(new Set(docTokens).size, docTokens.length, 'theme-tokens.md must not duplicate tokens');

  assert.ok(manifest.themes?.light?.values, 'default-theme must include a light theme');
  assert.ok(manifest.themes?.dark?.values, 'default-theme must include a dark theme');
  assert.equal(manifest.themes.light.mode, 'light');
  assert.equal(manifest.themes.dark.mode, 'dark');

  const lightTokens = Object.keys(manifest.themes.light.values);
  const darkTokens = Object.keys(manifest.themes.dark.values);

  assert.deepEqual(
    [...lightTokens].sort(),
    [...docTokens].sort(),
    'light theme tokens must match docs/theme-tokens.md',
  );
  assert.deepEqual(
    [...darkTokens].sort(),
    [...docTokens].sort(),
    'dark theme tokens must match docs/theme-tokens.md',
  );

  // Neither mode should retain unsplit light-dark() wrappers.
  for (const [mode, values] of [
    ['light', manifest.themes.light.values],
    ['dark', manifest.themes.dark.values],
  ]) {
    for (const [name, val] of Object.entries(values)) {
      if (typeof val === 'string') {
        assert.ok(
          !val.includes('light-dark('),
          `${mode} token "${name}" should split light-dark() instead of keeping "${val}"`,
        );
      }
    }
  }
});
