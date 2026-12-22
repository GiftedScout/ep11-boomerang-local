'use strict';
// Build the portable Windows x64 game folder (Electron runtime + app.asar +
// branded exe) and deploy it into 回旋镖大作战\ (keeps 源码与开发工具.zip).
// Usage: node tools/package.cjs
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const pkg = require(path.join(ROOT, 'package.json'));
const OUT_NAME = '回旋镖大作战-win32-x64';
const EXE_NAME = '回旋镖大作战.exe';
const BUILD_OUT = path.join(ROOT, 'build', 'out', OUT_NAME);
const GAME_DIR = path.join(ROOT, '回旋镖大作战');
const STAGE = path.join(ROOT, 'build', 'stage');

function rm(p) { fs.rmSync(p, { recursive: true, force: true }); }
// fs.cpSync aborts this Node build on Windows, so copy explicitly.
function cpDir(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const e of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, e.name), d = path.join(dst, e.name);
    if (e.isDirectory()) cpDir(s, d);
    else fs.copyFileSync(s, d);
  }
}

function readmeText() {
  return [
    '回旋镖大作战 ' + pkg.version + '（Windows x64 绿色版）',
    '========================================================',
    '',
    '启动：双击「' + EXE_NAME + '」即可，无需安装、无需联网。',
    '',
    '内容：',
    '  · 26 位 AI 选手、13 张地图、6 种赛制（1v1 / 4 人混战 / 4v4 / 5v5 歼灭、占点、刺王）',
    '  · 大厅自由编排：每个座位可任选玩家（最多 4 人）或 26 位 AI 选手，可随意换位与改造型',
    '  · 多人同屏：键鼠、副键盘、最多 4 个手柄自由分配，多人时使用共享动态镜头',
    '  · 对局中按 ESC 或手柄 Start 暂停：继续游戏 / 重新开始 / 设置 / 返回大厅 / 退出程序',
    '  · 进入对局即切换系统全屏，返回大厅或设置时保持全屏；F11 可随时切换',
    '  · 大厅用于选择赛制、地图与出战阵容；画面与手感在独立的「设置」页中调整',
    '  · 分辨率按显示器实际像素选择（如 2560 × 1600 原生 / 75% / 50%），阴影、帧率上限（60 / 120 / 不限）独立设置',
    '  · 界面随窗口自动缩放，在 4K / 外接显示器上保持清晰且铺满屏幕',
    '  · 输入延迟默认 0 步（下一拍生效），可切回原版 4 步（0.2 秒）；瞄准吸附与音效可开关',
    '',
    '操作：',
    '  键鼠：WASD 移动 · 鼠标瞄准 · 左键扔镖（按住连扔）· 右键 / F 近战 · 空格冲刺 · E 召回',
    '  手柄：左摇杆移动 · 右摇杆瞄准 · RT / A 扔镖 · X / RB 近战 · B / LB 冲刺 · Y 召回 · Start 暂停',
    '  手柄菜单：方向键 / 左摇杆移动焦点 · A 确认 · B 返回 · X 操作说明 · Y 设置',
    '            LB / RB 切换赛制（选人时切换分类）· LT / RT 切换地图 · Start 开始 / 暂停',
    '  界面提示会随手柄 / 键鼠输入自动切换为对应按键图标',
    '  副键盘：方向键移动 · / 扔镖 · . 近战 · , 冲刺 · ; 召回（也可用小键盘 0-3）',
    '',
    '快捷键：F11 全屏 / 退出全屏，F12 开发者工具，Alt 显示菜单栏，Ctrl+R 重新载入',
    '',
    '说明：设置与阵容保存在 %APPDATA%\\ep11-boomerang-local（删除游戏目录不影响）。',
    '',
    '来源与致谢：',
    '  · 原作《回旋镖大作战》（AI 算法对抗大赛 第 11–12 期），原版网页版：https://arena.meowllm.top/ep11/',
    '  · 美术和制作：喵了个猫了个咪了个猫',
    '  · 角色形象设计参考：小叶子XIYZ（B 站）',
    '  · 比赛引擎、26 位 AI 选手程序与场景素材来自开源仓库：https://github.com/chen-006/meow-ai-arena（MIT 许可）',
    '  · 本作由爱好者制作，为非官方桌面改版，与原作者及主办方无关；桌面版源码（MIT）：',
    '    https://github.com/GiftedScout/ep11-boomerang-local',
    '',
  ].join('\r\n');
}

async function main() {
  const t0 = Date.now();
  const electronDir = path.join(ROOT, 'node_modules', 'electron', 'dist');
  if (!fs.existsSync(path.join(electronDir, 'electron.exe'))) {
    throw new Error('Electron runtime missing: run "node node_modules/electron/install.js" first');
  }

  // ---- icon ----
  const ico = path.join(ROOT, 'build', 'icon.ico');
  if (!fs.existsSync(ico)) {
    execFileSync('python', [path.join(ROOT, 'tools', 'make_icon.py')], { stdio: 'inherit' });
  }

  // ---- stage app for asar ----
  rm(STAGE);
  fs.mkdirSync(STAGE, { recursive: true });
  const stagePkg = {
    name: pkg.name,
    productName: pkg.productName,
    version: pkg.version,
    description: pkg.description,
    main: 'electron/main.js',
    private: true,
  };
  fs.writeFileSync(path.join(STAGE, 'package.json'), JSON.stringify(stagePkg, null, 2));
  cpDir(path.join(ROOT, 'electron'), path.join(STAGE, 'electron'));
  cpDir(path.join(ROOT, 'server'), path.join(STAGE, 'server'));
  cpDir(path.join(ROOT, 'app'), path.join(STAGE, 'app'));

  // ---- copy runtime ----
  rm(BUILD_OUT);
  fs.mkdirSync(path.dirname(BUILD_OUT), { recursive: true });
  cpDir(electronDir, BUILD_OUT);

  // ---- pack asar ----
  const asar = require('@electron/asar');
  const asarPath = path.join(BUILD_OUT, 'resources', 'app.asar');
  await asar.createPackage(STAGE, asarPath);
  rm(path.join(BUILD_OUT, 'resources', 'default_app.asar'));

  // ---- prune unused locales (keep zh + en) ----
  const keepLocales = new Set(['zh-CN.pak', 'zh-TW.pak', 'en-US.pak', 'en-GB.pak']);
  const locDir = path.join(BUILD_OUT, 'locales');
  for (const f of fs.readdirSync(locDir)) {
    if (!keepLocales.has(f)) rm(path.join(locDir, f));
  }

  // ---- rename exe + brand resources ----
  const exePath = path.join(BUILD_OUT, EXE_NAME);
  fs.renameSync(path.join(BUILD_OUT, 'electron.exe'), exePath);
  const { rcedit } = await import('rcedit');
  await rcedit(exePath, {
    icon: ico,
    'version-string': {
      CompanyName: '回旋镖大作战',
      FileDescription: '回旋镖大作战（最多 4 名玩家同屏 / 自由阵容）',
      ProductName: '回旋镖大作战',
      InternalFilename: EXE_NAME,
      OriginalFilename: EXE_NAME,
      LegalCopyright: 'MIT License. Original game (c) 2026 meow-ai-arena contributors; desktop port (c) 2026 GiftedScout.',
    },
    'file-version': pkg.version + '.0',
    'product-version': pkg.version + '.0',
    'requested-execution-level': 'asInvoker',
  });

  fs.writeFileSync(path.join(BUILD_OUT, '使用说明.txt'), '\ufeff' + readmeText(), 'utf8');

  // ---- deploy into the game folder (keep the source archive) ----
  fs.mkdirSync(GAME_DIR, { recursive: true });
  cpDir(BUILD_OUT, GAME_DIR); // overwrites the previous build in place; keeps 源码与开发工具.zip
  try { rm(path.join(ROOT, 'build', 'out')); } catch { /* leave temp for manual cleanup */ }

  const finalExe = path.join(GAME_DIR, EXE_NAME);
  const finalAsar = path.join(GAME_DIR, 'resources', 'app.asar');

  // ---- report ----
  let total = 0, files = 0;
  const walk = d => {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else { total += fs.statSync(p).size; files++; }
    }
  };
  walk(GAME_DIR);
  console.log(JSON.stringify({
    gameDir: GAME_DIR,
    exe: finalExe,
    asarMB: +(fs.statSync(finalAsar).size / 1048576).toFixed(1),
    folderMB: +(total / 1048576).toFixed(1),
    files,
    seconds: +((Date.now() - t0) / 1000).toFixed(1),
  }, null, 2));

  rm(STAGE);
}

main().catch(e => { console.error(e); process.exit(1); });
