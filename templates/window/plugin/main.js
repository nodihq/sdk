import { connect } from '/sdk/nodi.js';

const nodi = await connect();
const button = document.querySelector('ui-button');
const heading = document.querySelector('h1');
let count = 0;
button.textContent = 'Count';
button.addEventListener('click', () => {
  heading.textContent = String(++count);
});
await nodi.ready();
