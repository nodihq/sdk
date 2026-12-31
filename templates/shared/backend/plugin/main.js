import { connect } from '/sdk/nodi.js';

const nodi = await connect();
const button = document.querySelector('ui-button');
const heading = document.querySelector('h1');
button.textContent = 'Say hello';
button.addEventListener('click', async () => {
  try {
    const result = await nodi.call('greet', {});
    heading.textContent = result.message;
  } catch {
    heading.textContent = 'Could not load the greeting.';
  }
});
await nodi.ready();
