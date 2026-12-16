// Checks that config/ and apps-script/ fit together. No Google services are used.
// Run: npm test
const vm = require('vm'), assert = require('assert');
const { FILES, build } = require('../scripts/build.js');
const fs = require('fs'), path = require('path');
let passed = 0;
const test = (name, fn) => { fn(); passed++; };

// every engine file must be in the build, and nothing else lying around
test('build lists every apps-script file', () => {
  const onDisk = fs.readdirSync(path.join(__dirname, '../apps-script')).filter(f => f.endsWith('.js')).map(f => 'apps-script/' + f).sort();
  assert.deepStrictEqual(FILES.filter(f => f.startsWith('apps-script/')).sort(), onDisk);
});

const code = build();
const box = {};
vm.createContext(box);
// Load the built file and expose its top-level consts for inspection.
vm.runInContext(code + '\n;this.__x = { TAB, SETTINGS_DEF, CLIENT_SETTINGS, PRESETS_, BLOCK_COLS, CONTACT_COLS, COMPANY_COLS, RECIPE_COLS, LOG_COLS, CONTEXT_FIELDS };', box);
const { TAB, SETTINGS_DEF, CLIENT_SETTINGS, PRESETS_, CONTEXT_FIELDS } = box.__x;

test('built file loads', () => assert.ok(Object.keys(TAB).length === 10));
test('every CLIENT_SETTINGS key is a real setting and reaches SETTINGS_DEF', () => {
  Object.keys(CLIENT_SETTINGS).forEach(k => {
    const d = SETTINGS_DEF.find(x => x[0] === k);
    assert.ok(d, 'unknown setting in config/settings.js: ' + k);
    assert.strictEqual(d[1], CLIENT_SETTINGS[k], 'default not applied for ' + k);
  });
});
test('presets are well formed', () => {
  assert.ok(Object.keys(PRESETS_).length >= 5);
  Object.entries(PRESETS_).forEach(([key, p]) => {
    const segBlocks = p.blocks.filter(b => b[1] === 'By segment').map(b => b[0]);
    p.blocks.forEach(b => assert.ok(['Fixed', 'By segment', 'AI'].includes(b[1]), key + ': bad source on ' + b[0]));
    assert.ok(p.segs.length >= 1, key + ': no segments');
    p.segs.forEach(s => {
      Object.keys(s[2]).forEach(n => assert.ok(segBlocks.includes(n), key + ': segment "' + s[0] + '" fills unknown block "' + n + '"'));
      segBlocks.forEach(n => assert.ok(s[2][n], key + ': segment "' + s[0] + '" missing text for block "' + n + '"'));
    });
    p.recipe.forEach(r => {
      assert.ok(['Website page', 'Web search'].includes(r[0]), key + ': bad recipe type ' + r[0]);
      assert.ok(CONTEXT_FIELDS.includes(r[2]) || r[2] === 'Any', key + ': bad recipe field ' + r[2]);
    });
  });
});
test('every menu preset function has a preset', () => {
  const engine = fs.readFileSync(path.join(__dirname, '../apps-script/Engine.js'), 'utf8');
  [...engine.matchAll(/'preset(\w+)'/g)].forEach(m => assert.ok(PRESETS_[m[1].toLowerCase().replace('partnerships', 'partner')] || PRESETS_[m[1].toLowerCase()], 'menu item without preset: ' + m[1]));
});
test('only the worked example may ship without [placeholders]; other presets keep them for the client to fill', () => {
  Object.entries(PRESETS_).forEach(([key, p]) => {
    const strings = [];
    (function walk(v) { if (typeof v === 'string') strings.push(v); else if (v && typeof v === 'object') Object.values(v).forEach(walk); })([p.blocks, p.segs, p.goal, p.subject]);
    assert.strictEqual(strings.some(t => /\[[^\]]+\]/.test(t)), key !== 'example', key);
  });
});
test('no real-looking emails or secrets in config/', () => {
  ['config/settings.js', 'config/presets.js'].forEach(f => {
    const t = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
    (t.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || []).forEach(e => assert.ok(/@example\.com$/.test(e), f + ' has non-example email ' + e));
    assert.ok(!/AIza|sk-[A-Za-z0-9]{20}|ghp_/.test(t), f + ' looks like it has a key');
  });
});
console.log(passed + ' tests passed');
