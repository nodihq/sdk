import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(dirname(fileURLToPath(import.meta.url))));
const EXAMPLE_DIR = join(ROOT, 'examples', 'default-theme');
const MANIFEST_PATH = join(EXAMPLE_DIR, 'manifest.json');
const DOC_PATH = join(ROOT, 'docs', 'theme-tokens.md');

function parseDocTokens(markdown) {
  const names = [];
  for (const line of markdown.split('\n')) {
    const match = /^\|\s*`([a-z0-9-]+)`\s*\|/.exec(line);
    if (match) names.push(match[1]);
  }
  return names;
}

test('default themes, schema and documentation list the same complete token set', () => {
  const manifest = JSON.parse(readFileSync(MANIFEST_PATH, 'utf8'));
  const doc = readFileSync(DOC_PATH, 'utf8');
  const schema = JSON.parse(readFileSync(join(ROOT, 'schema', 'theme.json'), 'utf8'));

  const docTokens = parseDocTokens(doc);
  assert.ok(docTokens.length > 0, 'theme-tokens.md must list tokens');
  assert.equal(new Set(docTokens).size, docTokens.length, 'theme-tokens.md must not duplicate tokens');
  const values = schema.properties.values;
  assert.equal(values.additionalProperties, false);
  assert.deepEqual(Object.keys(values.properties).sort(), [...docTokens].sort());
  for (const name of docTokens) {
    assert.ok(values.properties[name].description, `missing description for ${name}`);
  }

  assert.deepEqual(manifest.themes, {
    light: [{ id: 'light', name: 'Default Light', file: 'themes/light.json' }],
    dark: [{ id: 'dark', name: 'Default Dark', file: 'themes/dark.json' }],
  });

  const lightTheme = JSON.parse(readFileSync(join(EXAMPLE_DIR, manifest.themes.light[0].file), 'utf8'));
  const darkTheme = JSON.parse(readFileSync(join(EXAMPLE_DIR, manifest.themes.dark[0].file), 'utf8'));

  for (const [mode, theme] of [['light', lightTheme], ['dark', darkTheme]]) {
    assert.equal(Object.hasOwn(theme, 'name'), false, `${mode} theme file must not include name`);
    assert.equal(Object.hasOwn(theme, 'mode'), false, `${mode} theme file must not include mode`);
    assert.ok(theme.values && typeof theme.values === 'object', `${mode} theme file must include values`);
  }

  const lightTokens = Object.keys(lightTheme.values);
  const darkTokens = Object.keys(darkTheme.values);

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
    ['light', lightTheme.values],
    ['dark', darkTheme.values],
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
