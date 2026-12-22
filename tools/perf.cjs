'use strict';
// Performance probe on the packaged game: boot, lobby preview, match start,
// restart, and sustained 5v5 fps with four local humans.
const fs = require('fs'), os = require('os'), path = require('path');
const { _electron: electron } = require('playwright-core');
const ROOT = path.resolve(__dirname, '..');
const exe = path.join(ROOT, '回旋镖大作战', '回旋镖大作战.exe');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const env = { ...process.env }; delete env.ELECTRON_RUN_AS_NODE;
  const udd = fs.mkdtempSync(path.join(os.tmpdir(), 'ep11-perf-'));
  const t0 = Date.now();
  const app = await electron.launch({ executablePath: exe, args: ['--user-data-dir=' + udd], env, timeout: 60000 });
  const page = await app.firstWindow({ timeout: 60000 });
  await page.addInitScript(() => {
    const mk = idx => ({ index: idx, id: 'Xbox Wireless Controller ' + idx, connected: true, mapping: 'standard', axes: [0,0,0,0], buttons: Array.from({length:17},()=>({pressed:false,value:0,touched:false})) });
    window.__fakePads = [mk(0), mk(1), mk(2)];
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => window.__fakePads });
  });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__EP11UI && window.__EP11UI.state.screen === 'lobby', null, { timeout: 30000 });
  const lobbyMs = Date.now() - t0;
  await page.waitForFunction(() => window.__EP11_PAGE__.view?.rp && window.__EP11_PAGE__.view.ready, null, { timeout: 20000 });
  const previewMs = Date.now() - t0;
  await sleep(500);
  // 5v5 with four humans
  await page.locator('.g-mode[data-v="5"]').click();
  await sleep(300);
  for (const seat of [5, 6, 7]) {
    await page.locator(`.g-seat[data-i="${seat}"]`).click();
    await sleep(100);
    await page.locator('[data-act="pick-new"]').click();
    await sleep(160);
  }
  await sleep(300);
  const t1 = Date.now();
  await page.locator('.g-start').click();
  await page.waitForFunction(() => { const s = window.__EP11_PAGE__.getSession(); return s.kind === 'live' && s.P && s.P.frames.length >= 1; }, null, { timeout: 60000 });
  const firstFrameMs = Date.now() - t1;
  await page.waitForFunction(() => { const s = window.__EP11_PAGE__.getSession(); return s.kind === 'live' && s.P && s.P.frames.length > 40; }, null, { timeout: 60000 });
  const startMs = Date.now() - t1;
  // sustained fps while all humans move / throw
  await page.keyboard.down('d');
  await page.evaluate(() => { window.__fakePads.forEach(pd => { pd.axes[0] = 0.8; pd.buttons[7].pressed = true; pd.buttons[7].value = 1; }); });
  const samples = [];
  for (let i = 0; i < 6; i++) {
    await sleep(1000);
    samples.push(await page.evaluate(() => {
      const v = window.__EP11_PAGE__.view, m = window.__EP11_PAGE__.getSession().match;
      return { fps: +(v.fps ?? 0).toFixed(1), dpr: v.dpr, steps: m.stats.filter(x => x).reduce((a, x) => a + (x.avgMs || 0), 0) / Math.max(1, m.stats.filter(x => x).length) };
    }));
  }
  await page.keyboard.up('d');
  await page.evaluate(() => { window.__fakePads.forEach(pd => { pd.axes[0] = 0; pd.buttons[7].pressed = false; pd.buttons[7].value = 0; }); });
  // restart timing (pause -> restart)
  await page.keyboard.press('Escape');
  await sleep(350);
  const t2 = Date.now();
  await page.locator('[data-act="restart"]').click();
  await page.waitForFunction(() => { const s = window.__EP11_PAGE__.getSession(); return window.__EP11UI.state.screen === 'play' && s.kind === 'live' && s.P && s.P.frames.length >= 1; }, null, { timeout: 60000 });
  const restartFirstFrameMs = Date.now() - t2;
  const gpu = await page.evaluate(() => {
    const g = window.__EP11_PAGE__.view.renderer.getContext();
    const d = g.getExtension('WEBGL_debug_renderer_info');
    return { gpu: d ? g.getParameter(d.UNMASKED_RENDERER_WEBGL) : 'n/a', view: [window.__EP11_PAGE__.view.viewW, window.__EP11_PAGE__.view.viewH], dpr: window.__EP11_PAGE__.view.dpr };
  });
  console.log(JSON.stringify({ lobbyMs, previewMs, firstFrameMs, startMs, restartFirstFrameMs, samples, gpu }, null, 2));
  await app.close();
  fs.rmSync(udd, { recursive: true, force: true });
})().catch(e => { console.error(e); process.exit(1); });
