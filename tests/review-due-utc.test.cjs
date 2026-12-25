'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const app = path.join(__dirname, '..', '04_本地离线刷题器');
const stateCode = fs.readFileSync(path.join(app, 'core/state.js'), 'utf8');
const reviewCode = fs.readFileSync(path.join(app, 'views/review.js'), 'utf8');

// No question banks, local files, real localStorage, or network calls.
function createApp(instant) {
  let now = Date.parse(instant);
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [now])); }
    static now() { return now; }
  }
  const memory = new Map();
  const panels = { content: {}, topbar: {}, 'audio-dock': {} };
  const toasts = [];
  const env = {
    Date: Clock, location: { hostname: 'test.invalid' },
    localStorage: { getItem: k => memory.get(k) ?? null, setItem: (k, v) => memory.set(k, String(v)) },
    document: { getElementById: id => panels[id] || null },
    App: { esc: x => String(x ?? ''), toast: msg => toasts.push(msg) }
  };
  env.window = env;
  vm.createContext(env);
  vm.runInContext(stateCode, env);
  vm.runInContext(reviewCode, env);
  return { state: env.Nexus.State, view: env.Nexus.Views.Review, panels, toasts,
    setTime: (ms) => { now = ms; } };
}

const cases = [
  ['spring forward', 'America/New_York', '2026-03-08T00:30:00Z', 0, '2026-03-09'],
  ['fall back', 'America/New_York', '2026-10-31T23:30:00Z', 0, '2026-11-01'],
  ['before Shanghai midnight', 'Asia/Shanghai', '2026-12-31T15:59:59Z', 0, '2027-01-01'],
  ['after Shanghai midnight', 'Asia/Shanghai', '2026-12-31T16:00:01Z', 0, '2027-01-01'],
  ['after UTC midnight', 'Asia/Shanghai', '2027-01-01T00:00:01Z', 0, '2027-01-02'],
  ['leap day', 'UTC', '2028-02-28T23:59:59Z', 0, '2028-02-29'],
  ['multi-day across DST', 'America/New_York', '2026-03-06T00:30:00Z', 3, '2026-03-09'],
  ['multi-day across year', 'Asia/Shanghai', '2026-12-30T16:30:00Z', 3, '2027-01-02']
];

for (const [label, zone, instant, grade, due] of cases) {
  test(label, () => {
    const original = process.env.TZ;
    process.env.TZ = zone;
    try {
      const {state, view, panels, toasts, setTime} = createApp(instant);
      for (const mode of ['cet4', 'cet6']) {
        setTime(Date.parse(instant));
        state.setMode(mode);
        view.resetForMode();
        const st = state.get();
        st.vocab.push({word: 'synthetic-' + mode}, {word: 'untouched', due: '2039-12-31'});
        state.recordAnswer({id:'fake', label:'demo', setLabel:'set'}, {no:1, part:'reading', stem:'synthetic wrong item', answer:'A'}, 'B');
        view.gradeVocab(grade);
        view.gradeWrong('fake_1', grade);
        assert.equal(st.vocab[0].due, due, mode + ' vocab');
        assert.equal(st.wrongBook.fake_1.due, due, mode + ' wrong book');
        assert.deepEqual(toasts.slice(-2), Array(2).fill('已安排下次复习：' + due));
        assert.ok(panels.content.innerHTML.includes('下次复习：' + due));
        assert.equal(st.vocab[0].interval, grade === 3 ? 3 : 1);
        assert.equal(st.vocab[0].ease, grade === 3 ? 2.6 : 2.5);
        assert.equal(st.lastWrongReviewDate, instant.slice(0, 10));
        assert.equal(st.lastVocabReviewDate, instant.slice(0, 10));

        view.toggleWrongDue();
        const boundary = Date.parse(due + 'T00:00:00Z');
        for (const [ms, count] of [[boundary - 1, 0], [boundary, 1]]) {
          setTime(ms);
          view.renderWrongBook();
          assert.equal(panels.content.innerHTML.includes('synthetic wrong item'), count === 1);
          assert.equal(state.getDueCounts().vocab, count);
          assert.equal(state.getDueCounts().wrong, count);
        }
        const backup = state.createStudyBackup();
        state.restoreStudyBackup(backup, mode);
        assert.equal(state.get().vocab[1].due, '2039-12-31');
        assert.equal(state.get().wrongBook.fake_1.due, due);
        const other = mode === 'cet4' ? 'cet6' : 'cet4';
        state.setMode(other);
        assert.throws(() => state.restoreStudyBackup(backup, other), /请切换到对应模式/);
        assert.equal(state.get().vocab.some(w => w.word === 'synthetic-' + mode), false);
      }
    } finally {
      if (original === undefined) delete process.env.TZ;
      else process.env.TZ = original;
    }
  });
}
