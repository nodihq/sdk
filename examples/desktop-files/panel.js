export default function (panel) {
  if (panel.view !== 'desktop') return;
  const key = panel.plugin.id;
  let folder = JSON.parse(localStorage.getItem(key));
  const grid = document.createElement('div');
  grid.className = 'example-desktop-files';
  panel.desktop.addLayer().element.append(grid);
  function layout() {
    const { x, y, width, height } = panel.desktop.workArea;
    Object.assign(grid.style, {
      left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px',
    });
  }
  layout();
  panel.desktop.subscribe(layout);

  const settings = panel.settings.addPage({
    name: 'Desktop Files', icon: 'folder',
    async render(element) {
      const device = document.createElement('ui-select');
      const devices = await panel.devices.list();
      for (const item of devices) {
        device.append(new Option(item.name, item.id));
      }
      device.value = folder?.device ?? devices.find(item => item.self).id;
      const path = document.createElement('ui-input');
      path.value = folder?.path ?? '';
      path.placeholder = 'Home directory';
      for (const [label, control] of [['Device', device], ['Directory', path]]) {
        const field = document.createElement('ui-field');
        field.setAttribute('label', label);
        field.append(control);
        element.append(field);
      }
      const save = document.createElement('ui-button');
      save.textContent = 'Show on desktop';
      save.onclick = () => load({ device: device.value, path: path.value });
      element.append(save);
    },
  });

  const configure = () => panel.settings.open(settings);
  const refresh = () => load(folder);
  const report = error => panel.notices.show({ kind: 'error', text: error.message });
  const stops = [];
  icon('Choose folder', 'folder', configure).onclick = configure;

  function icon(name, symbol, open) {
    const button = document.createElement('button');
    const image = document.createElement('ui-icon');
    image.setAttribute('name', symbol);
    image.setAttribute('size', '30');
    button.title = name;
    button.append(image, name);
    button.ondblclick = open;
    button.oncontextmenu = event => {
      event.preventDefault();
      event.stopPropagation();
      panel.menus.open({
        x: event.clientX, y: event.clientY,
        items: [
          { label: 'Open', onClick: open },
          { label: 'Refresh folder', onClick: refresh, disabled: !folder },
          { label: 'Choose folder', onClick: configure },
        ],
      });
    };
    grid.append(button);
    return button;
  }

  function acceptDrops(button, to) {
    stops.push(panel.drag.target(button, {
      accepts: ['files/entries'],
      onOver: () => ({ copy: 'Copy to this folder' }),
      async onDrop({ value, from }) {
        if (from.app !== 'files' || !from.files) return;
        try {
          const { device, paths } = value;
          const copy = await panel.devices.copy({ from: { device, paths }, to });
          const result = await copy.done;
          if (result.failed || result.skipped) report(new Error('Some items were not copied.'));
          refresh();
        } catch (error) {
          report(error);
        }
      },
    }));
  }

  async function openFile(file) {
    try {
      const id = await panel.files.open({ open: [file] });
      if (!id) report(new Error('No app can open this file.'));
    } catch (error) {
      report(error);
    }
  }

  async function load({ device, path }, prompt = true) {
    try {
      const page = await panel.devices.call({
        device, capability: 'system.files', version: 1, operation: 'list', input: { path }, prompt,
      });
      folder = { device, path: page.path };
      localStorage.setItem(key, JSON.stringify(folder));
      for (const stop of stops.splice(0)) stop();
      grid.replaceChildren();
      const home = icon('Desktop folder', 'folder-open', () => panel.apps.openFolder(folder));
      acceptDrops(home, folder);
      const slash = page.path.startsWith('/') ? '/' : '\\';
      const base = page.path.endsWith(slash) ? page.path : page.path + slash;
      for (const { name, kind } of page.entries) {
        if (typeof name !== 'string' || !['file', 'dir'].includes(kind)) continue;
        const file = { device, path: base + name };
        const dir = kind === 'dir';
        const button = dir
          ? icon(name, 'folder', () => panel.apps.openFolder(file))
          : icon(name, 'file', () => openFile(file));
        if (dir) acceptDrops(button, file);
        stops.push(panel.drag.source(button, {
          onStart: () => ({
            type: 'files/entries', value: { device, paths: [file.path] },
            count: 1, label: name.slice(0, 100),
          }),
        }));
      }
    } catch (error) {
      report(error);
    }
  }

  if (folder) load(folder, false);
}
