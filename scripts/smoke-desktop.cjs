// Run the compiled Electron app with isolated gateway, config and Chromium profiles.
const { mkdtempSync, readFileSync, writeFileSync, rmSync } = require('node:fs');
const { join } = require('node:path');
const { tmpdir } = require('node:os');
const { once } = require('node:events');
const assert = require('node:assert/strict');

async function launch() {
  const listener = require('node:net').createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const port = listener.address().port;
  listener.close();
  const root = mkdtempSync(join(tmpdir(), 'mirage-smoke-'));
  try {
    const config = join(root, 'config.json');
    writeFileSync(config, '{}');
    const child = require('node:child_process').spawnSync(require('electron'), [
      __filename, '--user-data-dir=' + join(root, 'profile'), '--disable-gpu',
    ], {
      stdio: 'inherit', timeout: 60000, killSignal: 'SIGKILL',
      env: { ...process.env, MIRAGE_CONFIG_PATH: config, MIRAGE_PORT: String(port),
        MIRAGE_DATA_DIR: join(root, 'data'), MIRAGE_UI_DEV_URL: '', MIRAGE_RESTART_DRY_RUN: '1' },
    });
    if (child.error) throw child.error;
    assert.equal(child.status, 0);
    assert.equal(readFileSync(config, 'utf8'), '{}');
    assert.equal(readFileSync(join(root, 'passed'), 'utf8'), process.platform);
    console.log('Desktop smoke passed on', process.platform, process.arch);
  } finally {
    rmSync(root, { force: true, recursive: true, maxRetries: 5 });
  }
}

async function smoke() {
  const { app } = require('electron');
  assert.ok(process.env.MIRAGE_CONFIG_PATH && process.env.MIRAGE_DATA_DIR && process.env.MIRAGE_PORT);
  const firstWindow = once(app, 'browser-window-created');
  await import('../apps/desktop/dist/main.js');
  const [, window] = await firstWindow;
  const wc = window.webContents;
  if (wc.isLoading() || !wc.getURL()) await once(wc, 'did-finish-load');
  const evaluate = code => wc.executeJavaScript(code);
  const wait = async selector => {
    for (let i = 0; i < 100; i++) {
      if (await evaluate('!!document.querySelector(' + JSON.stringify(selector) + ')')) return;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw Error('Missing desktop control: ' + selector);
  };
  async function click(selector) {
    await wait(selector);
    await evaluate('document.querySelector(' + JSON.stringify(selector) + ').click()');
  }
  await click('.guide-links button:last-child');
  await wait('.diag-trigger');
  await click('[data-page=settings]');
  await wait('.settings-links');
  assert.equal(await evaluate("document.querySelectorAll('.settings-links button').length"), 2);
  await click('[data-page=routing]');
  await wait('.route-toolbar');
  // Simulate a release event over real IPC, without downloading or installing anything.
  wc.send('mirage:update-available', { latest: '9.9.9', available: true });
  await wait('[data-page=settings] span');
  await wait('.notice-content .primary-button');
  assert.match(await evaluate("document.querySelector('.notice-content').innerText"), /9\.9\.9/);
  await click('.notice-content .primary-button');
  await wait('.download-update');
  await click('[data-page=capabilities]');
  await wait('.cap-accordion');
  wc.send('mirage:navigate', 'updates');
  await wait('.check-update');
  await wait('.download-update');
  writeFileSync(join(process.env.MIRAGE_DATA_DIR, '..', 'passed'), process.platform);
  app.exit(0);
}

if (process.versions.electron) {
  setTimeout(() => require('electron').app.exit(1), 45000);
  smoke().catch(error => { console.error(error); require('electron').app.exit(1); });
} else {
  launch().catch(error => { console.error(error); process.exitCode = 1; });
}
