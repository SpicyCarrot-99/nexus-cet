'use strict';
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const source = readFileSync(join(__dirname, '..', '04_本地离线刷题器', 'core', 'state.js'), 'utf8');

const V3 = 'nexus_cet4_state_v3';
const V2 = 'nexus_cet4_state_v2';
const V1 = 'cet4_wrong_book_v1';
const REC = { drafts: { essay: 'older recovery copy' }, wrongBook: {}, vocab: [] };

function boot(initial = {}, { host = '127.0.0.1', recovery = REC } = {}) {
  const bytes = new Map(Object.entries(initial).map(([k, v]) => [k, JSON.stringify(v)]));
  const before = bytes.get(V3);
  const requests = [];
  const ctx = {
    localStorage: {
      getItem: key => bytes.get(key) ?? null,
      setItem: (key, value) => bytes.set(key, String(value))
    },
    location: { hostname: host },
    XMLHttpRequest: class {
      open(method, url) { requests.push([method, url]); }
      send() { this.status = 200; this.responseText = JSON.stringify(recovery); }
    }
  };
  ctx.window = ctx;
  vm.runInNewContext(source, ctx, { filename: 'core/state.js' });
  return { bytes, before, requests, state: JSON.parse(JSON.stringify(ctx.Nexus.State.get())) };
}

test('current CET4 draft and vocabulary survive launcher startup without any graded answers', () => {
  const saved = { qStats: {}, drafts: { essay: 'current draft' }, vocab: [{ word: 'new' }] };
  const { state, bytes, before, requests } = boot({ [V3]: saved });
  assert.deepEqual(state.drafts, saved.drafts);
  assert.deepEqual(state.vocab, saved.vocab);
  assert.equal(bytes.get(V3), before);
  assert.equal(requests.length, 0);
});

test('an intentionally empty existing profile is not reseeded at every startup', () => {
  const { state, bytes, before, requests } = boot({ [V3]: { drafts: {}, qStats: {} } });
  assert.deepEqual(state.drafts, {});
  assert.equal(bytes.get(V3), before);
  assert.equal(requests.length, 0);
});

test('v2 study state takes precedence over launcher recovery during migration', () => {
  const draft = { essay: 'v2 draft' };
  const { state, bytes, requests } = boot({ [V2]: { drafts: draft } });
  assert.deepEqual(state.drafts, draft);
  assert.deepEqual(JSON.parse(bytes.get(V3)).drafts, draft);
  assert.equal(requests.length, 0);
});

test('v1 wrong book takes precedence over launcher recovery during migration', () => {
  const wrongBook = { q1: { pid: 'sample', no: 1 } };
  const { state, bytes, requests } = boot({ [V1]: wrongBook });
  assert.deepEqual(state.wrongBook, wrongBook);
  assert.deepEqual(JSON.parse(bytes.get(V3)).wrongBook, wrongBook);
  assert.equal(requests.length, 0);
});

for (const host of ['localhost', '127.0.0.1']) {
  test('first launch on ' + host + ' can still seed a new profile', () => {
    const { state, bytes, requests } = boot({}, { host });
    assert.deepEqual(state.drafts, REC.drafts);
    assert.deepEqual(JSON.parse(bytes.get(V3)).drafts, REC.drafts);
    assert.deepEqual(requests, [['GET', './recovered_progress.json']]);
  });
}

test('a fresh non-loopback web profile never requests launcher recovery', () => {
  const { state, bytes, requests } = boot({}, { host: 'example.invalid' });
  assert.deepEqual(state.drafts, {});
  assert.equal(bytes.has(V3), false);
  assert.equal(requests.length, 0);
});
