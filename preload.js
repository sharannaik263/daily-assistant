const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('native', {
  storeGet: (key, fallback) => ipcRenderer.invoke('store:get', key, fallback),
  storeSet: (key, value) => ipcRenderer.invoke('store:set', key, value),
  http: (opts) => ipcRenderer.invoke('http', opts),
  scanPhotos: (folder) => ipcRenderer.invoke('photos:scan', folder),
  defaultPhotoFolder: () => ipcRenderer.invoke('photos:defaultFolder'),
  chooseFolder: () => ipcRenderer.invoke('dialog:folder'),
  openExternal: (u) => ipcRenderer.invoke('shell:open', u),
  toggleFullscreen: () => ipcRenderer.invoke('win:toggleFullscreen'),
  isFullscreen: () => ipcRenderer.invoke('win:isFullscreen'),
  minimize: () => ipcRenderer.invoke('win:minimize'),
  focus: () => ipcRenderer.invoke('win:focus'),
  quit: () => ipcRenderer.invoke('app:quit'),
  info: () => ipcRenderer.invoke('app:info'),
  setLoginItem: (on) => ipcRenderer.invoke('app:setLoginItem', on),
  keepAwake: (on) => ipcRenderer.invoke('app:keepAwake', on),
  notify: (title, body) => ipcRenderer.invoke('notify', title, body),
  radioStop: () => ipcRenderer.invoke('radio:stop'),
  capture: (name) => ipcRenderer.invoke('debug:capture', name),
  touch: (steps) => ipcRenderer.invoke('debug:touch', steps)
});
