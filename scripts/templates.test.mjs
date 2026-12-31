import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import test from 'node:test';

const root = join(import.meta.dirname, '..', 'templates');
const templates = JSON.parse(readFileSync(join(root, 'index.json')));
const plugin = 'sea-glass';
const render = text => text.replaceAll('{{account}}', 'acme')
  .replaceAll('{{plugin}}', plugin).replaceAll('{{name}}', 'Sea Glass');

test('the catalog lists each template once', () => {
  const folders = readdirSync(root, { withFileTypes: true })
    .filter(entry => entry.isDirectory() && entry.name !== 'shared').map(entry => entry.name);
  assert.deepEqual(templates.map(t => t.name).sort(), folders.sort());
  assert.deepEqual(templates.filter(t => t.optionalWindow?.length).map(t => t.name).sort(),
    ['go', 'javascript', 'native']);
});

for (const template of templates) {
  checkTemplate(template, false);
  if (template.optionalWindow?.length) checkTemplate(template, true);
}

function checkTemplate(template, omitWindow) {
  test(`build and pack ${template.name}${omitWindow ? ' without a window' : ''}`, t => {
    const cwd = mkdtempSync(join(tmpdir(), 'nodi-template-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const groups = omitWindow ? template.shared : template.shared.concat(template.optionalWindow ?? []);
    const sources = [...groups.map(group => join(root, 'shared', group)), join(root, template.name)];
    for (const source of sources) {
      for (const entry of readdirSync(source, { recursive: true, withFileTypes: true })) {
        if (entry.isDirectory()) continue;
        const dir = relative(source, entry.parentPath).split(/[\\/]/);
        if (dir[0] === 'plugin') dir[0] = plugin;
        const file = join(cwd, ...dir, entry.name);
        mkdirSync(dirname(file), { recursive: true });
        const text = render(readFileSync(join(entry.parentPath, entry.name), 'utf8'));
        assert.doesNotMatch(text, /{{.*}}/);
        writeFileSync(file, text, { flag: 'wx' });
      }
    }
    const file = join(cwd, plugin, 'manifest.json');
    const manifest = JSON.parse(readFileSync(file));
    assert.equal(manifest.id, 'acme.' + plugin);
    assert.equal(manifest.name, 'Sea Glass');
    const commands = template.commands.map(render);
    if (template.optionalWindow) assert.ok(manifest.windows.main);
    if (omitWindow) {
      manifest.windows = {};
      writeFileSync(file, JSON.stringify(manifest));
      const files = readdirSync(join(cwd, plugin));
      for (const page of ['index.html', 'style.css', 'main.js']) assert.ok(!files.includes(page));
      const readme = readFileSync(join(cwd, plugin, 'README.md'), 'utf8');
      assert.doesNotMatch([readme, manifest.description, ...commands].join('\n'), /window|button|click/i);
      assert.ok(readme.includes(`nodi call . plugin.${manifest.id}@1 greet`));
      assert.ok(manifest.backend.operations.greet);
    }
    assert.equal(commands[0], 'cd ' + plugin);
    assert.equal(commands.at(-1), 'nodi plugin dev ' + plugin);
    if (commands.includes('go run build.go')) {
      execFileSync('go', ['run', 'build.go'], { cwd });
    }
    execFileSync('nodi', ['plugin', 'pack', plugin], { cwd });
  });
}
