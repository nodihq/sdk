export default function (panel) {
  if (panel.view !== 'desktop') return;
  const landscapes = ['Dunes', 'Tide', 'Alpine'];
  const key = panel.plugin.id;
  let wallpaper;

  function choose(name) {
    wallpaper?.remove();
    if (!name) {
      localStorage.removeItem(key);
      return;
    }
    wallpaper = panel.desktop.setWallpaper({
      image: panel.url(name + '.svg'),
      onUserChange: () => localStorage.removeItem(key),
    });
    localStorage.setItem(key, name);
  }

  choose(localStorage.getItem(key));
  panel.settings.addPage({
    id: 'wallpapers', name: 'Wallpapers', icon: 'images',
    render(element) {
      const gallery = document.createElement('div');
      gallery.className = 'example-wallpapers';
      for (const name of landscapes) {
        const button = document.createElement('button');
        const image = new Image();
        image.src = panel.url(name + '.svg');
        image.alt = '';
        button.append(image, name);
        button.onclick = () => choose(name);
        gallery.append(button);
      }
      const reset = document.createElement('ui-button');
      reset.textContent = 'Use Nodi wallpaper';
      reset.onclick = () => choose(null);
      element.append(gallery, reset);
    },
  });
}
