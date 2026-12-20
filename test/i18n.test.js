const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const elements = new Map();
class HTMLElement {
  constructor() {
    this.style = { setProperty() {}, removeProperty() {} };
  }
  attachShadow() {
    this.shadowRoot = { innerHTML: '', querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {} };
  }
  getAttribute() { return null; }
  setAttribute() {}
}
const context = vm.createContext({
  window: { addEventListener() {} },
  document: { addEventListener() {} },
  navigator: { userAgent: '' },
  HTMLElement,
  customElements: { get: (name) => elements.get(name), define: (name, value) => elements.set(name, value) },
  setTimeout() {},
  clearTimeout() {},
});

const load = (file) => vm.runInContext(readFileSync(path.join(root, file), 'utf8'), context, { filename: file });
load('src/german-time.js');
load('src/common.js');
vm.runInContext('globalThis.ECW_WD = ECW_WD', context);
load('src/i18n.js');
// Alle Übersetzungen mitschneiden, um Platzhalter und Tags gegen die deutschen Texte zu prüfen
const captured = { de: new Set(), tr: {} };
{
  const addStrings = context.ECW_WD.addStrings, addTranslations = context.ECW_WD.addTranslations;
  context.ECW_WD.addStrings = (o) => { Object.keys(o).forEach((k) => captured.de.add(k)); addStrings(o); };
  context.ECW_WD.addTranslations = (l, o) => { captured.tr[l] = Object.assign(captured.tr[l] || {}, o); addTranslations(l, o); };
}
load('src/devices-i18n.js');
load('src/stats-i18n.js');
load('src/i18n-en.js');
load('src/i18n-nl.js');
load('src/i18n-fr.js');
load('src/i18n-fi.js');
load('src/i18n-es.js');
context.ECW_WD.D3 = { css: '' };
load('src/flow-card.js');
load('src/devices-card.js');
load('src/room-card.js');
load('src/stats-card.js');
const { ECW_WD } = context;

test('meter comparison uses matching house intervals and accepts meters added later', async () => {
  const Card = elements.get('energy-cockpit-wekog-devices-card');
  const c = new Card();
  const year = new ECW_WD.Date().getFullYear();
  const day = (d) => +new ECW_WD.Date(year, 0, d);
  const row = (d, change) => ({ start: day(d), change });
  c._render = () => {};
  c.__per = 'year';
  c._c = {
    comparison_start: year + '-01-03', house_energy_total: 'house',
    home_energy: { import: 'grid' },
    rooms: [{ devices: [{ energy: 'old' }, { energy: 'new', since: year + '-01-05' }, { energy: 'old' }, { energy: 'nested', shared: true }] }],
  };
  c._hass = { states: {}, callWS: async (query) => {
    assert.ok(Date.parse(query.start_time) < day(3));
    assert.ok(query.statistic_ids.includes('house'));
    return {
      house: [row(2, 900), row(3, 10), row(5, 20)],
      grid: [row(2, 800), row(3, 8), row(4, 999), row(5, 18)],
      old: [row(2, 700), row(3, 2), row(4, 555), row(5, 3)],
      new: [row(4, 300), row(5, 4)],
      nested: [row(2, 200), row(3, 1), row(5, 1)],
    };
  } };
  await c._loadEnergy();
  assert.equal(c._home, 30);
  assert.equal(c._homeGrid, 26);
  assert.equal(c._comparison.energy, 9);
  assert.equal(c._comparison.count, 2);
  assert.equal(+c._comparison.start, day(3));
});

test('historical device navigation respects the shared meter start and period end', async () => {
  const Card = elements.get('energy-cockpit-wekog-devices-card');
  const card = new Card();
  const year = new ECW_WD.Date().getFullYear() - 1;
  const day = (year, month, date) => +new ECW_WD.Date(year, month, date);
  const start = day(year, 9, 18);
  const end = day(year + 1, 0, 1);
  card.__per = 'year';
  card.__off = -1;
  card._render = () => {};
  card._c = {
    period_nav: true,
    comparison_start: year + '-10-18',
    house_energy_total: 'house',
    rooms: [{ devices: [{ energy: 'device' }] }],
  };
  let queries = 0;
  const row = (start, change) => ({ start, change });
  card._hass = { callWS: async (query) => {
    queries++;
    assert.equal(Date.parse(query.end_time), end);
    return {
      house: [row(start - 864e5, 50), row(start, 10), row(end, 30)],
      device: [row(start - 864e5, 40), row(start, 4), row(end, 20)],
    };
  } };
  await card._loadEnergy();
  assert.equal(+card._comparison.start, start);
  assert.equal(card._comparison.energy, 4);
  assert.equal(card._home, 10);
  card.__off = -2;
  await card._loadEnergy();
  assert.equal(queries, 1);
  assert.equal(card._comparison.measured, 0);
  assert.equal(card._home, null);
});

test('upstream statistics calendar keeps Berlin month and DST boundaries', () => {
  ECW_WD.setLocale({ config: { time_zone: 'Asia/Baghdad' } });
  const midnight = (month, day) => new ECW_WD.ZDate(2026, month, day);
  assert.equal(midnight(11, 1).toISOString(), '2026-11-30T23:00:00.000Z');
  assert.equal(new ECW_WD.ZDate('2026-11-30T22:59:00Z').getMonth(), 10);
  assert.equal(midnight(2, 30) - midnight(2, 29), 23 * 3600000);
  assert.equal(midnight(9, 26) - midnight(9, 25), 25 * 3600000);
});

test('upstream time tariffs use German hours including both DST offsets', () => {
  const config = { grid_price_ct: 40, grid_price_times: [{ from: 22, to: 6, ct: 25 }] };
  for (const [time, expected] of [['2026-11-26T04:30:00Z', 0.25], ['2026-11-26T05:30:00Z', 0.4], ['2026-07-26T03:30:00Z', 0.25], ['2026-07-26T04:30:00Z', 0.4]]) {
    assert.equal(ECW_WD.priceNow({ states: {} }, config, null, new ECW_WD.Date(time)), expected);
  }
});

test('consumer balance includes both PV plants without counting an identical source twice', async () => {
  const Card = elements.get('energy-cockpit-wekog-devices-card');
  for (const second of ['p2', 'p1']) {
    const c = new Card(); c._render = () => {}; let request;
    c._c = { rooms: [{ devices: [{ energy: 'device' }] }], home_energy: { pv: 'p1', pv2: second, import: 'i', export: 'e' } };
    c._hass = { states: {}, callWS: async (r) => { request = r; return Object.fromEntries(Object.entries({ p1: 2, p2: 3, i: 4, e: 1, device: 2 }).map(([id, change]) => [id, [{ start: +new ECW_WD.Date().setHours(0, 0, 0, 0), change }]])); } };
    await c._loadEnergy();
    assert.equal(c._home, second === 'p2' ? 8 : 5);
    assert.equal(c._gridk.device, second === 'p2' ? 1 : 1.6);
    assert.equal(new Set(request.statistic_ids).size, request.statistic_ids.length);
    assert.equal(request.units.energy, 'kWh');
  }
});

test('selects Dutch from a regional Home Assistant language and formats numbers accordingly', () => {
  ECW_WD.setLocale({ language: 'nl-NL', config: { currency: 'EUR' } });

  assert.equal(ECW_WD.state.lang, 'nl');
  assert.equal(ECW_WD.state.loc, 'nl-NL');
  assert.equal(ECW_WD.T('flow.home'), 'Verbruik');
  assert.equal(ECW_WD.T('stat.imp'), 'Netafname vandaag');
  assert.equal(ECW_WD.T('dev.title'), 'Apparaten en verbruik');
  assert.equal(ECW_WD.T('st.n.imp'), 'Netafname vandaag');
  assert.equal(ECW_WD.T('why.q.bal'), 'Waarom is er geen netafname?');
  assert.equal(ECW_WD.T('room.month_label'), 'Maand');
  assert.equal(ECW_WD.nf(1234.5, 1), '1.234,5');
});

test('selects English from a regional language tag and preserves placeholders', () => {
  ECW_WD.setLocale({ language: 'en-GB' });

  assert.equal(ECW_WD.state.lang, 'en');
  assert.equal(ECW_WD.T('flow.home'), 'Consumption');
  assert.equal(ECW_WD.T('st.n.imp'), 'Grid import today');
  assert.equal(ECW_WD.T('room.month_label'), 'Month');
  assert.equal(ECW_WD.T('bat.io', { in: '1 kW', out: '2 kW' }), 'Input <b>1 kW</b> · output <b>2 kW</b>');
  assert.equal(ECW_WD.nf(1234.5, 1), '1,234.5');
});

test('uses German translations for unsupported languages while formatting with the HA locale', () => {
  ECW_WD.addStrings({ 'test.german-only': 'Nur auf Deutsch' });
  ECW_WD.setLocale({ language: 'it-IT' });

  assert.equal(ECW_WD.state.lang, 'de');
  assert.equal(ECW_WD.state.loc, 'it-IT');
  assert.equal(ECW_WD.T('flow.home'), 'Verbrauch');
  assert.equal(ECW_WD.T('test.german-only'), 'Nur auf Deutsch');
  assert.equal(ECW_WD.nf(1234.5, 1), new Intl.NumberFormat('it-IT', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(1234.5));
});

test('falls back to German locale for an invalid Home Assistant language tag', () => {
  ECW_WD.setLocale({ language: 'not_a_locale' });

  assert.equal(ECW_WD.state.lang, 'de');
  assert.equal(ECW_WD.state.loc, 'de-DE');
});

test('flow second-meter default follows language changes and preserves a configured name', () => {
  const Flow = elements.get('energy-cockpit-wekog-flow-card');
  for (const name of ['', 'Heat pump']) {
    ECW_WD.setLocale({ language: 'de-DE' });
    const card = new Flow();
    card._observe = card._clock = card._kaRender = card._schedLayout = () => {};
    card._update = card._loadDaily = () => {};
    card.setConfig({ grid: { entity: 'sensor.grid' }, grid2: { entity: 'sensor.meter', name } });
    assert.match(card.shadowRoot.innerHTML, new RegExp(name || 'Zweiter Zähler'));
    card._applyHass({ language: 'en-GB', config: { currency: 'EUR' }, states: {} });
    assert.match(card.shadowRoot.innerHTML, new RegExp(name || 'Second meter'));
    card._applyHass({ language: 'nl-NL', config: { currency: 'EUR' }, states: {} });
    assert.match(card.shadowRoot.innerHTML, new RegExp(name || 'Tweede meter'));
  }
});

test('stats second-meter default follows the rendered language and preserves a configured name', () => {
  const Stats = elements.get('energy-cockpit-wekog-stats-card');
  const stop = {};
  for (const name of ['', 'Heat pump']) {
    ECW_WD.setLocale({ language: 'de-DE' });
    const card = new Stats();
    card._build = () => {};
    card.setConfig({ pv_total: 'sensor.pv', grid_import_total: 'sensor.import', grid_export_total: 'sensor.export', grid2_total: 'sensor.meter', grid2_name: name, grid_price_ct: 30 });
    card._hass = { states: {} };
    card._renderCC = card._renderBud = card._count = () => {};
    card._periodVals = () => ({ pv: 0, imp: 1, exp: 0, chg: 0, dis: 0, g2: 1 });
    card._baseFee = () => 0;
    card._fk = (v) => String(v);
    card._f = (key, value) => { if (key === 'costSub') { card.costSub = value; throw stop; } };
    for (const [language, expected] of [['en-GB', 'Second meter'], ['nl-NL', 'Tweede meter']]) {
      ECW_WD.setLocale({ language });
      assert.throws(() => card._render(), (error) => error === stop);
      assert.match(card.costSub, new RegExp(name || expected));
    }
  }
});

test('stats renders immediately after a language rebuild even within the update throttle', () => {
  const Stats = elements.get('energy-cockpit-wekog-stats-card');
  ECW_WD.setLocale({ language: 'de-DE' });
  const card = new Stats();
  card._c = {};
  card._bl = 'de';
  card._hass = { language: 'de-DE' };
  card._lastR = Date.now();
  card._loading = true;
  let builds = 0, renders = 0;
  card._build = () => { builds++; };
  card._render = () => { renders++; };
  card.hass = { language: 'en-GB', config: { currency: 'EUR' }, states: {} };
  assert.equal(builds, 1);
  assert.equal(renders, 1);
});

test('room cards independently refresh on language, region and currency changes', () => {
  const Room = elements.get('energy-cockpit-wekog-room-card');
  ECW_WD.setLocale({ language: 'de-DE', config: { currency: 'EUR' } });
  const card = new Room();
  card._c = {};
  card._loading = true;
  card._liveUpd = () => {};
  let renders = 0;
  card._render = () => { renders++; };
  const hass = (language, currency) => ({ language, config: { currency }, states: {} });
  card.hass = hass('de-DE', 'EUR');
  ECW_WD.setLocale(hass('en-GB', 'EUR'));
  card.hass = hass('en-GB', 'EUR');
  card.hass = hass('en-GB', 'EUR');
  assert.equal(renders, 2);
  card.hass = hass('en-US', 'EUR');
  card.hass = hass('en-US', 'USD');
  assert.equal(renders, 4);
});

test('room CSV uses consistent locale-specific decimals without grouping', () => {
  const Room = elements.get('energy-cockpit-wekog-room-card');
  const card = new Room();
  card._c = { devices: [{ energy: 'sensor.energy' }], items: [] };
  card._buckets = () => [{ label: 'period' }];
  card._calc = () => ({ kwh: 1250, src: [1000, 200, 50], cost: 1234.38, costFull: 0.38, dev: [[1000, 200, 50]], items: [] });
  for (const [language, row] of [
    ['en-GB', 'period;1250.000;1000.000;200.000;50.000;1234.38;0.38;1250.000'],
    ['nl-NL', 'period;1250,000;1000,000;200,000;50,000;1234,38;0,38;1250,000'],
  ]) {
    ECW_WD.setLocale({ language, config: { currency: 'EUR' } });
    assert.equal(card._csv().split('\n')[1], row);
  }
});

test('card option language overrides the Home Assistant language, auto follows it', () => {
  ECW_WD.setLocale({ language: 'en-GB' }, { language: 'de' });
  assert.equal(ECW_WD.state.lang, 'de');
  assert.equal(ECW_WD.state.loc, 'de');
  assert.equal(ECW_WD.T('flow.home'), 'Verbrauch');
  assert.equal(ECW_WD.nf(1234.5, 1), '1.234,5');

  ECW_WD.setLocale({ language: 'de-DE' }, { language: 'nl' });
  assert.equal(ECW_WD.state.lang, 'nl');
  assert.equal(ECW_WD.T('flow.home'), 'Verbruik');

  ECW_WD.setLocale({ language: 'nl-NL' }, { language: 'auto' });
  assert.equal(ECW_WD.state.lang, 'nl');
  ECW_WD.setLocale({ language: 'en-GB' }, { language: ' AUTO ' });
  assert.equal(ECW_WD.state.lang, 'en');
  ECW_WD.setLocale({ language: 'en-GB' }, { language: 'it' });
  assert.equal(ECW_WD.state.lang, 'de');
  ECW_WD.setLocale({ language: 'en-GB' }, {});
  assert.equal(ECW_WD.state.lang, 'en');
  ECW_WD.setLocale({ language: 'en-GB' }, null);
  assert.equal(ECW_WD.state.lang, 'en');
});

test('number format of the Home Assistant profile is respected, independent of the language', () => {
  ECW_WD.setLocale({ language: 'en-GB', locale: { language: 'en-GB', number_format: 'decimal_comma' } });
  assert.equal(ECW_WD.state.lang, 'en');
  assert.equal(ECW_WD.nf(1234.5, 1), '1.234,5');

  ECW_WD.setLocale({ language: 'de-DE', locale: { language: 'de-DE', number_format: 'comma_decimal' } });
  assert.equal(ECW_WD.state.lang, 'de');
  assert.equal(ECW_WD.nf(1234.5, 1), '1,234.5');

  ECW_WD.setLocale({ language: 'en-GB', locale: { language: 'en-GB', number_format: 'none' } });
  assert.equal(ECW_WD.nf(1234567.5, 1), '1234567.5');

  ECW_WD.setLocale({ language: 'nl-NL', locale: { language: 'nl-NL', number_format: 'language' } });
  assert.equal(ECW_WD.nf(1234.5, 1), '1.234,5');

  // ohne Einstellung: wie bisher nach der Sprache; mit festgelegter Kartensprache nach dieser Sprache
  ECW_WD.setLocale({ language: 'en-GB' });
  assert.equal(ECW_WD.nf(1234.5, 1), '1,234.5');
  ECW_WD.setLocale({ language: 'en-GB', locale: { language: 'en-GB', number_format: 'language' } }, { language: 'de' });
  assert.equal(ECW_WD.nf(1234.5, 1), '1.234,5');
});

test('time format of the Home Assistant profile is respected', () => {
  const t = Date.parse('2026-11-19T15:49:00Z'); // 16:49 in Deutschland, unabhängig vom Testrechner
  ECW_WD.setLocale({ language: 'en-GB', locale: { language: 'en-GB', time_format: 'am_pm' } });
  assert.match(ECW_WD.hhmm(t), /4:49\s?pm/i);
  ECW_WD.setLocale({ language: 'en-US', locale: { language: 'en-US', time_format: 'twenty_four' } });
  assert.match(ECW_WD.hhmm(t), /^16:49$/);
  ECW_WD.setLocale({ language: 'de-DE', locale: { language: 'de-DE', time_format: 'language' } });
  assert.match(ECW_WD.hhmm(t), /^16:49$/);
  ECW_WD.setLocale({ language: 'en-US' });
  assert.match(ECW_WD.hhmm(t), /4:49\s?pm/i);
});

test('selects French and Finnish from the Home Assistant language, with German for missing texts', () => {
  ECW_WD.setLocale({ language: 'fr-FR' });
  assert.equal(ECW_WD.state.lang, 'fr');
  assert.equal(ECW_WD.T('flow.battery'), 'Batterie');
  assert.equal(ECW_WD.nf(1234.5, 1).replace(/\s/g, ' '), '1 234,5');
  ECW_WD.setLocale({ language: 'fi-FI' });
  assert.equal(ECW_WD.state.lang, 'fi');
  assert.equal(ECW_WD.T('flow.grid'), 'Verkko');
  // ein Text, den die Sprache noch nicht hat, erscheint auf Deutsch
  ECW_WD.addStrings({ 'test.noch-nicht-uebersetzt': 'Nur auf Deutsch' });
  assert.equal(ECW_WD.T('test.noch-nicht-uebersetzt'), 'Nur auf Deutsch');
  ECW_WD.setLocale({ language: 'en-GB' }, { language: 'fr' });
  assert.equal(ECW_WD.state.lang, 'fr');
  ECW_WD.setLocale({ language: 'en-GB' }, { language: 'fi' });
  assert.equal(ECW_WD.state.lang, 'fi');
  ECW_WD.setLocale({ language: 'es-ES' });
  assert.equal(ECW_WD.state.lang, 'es');
  assert.equal(ECW_WD.T('flow.grid'), 'Red');
  assert.equal(ECW_WD.T('st.n.imp'), 'Importación de red hoy');
  ECW_WD.setLocale({ language: 'en-GB' }, { language: 'es' });
  assert.equal(ECW_WD.state.lang, 'es');
});

test('every translation keeps the placeholders and the HTML tags of the German text', () => {
  ECW_WD.setLocale({ language: 'de-DE' });
  const placeholders = (v) => (String(v).match(/\{[a-z0-9_]+\}/gi) || []).sort().join(',');
  const tags = (v) => (String(v).match(/<\/?[a-z][^>]*>/gi) || []).map((t) => t.toLowerCase()).sort().join(',');
  const allowed = /^<\/?(b|i|br|small|span|strong|em|div)(\s[^>]*)?>$/i;
  const germanKeys = new Set(captured.de);
  const baseBlock = readFileSync(path.join(root, 'src/i18n.js'), 'utf8').match(/de: \{([\s\S]*?)\n    \},\n    en:/)[1];
  (baseBlock.match(/'([^']+)':/g) || []).forEach((k) => germanKeys.add(k.slice(1, -2)));
  const problems = [];
  for (const [lang, dict] of Object.entries(captured.tr)) {
    for (const [key, value] of Object.entries(dict)) {
      const german = ECW_WD.T(key);
      if (!germanKeys.has(key)) { problems.push(`${lang} ${key}: Schlüssel gibt es auf Deutsch nicht (mehr)`); continue; }
      if (placeholders(value) !== placeholders(german)) problems.push(`${lang} ${key}: Platzhalter ${placeholders(value)} statt ${placeholders(german)}`);
      if (tags(value) !== tags(german)) problems.push(`${lang} ${key}: HTML-Tags passen nicht`);
      const bad = (String(value).match(/<[^>]*>/g) || []).filter((t) => !allowed.test(t));
      if (bad.length) problems.push(`${lang} ${key}: unzulässiges HTML ${bad.join(' ')}`);
    }
  }
  assert.deepEqual(problems, []);
  assert.ok(['en', 'nl', 'fr', 'fi', 'es'].every((l) => Object.keys(captured.tr[l] || {}).length > 100));
});
