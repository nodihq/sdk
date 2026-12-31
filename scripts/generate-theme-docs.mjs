#!/usr/bin/env node
// Generates schema/theme.json, docs/theme-tokens.md, examples/default-theme/manifest.json,
// examples/default-theme/themes/light.json, and examples/default-theme/themes/dark.json
// from Nodi's web/sdk/tokens.json registry.
//
// Usage: node scripts/generate-theme-docs.mjs /path/to/nodi/web/sdk/tokens.json

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
const SCHEMA_DIR = join(ROOT, 'schema');
const SCHEMA_URL = 'https://raw.githubusercontent.com/nodihq/sdk/main/schema/';
const DOC_PATH = join(ROOT, 'docs', 'theme-tokens.md');
const EXAMPLE_DIR = join(ROOT, 'examples', 'default-theme');
const MANIFEST_PATH = join(EXAMPLE_DIR, 'manifest.json');
const THEMES_DIR = join(EXAMPLE_DIR, 'themes');
const LIGHT_THEME_PATH = join(THEMES_DIR, 'light.json');
const DARK_THEME_PATH = join(THEMES_DIR, 'dark.json');

const SECTIONS = [
  {
    id: 'base-colors',
    title: 'Base colors and states',
    intro: 'Core palette tokens. Many component tokens reference these through `var()`, so changing them updates most of the interface.',
    match: (name) =>
      [
        'surface',
        'surface-subtle',
        'surface-hover',
        'surface-active',
        'border',
        'text',
        'text-secondary',
        'accent',
        'on-accent',
        'danger',
        'on-danger',
        'positive',
        'caution',
        'focus',
        'focus-ring',
        'focus-ring-width',
        'focus-ring-offset',
        'disabled-opacity',
        'selection-background',
        'selection-text',
      ].includes(name),
  },
  {
    id: 'shadows-radii-spacing',
    title: 'Shadows, radii and spacing',
    intro: 'Shared elevation shadows, corner radii and spacing steps.',
    match: (name) =>
      name.startsWith('shadow-') || name.startsWith('radius-') || name.startsWith('space-'),
  },
  {
    id: 'typography-motion',
    title: 'Typography and motion',
    intro: 'Font stacks, text sizes, font weights and transition timing. Durations become zero with Animations set to Off or when the system requests reduced motion.',
    match: (name) =>
      name === 'font' ||
      name === 'font-mono' ||
      name.startsWith('text-') ||
      name.startsWith('weight-') ||
      name === 'motion-fast' ||
      name === 'motion' ||
      name === 'ease',
  },
  {
    id: 'scrollbars',
    title: 'Scrollbars',
    intro: 'Thin scrollbars shared by the panel, built-in apps and SDK components.',
    match: (name) => name.startsWith('scrollbar-'),
  },
  {
    id: 'controls',
    title: 'Shared controls',
    intro: 'Shared defaults for buttons, inputs and selects.',
    match: (name) => name.startsWith('control-'),
  },
  {
    id: 'buttons',
    title: 'Buttons',
    intro: 'Default, primary, danger, plain and icon button appearance.',
    match: (name) => name.startsWith('button-'),
  },
  {
    id: 'inputs',
    title: 'Inputs',
    intro: 'Text fields, selects, cascaders, date/time fields and textareas.',
    match: (name) => name.startsWith('input-'),
  },
  {
    id: 'toggles-ranges-segments',
    title: 'Switches, checkboxes, sliders, progress and segmented controls',
    intro: 'Interactive form controls and progress bars.',
    match: (name) =>
      name.startsWith('switch-') ||
      name.startsWith('checkbox-') ||
      name.startsWith('slider-') ||
      name.startsWith('progress-') ||
      name.startsWith('segmented-'),
  },
  {
    id: 'rows-tabs',
    title: 'Rows and in-app tabs',
    intro: 'List, tree and sidebar navigation rows (`row-*`) and in-app `<ui-tabs>` strips (`tabs-*`). The selected `<ui-nav-item>` uses `text` on `surface`. Window tab bars use `tab-*` below.',
    match: (name) => name.startsWith('row-') || name.startsWith('tabs-'),
  },
  {
    id: 'containers-feedback',
    title: 'Groups, dialogs, badges, banners and status',
    intro: 'Cards, modal dialogs, status dots, badges and banners.',
    match: (name) =>
      name.startsWith('group-') ||
      name.startsWith('dialog-') ||
      name.startsWith('badge-') ||
      name.startsWith('banner-') ||
      name.startsWith('status-'),
  },
  {
    id: 'titlebar',
    title: 'Title bar',
    intro: 'The panel and `<ui-titlebar>` treat `titlebar-padding` as a minimum horizontal inset. They keep at least 8 px on each side and allow extra room for large window corners. User choices in Settings override `titlebar-buttons` and `titlebar-title`.',
    match: (name) =>
      [
        'titlebar-height',
        'titlebar-background',
        'titlebar-background-selected',
        'titlebar-text',
        'titlebar-text-selected',
        'titlebar-border',
        'titlebar-border-selected',
        'titlebar-font',
        'titlebar-text-size',
        'titlebar-weight',
        'titlebar-padding',
        'titlebar-icon-size',
        'titlebar-buttons',
        'titlebar-title',
        'titlebar-icon',
        'titlebar-controls',
      ].includes(name),
  },
  {
    id: 'titlebar-buttons',
    title: 'Title bar buttons',
    intro: 'Shared and per-button styles for Minimize, Maximize and Close.',
    match: (name) =>
      name.startsWith('titlebar-control-') ||
      name.startsWith('titlebar-minimize-') ||
      name.startsWith('titlebar-maximize-') ||
      name.startsWith('titlebar-close-'),
  },
  {
    id: 'windows',
    title: 'Windows and snapping',
    intro: 'Window frames, borders, shadows, backdrop blur and snap previews.',
    match: (name) => name.startsWith('window-') || name.startsWith('snap-preview-'),
  },
  {
    id: 'window-tabs',
    title: 'Window tab bar',
    intro: 'Grouped window tab bar below the title bar.',
    match: (name) => name.startsWith('tab-'),
  },
  {
    id: 'desktop-launcher',
    title: 'Desktop and launcher button',
    intro: 'Desktop canvas color, floating launcher button and unread indicator.',
    match: (name) =>
      name === 'desktop-background' ||
      name.startsWith('launcher-') ||
      name.startsWith('unread-'),
  },
  {
    id: 'launcher-overlay',
    title: 'Full-screen launcher',
    intro: 'Full-screen app grid overlay and search field.',
    match: (name) => name.startsWith('launchpad-'),
  },
  {
    id: 'menus',
    title: 'Menus and pickers',
    intro: 'Context menus, app menus and picker popovers.',
    match: (name) => name.startsWith('menu-'),
  },
  {
    id: 'notices-toasts-tooltips',
    title: 'Notices, toasts and tooltips',
    intro: 'Desktop notification cards (`notice-*`), in-window notice bars (`toast-*`) and drag/tooltip overlays (`tooltip-*`).',
    match: (name) =>
      name.startsWith('notice-') || name.startsWith('toast-') || name.startsWith('tooltip-'),
  },
  {
    id: 'wires-ports',
    title: 'Wires and ports',
    intro: 'Connection wires, minimized wire labels and port dots. Wire colors themselves are chosen per connection and do not come from themes.',
    match: (name) => name.startsWith('wire-') || name.startsWith('port-'),
  },
];

function findClosingParen(str, openIdx) {
  let depth = 0;
  let quote = '';
  for (let i = openIdx; i < str.length; i += 1) {
    const ch = str[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth += 1;
    else if (ch === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

function splitTopLevelArgs(inner) {
  const parts = [];
  let depth = 0;
  let quote = '';
  let start = 0;
  for (let i = 0; i < inner.length; i += 1) {
    const ch = inner[i];
    if (quote) {
      if (ch === '\\') i += 1;
      else if (ch === quote) quote = '';
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    else if (ch === '(') depth += 1;
    else if (ch === ')') depth -= 1;
    else if (ch === ',' && depth === 0) {
      parts.push(inner.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(inner.slice(start).trim());
  return parts;
}

/**
 * Splits `light-dark(a, b)` calls into `a` (light) or `b` (dark) while keeping
 * every `var(--...)` reference verbatim.
 */
function pickModeValue(raw, mode) {
  if (typeof raw !== 'string') return raw;
  let out = '';
  let idx = 0;
  while (idx < raw.length) {
    const pos = raw.indexOf('light-dark(', idx);
    if (pos === -1) {
      out += raw.slice(idx);
      break;
    }
    if (pos > 0 && /[a-zA-Z0-9_-]/.test(raw[pos - 1])) {
      out += raw.slice(idx, pos + 11);
      idx = pos + 11;
      continue;
    }
    const openIdx = pos + 10;
    const closeIdx = findClosingParen(raw, openIdx);
    if (closeIdx === -1) {
      throw new Error(`Unbalanced light-dark() in "${raw}"`);
    }
    out += raw.slice(idx, pos);
    const args = splitTopLevelArgs(raw.slice(openIdx + 1, closeIdx));
    if (args.length !== 2) {
      throw new Error(`Expected 2 arguments in light-dark() in "${raw}"`);
    }
    out += pickModeValue(mode === 'light' ? args[0] : args[1], mode);
    idx = closeIdx + 1;
  }
  return out;
}

function escapeCell(text) {
  return String(text).replace(/\|/g, '\\|');
}

function formatCodeCell(value) {
  const str = typeof value === 'string' ? value : JSON.stringify(value);
  return `\`${escapeCell(str)}\``;
}

function formatTypeCell(spec) {
  if (spec.type === 'length') return '`length` (px)';
  if (spec.type === 'time') return '`time` (ms)';
  return `\`${spec.type}\``;
}

function formatAboutCell(spec) {
  const notes = [];
  if (Array.isArray(spec.values) && spec.values.length > 0) {
    notes.push(`Values: ${spec.values.map((v) => `\`${v}\``).join(', ')}`);
  }
  if (spec.scale) {
    notes.push('scales with font size');
  }
  if (spec.min !== undefined || spec.max !== undefined) {
    const unit = spec.type === 'length' ? ' px' : spec.type === 'time' ? ' ms' : '';
    notes.push(`range ${spec.min ?? '–'}–${spec.max ?? '–'}${unit}`);
  }
  const base = escapeCell(spec.about);
  if (notes.length === 0) return base;
  return `${base}. ${notes.join('; ')}.`;
}

function groupTokens(tokens) {
  const groups = SECTIONS.map((section) => ({ ...section, entries: [] }));
  const unmatched = [];
  for (const [name, spec] of Object.entries(tokens)) {
    const target = groups.find((section) => section.match(name));
    if (!target) {
      unmatched.push(name);
    } else {
      target.entries.push([name, spec]);
    }
  }
  if (unmatched.length > 0) {
    throw new Error(`Unclassified tokens: ${unmatched.join(', ')}`);
  }
  const empty = groups.filter((g) => g.entries.length === 0);
  if (empty.length > 0) {
    throw new Error(`Empty sections: ${empty.map((g) => g.id).join(', ')}`);
  }
  return groups;
}

function generateDocs(tokens, groups) {
  const count = Object.keys(tokens).length;
  const lines = [
    '<!-- Generated by scripts/generate-theme-docs.mjs from web/sdk/tokens.json. Do not edit by hand. -->',
    '',
    '# Theme tokens',
    '',
    `This reference lists all ${count} theme tokens supported by Nodi. Use a token name without the leading \`--\` inside a theme file's \`values\` object (for example, in \`themes/light.json\`). CSS custom properties in app pages and style sheets use the same name with \`--\` (for example, \`accent\` becomes \`--accent\`).`,
    '',
    'See [Themes](themes.md) for how to write, test and package a theme, and [Default Theme](../examples/default-theme/README.md) for a complete example package containing every token below.',
    '',
    '- `length` values are numbers in CSS pixels (`38` becomes `38px`).',
    '- `time` values are numbers in milliseconds (`120` becomes `120ms`).',
    '- `number` values are unitless numbers (opacity, font weight, brightness multiplier).',
    '- `choice`, `flag` and `list` tokens are read by the Control Panel and do not become CSS variables.',
    '- Defaults shown as `var(--name)` inherit from that token unless you set them explicitly.',
    '',
    '## Appearance overrides',
    '',
    'A user choice in [Appearance](themes.md#user-settings-take-priority) overrides theme and panel values for the tokens below. Choosing **Theme** releases the override.',
    '',
  ];
  const styles = { accent: 'Accent color', corners: 'Corners', shadows: 'Shadows' };
  for (const [style, label] of Object.entries(styles)) {
    const names = Object.keys(tokens).filter(name => tokens[name].style === style);
    lines.push(`- **${label}** — ${names.map(formatCodeCell).join(', ')}.`);
  }
  lines.push(
    '- **Animations** — `motion-fast`, `motion`.',
    '',
    'Shadows that default to `none` are overridden only by **Shadows → None**.',
    '',
    '## Sections',
    '',
  );

  for (const group of groups) {
    const slug = group.title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .trim()
      .replace(/\s+/g, '-');
    lines.push(`- [${group.title}](#${slug}) (${group.entries.length})`);
  }

  for (const group of groups) {
    lines.push('', `## ${group.title}`, '', group.intro, '');
    lines.push('| Token | Type | Light default | Dark default | Description |');
    lines.push('|---|---|---|---|---|');
    for (const [name, spec] of group.entries) {
      const lightVal = pickModeValue(spec.default, 'light');
      const darkVal = pickModeValue(spec.default, 'dark');
      lines.push(
        `| \`${name}\` | ${formatTypeCell(spec)} | ${formatCodeCell(lightVal)} | ${formatCodeCell(darkVal)} | ${formatAboutCell(spec)} |`,
      );
    }
  }

  lines.push('');
  return lines.join('\n');
}

function generateDefaultThemeFiles(tokens) {
  const lightValues = {};
  const darkValues = {};

  for (const [name, spec] of Object.entries(tokens)) {
    lightValues[name] = pickModeValue(spec.default, 'light');
    darkValues[name] = pickModeValue(spec.default, 'dark');
  }

  const manifest = {
    $schema: SCHEMA_URL + 'manifest.json',
    schema: 1,
    id: 'example.default-theme',
    name: 'Default Theme',
    description: 'Complete reference theme package with every default Nodi theme token.',
    version: '1.0.0',
    icon: 'icon.svg',
    windows: {},
    backend: null,
    permissions: {
      devices: false,
      internet: false,
      systemAccess: 'none',
      capabilities: [],
    },
    themes: {
      light: [
        { id: 'light', name: 'Default Light', file: 'themes/light.json' },
      ],
      dark: [
        { id: 'dark', name: 'Default Dark', file: 'themes/dark.json' },
      ],
    },
  };

  return {
    manifest: JSON.stringify(manifest, null, 2) + '\n',
    light: JSON.stringify({ $schema: SCHEMA_URL + 'theme.json', values: lightValues }, null, 2) + '\n',
    dark: JSON.stringify({ $schema: SCHEMA_URL + 'theme.json', values: darkValues }, null, 2) + '\n',
  };
}

function tokenSchema(spec) {
  switch (spec.type) {
    case 'choice':
      return { enum: spec.values };
    case 'list':
      return { type: 'array', uniqueItems: true, items: { enum: spec.values } };
    case 'flag':
      return { type: 'boolean' };
    case 'length':
    case 'time':
    case 'number':
      return { $ref: '#/definitions/number' };
    case 'font':
      return { $ref: '#/definitions/fontValue' };
    case 'color':
    case 'shadow':
    case 'easing':
      return { $ref: '#/definitions/cssValue' };
    default:
      throw new Error('Unknown token type ' + spec.type);
  }
}

function generateThemeSchema(tokens) {
  const values = {};
  const units = { length: ' (px)', time: ' (ms)' };
  for (const [name, spec] of Object.entries(tokens)) {
    const description = spec.about + (units[spec.type] ?? '');
    const schema = tokenSchema(spec);
    // Keep the description on the property, even in editors that ignore siblings of $ref.
    values[name] = schema.$ref ? { description, allOf: [schema] } : { description, ...schema };
  }

  const asset = extensions => ({
    allOf: [{ $ref: '#/definitions/path' }, { pattern: '\\.(' + extensions + ')$' }],
  });
  const offset = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
  const weight = '0*([1-9][0-9]{0,2}(\\.[0-9]+)?|1000(\\.0+)?)';
  const cursors = ['default', 'pointer', 'text', 'grab', 'grabbing', 'not-allowed',
    'ew-resize', 'ns-resize', 'nesw-resize', 'nwse-resize', 'col-resize'];
  return {
    $schema: 'http://json-schema.org/draft-07/schema#',
    $comment: 'Generated by scripts/generate-theme-docs.mjs from web/sdk/tokens.json. Do not edit.',
    title: 'Nodi theme',
    type: 'object',
    additionalProperties: false,
    properties: {
      $schema: { type: 'string' },
      values: { type: 'object', additionalProperties: false, properties: values },
      icons: {
        type: 'object',
        propertyNames: { pattern: '^[a-z]([a-z0-9-]*[a-z0-9])?$', maxLength: 64 },
        additionalProperties: asset('svg'),
      },
      apps: {
        type: 'object',
        propertyNames: { pattern: '^[a-z0-9][a-z0-9-]*(\\.[a-z][a-z0-9-]*)*$', maxLength: 64 },
        additionalProperties: asset('svg|png|webp'),
      },
      cursors: {
        type: 'object', additionalProperties: false,
        properties: Object.fromEntries(cursors.map(name => [name, { $ref: '#/definitions/cursor' }])),
      },
      fonts: {
        type: 'array',
        items: {
          type: 'object', additionalProperties: false, required: ['family', 'file'],
          properties: {
            family: {
              type: 'string', minLength: 1, maxLength: 100,
              pattern: '^(?! |.* $|.*/\\*)[^"\'\\\\;{}@!<\\x00-\\x1f\\x7f-\\x9f]+$',
            },
            file: asset('woff2'),
            weight: { type: 'string', pattern: '^(normal|bold|' + weight + '( ' + weight + ')?)$' },
            style: { enum: ['normal', 'italic', 'oblique'] },
          },
        },
      },
      wallpaper: {
        type: 'object', additionalProperties: false, required: ['image'],
        properties: {
          image: asset('svg|png|webp|jpg|jpeg'),
          fit: { enum: ['fill', 'fit', 'stretch', 'center', 'tile'] },
        },
      },
    },
    definitions: {
      number: {
        anyOf: [
          { type: 'number' },
          { type: 'string', pattern: '^ *var\\( *--[a-z0-9]([a-z0-9-]*[a-z0-9])? *\\) *$' },
        ],
      },
      cssValue: {
        type: 'string', maxLength: 1024,
        pattern: '^(?! *$|.*(?:url\\(|/\\*|[\\\\;{}@!<"\']))[ -~]+$',
      },
      fontValue: {
        type: 'string', maxLength: 1024,
        pattern: '^(?! *$|.*/\\*)[^\\\\;{}@!<\\x00-\\x1f\\x7f-\\x9f]+$',
      },
      path: {
        type: 'string', maxLength: 180,
        pattern: '^(?![Nn][Aa][Tt][Ii][Vv][Ee]/|__MACOSX/)(?!.*[. ]/)(?!.*(?:^|/)\\.)[^/\\\\:<>"|?*#\\x00-\\x1f\\x7f-\\x9f]+(?:/[^/\\\\:<>"|?*#\\x00-\\x1f\\x7f-\\x9f]+)*$',
      },
      cursor: {
        type: 'object', additionalProperties: false, required: ['image'],
        properties: { image: asset('svg|png'), x: offset, y: offset },
      },
    },
  };
}

function main() {
  const tokensPath = process.argv[2];
  if (!tokensPath) {
    console.error('Usage: node scripts/generate-theme-docs.mjs <path-to-tokens.json>');
    process.exit(1);
  }
  const absPath = resolve(tokensPath);
  const tokens = JSON.parse(readFileSync(absPath, 'utf8'));
  const groups = groupTokens(tokens);
  const files = generateDefaultThemeFiles(tokens);

  mkdirSync(SCHEMA_DIR, { recursive: true });
  const schemaPath = join(SCHEMA_DIR, 'theme.json');
  writeFileSync(schemaPath, JSON.stringify(generateThemeSchema(tokens), null, 2) + '\n');
  mkdirSync(THEMES_DIR, { recursive: true });
  writeFileSync(DOC_PATH, generateDocs(tokens, groups));
  writeFileSync(MANIFEST_PATH, files.manifest);
  writeFileSync(LIGHT_THEME_PATH, files.light);
  writeFileSync(DARK_THEME_PATH, files.dark);

  console.log(`Generated ${schemaPath}, ${DOC_PATH}, ${MANIFEST_PATH}, ${LIGHT_THEME_PATH}, and ${DARK_THEME_PATH} (${Object.keys(tokens).length} tokens).`);
}

main();
