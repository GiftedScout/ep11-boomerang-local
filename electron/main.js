'use strict';
// Electron shell for the offline Ep11 Boomerang desktop edition.
// It only does three things: start an in-process HTTP server for the mirrored
// web client, open one hardened window on it, and persist the window bounds.

const { app, BrowserWindow, Menu, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { createStaticServer, listen } = require('../server/static-server.cjs');

const APP_ID = 'com.ep11.boomerang.local';
const E2E = process.env.EP11_E2E === '1'; // automated tests: never show a window / toggle real fullscreen
let e2eFullscreen = false;
globalThis.__ep11E2eFullscreen = () => e2eFullscreen;
const APP_TITLE = '回旋镖大作战';
const PREFERRED_PORT = 31011; // dev server usually already owns this port -> fallback to ephemeral

// --- performance / playback switches --------------------------------------
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion,IntensiveWakeUpThrottling');
app.commandLine.appendSwitch('force_high_performance_gpu');

app.setAppUserModelId(APP_ID);

let mainWin = null;
let server = null;
let baseUrl = '';
const stateFile = () => path.join(app.getPath('userData'), 'window-state.json');
const defaultState = { width: 1360, height: 860, x: null, y: null, maximized: false };
let winState = { ...defaultState };

function loadState() {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), 'utf8'));
    for (const k of Object.keys(defaultState)) if (raw[k] !== undefined) winState[k] = raw[k];
  } catch { /* first launch */ }
  winState.width = Math.max(980, Math.min(10000, +winState.width || defaultState.width));
  winState.height = Math.max(640, Math.min(10000, +winState.height || defaultState.height));
  if (!Number.isFinite(winState.x) || !Number.isFinite(winState.y)) { winState.x = null; winState.y = null; }
}

function saveState() {
  if (!mainWin || mainWin.isDestroyed()) return;
  try {
    const b = mainWin.getNormalBounds();
    winState = { width: b.width, height: b.height, x: b.x, y: b.y, maximized: mainWin.isMaximized() };
    fs.writeFileSync(stateFile(), JSON.stringify(winState));
  } catch { /* ignore */ }
}

async function startServer() {
  server = createStaticServer();
  let info;
  try {
    info = await listen(server, PREFERRED_PORT, '127.0.0.1');
  } catch {
    info = await listen(server, 0, '127.0.0.1');
  }
  baseUrl = info.url;
  return baseUrl;
}

function isLocalUrl(url) {
  return typeof url === 'string' && url.startsWith('http://127.0.0.1:') && url.startsWith(baseUrl);
}

function openExternalSafely(url) {
  if (/^https?:\/\//i.test(url)) require('electron').shell.openExternal(url).catch(() => {});
}

function toggleFullscreen() {
  if (mainWin && !mainWin.isDestroyed()) mainWin.setFullScreen(!mainWin.isFullScreen());
}

function buildMenu() {
  const template = [
    {
      label: '游戏',
      submenu: [
        { label: '重新载入', accelerator: 'CmdOrCtrl+R', click: () => mainWin?.webContents.reload() },
        { label: '强制重新载入', accelerator: 'CmdOrCtrl+Shift+R', click: () => mainWin?.webContents.reloadIgnoringCache() },
        { type: 'separator' },
        { label: '全屏', accelerator: 'F11', click: toggleFullscreen },
        { type: 'separator' },
        { label: '退出', role: 'quit' },
      ],
    },
    {
      label: '查看',
      submenu: [
        { label: '开发者工具', accelerator: 'F12', click: () => mainWin?.webContents.toggleDevTools() },
        { type: 'separator' },
        { role: 'resetZoom', label: '实际大小' },
        { role: 'zoomIn', label: '放大' },
        { role: 'zoomOut', label: '缩小' },
      ],
    },
    {
      label: '帮助',
      submenu: [
        {
          label: '操作说明与关于',
          click: () => {
            dialog.showMessageBox(mainWin, {
              type: 'info',
              title: '关于 ' + APP_TITLE,
              message: APP_TITLE + '  v' + app.getVersion(),
              detail: [
                '回旋镖大作战：26 位 AI 对手、13 张地图、6 种赛制，支持最多 4 名玩家同屏对战。',
                '',
                '大厅中可为每个座位安排玩家或 AI 对手，并分配键鼠、副键盘或手柄。',
                '键鼠：WASD 移动，鼠标瞄准，左键扔镖（按住连扔），右键 / F 近战，空格冲刺，E 召回。',
                '手柄：左摇杆移动，右摇杆瞄准，RT / A 扔镖，X / RB 近战，B / LB 冲刺，Y 召回，Start 暂停。',
                '菜单中：方向键或左摇杆移动焦点，A 确认，B 返回，Start 开始 / 暂停。',
                '对局中按 ESC 或手柄 Start 暂停，可继续、重开或回到设置修改模式、地图与阵容。',
                '',
                'F11 全屏 · F12 开发者工具 · Alt 显示菜单栏',
                '',
                '—— 来源与致谢 ——',
                '原作《回旋镖大作战》（AI 算法对抗大赛 第 11–12 期）',
                '美术和制作：喵了个猫了个咪了个猫',
                '角色形象设计参考：小叶子XIYZ（B 站）',
                '比赛引擎、26 位 AI 选手与场景素材：github.com/chen-006/meow-ai-arena（MIT 许可）',
                '原版网页版：arena.meowllm.top/ep11',
                '本作由爱好者制作，为非官方桌面改版，与原作者及主办方无关。',
                '桌面版源码：github.com/GiftedScout/ep11-boomerang-local（MIT 许可）',
              ].join('\n'),
              buttons: ['确定'],
              noLink: true,
            });
          },
        },
        {
          label: 'Electron / Chromium 版本',
          click: () => {
            dialog.showMessageBox(mainWin, {
              type: 'info',
              title: '版本信息',
              message: `Electron ${process.versions.electron}`,
              detail: `Chromium ${process.versions.chrome}\nNode ${process.versions.node}\nV8 ${process.versions.v8}`,
              buttons: ['确定'],
            });
          },
        },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWin = new BrowserWindow({
    width: winState.width,
    height: winState.height,
    ...(winState.x !== null ? { x: winState.x, y: winState.y } : {}),
    minWidth: 980,
    minHeight: 640,
    show: false,
    backgroundColor: '#171613',
    title: APP_TITLE,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      spellcheck: false,
      backgroundThrottling: false,
      devTools: true,
    },
  });

  if (winState.maximized) mainWin.maximize();

  const wc = mainWin.webContents;
  wc.setWindowOpenHandler(({ url }) => {
    // keep the game window single-page; external links (none expected offline) go to the browser
    if (/^https?:\/\//i.test(url) && !isLocalUrl(url)) openExternalSafely(url);
    return { action: 'deny' };
  });
  wc.on('will-navigate', (e, url) => {
    if (!isLocalUrl(url)) e.preventDefault();
  });
  wc.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F11') { e.preventDefault(); toggleFullscreen(); }
    else if (input.key === 'F12') { e.preventDefault(); wc.toggleDevTools(); }
  });

  // renderer asks for fullscreen while a match is being played
  ipcMain.removeAllListeners('ep11:fullscreen');
  ipcMain.on('ep11:fullscreen', (ev, on) => {
    if (E2E) { e2eFullscreen = !!on; return; }
    const w = BrowserWindow.fromWebContents(ev.sender);
    // only touch the native fullscreen state when it actually changes, so
    // starting a second match doesn't re-trigger a fullscreen transition
    if (w && !w.isDestroyed() && w.isFullScreen() !== !!on) w.setFullScreen(!!on);
  });
  ipcMain.removeAllListeners('ep11:quit');
  ipcMain.on('ep11:quit', ev => {
    const w = BrowserWindow.fromWebContents(ev.sender);
    if (w) w.close();
  });

  // Offline guarantee: cancel every http(s) request that is not our local server.
  const ses = wc.session;
  ses.webRequest.onBeforeRequest((details, cb) => {
    const u = details.url;
    if (/^https?:\/\//i.test(u) && !isLocalUrl(u)) {
      console.info('[ep11-local] blocked external request:', u);
      cb({ cancel: true });
      return;
    }
    cb({});
  });
  ses.setPermissionRequestHandler((_wc, _permission, cb) => cb(false));

  mainWin.once('ready-to-show', () => {
    if (E2E) return; // automated regression runs stay hidden
    if (winState.maximized) mainWin.maximize();
    mainWin.show();
    mainWin.focus();
  });
  mainWin.on('resize', saveState);
  mainWin.on('move', saveState);
  mainWin.on('close', saveState);
  mainWin.on('closed', () => { mainWin = null; });

  mainWin.loadURL(baseUrl + '/ep11/play.html');
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWin) return;
    if (mainWin.isMinimized()) mainWin.restore();
    mainWin.show();
    mainWin.focus();
  });

  app.whenReady().then(async () => {
    loadState();
    buildMenu();
    try {
      await startServer();
    } catch (err) {
      dialog.showErrorBox('本地服务启动失败', String(err && err.stack || err));
      app.quit();
      return;
    }
    createWindow();
    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
    });
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });

  app.on('before-quit', () => {
    saveState();
    try { server?.close(); } catch { /* ignore */ }
  });
}
