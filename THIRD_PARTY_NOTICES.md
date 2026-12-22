# 第三方组件与署名 / Third-party notices

本项目的游戏内容来自开源项目 **meow-ai-arena**，桌面外壳基于 Electron 构建。分发、修改或再发布时请保留以下署名。

## 1. 原作：回旋镖大作战（AI 算法对抗大赛 第 11–12 期）

- 原作网页版：<https://arena.meowllm.top/ep11/>
- 开源仓库：<https://github.com/chen-006/meow-ai-arena>
- 许可：MIT，`Copyright (c) 2026 meow-ai-arena contributors`
- 收录内容：裁判引擎（WASM 与规则）、26 位 AI 选手程序（海选 13 位、团队终版 10 位、官方陪练 3 位）、13 张地图、3D 场景与体素角色、头像与 UI 素材、数据与文案。对应文件位于本仓库的 `app/assets/`、`app/gen/`、`app/img.3bb70577/`、`app/mw/` 与 `vendor/orig/`。
- 原作仓库的署名要求（原文）：

  > **角色形象设计参考：小叶子XIYZ（B 站）**。新形象参考自他的设计，由节目组制作。
  > **美术和制作：喵了个猫了个咪了个猫**。
  > 使用这些形象时，请写上"角色形象设计参考：小叶子XIYZ；美术和制作：喵了个猫了个咪了个猫"，并附本仓库链接。

  本项目的 [`README.md`](README.md)、游戏内「操作说明」与「关于」对话框、便携版 `使用说明.txt` 均已附上上述署名与仓库链接。

- 角色名中的模型名和公司名属于各自的权利人，只用来说明角色对应哪个模型，不表示这些公司认可或参与本项目。
- 本改版为爱好者制作的非官方版本，与原作者及主办方无关。

## 2. 运行时与依赖

| 组件 | 用途 | 许可 | 是否随游戏分发 |
| --- | --- | --- | --- |
| [Electron](https://www.electronjs.org/) 45.x | 桌面运行时 | MIT | 是 |
| Chromium（随 Electron） | 渲染引擎 | BSD 3-Clause 等（见 `LICENSES.chromium.html`） | 是 |
| [three.js](https://threejs.org/) | 3D 渲染（原版网页版依赖） | MIT | 是（`app/assets/three.module-*.js`） |
| [@electron/asar](https://github.com/electron/asar) | 打包 app.asar | MIT | 否（开发依赖） |
| [rcedit](https://github.com/electron/node-rcedit) | 写入 exe 图标与版本信息 | MIT | 否（开发依赖） |
| [Playwright](https://playwright.dev/)（playwright-core） | 端到端回归测试 | Apache-2.0 | 否（开发依赖） |

## 3. 桌面版新增代码

`app/local/`、`electron/`、`server/`、`tools/` 及 README、打包配置等桌面版新增部分：

- 作者：[GiftedScout](https://github.com/GiftedScout)
- 许可：MIT（见 [`LICENSE`](LICENSE)）
