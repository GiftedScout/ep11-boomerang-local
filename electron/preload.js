'use strict';
// Minimal bridge: fullscreen toggle for in-match play + clean quit.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ep11Desktop', {
  isDesktop: true,
  setFullscreen: on => ipcRenderer.send('ep11:fullscreen', !!on),
  quit: () => ipcRenderer.send('ep11:quit'),
});
