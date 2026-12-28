import '/sdk/ui.js';
import { connect } from '/sdk/nodi.js';
import { describeWindow } from './model.js';

const nodi = await connect();
const own = nodi.window;
const byId = (id) => document.getElementById(id);
const titlebar = byId('titlebar');
const pin = byId('pin');
const question = byId('question');
let other;
let unsubscribeOther;
let answerClose;

function run(action) {
  return (event) => {
    byId('error').value = '';
    Promise.resolve(action(event)).catch((error) => { byId('error').value = error.message; });
  };
}

function render() {
  document.body.dataset.frame = own.frame;
  document.body.dataset.state = own.state;
  titlebar.hidden = own.titlebar.panelVisible;
  pin.setAttribute('aria-pressed', String(own.onTop));
  byId('state').value = describeWindow(own);
  for (const button of document.querySelectorAll('ui-button[data-frame]')) {
    button.setAttribute('aria-pressed', String(button.dataset.frame === own.frame));
  }
}

function renderOther() {
  byId('move-other').disabled = !other?.bounds;
  byId('other').value = other?.bounds ? `Other window · ${describeWindow(other)}` : '';
}

titlebar.window = own;
own.subscribeState(render);
await own.setTitle(own.type === 'fixed' ? 'Fixed Window' : own.type === 'plain' ? 'Frameless Window' : 'Window Controls');
render();

byId('move').addEventListener('pointerdown', run((event) => own.startDrag(event)));
for (const grip of document.querySelectorAll('[data-edge]')) {
  grip.addEventListener('pointerdown', run((event) => own.startResize(grip.dataset.edge, event)));
}
for (const button of document.querySelectorAll('ui-button[data-frame]')) {
  button.onclick = run(() => own.setFrame(button.dataset.frame));
}
for (const button of document.querySelectorAll('[data-open]')) {
  button.onclick = run(async () => {
    const id = await own.open(button.dataset.open, {});
    unsubscribeOther?.();
    other = await own.get(id);
    unsubscribeOther = other.subscribeState(renderOther);
    renderOther();
  });
}

pin.onclick = run(() => own.setOnTop(!own.onTop));
byId('minimize').onclick = run(() => own.minimize());
byId('maximize').onclick = run(() => own.maximize());
byId('restore').onclick = run(() => own.restore());
for (const button of document.querySelectorAll('ui-button[data-snap]')) {
  button.onclick = run(() => own.snap(button.dataset.snap));
}
byId('menu').onclick = run(() => {
  const { left: x, bottom: y } = byId('menu').getBoundingClientRect();
  return own.openMenu({ x, y });
});
byId('close').onclick = run(() => own.close());
byId('remove').onclick = run(() => own.remove());
byId('move-other').onclick = run(() => other.setBounds({ x: 36, y: 48, width: 420, height: 340 }));
byId('animate').onclick = run(async () => {
  const { x, y, width } = own.bounds;
  const right = x + width + 48 < screen.availWidth;
  for (let step = 1; step <= 24; step++) {
    await new Promise(requestAnimationFrame);
    await own.setBounds({ x: x + step * (right ? 2 : -2), y: y + step });
  }
});

function decide(agree) {
  question.hidden = true;
  if (answerClose) {
    answerClose(agree);
    answerClose = undefined;
  } else if (agree) {
    return own.remove();
  }
}

byId('keep').onclick = run(() => decide(false));
byId('confirm').onclick = run(() => decide(true));
own.onClose((request) => {
  if (request?.phase === 'check') return false;
  if (request?.phase === 'commit') return true;
  question.hidden = false;
  byId('keep').focus();
  if (request?.phase === 'confirm') return new Promise((resolve) => { answerClose = resolve; });
  return false;
});

const titlePort = own.type === 'main' ? nodi.ports.output('title', { element: byId('state') }) : null;
await nodi.ready();
await titlePort?.send(own.title);
