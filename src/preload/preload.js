'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  getData: () => ipcRenderer.invoke('data:get'),
  saveData: (data) => ipcRenderer.invoke('data:save', data),
  getDataPath: () => ipcRenderer.invoke('data:path'),
  openDataFolder: () => ipcRenderer.invoke('data:open-folder'),
  parseOrderFile: () => ipcRenderer.invoke('orders:parse'),
  buildOrders: (parsed, mapping) => ipcRenderer.invoke('orders:build', { parsed, mapping }),
  parseCostFile: () => ipcRenderer.invoke('costs:parse'),
  recognizeAdImage: () => ipcRenderer.invoke('ads:recognize'),
  saveCsv: (defaultName, csv) => ipcRenderer.invoke('dialog:save-csv', { defaultName, csv }),
  exportJson: (data) => ipcRenderer.invoke('data:export-json', data),
  importJson: () => ipcRenderer.invoke('data:import-json'),
  getVersion: () => ipcRenderer.invoke('app:version'),
  getLatestRates: (currencies) => ipcRenderer.invoke('fx:latest', { currencies }),
  onOcrProgress: (callback) => {
    const listener = (_event, progress) => callback(progress);
    ipcRenderer.on('ads:ocr-progress', listener);
    return () => ipcRenderer.removeListener('ads:ocr-progress', listener);
  }
});
