export default function (panel) {
  if (panel.view !== 'desktop') return;
  const layer = panel.desktop.addLayer();
  const button = document.createElement('ui-button');
  button.textContent = 'Open Clock';
  button.style.margin = 'var(--space-4)';
  button.onclick = () => panel.apps.open('clock');
  layer.element.append(button);
}
