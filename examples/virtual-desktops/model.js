// A joined group follows its current tab. A detached tab keeps the group's desktop.
export function membership(windows, previous, active) {
  const next = {};
  for (const win of windows) {
    if (!win.current) continue;
    const desktop = previous[win.id] ?? active;
    for (const id of win.tabs) next[id] = desktop;
  }
  return next;
}
