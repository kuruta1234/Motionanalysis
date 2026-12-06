'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('native', {
  savePdf: (name) => ipcRenderer.invoke('save-pdf', name),
  saveText: (suggestedName, content, ext) => ipcRenderer.invoke('save-text', { suggestedName, content, ext }),
  openJson: () => ipcRenderer.invoke('open-json'),
});
