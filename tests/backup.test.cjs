// node --test tests/backup.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.join(__dirname, '..', '04_本地离线刷题器');
const source = name => readFileSync(path.join(root, name), 'utf8');
const copy = x => JSON.parse(JSON.stringify(x));

function launch() {
  const writes = new Map(), dialogs = [], notices = [], downloads = [];
  const key = mode => 'nexus_' + mode + '_state_v3';
  let answer = true, fail = false;
  const nodes = new Map();
  const document = {
    documentElement: { setAttribute() {}, style: { setProperty() {} } },
    addEventListener() {}, querySelectorAll() { return []; },
    getElementById(id) { return nodes.get(id) || null; },
    createElement(tag) {
      return tag === 'a' ? { click() { downloads.push(this.download); } } : { remove() {} };
    }
  };
  nodes.set('toast-box', { children: [], appendChild(node) { notices.push(node.textContent); } });
  const ctx = vm.createContext({
    document, location: { hostname: 'fixture.invalid' }, console,
    setTimeout() {}, clearInterval() {}, setInterval() {},
    Blob, URL: { createObjectURL(blob) { downloads.push(blob); return 'blob:test'; }, revokeObjectURL() {} },
    confirm(msg) { dialogs.push(msg); return answer; },
    localStorage: {
      getItem(k) { return writes.get(k) ?? null; },
      setItem(k, v) { if (fail) throw Error('synthetic storage full'); writes.set(k, v); }
    },
    Nexus: { Views: { Dashboard: { render() {} } } }
  });
  ctx.window = ctx;
  vm.runInContext(source('core/state.js'), ctx);
  vm.runInContext(source('app.js'), ctx);
  const st = ctx.Nexus.State;
  function seed(mode, text) {
    st.setMode(mode);
    const x = st.get();
    x.aiConfig = { endpoint:'https://test.invalid', apiKey:'SYNTHETIC-KEY-NOT-REAL', model:'fixture-model' };
    x.theme = 'dark'; x.fontSize = 18;
    x.drafts.w_first = text;
    st.recordAnswer({ id:'sample', label:'Example', setLabel:'A' },
      { no:1, part:'reading', type:"author's intent", stem:'Question?', answer:'B' }, 'A');
    x.vocab.push({ word:'example', mean:'例子', freq:'2', source:'fixture', ease:2.5, interval:1, due:'2026-12-17' });
    st.recordMock({ pid:'sample', label:'Paper', score710:500, objOk:12, listening:123, reading:150, wt:100, answered:17 });
    return copy(st.createStudyBackup());
  }
  function importText(text) {
    const input = { files:[{ text:async () => text }], value:'test.json' };
    return ctx.App.importBackup(input).then(() => assert.equal(input.value, ''));
  }
  return { ctx, st, writes, dialogs, notices, downloads, key, seed, importText,
    confirmAs: value => { answer = value; }, failWrites: () => { fail = true; } };
}

test('App export contains only the active study mode, no AI or display settings', async () => {
  const a = launch();
  a.seed('cet4','four only');
  a.seed('cet6','six only');
  a.st.get().vocab[0].apiKey = 'nested-unknown-key';
  a.ctx.App.exportBackup();
  const [blob, name] = a.downloads;
  const text = await blob.text(), backup = JSON.parse(text);
  assert.match(name, /^nexus_cet6_backup_/);
  assert.equal(backup.mode, 'cet6');
  assert.equal(backup.version, 1);
  assert.equal(backup.study.drafts.w_first, 'six only');
  for (const s of ['SYNTHETIC-KEY', 'test.invalid', 'fixture-model', 'nested-unknown-key', 'four only', 'fontSize', 'theme', 'aiConfig']) assert.ok(!text.includes(s), s);
});

test('both modes round trip separately; confirmation, local AI and inactive state preserved', async () => {
  const a = launch();
  const four = a.seed('cet4','four original'), six = a.seed('cet6','six original');
  for (const [backup, other] of [[six,'cet4'],[four,'cet6']]) {
    a.st.setMode(backup.mode);
    a.st.get().drafts.w_first = 'edited';
    a.st.get().aiConfig.apiKey = 'local unchanged';
    a.st.save();
    a.confirmAs(false);
    const before = [...a.writes], otherBefore = a.writes.get(a.key(other));
    await a.importText(JSON.stringify(backup));
    assert.deepEqual([...a.writes], before);
    a.confirmAs(true);
    await a.importText(JSON.stringify(backup));
    assert.deepEqual(copy(a.st.createStudyBackup()), backup);
    assert.equal(a.writes.get(a.key(other)), otherBefore);
    assert.equal(a.st.get().aiConfig.apiKey, 'local unchanged');
    assert.equal(a.st.get().fontSize, 18);
    assert.equal(a.st.get().theme, 'dark');
  }
  assert.equal(a.dialogs.length, 4);
});

test('wrong mode, malformed JSON, bad types, bad version and config-only are rejected', async () => {
  const a = launch();
  const six = a.seed('cet6','six'), four = a.seed('cet4','four');
  const before = [...a.writes];
  const badData = copy(four); badData.study.vocab = [null];
  const badCounter = copy(four); badCounter.study.qStats.sample_1.errCount = 'bad';
  const badVersion = { ...four, version: 123 };
  const unsafe = '{"drafts":{"__proto__":{"unexpected":true}}}';
  for (const input of [JSON.stringify(six),'{not json',JSON.stringify(badData),JSON.stringify(badCounter),JSON.stringify(badVersion),'{"aiConfig":{"apiKey":"ignore"}}',unsafe]) {
    await a.importText(input);
    assert.deepEqual([...a.writes], before);
    assert.equal(a.st.get().drafts.w_first,'four');
  }
  assert.equal(a.dialogs.length, 0);
  assert.equal(a.notices.length, 7);
});

test('old unlabelled backup requires informed confirmation and ignores old AI configuration', async () => {
  const a = launch(), four = a.seed('cet4','four');
  const legacy = { drafts: { w_first:'old draft' }, aiConfig: {apiKey:'fake key in old file'}, theme:'paper' };
  a.confirmAs(false);
  await a.importText(JSON.stringify(legacy));
  assert.match(a.dialogs[0], /旧备份.*无法自动核对/);
  assert.match(a.dialogs[0], /导入到四级/);
  assert.equal(a.st.get().drafts.w_first, 'four');
  a.confirmAs(true);
  await a.importText(JSON.stringify(legacy));
  const want = copy(four); want.study.drafts.w_first = 'old draft';
  assert.deepEqual(copy(a.st.createStudyBackup()), want);
  assert.equal(a.st.get().aiConfig.apiKey,'SYNTHETIC-KEY-NOT-REAL');
  assert.equal(a.st.get().theme,'dark');
});

test('changing modes during file reading does not restore into the new mode', async () => {
  const a = launch(), four = a.seed('cet4','four');
  let resolveText;
  const pending = a.ctx.App.importBackup({ files:[{text:() => new Promise(r => { resolveText = r; })}], value:'fixture' });
  a.st.setMode('cet6');
  const before = [...a.writes];
  resolveText(JSON.stringify(four));
  await pending;
  assert.deepEqual([...a.writes], before);
  assert.match(a.notices.at(-1), /模式已切换/);
  assert.equal(a.dialogs.length, 0);
});

test('failed storage write leaves both disk and active memory untouched', async () => {
  const a = launch(), four = a.seed('cet4','four');
  const before = [...a.writes];
  a.failWrites(); four.study.drafts.w_first = 'should not land';
  await a.importText(JSON.stringify(four));
  assert.deepEqual([...a.writes], before);
  assert.equal(a.st.get().drafts.w_first,'four');
  assert.match(a.notices.at(-1), /没有导入/);
});

test('review and dashboard keep imported identifiers and text out of inline JS', () => {
  const review = source('views/review.js'), dashboard = source('views/dashboard.js');
  for (const line of review.split('\n').filter(l => /onclick=.*(gradeWrong|removeWrong)/.test(l))) {
    assert.match(line, /this\.dataset\.wrongKey/);
    assert.ok(line.includes('App.esc(k)'));
  }
  assert.match(review, /pickDrill\(this\.dataset\.answer\)/);
  assert.match(dashboard, /App\.go\(this\.dataset\.part, \{filter: this\.dataset\.sub\}\)/);
});
