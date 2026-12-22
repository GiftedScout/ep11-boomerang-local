'use strict';
// Full E2E regression against the packaged portable exe.
// Covers: lobby, free seat/AI/character editing (26 programs), up to 4 local
// humans on keyboard/mouse + gamepads + second keyboard, shared camera,
// pause/restart/settings, match results, all 6 modes, persistence, removed
// online/replay chrome, offline guarantee and fullscreen switching.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.resolve(__dirname, '..');
const EXE = process.env.EP11_EXE || path.join(ROOT, '回旋镖大作战', '回旋镖大作战.exe');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
let _app = null, _udd = null;
function check(name, cond, info) {
  results.push({ name, ok: !!cond });
  const extra = info === undefined ? '' : ' ' + JSON.stringify(info);
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : extra));
}

(async () => {
  if (!fs.existsSync(EXE)) throw new Error('packaged exe not found: ' + EXE);
  const env = { ...process.env, EP11_E2E: '1' };
  delete env.ELECTRON_RUN_AS_NODE;
  _udd = fs.mkdtempSync(path.join(os.tmpdir(), 'ep11-e2e-'));
  _app = await electron.launch({ executablePath: EXE, args: ['--user-data-dir=' + _udd], env, timeout: 60000 });
  const udd = _udd, app = _app;
  const page = await app.firstWindow({ timeout: 60000 });
  const errors = [];
  const requests = [];
  page.on('pageerror', e => { errors.push('pageerror: ' + e.message); console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 4).join(' | ')); });
  page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });
  page.on('response', r => { if (r.status() >= 400) errors.push('http ' + r.status() + ': ' + r.url().slice(0, 140)); });
  page.on('request', r => requests.push(r.url()));

  // fake gamepads (3 connected) installed before every navigation
  await page.addInitScript(() => {
    // hidden Electron windows stop compositor frames; drive rAF from timers in tests
    window.requestAnimationFrame = cb => setTimeout(() => cb(performance.now()), 16);
    window.cancelAnimationFrame = id => clearTimeout(id);
    const mk = idx => ({
      index: idx, id: 'Xbox Wireless Controller ' + idx, connected: true, mapping: 'standard',
      axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0, touched: false })),
    });
    window.__allPads = [mk(0), mk(1), mk(2)];
    window.__fakePads = window.__allPads.slice();
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => window.__fakePads });
  });
  const reloadToLobby = async () => {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => window.__EP11UI && window.__EP11UI.state.screen === 'lobby' && window.__EP11_PAGE__?.getSession, null, { timeout: 30000 });
    await sleep(500);
  };
  await reloadToLobby();
  await page.waitForFunction(() => !!document.getElementById('ep11-backdrop'), null, { timeout: 20000 });
  await sleep(350);

  const prefs = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__EP11UI.prefs)));
  const waitLive = (minFrames = 14, timeout = 60000) => page.waitForFunction(n => {
    const s = window.__EP11_PAGE__.getSession();
    return window.__EP11UI.state.screen === 'play' && s.kind === 'live' && s.P && s.P.frames.length >= n;
  }, minFrames, { timeout, polling: 50 });
  const waitLobby = (timeout = 20000) => page.waitForFunction(() => {
    return window.__EP11UI.state.screen === 'lobby' && !window.__EP11_PAGE__.view.live;
  }, null, { timeout });
  const openSettings = async () => {
    await page.locator('.g-lobby [data-act="settings"]').click();
    await page.waitForFunction(() => window.__EP11UI.state.screen === 'settings', null, { timeout: 5000 });
    await sleep(180);
  };
  const closeSettings = async () => {
    await page.locator('.g-settings .g-top-actions [data-act="settings-back"]').click();
    await page.waitForFunction(() => window.__EP11UI.state.screen === 'lobby', null, { timeout: 5000 });
    await sleep(180);
  };
  const fullscreen = () => app.evaluate(() => !!(globalThis.__ep11E2eFullscreen && globalThis.__ep11E2eFullscreen()));
  const startMatch = async () => { await page.locator('.g-start').click(); await waitLive(); await sleep(150); };
  const toLobbyByPause = async () => {
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => window.__EP11UI.state.screen === 'pause', null, { timeout: 8000 });
    await page.locator('[data-act="to-lobby"]').click();
    await waitLobby();
    await sleep(260);
  };
  const fastForwardToResult = async () => {
    await page.evaluate(() => { window.__EP11_PAGE__.getSession().match.setSpeed(0); });
    await page.waitForFunction(() => window.__EP11UI.state.screen === 'result' && window.__EP11UI.state.result, null, { timeout: 180000, polling: 100 });
    await sleep(250);
  };
  const pickNewHuman = async seat => {
    await page.locator(`.g-seat[data-i="${seat}"]`).click();
    await sleep(160);
    await page.locator('[data-act="pick-new"]').click();
    await sleep(300);
  };

  // ---------------- T1 boot / lobby / removed non-game chrome ----------------
  const t1 = await page.evaluate(() => {
    const cs = s => { const e = document.querySelector(s); return e ? getComputedStyle(e).display : 'missing'; };
    const text = document.querySelector('.g-lobby')?.innerText || '';
    return {
      title: document.title,
      screen: window.__EP11UI.state.screen,
      modes: document.querySelectorAll('.g-mode').length,
      maps: document.querySelectorAll('.g-map').length,
      seats: document.querySelectorAll('.g-seat').length,
      seatNames: [...document.querySelectorAll('.g-seat-nm')].map(x => x.textContent),
      padOn: document.querySelectorAll('.g-pad.on').length,
      chrome: {
        head: cs('header.bm-head'), side: cs('#side'), tabs: cs('#bm-tabs'), bar: cs('#bar'),
        corner: cs('#corner'), ovStart: cs('#ov-start'), ovEnd: cs('#ov-end'),
      },
      banned: /在线排位|排行榜|精选回放|程序互打|多局定级|排位赛/.test(text),
      devCopy: /本地版|同屏|真人|离线|WASM|C\+\+/.test(text),
      shell: !!document.getElementById('ep11-shell'),
      kind: window.__EP11_PAGE__.getSession().kind,
      viewLive: !!window.__EP11_PAGE__.view.live,
      backdrop: (() => { const b = document.getElementById('ep11-backdrop'); return b ? getComputedStyle(b).display : 'missing'; })(),
      tuningRows: document.querySelectorAll('.g-ctl-opts').length,
      tuningButtons: document.querySelectorAll('.g-lobby [data-act="delay"],.g-lobby [data-act="res"],.g-lobby [data-act="shadow"],.g-lobby [data-act="fps"]').length,
      settingsBtn: !!document.querySelector('.g-lobby [data-act="settings"]'),
      settingScreen: document.querySelectorAll('.g-settings').length,
      zoom: +getComputedStyle(document.getElementById('ep11-shell')).zoom,
      expZoom: window.__EP11UI.computeUiScale(),
      shellRect: (() => { const r = document.getElementById('ep11-shell').getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)]; })(),
      vp: [innerWidth, innerHeight],
      scales: [[window.__EP11UI.computeUiScale(2560, 1600), 1.7778], [window.__EP11UI.computeUiScale(1440, 900), 1], [window.__EP11UI.computeUiScale(1024, 680), 0.8], [window.__EP11UI.computeUiScale(3840, 2160), 2.4]],
    };
  });
  check('T1 lobby boots with static backdrop: 6 modes, 6 maps, 2 seats', t1.shell && t1.screen === 'lobby' && t1.modes === 6 && t1.maps === 6 && t1.seats === 2 && t1.kind !== 'preview' && t1.viewLive === false && t1.backdrop === 'block' && t1.settingsBtn, t1);
  check('T1 lobby has no tuning controls (resolution / shadow / delay / assist live in Settings)', t1.tuningRows === 0 && t1.tuningButtons === 0 && t1.settingScreen === 0, t1);
  const scalesOk = t1.scales.every(([a, b]) => Math.abs(a - b) < 0.002);
  check('T1 UI scales with the window and shell covers the viewport (zoomed layout, no fixed-size UI)', Math.abs(t1.zoom - t1.expZoom) < 0.002 && t1.shellRect.join() === '0,0,' + t1.vp.join() && scalesOk, { zoom: t1.zoom, expZoom: t1.expZoom, shellRect: t1.shellRect, scales: t1.scales });
  check('T1 seat defaults: P1 (human) vs AI 强陪练', t1.seatNames.join('/') === 'P1/强陪练' && t1.padOn === 3, { names: t1.seatNames, padOn: t1.padOn });
  check('T1 original page chrome hidden; online/replay copy gone', Object.values(t1.chrome).every(v => v === 'none') && !t1.banned, { chrome: t1.chrome, banned: t1.banned });
  check('T1 title set and replay page removed', t1.title === '回旋镖大作战' && !fs.existsSync(path.join(ROOT, 'app', 'replay.html')) && !fs.existsSync(path.join(ROOT, 'app', 'gen', 'ep11.376fabff', 'replays')), { title: t1.title });
  check('T1 lobby copy carries no dev wording (本地版 / 同屏 / 真人 / 离线)', !t1.devCopy, { devCopy: t1.devCopy });

  // ---------------- T2 lineup editing: mode, map, 26 bots, seats, chars, inputs ----------------
  await page.locator('.g-mode[data-v="1"]').click();
  await sleep(450);
  let p2 = await prefs();
  check('T2 4-player FFA defaults: 4 seats, P1 vs strong/mid/weak', p2.lineups['1'].join() === 'h0,strong,mid,weak' && await page.locator('.g-seat').count() === 4, p2.lineups['1']);

  // seat 4 picker: AI list is 13 / 10 / 3 = 26 programs; pick fable-t
  await page.locator('.g-seat[data-i="3"]').click();
  await sleep(180);
  const pk = await page.evaluate(() => ({
    modal: !!document.querySelector('.g-modal'),
    soloBots: document.querySelectorAll('.g-bot').length,
    tabs: [...document.querySelectorAll('.g-ptab')].map(x => x.textContent.replace(/\s+/g, ' ').trim()),
  }));
  check('T2 seat picker: AI list 13/10/3, 26 total', pk.modal && pk.soloBots === 13 && pk.tabs.join('|') === '海选版13|团队终版10|官方陪练3', pk);
  await page.evaluate(() => { window.__pkNode = document.getElementById('g-picker'); });
  await page.locator('.g-ptab[data-v="team"]').click();
  await sleep(100);
  const pkSwitch = await page.evaluate(() => ({
    same: document.getElementById('g-picker') === window.__pkNode,
    bots: document.querySelectorAll('.g-bot').length,
    anim: getComputedStyle(window.__pkNode).animationName,
  }));
  check('T2 picker tab switch refreshes in place (backdrop not rebuilt -> no flicker)', pkSwitch.same && pkSwitch.bots === 10 && pkSwitch.anim === 'gFade', pkSwitch);
  const teamBots = await page.locator('.g-bot').count();
  await page.locator('.g-bot[data-v="fable-t"]').click();
  await sleep(350);
  p2 = await prefs();
  check('T2 pick AI program fable-t into seat 4', teamBots === 10 && p2.lineups['1'][3] === 'fable-t' && (await page.locator('.g-seat[data-i="3"] .g-seat-nm').textContent()) === 'Fable', { teamBots, line: p2.lineups['1'] });

  // add humans P2..P4 at seats 2..4
  await pickNewHuman(1);
  p2 = await prefs();
  check('T2 add P2 at seat 2 with gamepad 1 auto-assigned', p2.lineups['1'].join() === 'h0,h1,mid,fable-t' && p2.inputs[1] === 'pad:0', { line: p2.lineups['1'], inputs: p2.inputs.slice(0, 2) });
  await pickNewHuman(2);
  await pickNewHuman(3);
  p2 = await prefs();
  check('T2 add P3/P4 at seats 3/4 (FFA full with 4 humans)', p2.lineups['1'].join() === 'h0,h1,h2,h3' && p2.inputs.slice(0, 4).join() === 'km,pad:0,pad:1,pad:2' && (await page.locator('.g-seat.human').count()) === 4, { line: p2.lineups['1'], inputs: p2.inputs.slice(0, 4) });

  // P1 character picker (13 looks) -> sol
  await page.locator('.g-seat[data-i="0"]').click();
  await sleep(180);
  const humanPk = await page.evaluate(() => ({
    chars: document.querySelectorAll('.g-char').length,
    remove: !!document.querySelector('[data-act="pick-remove"]'),
    move: document.querySelectorAll('[data-act="pick-move"]').length,
  }));
  await page.locator('.g-char[data-v="sol"]').click();
  await sleep(300);
  p2 = await prefs();
  check('T2 human seat picker: 13 character looks, remove + move actions', humanPk.chars === 13 && humanPk.remove && humanPk.move === 3 && p2.chars[0] === 'sol', { humanPk, char0: p2.chars[0] });

  // swap seats: move P2 to seat 1, then back
  await page.locator('.g-seat[data-i="0"]').click();
  await sleep(150);
  await page.locator('[data-act="pick-move"][data-k="1"]').click();
  await sleep(300);
  p2 = await prefs();
  const swappedNames = await page.evaluate(() => [...document.querySelectorAll('.g-seat-nm')].map(x => x.textContent));
  check('T2 moving P2 to seat 1 swaps P1/P2 seats', p2.lineups['1'].join() === 'h1,h0,h2,h3' && swappedNames.join('/') === 'P2/P1/P3/P4', { line: p2.lineups['1'], swappedNames });
  await page.locator('.g-seat[data-i="1"]').click();
  await sleep(150);
  await page.locator('[data-act="pick-move"][data-k="1"]').click();
  await sleep(300);
  p2 = await prefs();
  check('T2 move P2 back restores P1..P4 seat order', p2.lineups['1'].join() === 'h0,h1,h2,h3', p2.lineups['1']);

  // remove P4 to AI then re-add -> renumbered cleanly
  await page.locator('.g-seat[data-i="3"]').click();
  await sleep(150);
  await page.locator('[data-act="pick-remove"]').click();
  await sleep(300);
  const afterRemove = (await prefs()).lineups['1'].slice();
  await pickNewHuman(3);
  p2 = await prefs();
  check('T2 removing/re-adding P4 keeps human ids contiguous', afterRemove.join() === 'h0,h1,h2,weak' && p2.lineups['1'].join() === 'h0,h1,h2,h3' && await page.locator('.g-seat.human').count() === 4, { afterRemove, line: p2.lineups['1'] });

  // duplicate-source select swaps devices between players
  await page.selectOption('select[data-slot="0"]', 'pad:0');
  await sleep(250);
  const swap1 = (await prefs()).inputs.slice(0, 2);
  await page.selectOption('select[data-slot="0"]', 'km');
  await sleep(250);
  const swap2 = (await prefs()).inputs.slice(0, 2);
  check('T2 selecting a used device swaps sources between players', swap1.join() === 'pad:0,km' && swap2.join() === 'km,pad:0', { swap1, swap2 });

  // missing gamepad blocks start with a clear toast
  await page.evaluate(() => { window.__fakePads.pop(); window.dispatchEvent(new Event('gamepadconnected')); });
  await sleep(350);
  await page.locator('.g-start').click();
  await sleep(250);
  const blocked = await page.evaluate(() => ({ screen: window.__EP11UI.state.screen, toast: document.querySelector('.local-toast')?.textContent || '' }));
  check('T2 missing gamepad blocks start with clear message', blocked.screen === 'lobby' && /P4/.test(blocked.toast) && /手柄 3/.test(blocked.toast), blocked);
  await page.evaluate(() => { window.__fakePads.push(window.__allPads[2]); window.dispatchEvent(new Event('gamepadconnected')); });
  await sleep(350);

  // map switching persists
  await page.locator('.g-map[data-v="icefloes"]').click();
  await sleep(350);
  p2 = await prefs();
  check('T2 map selection updates and persists', p2.map === 'icefloes' && await page.locator('.g-map.on').getAttribute('data-v') === 'icefloes', p2.map);

  // ---------------- T2b loading page + slide transitions + cancel ----------------
  // re-render inside a screen must not replay the page transition
  await page.locator('.g-mode[data-v="2"]').click();
  await sleep(60);
  const sameScreenAnim = await page.evaluate(() => {
    const root = document.querySelector('.g-lobby');
    return root === null ? '' : getComputedStyle(root).animationName;
  });
  await page.locator('.g-mode[data-v="1"]').click();
  await sleep(300);
  await page.locator('.g-map:not(.on)').first().click();
  await sleep(320);
  const afterClickAnim = await page.evaluate(() => {
    const root = document.querySelector('.g-lobby');
    return { anim: getComputedStyle(root).animationName, hasEnter: root.classList.contains('g-enter') };
  });
  check('T2b in-page changes do not replay the slide transition (no flicker)', sameScreenAnim !== 'none' ? afterClickAnim.anim === 'none' && !afterClickAnim.hasEnter : !afterClickAnim.hasEnter, { sameScreenAnim, afterClickAnim });

  // start -> loading page: new match stays frozen behind it until ready
  await page.locator('.g-start').click();
  await page.waitForFunction(() => {
    const s = window.__EP11_PAGE__.getSession();
    return window.__EP11UI.state.screen === 'loading' && !!document.querySelector('.g-loading') && s && s.match;
  }, null, { timeout: 15000 });
  const loadState = await page.evaluate(() => {
    const s = window.__EP11_PAGE__.getSession(), root = document.querySelector('.g-loading');
    return {
      screen: window.__EP11UI.state.screen,
      hasPage: !!root,
      lobbyGone: !document.querySelector('.g-lobby'),
      anim: root ? getComputedStyle(root).animationName : '',
      paused: s.match?.paused,
      frames: s.P?.frames?.length,
      text: root?.innerText.replace(/\s+/g, ' ').trim() || '',
      cover: !!root?.querySelector('img'),
      fullscreen: true,
    };
  });
  if (process.env.EP11_SHOTS === '1') await page.screenshot({ path: path.join(ROOT, 'build', 'e2e-loading.png') }).catch(() => {});
  check('T2b start shows a simple text loading page (no cover art) while the match is frozen', loadState.screen === 'loading' && loadState.hasPage && loadState.lobbyGone && loadState.paused === true && loadState.frames === 1 && !loadState.cover && /4 人混战/.test(loadState.text) && /4 名玩家/.test(loadState.text) && (loadState.anim === 'gPageIn' || loadState.anim === 'gPageOut'), loadState);
  await waitLive(20);
  const afterLoad = await page.evaluate(() => ({
    screen: window.__EP11UI.state.screen, loadingGone: !document.querySelector('.g-loading'),
    shellOff: document.getElementById('ep11-shell').classList.contains('off'),
    paused: window.__EP11_PAGE__.getSession().match?.paused,
  }));
  check('T2b loading page gives way to the live match (intro runs after reveal)', afterLoad.screen === 'play' && afterLoad.loadingGone && afterLoad.shellOff && afterLoad.paused === false, afterLoad);

  // cancel loading with ESC -> back to the static lobby, no live view
  await toLobbyByPause();
  await page.locator('.g-start').click();
  await page.waitForFunction(() => window.__EP11UI.state.screen === 'loading' && !!document.querySelector('.g-loading'), null, { timeout: 10000 });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__EP11UI.state.screen === 'lobby' && !!document.querySelector('.g-lobby'), null, { timeout: 10000 });
  await sleep(200);
  const cancelled = await page.evaluate(() => ({
    screen: window.__EP11UI.state.screen, loading: !!document.querySelector('.g-loading'),
    viewLive: !!window.__EP11_PAGE__.view.live, backdrop: getComputedStyle(document.getElementById('ep11-backdrop')).display,
    anim: getComputedStyle(document.querySelector('.g-lobby')).animationName,
  }));
  check('T2b ESC during loading cancels back to the lobby (no live view, slide-in page)', cancelled.screen === 'lobby' && !cancelled.loading && cancelled.viewLive === false && cancelled.backdrop === 'block' && cancelled.anim === 'gPageIn', cancelled);

  // ---------------- T3 FFA with four local humans ----------------
  await page.locator('.g-start').click();
  await waitLive(20);
  await sleep(400);
  const t3 = await page.evaluate(() => {
    const s = window.__EP11_PAGE__.getSession(), pg = window.__EP11_PAGE__;
    const f = s.P.frames.at(-1);
    return {
      screen: window.__EP11UI.state.screen, mode: s.mode, hs: s.humanSeats, duo: pg.view.duo || [],
      seats: s.seats.map(x => x.name || x.bot), delay: s.match.cfg?.delay,
      pos: [0, 1, 2, 3].map(i => ({ x: f.players[i].x, y: f.players[i].y })),
      labels: pg.view.hud?.info?.labels?.slice(0, 4),
      shellOff: document.getElementById('ep11-shell').classList.contains('off'),
      pill: document.getElementById('ep11-ingame-pill')?.classList.contains('on'),
    };
  });
  const fsLive = await fullscreen();
  check('T3 FFA live with 4 humans, delay 0, fullscreen + pause pill', t3.screen === 'play' && t3.mode === 1 && t3.hs.join() === '0,1,2,3' && t3.duo.join() === '0,1,2,3' && t3.seats.join('|') === 'P1|P2|P3|P4' && t3.delay === 0 && t3.shellOff && t3.pill && fsLive, { t3, fsLive });
  check('T3 HUD labels are P1..P4 (no single 你 suffix)', t3.labels && t3.labels.join('/') === 'P1/P2/P3/P4', t3.labels);

  // move all four with their own device; P3 (pad 2nd) throws
  await page.keyboard.down('d');
  await page.evaluate(() => {
    const P = window.__fakePads;
    P[0].axes[0] = 0.9; P[1].axes[0] = -0.9; P[2].axes[1] = 0.9;
    P[1].buttons[7].pressed = true; P[1].buttons[7].value = 1;
  });
  await sleep(800);
  await page.evaluate(() => { window.__fakePads.forEach(pd => { pd.axes.fill(0); pd.buttons.forEach(b => { b.pressed = false; b.value = 0; }); }); });
  await page.keyboard.up('d');
  await sleep(150);
  const t3b = await page.evaluate(() => {
    const s = window.__EP11_PAGE__.getSession(), pg = window.__EP11_PAGE__, f = s.P.frames.at(-1);
    const proj = [0, 1, 2, 3].map(i => pg.view.project(f.players[i].x, f.players[i].y, 0.5));
    return {
      pos: [0, 1, 2, 3].map(i => ({ x: f.players[i].x, y: f.players[i].y })),
      throwSeen: s.P.frames.slice(-45).some(fr => fr.darts && fr.darts[2] && fr.darts[2].st),
      aims: [...document.querySelectorAll('.ep11-aim.on')].map(e => e.querySelector('b').textContent),
      proj, view: [pg.view.viewW, pg.view.viewH],
      infos: s.input.seatInfos().map(i => i.label + ':' + i.src),
    };
  });
  const movedAll = t3b.pos[0].x - t3.pos[0].x > 0.25 && t3b.pos[1].x - t3.pos[1].x > 0.25 && t3b.pos[2].x - t3.pos[2].x < -0.25 && t3b.pos[3].y - t3.pos[3].y > 0.25;
  const inView = t3b.proj.every(q => q && q[0] > 0 && q[0] < t3b.view[0] && q[1] > 40 && q[1] < t3b.view[1]);
  check('T3 keyboard + 3 gamepads each control their own human (move + throw)', movedAll && t3b.throwSeen && t3b.infos.join() === 'P1:km,P2:pad,P3:pad,P4:pad', { infos: t3b.infos, before: t3.pos, after: t3b.pos, throw: t3b.throwSeen });
  check('T3 shared camera frames all four humans + three aim markers', t3.duo.join() === '0,1,2,3' && inView && t3b.aims.join('|') === 'P2 · 手柄|P3 · 手柄|P4 · 手柄', { duo: t3.duo, aims: t3b.aims, proj: t3b.proj, view: t3b.view });
  if (process.env.EP11_SHOTS === '1') await page.screenshot({ path: path.join(ROOT, 'build', 'e2e-4p-play.png') }).catch(() => {});

  // pause via gamepad Start, resume via Start
  const tapPad = async (idx, btn) => {
    await page.evaluate(({ idx, btn }) => { const b = window.__fakePads.find(p => p.index === idx).buttons[btn]; b.pressed = true; b.value = 1; }, { idx, btn });
    await sleep(110);
    await page.evaluate(({ idx, btn }) => { const b = window.__fakePads.find(p => p.index === idx).buttons[btn]; b.pressed = false; b.value = 0; }, { idx, btn });
    await sleep(280);
  };
  await tapPad(0, 9);
  const pausedPad = await page.evaluate(() => ({
    screen: window.__EP11UI.state.screen,
    paused: window.__EP11_PAGE__.getSession().match?.paused,
    sub: document.querySelector('.g-psub')?.textContent || '',
    btns: [...document.querySelectorAll('.g-pbtns .g-btn')].map(x => x.innerText.replace(/\s+/g, ' ')),
  }));
  check('T3 gamepad Start opens pause with resume / restart / settings / lobby', pausedPad.screen === 'pause' && pausedPad.paused && /P1 键鼠 · P2 手柄 1 · P3 手柄 2 · P4 手柄 3/.test(pausedPad.sub) && pausedPad.btns.length === 4 && pausedPad.btns.some(x => /设置/.test(x)) && pausedPad.btns.some(x => /返回大厅/.test(x)), pausedPad);
  // pause -> settings page (independent screen) -> ESC back to pause, match still frozen
  await page.locator('[data-act="open-settings"]').click();
  await page.waitForFunction(() => window.__EP11UI.state.screen === 'settings', null, { timeout: 5000 });
  await sleep(200);
  const pauseSet = await page.evaluate(() => ({
    screen: window.__EP11UI.state.screen, from: window.__EP11UI.state.settingsFrom,
    hasPage: !!document.querySelector('.g-settings'), paused: window.__EP11_PAGE__.getSession().match?.paused,
    res: document.querySelectorAll('.g-res').length,
    backdrop: getComputedStyle(document.getElementById('ep11-backdrop')).display,
  }));
  check('T3 pause -> settings opens the settings page over a static backdrop', pauseSet.screen === 'settings' && pauseSet.from === 'pause' && pauseSet.hasPage && pauseSet.paused === true && pauseSet.res >= 2 && pauseSet.backdrop === 'block', pauseSet);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__EP11UI.state.screen === 'pause', null, { timeout: 5000 });
  await sleep(160);
  const pauseAgain = await page.evaluate(() => ({ screen: window.__EP11UI.state.screen, paused: window.__EP11_PAGE__.getSession().match?.paused }));
  check('T3 ESC on settings returns to pause with the match still paused', pauseAgain.screen === 'pause' && pauseAgain.paused === true, pauseAgain);
  await tapPad(0, 9);
  const resumed = await page.evaluate(() => ({ screen: window.__EP11UI.state.screen, paused: window.__EP11_PAGE__.getSession().match?.paused }));
  check('T3 gamepad Start resumes the match', resumed.screen === 'play' && resumed.paused === false, resumed);

  // ESC pause -> restart same lineup
  const oldSeed = await page.evaluate(() => window.__EP11_PAGE__.getSession().seed);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__EP11UI.state.screen === 'pause', null, { timeout: 8000 });
  await page.locator('[data-act="restart"]').click();
  await page.waitForFunction(seed => {
    const s = window.__EP11_PAGE__.getSession();
    return window.__EP11UI.state.screen === 'play' && s.kind === 'live' && s.P && s.P.frames.length >= 8 && s.seed !== seed;
  }, oldSeed, { timeout: 30000 });
  await sleep(200);
  const restarted = await page.evaluate(() => ({ screen: window.__EP11UI.state.screen, paused: window.__EP11_PAGE__.getSession().match?.paused, hs: window.__EP11_PAGE__.getSession().humanSeats }));
  check('T3 pause -> restart starts a fresh match with the same 4 humans', restarted.screen === 'play' && restarted.paused === false && restarted.hs.join() === '0,1,2,3', restarted);

  // ESC pause -> settings (lobby), exits fullscreen
  await toLobbyByPause();
  const fsLobby = await fullscreen();
  const backLobby = await page.evaluate(() => ({
    screen: window.__EP11UI.state.screen, kind: window.__EP11_PAGE__.getSession().kind,
    lobby: !!document.querySelector('.g-lobby'), n: document.querySelectorAll('.g-seat').length,
    body: document.body.className, viewLive: !!window.__EP11_PAGE__.view.live,
    backdrop: getComputedStyle(document.getElementById('ep11-backdrop')).display,
  }));
  check('T3 pause -> lobby returns to static lobby, stops live view and stays fullscreen', backLobby.screen === 'lobby' && backLobby.lobby && /ep11-lobby-mode/.test(backLobby.body) && fsLobby === true && backLobby.viewLive === false && backLobby.backdrop === 'block', { backLobby, fsLobby });

  // reset lineup restores the clean default
  await page.locator('[data-act="reset-lineup"]').click();
  await sleep(450);
  p2 = await prefs();
  check('T3 reset lineup restores default FFA seats (1 human)', p2.lineups['1'].join() === 'h0,strong,mid,weak' && await page.locator('.g-seat.human').count() === 1, p2.lineups['1']);

  // ---------------- T4 solo 1v1 + result screen + restart ----------------
  await page.locator('.g-mode[data-v="0"]').click();
  await sleep(450);
  await page.locator('[data-act="reset-lineup"]').click();
  await sleep(400);
  await startMatch();
  const solo = await page.evaluate(() => {
    const s = window.__EP11_PAGE__.getSession();
    return { mode: s.mode, hs: s.humanSeats, seats: s.seats.map(x => x.name || x.bot), delay: s.match.cfg?.delay, bots: s.seats.filter(x => x.bot).map(x => x.bot) };
  });
  check('T4 solo 1v1 live: P1 vs AI strong, delay 0', solo.mode === 0 && solo.hs.join() === '0' && solo.bots.join() === 'strong' && solo.delay === 0, solo);
  const s0 = await page.evaluate(() => { const f = window.__EP11_PAGE__.getSession().P.frames.at(-1); return f.players[0].x; });
  await page.keyboard.down('d'); await sleep(450); await page.keyboard.up('d');
  const s1 = await page.evaluate(() => { const f = window.__EP11_PAGE__.getSession().P.frames.at(-1); return f.players[0].x; });
  check('T4 keyboard/mouse player moves with WASD', s1 - s0 > 0.25, { dx: +(s1 - s0).toFixed(2) });

  await fastForwardToResult();
  const res = await page.evaluate(() => {
    const r = window.__EP11UI.state.result, s = window.__EP11_PAGE__.getSession();
    return {
      screen: window.__EP11UI.state.screen, title: r.title, cls: r.cls, line: r.line, kicker: r.kicker,
      rows: document.querySelectorAll('.g-rrow').length, humanRows: document.querySelectorAll('.g-rrow.human').length,
      btns: [...document.querySelectorAll('.g-resbtns .g-btn')].map(x => x.innerText.replace(/\s+/g, ' ')),
      endSteps: s.P.end?.steps, endWinner: s.P.end?.winner,
    };
  });
  check('T4 result screen: solo 1v1 outcome, scoreboard, restart/settings actions', res.screen === 'result' && ['胜利', '惜败', '平局'].includes(res.title) && res.rows === 2 && res.humanRows === 1 && /1v1 单挑/.test(res.kicker) && /用时/.test(res.line) && res.btns.length === 2, res);
  if (process.env.EP11_SHOTS === '1') await page.screenshot({ path: path.join(ROOT, 'build', 'e2e-result-solo.png') }).catch(() => {});
  const oldSeed2 = await page.evaluate(() => window.__EP11_PAGE__.getSession().seed);
  await page.keyboard.press('Enter');
  await page.waitForFunction(seed => {
    const s = window.__EP11_PAGE__.getSession();
    return window.__EP11UI.state.screen === 'play' && s.kind === 'live' && s.P && s.P.frames.length >= 8 && s.seed !== seed;
  }, oldSeed2, { timeout: 30000 });
  check('T4 Enter on result starts another match', true);
  await toLobbyByPause();

  // ---------------- T5 4-step delay + second keyboard + single-player gamepad takeover ----------------
  await page.locator('.g-mode[data-v="1"]').click();
  await sleep(400);
  await pickNewHuman(1);
  await page.selectOption('select[data-slot="1"]', 'kb2');
  await sleep(200);
  await openSettings();
  await page.locator('[data-act="delay"][data-v="4"]').click();
  await sleep(200);
  await closeSettings();
  const p5 = await prefs();
  await startMatch();
  const t5 = await page.evaluate(() => {
    const s = window.__EP11_PAGE__.getSession(), f = s.P.frames.at(-1);
    return { delay: s.match.cfg?.delay, hs: s.humanSeats, infos: s.input.seatInfos().map(i => i.label + ':' + i.src), x: f.players.slice(0, 2).map(q => q.x) };
  });
  const kbDir = await page.evaluate(() => {
    const s = window.__EP11_PAGE__.getSession(), ss = s.input.seats[1], x = s.P.frames.at(-1).players[1].x;
    const wm = ss.Wm || 24;
    return x > wm / 2 ? 'ArrowLeft' : 'ArrowRight';
  });
  await page.keyboard.down(kbDir); await page.keyboard.press('Slash'); await sleep(650); await page.keyboard.up(kbDir);
  const t5b = await page.evaluate(() => {
    const s = window.__EP11_PAGE__.getSession(), f = s.P.frames.at(-1);
    return { x: f.players.slice(0, 2).map(q => q.x), throwSeen: s.P.frames.slice(-25).some(fr => fr.darts && fr.darts[1] && fr.darts[1].st), aims: [...document.querySelectorAll('.ep11-aim.on')].map(e => e.querySelector('b').textContent), screen: window.__EP11UI.state.screen, paused: s.match?.paused, auto: window.__EP11UI.state.pauseAuto, focus: document.hasFocus(), hidden: document.hidden };
  });
  check('T5 4-step delay setting reaches the engine', p5.delay === 4 && t5.delay === 4, { pref: p5.delay, engine: t5.delay });
  check('T5 second keyboard (arrows + /) moves and throws for P2 only', Math.abs(t5b.x[1] - t5.x[1]) > 0.25 && Math.abs(t5b.x[0] - t5.x[0]) < 0.02 && t5b.throwSeen && t5b.aims.join() === 'P2 · 键盘', { dir: kbDir, before: t5, after: t5b });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => window.__EP11UI.state.screen === 'pause', null, { timeout: 8000 });
  const pauseTxt = await page.locator('.g-psub').textContent();
  check('T5 pause summary shows second keyboard + 4-step delay', /P2 副键盘/.test(pauseTxt) && /输入延迟 4 步/.test(pauseTxt), pauseTxt);
  await page.locator('[data-act="to-lobby"]').click();
  await waitLobby();
  await openSettings();
  await page.locator('[data-act="delay"][data-v="0"]').click();
  await sleep(200);
  await closeSettings();
  await page.locator('[data-act="reset-lineup"]').click();
  await sleep(400);

  // single human with keyboard/mouse source: gamepad takes over seamlessly
  await page.locator('.g-mode[data-v="0"]').click();
  await sleep(400);
  await page.locator('[data-act="reset-lineup"]').click();
  await sleep(400);
  await startMatch();
  const take0 = await page.evaluate(() => {
    const s = window.__EP11_PAGE__.getSession(), f = s.P.frames.at(-1);
    return { hs: s.humanSeats, infos: s.input.seatInfos().map(i => i.label + ':' + i.src), x: f.players[0].x };
  });
  await page.evaluate(() => { window.__fakePads[0].axes[0] = 0.9; });
  await sleep(650);
  await page.evaluate(() => { window.__fakePads[0].axes[0] = 0; });
  await sleep(150);
  const take1 = await page.evaluate(() => {
    const s = window.__EP11_PAGE__.getSession(), f = s.P.frames.at(-1);
    return { infos: s.input.seatInfos().map(i => i.label + ':' + i.src), x: f.players[0].x, aims: document.querySelectorAll('.ep11-aim.on').length };
  });
  check('T5 lone player: active gamepad takes over keyboard/mouse seat seamlessly', take0.hs.length === 1 && take1.infos.join() === 'P1:pad' && take1.x - take0.x > 0.25 && take1.aims === 1, { before: take0, after: take1 });

  // ---------------- T6 auto pause on window blur + resume ----------------
  await page.evaluate(() => { document.hasFocus = () => false; window.dispatchEvent(new Event('blur')); });
  await sleep(650);
  const autoP = await page.evaluate(() => ({
    screen: window.__EP11UI.state.screen, auto: window.__EP11UI.state.pauseAuto,
    paused: window.__EP11_PAGE__.getSession().match?.paused,
    kicker: document.querySelector('.g-kicker')?.textContent || '',
    ovHidden: document.getElementById('ov-start')?.hidden,
  }));
  check('T6 window blur auto-pauses with our pause screen', autoP.screen === 'pause' && autoP.auto && autoP.paused && /窗口失去焦点/.test(autoP.kicker) && autoP.ovHidden, autoP);
  await page.locator('[data-act="resume"]').click();
  await sleep(300);
  const afterResume = await page.evaluate(() => ({ screen: window.__EP11UI.state.screen, paused: window.__EP11_PAGE__.getSession().match?.paused, ctrl: window.__EP11_PAGE__.human.active }));
  check('T6 resume restores match and mouse controller', afterResume.screen === 'play' && afterResume.paused === false && afterResume.ctrl === true, afterResume);
  await toLobbyByPause();

  // ---------------- T7 5v5 (mode 3) custom AI placement + 2 humans + result ----------------
  await page.locator('.g-mode[data-v="3"]').click();
  await sleep(500);
  const m3a = await page.evaluate(() => ({
    seats: document.querySelectorAll('.g-seat').length,
    teams: [...document.querySelectorAll('.g-team-h')].map(x => x.textContent.replace(/\s+/g, ' ').trim()),
    maps: [...document.querySelectorAll('.g-map')].map(x => x.dataset.v),
  }));
  check('T7 5v5: 10 seats, Astra/Fable teams, single map caldera', m3a.seats === 10 && m3a.teams.join('|') === 'Astra 队5 人|Fable 队5 人' && m3a.maps.join() === 'caldera', m3a);
  await page.locator('.g-seat[data-i="1"]').click(); await sleep(180);
  await page.locator('.g-ptab[data-v="team"]').click(); await sleep(100);
  await page.locator('.g-bot[data-v="opus-t"]').click();
  await sleep(350);
  await page.locator('.g-seat[data-i="5"]').click(); await sleep(180);
  await page.locator('[data-act="pick-new"]').click();
  await sleep(400);
  p2 = await prefs();
  const m3b = await page.evaluate(() => ({ names: [...document.querySelectorAll('.g-seat-nm')].map(x => x.textContent) }));
  check('T7 arbitrary AI placed at any seat; P2 added into team B', p2.lineups['3'][1] === 'opus-t' && p2.lineups['3'][5] === 'h1' && p2.inputs[1] === 'pad:0' && m3b.names.join('/') === 'Astra/Opus/Hydrogen/Grok/P1/P2/Opus/Carbon/GLM/DeepSeek', { line: p2.lineups['3'], m3b });
  if (process.env.EP11_SHOTS === '1') await page.screenshot({ path: path.join(ROOT, 'build', 'e2e-5v5-lobby.png') }).catch(() => {});
  await page.locator('.g-start').click();
  await waitLive(16);
  await sleep(300);
  const t7 = await page.evaluate(() => {
    const s = window.__EP11_PAGE__.getSession(), pg = window.__EP11_PAGE__, f = s.P.frames.at(-1);
    const proj = [4, 5].map(i => pg.view.project(f.players[i].x, f.players[i].y, 0.5));
    return { mode: s.mode, hs: s.humanSeats, duo: pg.view.duo, len: s.seats.length, map: s.map, proj, view: [pg.view.viewW, pg.view.viewH] };
  });
  const t7InView = t7.proj.every(q => q && q[0] > 0 && q[0] < t7.view[0] && q[1] > 40 && q[1] < t7.view[1]);
  check('T7 5v5 live with 2 humans on opposite teams + shared camera', t7.mode === 3 && t7.hs.join() === '4,5' && (t7.duo || []).join() === '4,5' && t7.len === 10 && t7.map === 'caldera' && t7InView, t7);
  await fastForwardToResult();
  const rr = await page.evaluate(() => {
    const r = window.__EP11UI.state.result, s = window.__EP11_PAGE__.getSession();
    return {
      title: r.title, cls: r.cls, line: r.line, kicker: r.kicker,
      rows: document.querySelectorAll('.g-rrow').length, humanRows: document.querySelectorAll('.g-rrow.human').length,
      blocks: document.querySelectorAll('.g-tres').length,
      endResults: s.P.end?.results?.length,
    };
  });
  check('T7 5v5 result: team blocks, 10 rows, 2 highlighted humans', rr.rows === 10 && rr.humanRows === 2 && rr.blocks === 2 && /5v5 歼灭/.test(rr.kicker) && rr.endResults === 10 && /(队 获胜|平局)/.test(rr.line), rr);
  if (process.env.EP11_SHOTS === '1') await page.screenshot({ path: path.join(ROOT, 'build', 'e2e-result-5v5.png') }).catch(() => {});
  await page.keyboard.press('Escape');
  await waitLobby();
  await sleep(300);

  // ---------------- T8 other modes live smoke: 4v4, 占点 (with score result), 刺王 ----------------
  const modeSmoke = {};
  for (const [mode, map] of [[2, null], [4, 'piers'], [5, 'keeps']]) {
    await page.locator(`.g-mode[data-v="${mode}"]`).click();
    await sleep(450);
    await page.locator('[data-act="reset-lineup"]').click();
    await sleep(450);
    if (map) {
      await page.locator(`.g-map[data-v="${map}"]`).click();
      await sleep(300);
    }
    await startMatch();
    const st = await page.evaluate(() => {
      const s = window.__EP11_PAGE__.getSession();
      return { mode: s.mode, map: s.map, hs: s.humanSeats, len: s.seats.length, frames: s.P.frames.length };
    });
    modeSmoke[mode] = st;
    if (mode === 4) {
      await fastForwardToResult();
      const r4 = await page.evaluate(() => ({ line: window.__EP11UI.state.result.line, title: window.__EP11UI.state.result.title, rows: document.querySelectorAll('.g-rrow').length }));
      modeSmoke.score = r4;
      check('T8 5v5 占点 completes and reports capture score', /比分 \d+ : \d+/.test(r4.line) && r4.rows === 10, r4);
      await page.keyboard.press('Escape');
      await waitLobby();
      await sleep(260);
    } else {
      await toLobbyByPause();
    }
  }
  check('T8 modes 4v4 / 占点 / 刺王 boot live and return to lobby', modeSmoke[2].mode === 2 && modeSmoke[2].len === 8 && modeSmoke[4].mode === 4 && modeSmoke[4].map === 'piers' && modeSmoke[5].mode === 5 && modeSmoke[5].map === 'keeps', modeSmoke);

  // ---------------- T9 prefs persistence across reload ----------------
  await page.locator('.g-mode[data-v="2"]').click();
  await sleep(450);
  await page.locator('.g-seat[data-i="1"]').click();
  await sleep(180);
  await page.locator('.g-ptab[data-v="team"]').click();
  await sleep(100);
  await page.locator('.g-bot[data-v="glm-t"]').click();
  await sleep(350);
  await openSettings();
  await page.locator('[data-act="delay"][data-v="4"]').click();
  await sleep(200);
  await closeSettings();
  await reloadToLobby();
  const persisted = await prefs();
  check('T9 lineup, mode, chars and delay persist across reload', persisted.mode === 2 && persisted.delay === 4 && persisted.lineups['2'][1] === 'glm-t' && persisted.chars[0] === 'sol', { mode: persisted.mode, delay: persisted.delay, l2: persisted.lineups['2'], char0: persisted.chars[0] });

  // ---------------- T9b settings page: concrete resolutions, shadow switch, fps, persistence ----------------
  const gfx = () => page.evaluate(() => {
    const v = window.__EP11_PAGE__.view, p = window.__EP11UI.prefs;
    return {
      dpr: v.dpr, scale: v.gfxScale, shadow: v.renderer.shadowMap.enabled, fpsCap: v.fpsCap,
      prefScale: p.resScale, prefShadow: p.shadow, prefFps: p.fpsCap,
      ratio: v.renderer.getPixelRatio(), cw: v.renderer.domElement.width, ch: v.renderer.domElement.height,
      vw: v.viewW, vh: v.viewH, rp: !!v.rp, devDpr: window.devicePixelRatio || 1,
    };
  });
  const expectRes = await page.evaluate(() => {
    const dpr = window.devicePixelRatio || 1;
    let w = Math.round(window.screen.width * dpr), h = Math.round(window.screen.height * dpr);
    w -= w % 2; h -= h % 2;
    return [1, 0.75, 0.5].map(s => `${Math.round(w * s)} × ${Math.round(h * s)}`);
  });
  await openSettings();
  const set1 = await page.evaluate(() => ({
    screen: window.__EP11UI.state.screen,
    labels: [...document.querySelectorAll('.g-res b')].map(x => x.textContent.trim()),
    tags: [...document.querySelectorAll('.g-res small')].map(x => x.textContent.trim()),
    on: document.querySelector('.g-res.on')?.innerText.replace(/\s+/g, ' ').trim(),
    rows: [...document.querySelectorAll('.g-set-t b')].map(x => x.textContent),
    lobbyGone: !document.querySelector('.g-lobby'),
    viewRp: !!window.__EP11_PAGE__.view.rp,
  }));
  const snaps = await page.evaluate(() => ({
    odd: window.__EP11UI.snapResolution(3840, 2162), odd2: window.__EP11UI.snapResolution(3840, 2160),
    uw: window.__EP11UI.snapResolution(3440, 1441), custom: window.__EP11UI.snapResolution(1600, 1023),
  }));
  check('T9b DIP rounding is snapped to real display modes (no bogus 3840x2162)', snaps.odd.w === 3840 && snaps.odd.h === 2160 && snaps.odd2.w === 3840 && snaps.odd2.h === 2160 && snaps.uw.w === 3440 && snaps.uw.h === 1440, snaps);
  check('T9b settings is a standalone screen with concrete resolution options for this display', set1.screen === 'settings' && set1.lobbyGone && set1.labels.join('|') === expectRes.join('|') && set1.tags.join('|') === '原生|75%|50%' && set1.on === expectRes[0] + ' 原生' && set1.rows.join('|') === '分辨率|阴影|帧率上限|输入延迟|瞄准吸附|音效', { set1, expectRes });
  const gfxHi = await gfx();
  await page.locator('.g-res').nth(1).click(); await sleep(300);
  const gfx75 = await gfx();
  await page.locator('[data-act="shadow"][data-v="0"]').click(); await sleep(300);
  const gfxNoShadow = await gfx();
  await page.locator('[data-act="fps"][data-v="60"]').click(); await sleep(200);
  const gfx60 = await gfx();
  const px75 = gfx75.cw + '×' + gfx75.ch;
  check('T9b resolution option sets an actual pixel size (75%) and shadow is an independent switch', gfxHi.prefScale === 1 && gfxHi.shadow === true && Math.abs(gfx75.dpr - gfx75.devDpr * 0.75) < 0.001 && gfx75.prefScale === 0.75 && gfx75.shadow === true && Math.abs(gfx75.ratio - gfx75.devDpr * 0.75) < 0.001 && Math.abs(gfx75.cw - gfx75.vw * gfx75.ratio) <= 1 && gfxNoShadow.shadow === false && gfxNoShadow.prefScale === 0.75 && gfxNoShadow.prefShadow === false, { gfxHi, gfx75, gfxNoShadow, px75 });
  check('T9b frame-rate cap applies from the settings page', gfx60.fpsCap === 60 && gfx60.prefFps === 60 && gfx60.shadow === false && gfx60.prefScale === 0.75, gfx60);
  await reloadToLobby();
  await sleep(300);
  const gfxReloadLobby = await gfx();
  await openSettings();
  const persistedGfx = await page.evaluate(() => ({
    onRes: document.querySelector('.g-res.on')?.dataset.v,
    onShadow: [...document.querySelectorAll('[data-act="shadow"].on')].map(x => x.dataset.v),
    onFps: [...document.querySelectorAll('[data-act="fps"].on')].map(x => x.dataset.v),
    onDelay: [...document.querySelectorAll('[data-act="delay"].on')].map(x => x.dataset.v),
  }));
  check('T9b resolution, shadow and fps persist and are applied right after reload (no preview needed)', gfxReloadLobby.prefScale === 0.75 && gfxReloadLobby.shadow === false && gfxReloadLobby.fpsCap === 60 && Math.abs(gfxReloadLobby.dpr - gfxReloadLobby.devDpr * 0.75) < 0.001 && persistedGfx.onRes === '0.75' && persistedGfx.onShadow.join() === '0' && persistedGfx.onFps.join() === '60' && persistedGfx.onDelay.join() === '4', { gfxReloadLobby, persistedGfx });
  await page.locator('.g-res').nth(0).click(); await sleep(250);
  await page.locator('[data-act="shadow"][data-v="1"]').click(); await sleep(250);
  await page.locator('[data-act="fps"][data-v="0"]').click(); await sleep(200);
  const gfxBack = await gfx();
  check('T9b restore native resolution, shadows on, uncapped fps', gfxBack.prefScale === 1 && gfxBack.shadow === true && gfxBack.prefShadow === true && gfxBack.fpsCap === 0 && gfxBack.prefFps === 0 && Math.abs(gfxBack.dpr - gfxBack.devDpr) < 0.001, gfxBack);
  await closeSettings();

  // ---------------- T10 offline guarantee + removed features ----------------
  await sleep(700);
  const ext = requests.filter(u => !/^http:\/\/127\.0\.0\.1:\d+\//.test(u) && !/^(data|blob|about):/.test(u));
  const status = await page.evaluate(() => fetch('/api/health').then(r => r.json()));
  check('T10 only local HTTP requests, offline health ok, zero page/console errors', ext.length === 0 && status.offline === true && errors.length === 0, { ext: ext.slice(0, 5), status, errors: errors.slice(0, 5) });
  const finalText = await page.evaluate(() => document.getElementById('ep11-shell')?.innerText || '');
  check('T10 no online rank / curated replay entries anywhere in the lobby', !/在线排位|排行榜|精选回放|程序互打|多局定级|排位赛/.test(finalText));

  // ---------------- T11 gamepad drives the menus ----------------
  const tapBtn = async (btn, ms = 100) => {
    await page.evaluate(b => { const p = window.__fakePads[0].buttons[b]; p.pressed = true; p.value = 1; }, btn);
    await sleep(ms);
    await page.evaluate(b => { const p = window.__fakePads[0].buttons[b]; p.pressed = false; p.value = 0; }, btn);
    await sleep(190);
  };
  await page.locator('.g-seat[data-i="1"]').click();
  await sleep(220);
  const tabBeforePad = await page.evaluate(() => { window.__pkNode2 = document.getElementById('g-picker'); return document.querySelector('#g-picker .g-ptab.on')?.dataset.v; });
  await tapBtn(15); // D-pad right -> next tab
  await tapBtn(0);  // A confirms the tab
  await sleep(160);
  const padPick = await page.evaluate(() => ({
    tab: document.querySelector('#g-picker .g-ptab.on')?.dataset.v,
    same: document.getElementById('g-picker') === window.__pkNode2,
    focus: document.querySelector('.pad-focus')?.dataset.act || null,
  }));
  check('T11 gamepad navigates picker tabs and confirms (A)', padPick.same && padPick.tab !== tabBeforePad && padPick.focus === 'picker-tab', { tabBeforePad, ...padPick });
  await tapBtn(1); // B closes the picker
  await sleep(180);
  const padClosed = await page.evaluate(() => ({ open: !!document.getElementById('g-picker'), focus: document.querySelector('.pad-focus')?.dataset.act || null }));
  check('T11 gamepad B closes the picker, focus returns to start', !padClosed.open && padClosed.focus === 'start', padClosed);
  await tapBtn(9); // Start begins a match from the menu
  await waitLive(14, 60000);
  const padLive = await page.evaluate(() => ({ screen: window.__EP11UI.state.screen, paused: window.__EP11_PAGE__.getSession().match?.paused }));
  await tapBtn(9); // Start pauses
  await sleep(280);
  const padPause = await page.evaluate(() => ({ screen: window.__EP11UI.state.screen, focus: document.querySelector('.pad-focus')?.dataset.act || null }));
  await tapBtn(1); // B resumes
  await sleep(280);
  const padResumed = await page.evaluate(() => ({ screen: window.__EP11UI.state.screen, paused: window.__EP11_PAGE__.getSession().match?.paused }));
  check('T11 gamepad Start starts/pauses and B resumes with visible focus', padLive.screen === 'play' && padLive.paused === false && padPause.screen === 'pause' && padPause.focus === 'resume' && padResumed.screen === 'play' && padResumed.paused === false, { padLive, padPause, padResumed });
  check('T11 no console/page errors after gamepad flows', errors.length === 0, errors.slice(0, 3));

  // ---------------- T12 gamepad hotkeys + controller-aware hints ----------------
  await reloadToLobby();
  await sleep(250);
  await page.evaluate(() => { window.__fakePads.forEach(pd => { pd.axes.fill(0); pd.buttons.forEach(b => { b.pressed = false; b.value = 0; }); }); });
  await page.locator('.g-mode[data-v="0"]').click();
  await sleep(250);
  await page.locator('[data-act="reset-lineup"]').click();
  await sleep(300);
  await tapBtn(2); // X -> help
  await sleep(160);
  const hotHelp = await page.evaluate(() => ({
    help: !!document.getElementById('g-help'), epad: document.body.classList.contains('epad'),
    hints: document.getElementById('ep11-hints')?.innerText.replace(/\s+/g, ' ').trim(),
    padDisp: getComputedStyle(document.querySelector('#ep11-ingame-pill .hint-pad')).display,
    kbDisp: getComputedStyle(document.querySelector('#ep11-ingame-pill .hint-kb')).display,
    tipsPad: getComputedStyle(document.querySelector('.g-tips-pad')).display,
    tipsKb: getComputedStyle(document.querySelector('.g-tips-kb')).display,
  }));
  check('T12 gamepad X opens help; hints switch to controller glyphs (no keyboard-only prompts)', hotHelp.help && (hotHelp.padDisp === 'inline-flex' || hotHelp.padDisp === 'flex') && hotHelp.kbDisp === 'none' && hotHelp.tipsPad === 'block' && hotHelp.tipsKb === 'none' && /B 关闭/.test(hotHelp.hints || ''), hotHelp);
  await tapBtn(1); // B closes help
  await sleep(160);
  await tapBtn(3); // Y -> settings
  await sleep(200);
  const hotSet = await page.evaluate(() => ({ screen: window.__EP11UI.state.screen, from: window.__EP11UI.state.settingsFrom, hint: document.getElementById('ep11-hints')?.innerText.replace(/\s+/g, ' ').trim() }));
  check('T12 gamepad Y opens settings directly from the lobby', hotSet.screen === 'settings' && hotSet.from === 'lobby' && /B 返回/.test(hotSet.hint || ''), hotSet);
  await tapBtn(1);
  await sleep(200);
  const m0 = (await prefs()).mode;
  await tapBtn(5); // RB -> next mode
  await sleep(200);
  const m1 = (await prefs()).mode;
  await tapBtn(4); // LB -> previous mode
  await sleep(200);
  const m2 = (await prefs()).mode;
  check('T12 LB / RB switch modes directly without stepping focus', m0 === 0 && m1 === 1 && m2 === 0, { m0, m1, m2 });
  const mapA = (await prefs()).map;
  await tapBtn(7); // RT -> next map
  await sleep(200);
  const mapB = (await prefs()).map;
  await tapBtn(6); // LT -> previous map
  await sleep(200);
  const mapC = (await prefs()).map;
  check('T12 LT / RT switch maps directly', mapA !== mapB && mapC === mapA, { mapA, mapB, mapC });
  await page.locator('.g-seat[data-i="1"]').click();
  await sleep(220);
  await page.evaluate(() => { window.__pkHot = document.getElementById('g-picker'); });
  const tab0 = await page.evaluate(() => document.querySelector('#g-picker .g-ptab.on')?.dataset.v);
  await tapBtn(5); // RB cycles picker category
  await sleep(160);
  const tab1 = await page.evaluate(() => ({ tab: document.querySelector('#g-picker .g-ptab.on')?.dataset.v, same: document.getElementById('g-picker') === window.__pkHot }));
  await tapBtn(1);
  await sleep(160);
  check('T12 LB / RB switch bot categories inside the seat picker in place', tab0 === 'solo' && tab1.tab === 'team' && tab1.same, { tab0, tab1 });

  // ---------------- T13 aim polish + recall hold (gamepad-only player) ----------------
  // weak sparring bot so the standing recall channel isn't interrupted by a KO
  await page.locator('.g-seat[data-i="1"]').click();
  await sleep(180);
  await page.locator('.g-ptab[data-v="ref"]').click();
  await sleep(120);
  await page.locator('.g-bot[data-v="weak"]').click();
  await sleep(320);
  await page.locator('select[data-slot="0"]').selectOption('pad:0');
  await sleep(250);
  await page.locator('.g-start').click();
  await waitLive(24, 60000);
  await sleep(150);
  const aim0 = await page.evaluate(() => {
    const pg = window.__EP11_PAGE__, s = pg.getSession(), v = pg.view;
    return {
      infos: s.input.seatInfos().map(i => i.label + ':' + i.src),
      aimLine: v.aimLine.visible, aimRing: v.aimRing.visible, aim: v.aim,
      markers: document.querySelectorAll('.ep11-aim.on').length,
      nomouse: document.body.classList.contains('ep11-nomouse'),
      reticle: getComputedStyle(document.getElementById('reticle')).display,
    };
  });
  check('T13 pad-only match: no frozen mouse aim line / reticle, only the movable crosshair', aim0.infos.join() === 'P1:pad' && aim0.aimLine === false && aim0.aimRing === false && aim0.aim === null && aim0.markers === 1 && aim0.nomouse === true && aim0.reticle === 'none', aim0);
  // throw a dart, then hold the stick left and press Y (recall)
  await page.evaluate(() => { const q = window.__fakePads[0].buttons[7]; q.pressed = true; q.value = 1; });
  await sleep(100);
  await page.evaluate(() => { const q = window.__fakePads[0].buttons[7]; q.pressed = false; q.value = 0; });
  await page.waitForFunction(() => window.__EP11_PAGE__.getSession().P.frames.at(-1).darts[0].st !== 0, null, { timeout: 5000 }).catch(() => {});
  await page.evaluate(() => { window.__fakePads[0].axes[0] = -0.9; });
  await sleep(100);
  await page.evaluate(() => { const q = window.__fakePads[0].buttons[3]; q.pressed = true; q.value = 1; });
  await sleep(70);
  await page.evaluate(() => { const q = window.__fakePads[0].buttons[3]; q.pressed = false; q.value = 0; });
  await sleep(200); // let the latch engage and the hold lock in
  const r1 = await page.evaluate(() => { const f = window.__EP11_PAGE__.getSession().P.frames.at(-1); return { x: f.players[0].x, dart: f.darts[0].st, alive: f.players[0].alive }; });
  await sleep(420); // stick still held: without recallHold the player would keep walking
  const r2 = await page.evaluate(() => { const f = window.__EP11_PAGE__.getSession().P.frames.at(-1); return { x: f.players[0].x, dart: f.darts[0].st, alive: f.players[0].alive }; });
  await page.evaluate(() => { window.__fakePads[0].axes[0] = 0; });
  await sleep(350);
  const r3 = await page.evaluate(() => { const f = window.__EP11_PAGE__.getSession().P.frames.at(-1); return { x: f.players[0].x, dart: f.darts[0].st, alive: f.players[0].alive }; });
  await page.evaluate(() => { window.__fakePads[0].axes[0] = 0.9; });
  await sleep(380);
  await page.evaluate(() => { window.__fakePads[0].axes[0] = 0; });
  const rMove = await page.evaluate(() => { const f = window.__EP11_PAGE__.getSession().P.frames.at(-1); return { x: f.players[0].x, alive: f.players[0].alive }; });
  check('T13 holding a direction while pressing recall keeps standing still, recall starts and movement resumes after release', r1.alive === 1 && r2.alive === 1 && r1.dart === 1 && Math.abs(r2.x - r1.x) < 0.05 && r2.dart !== 1 && r3.dart !== 1 && rMove.x - r3.x > 0.25, { r1, r2, r3, moveDx: +(rMove.x - r3.x).toFixed(2) });

  const passed = results.filter(r => r.ok).length;
  console.log('E2E ' + passed + '/' + results.length + ' passed');
  await app.close(); _app = null;
  fs.rmSync(udd, { recursive: true, force: true }); _udd = null;
  if (passed !== results.length) process.exitCode = 1;
})().catch(async e => {
  console.error('E2E FATAL', e);
  try { if (_app) await _app.close(); } catch { /* ignore */ }
  try { if (_udd) fs.rmSync(_udd, { recursive: true, force: true }); } catch { /* ignore */ }
  process.exitCode = 1;
});
