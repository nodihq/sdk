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
});

for (const template of templates) {
  test(`build and pack ${template.name}`, t => {
    const cwd = mkdtempSync(join(tmpdir(), 'nodi-template-'));
    t.after(() => rmSync(cwd, { recursive: true, force: true }));
    const sources = [...template.shared.map(group => join(root, 'shared', group)), join(root, template.name)];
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
    const manifest = JSON.parse(readFileSync(join(cwd, plugin, 'manifest.json')));
    assert.equal(manifest.id, 'acme.' + plugin);
    assert.equal(manifest.name, 'Sea Glass');
    const commands = template.commands.map(render);
    assert.equal(commands[0], 'cd ' + plugin);
    assert.equal(commands.at(-1), 'nodi plugin dev ' + plugin);
    if (commands.includes('go run build.go')) {
      execFileSync('go', ['run', 'build.go'], { cwd });
    }
    execFileSync('nodi', ['plugin', 'pack', plugin], { cwd });
  });
}
