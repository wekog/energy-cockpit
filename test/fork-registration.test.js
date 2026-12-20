const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..');
const manifest = require('../hacs.json');
const fork = fs.readFileSync(path.join(root, 'dist', manifest.filename), 'utf8');
const common = ['flow', 'devices', 'room', 'stats'];
const names = [...common, 'ferraris'].map(x => 'energy-cockpit-wekog-' + x + '-card');
function run(scripts) {
  const elements = new Map(), window = { addEventListener() {} };
  const globals = vm.createContext({ window, navigator: {}, HTMLElement: class {}, document: {
    addEventListener() {}, createElement: tag => ({ localName: tag })
  }, customElements: { get: k => elements.get(k), define(k, v) {
    assert(!elements.has(k), 'duplicate definition: ' + k);
    elements.set(k, v);
  } } });
  for (const script of scripts) vm.runInContext(script, globals);
  for (const name of names) {
    assert(elements.has(name));
    const editor = elements.get(name).getConfigElement().localName;
    assert.equal(editor, name + '-editor');
    assert(elements.has(editor));
    assert.equal(window.customCards.filter(c => c.type === name).length, 1);
  }
  return { elements, window };
}
test('Fork-Bundle registriert nur seine eigenen fünf Karten und Editoren', () => {
  const { elements } = run([fork]);
  assert.deepEqual([...elements.keys()].sort(), names.flatMap(k => [k, k + '-editor']).sort());
});
const upstreamPath = process.env.ENERGY_COCKPIT_UPSTREAM_BUNDLE;
if (upstreamPath) {
  const upstream = fs.readFileSync(upstreamPath, 'utf8');
  for (const [label, scripts] of [['Original zuerst', [upstream, fork]], ['Fork zuerst', [fork, upstream]]]) {
    test('Beide Bundles koexistieren: ' + label, () => {
      const { elements, window } = run(scripts);
      for (const card of common) {
        const original = 'energy-cockpit-' + card + '-card';
        assert(elements.has(original));
        assert(elements.has(original + '-editor'));
        assert.notEqual(elements.get(original), elements.get('energy-cockpit-wekog-' + card + '-card'));
        assert.equal(window.customCards.filter(c => c.type === original).length, 1);
      }
    });
  }
}
