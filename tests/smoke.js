// Draftfall headless smoke test — loads index.html's scripts under a DOM shim
// and plays: title -> tutorial -> draft picks -> battle -> abilities -> pause/mute.
// Run: node tests/smoke.js
'use strict';
const fs = require('fs');
const vm = require('vm');
const assert = require('assert');
const path = require('path');
const root = path.join(__dirname, '..');

// --- Minimal DOM shim ---
function makeEl(id) {
  const el = {
    id: id || '', children: [], dataset: {}, style: {}, textContent: '', innerHTML: '',
    disabled: false, width: 960, height: 540, firstChild: { textContent: '' },
    childNodes: [{ textContent: '' }, { textContent: '' }],
    _listeners: {}, _classes: new Set(),
  };
  el.classList = {
    add: c => el._classes.add(c), remove: c => el._classes.delete(c),
    toggle: (c, force) => { if (force === undefined) force = !el._classes.has(c); force ? el._classes.add(c) : el._classes.delete(c); },
    contains: c => el._classes.has(c),
  };
  el.addEventListener = (ev, fn) => { (el._listeners[ev] = el._listeners[ev] || []).push(fn); };
  el.click = () => (el._listeners.click || []).forEach(f => f({}));
  el.querySelector = () => makeEl('cd');
  el.getContext = () => ctxStub;
  return el;
}
const gradient = { addColorStop() {} };
const ctxStub = new Proxy({}, {
  get: (t, p) => {
    if (p === 'createLinearGradient') return () => gradient;
    if (typeof t[p] !== 'undefined') return t[p];
    return () => {};
  },
  set: () => true,
});
const elements = {};
const documentStub = {
  getElementById: id => (elements[id] = elements[id] || makeEl(id)),
  querySelectorAll: () => [],
  addEventListener: (ev, fn) => { (documentStub._l = documentStub._l || {})[ev] = fn; },
};
let rafCb = null;
const sandbox = {
  window: {}, document: documentStub, console,
  setTimeout: fn => { fn(); return 0; }, clearTimeout: () => {}, // synchronous: the frame loop is sync
  requestAnimationFrame: cb => { rafCb = cb; },
};
sandbox.window = sandbox;
sandbox.window.AudioContext = undefined;
vm.createContext(sandbox);

// --- Load scripts exactly as index.html does ---
const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const srcs = [...html.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1].split('?')[0]);
assert.deepStrictEqual(srcs, ['logic.js', 'game.js'], 'index.html script order');
srcs.forEach(s => {
  assert.ok(fs.existsSync(path.join(root, s)), s + ' exists');
  vm.runInContext(fs.readFileSync(path.join(root, s), 'utf8'), sandbox, { filename: s });
});
assert.ok(sandbox.DraftfallLogic, 'logic exposed');
console.log('ok - scripts load without errors');

// --- Play through the flow ---
const $ = id => documentStub.getElementById(id);
const key = k => documentStub._l.keydown({ key: k, preventDefault() {} });
let ts = 0;
function frames(n) { for (let i = 0; i < n; i++) { ts += 33; const cb = rafCb; rafCb = null; cb(ts); } }

frames(3); // title renders
$('btn-start').click();
assert.ok(!$('screen-tutorial').classList.contains('hidden'), 'tutorial shown');
console.log('ok - title -> tutorial');

$('btn-tutorial-go').click();
assert.ok(!$('screen-draft').classList.contains('hidden'), 'draft shown');
assert.ok($('draft-cards').innerHTML.includes('card'), 'draft cards rendered');
assert.ok($('pool-bars').innerHTML.includes('Vanguard'), 'pool bars rendered');
console.log('ok - tutorial -> opening draft with cards + pool bars');

// Pick 3 opening cards via keyboard
key('1'); key('2'); key('3');
assert.ok($('screen-draft').classList.contains('hidden'), 'draft closed after 3 picks -> battle');
console.log('ok - 3 keyboard picks start the battle');

// Battle runs; cast abilities; pause/mute
frames(60);
key('q'); key('w'); frames(30);
key('p'); frames(5); key('p');
key('m'); key('m');
console.log('ok - battle ticks, abilities, pause, mute without errors');

// Fast-forward until wave resolves or run ends (bounded)
let guard = 0;
while (guard++ < 4000) {
  frames(10);
  if (!$('screen-draft').classList.contains('hidden')) { key('1'); key('2'); } // between-wave drafts
  if (!$('screen-end').classList.contains('hidden')) break;
  key('q'); key('w');
}
assert.ok(!$('screen-end').classList.contains('hidden'), 'run reached an end screen');
assert.ok($('end-stats').innerHTML.includes('Waves cleared'), 'end stats rendered');
console.log('ok - full run reaches end screen:', $('end-title').textContent);

// Restart works
$('btn-restart').click();
assert.ok(!$('screen-draft').classList.contains('hidden'), 'restart opens a fresh draft');
console.log('ok - restart opens fresh draft');

console.log('\nSMOKE TEST PASSED');
