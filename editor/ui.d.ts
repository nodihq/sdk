import type { UiImage } from './sdk/ui/image.js';
import type { UiPluginCard } from './sdk/ui/plugin-card.js';
import type { UiProgressButton } from './sdk/ui/progress-button.js';
import type { UiVirtualList } from './sdk/ui/virtual-list.js';

// These properties are added at runtime by reflectProps.
declare module './sdk/ui/image.js' {
  interface UiImage {
    src: string;
    alt: string;
  }
}

declare module './sdk/ui/progress-button.js' {
  interface UiProgressButton {
    state: 'idle' | 'progress' | 'busy' | 'failed';
    variant: '' | 'primary' | 'danger' | 'text';
    disabled: boolean;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'ui-image': UiImage;
    'ui-plugin-card': UiPluginCard;
    'ui-progress-button': UiProgressButton;
    'ui-virtual-list': UiVirtualList;
  }
}
