import { membership } from './model.js';

export default function (panel) {
  if (panel.view !== 'desktop') return;
  const key = panel.plugin.id;
  const desktops = [1, 2, 3];
  let { active = 1, homes = {} } = JSON.parse(sessionStorage.getItem(key) || '{}');

  panel.desktop.reserve({ top: 44 });
  const bar = document.createElement('nav');
  bar.className = 'example-desktops';
  bar.setAttribute('aria-label', 'Desktops');
  panel.desktop.addLayer({ above: true }).element.append(bar);
  for (const number of desktops) {
    const button = document.createElement('button');
    button.value = number;
    button.textContent = number;
    button.title = `Desktop ${number} (Ctrl+Alt+${number})`;
    button.onclick = () => show(number);
    panel.shortcuts.add(`Ctrl+Alt+${number}`, button.onclick);
    bar.append(button);
  }

  function show(number) {
    active = number;
    for (const button of bar.children) {
      button.setAttribute('aria-pressed', Number(button.value) === active);
    }
    const windows = panel.windows.list();
    homes = membership(windows, homes, active);
    const saved = JSON.stringify({ active, homes });
    if (saved !== sessionStorage.getItem(key)) sessionStorage.setItem(key, saved);
    for (const win of windows) {
      if (!win.current) continue;
      const hide = homes[win.id] !== active;
      if (hide && !win.hidden) win.hide();
      if (!hide && win.hidden) win.show();
    }
  }

  for (const place of ['window', 'tab']) {
    panel.menus.change(place, (items, { win }) => [
      ...items, { separator: true },
      ...desktops.filter(n => n !== active).map(n => ({
        label: `Move to desktop ${n}`,
        onClick() {
          for (const id of win.tabs) homes[id] = n;
          show(active);
        },
      })),
    ]);
  }

  show(active);
  panel.windows.subscribe(() => {
    // The launcher and notifications reveal a hidden window before selecting it.
    const win = panel.windows.selected;
    show(win && !win.hidden ? homes[win.id] ?? active : active);
  });
}
