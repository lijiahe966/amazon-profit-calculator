'use strict';

const path = require('path');
const fs = require('fs');
const { app, BrowserWindow, ipcMain, dialog, shell, Menu } = require('electron');
const { loadData, saveData, getDataFile } = require('./storage');
const { parseOrderFile, parseTableFile, buildOrdersFromParsed } = require('./importer');
const { recognizeAdImage } = require('./ocr');
const { getLatestRates } = require('./fx');

if (process.env.AMAZON_PROFIT_DATA_DIR) {
  const dir = path.resolve(process.env.AMAZON_PROFIT_DATA_DIR);
  fs.mkdirSync(dir,{recursive:true});
  app.setPath('userData',dir);
}
let mainWindow = null;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 1120,
    minHeight: 720,
    title: '亚马逊每日利润计算器',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  Menu.setApplicationMenu(null);
  mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'));

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: 'deny' };
  });
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

ipcMain.handle('data:get', async () => {
  return loadData(app.getPath('userData'));
});

ipcMain.handle('data:save', async (_event, data) => {
  const file = saveData(app.getPath('userData'), data);
  return { ok: true, file };
});

ipcMain.handle('data:path', async () => getDataFile(app.getPath('userData')));

ipcMain.handle('data:open-folder', async () => {
  const file = getDataFile(app.getPath('userData'));
  shell.showItemInFolder(file);
  return { ok: true };
});

ipcMain.handle('orders:parse', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择亚马逊订单报告',
    properties: ['openFile', 'multiSelections'],
    filters: [
      { name: '订单报告', extensions: ['csv', 'txt', 'xlsx', 'xls'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const files = []; const errors = [];
  for (const path of result.filePaths) { try { files.push(parseOrderFile(path)); } catch (e) { errors.push(require("path").basename(path)+": "+e.message); } }
  return { canceled: false, files, errors };
});

ipcMain.handle('orders:build', async (_event, payload) => {
  const orders = buildOrdersFromParsed(payload.parsed, payload.mapping);
  return { orders };
});

ipcMain.handle('costs:parse', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择 ASIN 成本表',
    properties: ['openFile'],
    filters: [
      { name: '成本表', extensions: ['csv', 'txt', 'xlsx', 'xls'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  return { canceled: false, parsed: parseTableFile(result.filePaths[0]) };
});

ipcMain.handle('ads:recognize', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择广告花费截图',
    properties: ['openFile'],
    filters: [
      { name: '图片', extensions: ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };

  const filePath = result.filePaths[0];
  const ocr = await recognizeAdImage(filePath, app.getPath('userData'), (progress) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('ads:ocr-progress', progress);
    }
  });
  return { canceled: false, filePath, ...ocr };
});

ipcMain.handle('dialog:save-csv', async (_event, payload) => {
  const { defaultName = 'export.csv', csv = '' } = payload || {};
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '导出 CSV',
    defaultPath: defaultName,
    filters: [{ name: 'CSV', extensions: ['csv'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  fs.writeFileSync(result.filePath, `\uFEFF${csv}`, 'utf8');
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle('data:export-json', async (_event, data) => {
  const result = await dialog.showSaveDialog(mainWindow, {
    title: '备份全部数据',
    defaultPath: `amazon-profit-backup-${new Date().toISOString().slice(0, 10)}.json`,
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePath) return { canceled: true };
  fs.writeFileSync(result.filePath, JSON.stringify(data, null, 2), 'utf8');
  return { canceled: false, filePath: result.filePath };
});

ipcMain.handle('data:import-json', async () => {
  const result = await dialog.showOpenDialog(mainWindow, {
    title: '选择数据备份 JSON',
    properties: ['openFile'],
    filters: [{ name: 'JSON', extensions: ['json'] }]
  });
  if (result.canceled || !result.filePaths[0]) return { canceled: true };
  const raw = fs.readFileSync(result.filePaths[0], 'utf8');
  return { canceled: false, data: JSON.parse(raw), filePath: result.filePaths[0] };
});

ipcMain.handle('fx:latest', async (_event, payload) => {
  try {
    const currencies = payload && Array.isArray(payload.currencies) ? payload.currencies : [];
    const result = await getLatestRates(currencies);
    return { ok: true, ...result };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('app:version', async () => app.getVersion());
