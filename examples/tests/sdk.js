import { registerHooks } from 'node:module';

// The models use only ErrorCode. Load that export without starting a window or sandbox.
export { ErrorCode } from '../../editor/sdk/error-code.js';

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '/sdk/nodi.js' || specifier === 'nodi') {
      return { url: new URL('../../editor/sdk/error-code.js', import.meta.url).href, shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
