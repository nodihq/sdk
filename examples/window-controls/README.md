# Window Controls

This example uses the window SDK, a custom `<ui-titlebar>`, and a slotted pin button. It has no backend.

```sh
nodi plugin pack examples/window-controls -o window-controls.zip
nodi plugin install window-controls.zip
```

Open **Window Controls** in the launcher. Drag the title bar or the **Drag to move** area and try the
eight edges and corners. Drag near a desktop edge or corner to preview a half, quarter or full snap, or
use the snap buttons. **Default**, **Borderless** and **None** switch the frame in place; **None** drops
its outer padding and rounded corners when snapped or maximized. **Open frameless** creates a window that
starts on top. **Open fixed** creates a window with edge resizing disabled. The pin button changes top
placement. You can switch the button side in the panel's Appearance settings.

**Move in steps** calls `setBounds()` on successive animation frames. The window follows each update and
the panel saves the last rectangle. **Move other window** uses the handle obtained from the ID returned by
`open()`. The two readouts update with `subscribeState()`.

Use the window menu button or right-click the title bar. **Close** in the main window asks whether to
close. **Remove** deletes it immediately. The launcher's window list uses the same rule as **Close**.
