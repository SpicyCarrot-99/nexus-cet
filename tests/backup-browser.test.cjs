// Requires Playwright + Chromium. Run after applying the patch:
// NEXUS_CHROMIUM=/path/to/chromium node --test tests/backup-browser.test.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { once } = require('node:events');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '..', '04_本地离线刷题器');

test('real browser: export, mode selection, confirm/cancel and legacy import', { timeout: 60000 }, async () => {
  const server = http.createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
      if (!file.startsWith(root + path.sep)) throw Error('outside app');
      const types = {'.js':'text/javascript','.css':'text/css','.html':'text/html; charset=utf-8'};
      const body = await fs.readFile(file);
      res.setHeader('Content-Type',types[path.extname(file)] || 'application/octet-stream');
      res.end(body);
    } catch { res.statusCode = 404; res.end(); }
  }).listen(0, '127.0.0.1');
  let browser;
  try {
    await once(server,'listening');
    const origin = 'http://127.0.0.1:' + server.address().port;
    browser = await chromium.launch({
      executablePath: process.env.NEXUS_CHROMIUM || undefined,
      args:['--no-sandbox']
    });
    const page = await browser.newPage();
    await page.route('**/*', r => r.request().url().startsWith(origin + '/') ? r.continue() : r.abort());
    await page.addInitScript(() => {
      const s = { qStats:{ fixture_1:{ part:'reading',subType:'detail',okCount:1,errCount:1,lastCorrect:false } },
        aiConfig:{endpoint:'https://example.invalid',apiKey:'FAKE-KEY-BROWSER',model:'fixture'} };
      for (const m of ['cet4','cet6']) localStorage.setItem('nexus_' + m + '_state_v3',JSON.stringify({...s,drafts:{ w_fixture:m + '-original' }}));
    });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto(origin);
    const dialogs = [];
    let accept = false;
    page.on('dialog', async d => { dialogs.push(d.message()); await (accept ? d.accept() : d.dismiss()); });
    const downloadP = page.waitForEvent('download');
    await page.getByRole('button',{name:'导出进度 JSON'}).click();
    const download = await downloadP;
    assert.match(download.suggestedFilename(), /^nexus_cet4_backup_/);
    const serialized = await fs.readFile(await download.path(),'utf8');
    const four = JSON.parse(serialized);
    assert.equal(four.mode,'cet4');
    assert.equal(four.study.drafts.w_fixture,'cet4-original');
    assert.doesNotMatch(serialized,/FAKE-KEY-BROWSER|aiConfig|cet6-original/);

    const current = () => page.evaluate(() => ({mode:Nexus.State.getMode(), draft:Nexus.State.get().drafts.w_fixture, ai:Nexus.State.get().aiConfig.apiKey}));
    const importFile = raw => page.locator('input[accept=".json"]').setInputFiles({
      name:'backup.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(raw))
    });
    await page.locator('#mode-btn-cet6').click();
    await importFile(four);
    await page.getByText('这是四级备份，请切换到对应模式再导入',{exact:true}).waitFor();
    assert.deepEqual(await current(),{mode:'cet6',draft:'cet6-original',ai:'FAKE-KEY-BROWSER'});
    assert.equal(dialogs.length,0);

    await page.locator('#mode-btn-cet4').click();
    await page.evaluate(() => { Nexus.State.get().drafts.w_fixture='changed'; Nexus.State.save(); });
    await importFile(four);
    await page.waitForFunction(() => document.querySelector('input[accept=".json"]').value === '');
    assert.equal((await current()).draft,'changed');
    accept = true;
    await importFile(four);
    await page.getByText('四级学习进度已恢复',{exact:true}).waitFor();
    assert.equal((await current()).draft,'cet4-original');

    await importFile({ drafts:{w_fixture:'restored old backup'}, aiConfig:{apiKey:'NOT-THE-LOCAL-KEY'} });
    await page.waitForFunction(() => Nexus.State.get().drafts.w_fixture === 'restored old backup');
    assert.match(dialogs.at(-1),/旧备份.*无法自动核对/);
    assert.equal((await current()).ai,'FAKE-KEY-BROWSER');
    await page.locator('#mode-btn-cet6').click();
    assert.equal((await current()).draft,'cet6-original');
    assert.deepEqual(errors,[]);
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
});
