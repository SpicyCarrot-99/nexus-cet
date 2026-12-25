'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const root = join(__dirname, '..', '04_本地离线刷题器');
const stateSource = readFileSync(join(root, 'core', 'state.js'), 'utf8');
const aiSource = readFileSync(join(root, 'core', 'ai_tutor.js'), 'utf8');
const appSource = readFileSync(join(root, 'app.js'), 'utf8');
const key = mode => 'nexus_' + mode + '_state_v3';
const read = (disk, mode) => JSON.parse(disk.get(key(mode)));
const copy = value => JSON.parse(JSON.stringify(value));

function tab(disk, realApp = false) {
  const writes = [], elements = new Map(), requests = [], display = {};
  const ctx = {
    document: { getElementById(id) { return elements.get(id) || null; },
      querySelectorAll() { return []; }, addEventListener() {},
      documentElement: { setAttribute(k,v) { display[k]=v; }, style: {setProperty(k,v){display[k]=v;}} } },
    Nexus: { Views: { Dashboard: { render() {} } } },
    location: { hostname: 'fixture.invalid' },
    fetch(url) { requests.push(url); throw Error('synthetic offline-only fixture'); },
    App: { closeModal() {}, toast() {}, rerender() {}, showModal() {}, esc: x => String(x ?? '') },
    localStorage: {
      getItem: k => disk.get(k) ?? null,
      setItem(k, v) { writes.push(k); disk.set(k, String(v)); }
    }
  };
  ctx.window = ctx;
  vm.runInNewContext(stateSource, ctx);
  vm.runInNewContext(aiSource, ctx);
  if (realApp) vm.runInNewContext(appSource, ctx);
  const state = ctx.Nexus.State;
  return { state, writes, elements, requests, display, app:ctx.App, ai:ctx.Nexus.AITutor,
    setMode: mode => state.setMode(mode),
    draft: text => { state.get().drafts.essay = text; state.save(); } };
}

test('saving in one active mode never writes the stale inactive progress', () => {
  const disk = new Map();
  const a = tab(disk), b = tab(disk);
  b.setMode('cet6');
  b.draft('new-six');
  const before = disk.get(key('cet6'));
  a.writes.length = 0;
  a.draft('new-four');
  assert.equal(disk.get(key('cet6')), before);
  assert.equal(read(disk, 'cet4').drafts.essay, 'new-four');
  assert.ok(!a.writes.includes(key('cet6')));
  b.draft('newer-six');
  assert.equal(read(disk, 'cet4').drafts.essay, 'new-four');
  assert.equal(read(disk, 'cet6').drafts.essay, 'newer-six');
});

test('switching reloads the latest target progress instead of overwriting it', () => {
  const disk = new Map();
  const a = tab(disk), b = tab(disk);
  a.draft('four');
  b.setMode('cet6');
  b.draft('six');
  a.writes.length = 0;
  const before = disk.get(key('cet6'));
  a.setMode('cet6');
  assert.equal(a.state.get().drafts.essay, 'six');
  assert.equal(disk.get(key('cet6')), before);
  assert.ok(!a.writes.includes(key('cet6')));
  a.setMode('cet4');
  assert.equal(a.state.get().drafts.essay, 'four');
});

test('an inactive-mode preference update preserves its latest study data', () => {
  const disk = new Map();
  const a = tab(disk), b = tab(disk);
  a.draft('four');
  b.setMode('cet6');
  b.draft('six');
  const six = read(disk, 'cet6');
  a.state.get().fontSize = 20;
  a.state.get().theme = 'dark';
  a.state.get().aiConfig = { endpoint: 'https://fixture.invalid', apiKey: 'FAKE', model: 'test' };
  a.state.save();
  const after = read(disk, 'cet6');
  assert.deepEqual(after.drafts, six.drafts);
  assert.equal(after.fontSize, 20);
  assert.equal(after.theme, 'dark');
  assert.equal(after.aiConfig.apiKey, 'FAKE');
  b.draft('next-six');
  assert.equal(read(disk, 'cet6').fontSize, 20);
  assert.equal(read(disk, 'cet6').theme, 'dark');
  assert.equal(read(disk, 'cet6').aiConfig.apiKey, 'FAKE');
  assert.equal(read(disk, 'cet4').drafts.essay, 'four');
});

test('explicit clear from a stale blank tab clears both persisted keys', () => {
  const disk = new Map();
  const a = tab(disk), b = tab(disk);
  a.draft('four');
  b.setMode('cet6');
  b.draft('six');
  b.state.get().aiConfig = { endpoint: 'https://fixture.invalid', apiKey: 'FAKE', model: 'test' };
  b.state.save();
  assert.equal(a.state.get().aiConfig.apiKey, '');
  a.ai.clearSettings();
  for(const mode of ['cet4','cet6']) {
    assert.equal(read(disk, mode).aiConfig.apiKey, '');
    assert.equal(read(disk, mode).aiConfig.endpoint, '');
  }
  assert.equal(read(disk,'cet6').drafts.essay, 'six');
});

test('stale autosave, switching, and editing only model cannot revive a cleared key', () => {
  const disk = new Map();
  const setup = tab(disk);
  setup.draft('four');
  setup.state.get().aiConfig = { endpoint: 'https://fixture.invalid', apiKey: 'FAKE', model: 'before' };
  setup.state.save();
  setup.setMode('cet6');
  setup.draft('six');
  setup.setMode('cet4');
  const a = tab(disk), b = tab(disk), c = tab(disk);
  b.setMode('cet6');
  b.ai.clearSettings();
  a.state.get().aiConfig.model = 'edited';
  a.state.save();
  assert.equal(read(disk,'cet4').aiConfig.apiKey, '');
  assert.equal(read(disk,'cet6').aiConfig.apiKey, '');
  assert.equal(read(disk,'cet6').aiConfig.model, 'edited');
  c.setMode('cet6');
  c.draft('new six');
  assert.equal(read(disk,'cet6').aiConfig.apiKey, '');
  assert.equal(read(disk,'cet4').drafts.essay, 'four');
});

test('import in another mode keeps its newest shared preferences and does not write inactive data', () => {
  const disk = new Map();
  const setup = tab(disk);
  setup.draft('four');
  setup.state.get().aiConfig = { endpoint: 'https://fixture.invalid', apiKey: 'FAKE', model: 'before' };
  setup.state.save();
  setup.setMode('cet6'); setup.draft('six'); setup.setMode('cet4');
  const a = tab(disk), b = tab(disk);
  const backup = copy(a.state.createStudyBackup());
  backup.study.drafts.essay = 'restored';
  b.setMode('cet6');
  b.ai.clearSettings();
  const before = disk.get(key('cet6'));
  a.state.restoreStudyBackup(backup, 'cet4');
  assert.equal(read(disk,'cet4').aiConfig.apiKey, '');
  assert.equal(read(disk,'cet4').drafts.essay, 'restored');
  assert.equal(disk.get(key('cet6')), before);
});

test('same-tab switching retains shared settings and separate study progress', () => {
  const disk = new Map();
  const a = tab(disk);
  a.draft('four');
  a.state.get().fontSize = 19;
  a.state.save();
  a.setMode('cet6');
  assert.equal(a.state.get().fontSize, 19);
  a.draft('six');
  a.setMode('cet4');
  assert.equal(a.state.get().drafts.essay, 'four');
  assert.equal(a.state.get().fontSize, 19);
  a.setMode('cet6');
  assert.equal(a.state.get().drafts.essay, 'six');
});

test('a malformed inactive record is untouched by ordinary work, and preference edits fail closed', () => {
  const disk = new Map();
  const a = tab(disk);
  a.draft('four');
  disk.set(key('cet6'), 'not a JSON record');
  a.draft('new-four');
  assert.equal(disk.get(key('cet6')), 'not a JSON record');
  assert.equal(read(disk,'cet4').drafts.essay, 'new-four');
  const before = disk.get(key('cet4'));
  a.state.get().theme = 'dark';
  assert.throws(()=>a.state.save());
  assert.equal(disk.get(key('cet6')), 'not a JSON record');
  assert.equal(disk.get(key('cet4')), before);
});

test('legacy divergent shared fields follow persisted active mode on switch without touching study fields', () => {
  const disk = new Map([
    [key('cet4'), JSON.stringify({drafts:{essay:'old four'}, theme:'dark', fontSize:18, aiConfig:{apiKey:''}})],
    [key('cet6'), JSON.stringify({drafts:{essay:'old six'}, theme:'paper', fontSize:15.5, aiConfig:{apiKey:'FAKE'}})]
  ]);
  const a = tab(disk);
  a.setMode('cet6');
  assert.equal(a.state.get().drafts.essay,'old six');
  assert.equal(a.state.get().theme,'dark');
  assert.equal(read(disk,'cet6').aiConfig.apiKey, '');
  assert.deepEqual(read(disk,'cet6').drafts, {essay:'old six'});
  a.draft('new six');
  assert.equal(disk.has(key('cet4')), true);
  assert.equal(read(disk,'cet4').drafts.essay, 'old four');
});

test('saving another field in an already-open tutor settings form does not restore a deleted key', () => {
  const disk = new Map();
  const setup = tab(disk); setup.draft('four');
  setup.state.get().aiConfig = { endpoint: 'https://fixture.invalid', apiKey: 'FAKE', model: 'before' };
  setup.state.save();
  setup.setMode('cet6'); setup.draft('six'); setup.setMode('cet4');
  const a = tab(disk), b = tab(disk);
  a.ai.openSettings();
  for (const [id,value] of [['endpoint','https://fixture.invalid'],['key','FAKE'],['model','changed']]) {
    a.elements.set('ai-cfg-' + id,{value});
  }
  b.setMode('cet6'); b.ai.clearSettings();
  a.draft('also edited four');
  a.ai.saveSettings();
  assert.equal(read(disk,'cet4').aiConfig.apiKey, '');
  assert.equal(read(disk,'cet6').aiConfig.apiKey, '');
  assert.equal(read(disk,'cet6').aiConfig.model, 'changed');
  assert.equal(read(disk,'cet6').drafts.essay, 'six');
});

test('a tutor left open elsewhere does not send a request using deleted credentials', async () => {
  const disk = new Map();
  const setup = tab(disk); setup.draft('four');
  setup.state.get().aiConfig = { endpoint: 'https://fixture.invalid', apiKey: 'FAKE', model: 'before' };
  setup.state.save();
  setup.setMode('cet6'); setup.draft('six'); setup.setMode('cet4');
  const a = tab(disk), b = tab(disk);
  b.setMode('cet6'); b.ai.clearSettings();
  const result = await a.ai.gradeWriting('Write a short essay.', 'This is a synthetic essay.', '');
  assert.equal(result.mode, 'offline');
  assert.deepEqual(a.requests, []);
});

test('an explicit theme choice from an old tab remains an edit, without losing other-mode progress', () => {
  const disk = new Map();
  const a = tab(disk,true), b = tab(disk,true);
  a.draft('four');
  b.setMode('cet6'); b.draft('six');
  b.app.setTheme('dark');
  assert.equal(a.display['data-theme'],'paper');
  a.app.setTheme('paper');
  assert.equal(read(disk,'cet4').theme,'paper');
  assert.equal(read(disk,'cet6').theme,'paper');
  assert.equal(read(disk,'cet6').drafts.essay,'six');
  b.draft('new six');
  assert.equal(b.display['data-theme'],'paper');
  assert.equal(read(disk,'cet4').drafts.essay,'four');
});
