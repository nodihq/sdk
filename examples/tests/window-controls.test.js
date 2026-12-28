import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeWindow } from '../window-controls/ui/model.js';

test('Window Controls displays the SDK snapshot with desktop bounds', () => {
  const bounds = { x: -20, y: 24, width: 400, height: 280 };
  assert.equal(describeWindow({ frame: 'none', state: 'left', onTop: true, bounds }),
    'none · left · on top · -20, 24 · 400 × 280');
  assert.equal(describeWindow({ frame: 'borderless', state: 'top-left', onTop: false, bounds }),
    'borderless · top-left · -20, 24 · 400 × 280');
  assert.equal(describeWindow({ frame: 'default', state: 'minimized', onTop: false, bounds }),
    'default · minimized · -20, 24 · 400 × 280');
});
