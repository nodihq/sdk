// All interface text for the Saved Links plugin window.

export const TEXT = Object.freeze({
  title: 'Saved Links',
  form: Object.freeze({
    inputLabel: 'Web address',
    placeholder: 'https://example.com',
    add: 'Add',
    adding: 'Adding…',
  }),
  actions: Object.freeze({
    copyAddress: 'Copy address',
    copied: 'Copied',
    remove: 'Remove',
    removing: 'Removing…',
  }),
  status: Object.freeze({
    loading: 'Loading…',
    empty: 'No saved links.',
    adding: 'Saving link…',
    invalidUrl: 'Only http and https links can be saved.',
    tooLong: 'The link is too long.',
    full: 'There is no room for more links. Remove some first.',
    cannotOpen: 'Cannot open this address.',
    cannotCopy: 'Cannot copy address.',
    cannotAdd: 'Cannot save link.',
    cannotRemove: 'Cannot remove link.',
    cannotLoad: 'Cannot load links.',
    timeout: 'Request timed out.',
    unavailable: 'Cannot reach nodi.',
  }),
});
