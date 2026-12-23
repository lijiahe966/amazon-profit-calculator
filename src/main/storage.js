'use strict';

const fs = require('fs');
const path = require('path');
const { DEFAULT_SETTINGS } = require('../shared/calculator');

function defaultData() {
  return {
    version: 1,
    createdAt: new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS, ratesToCny: { ...DEFAULT_SETTINGS.ratesToCny } },
    columnMap: {},
    asins: {},
    orders: [],
    ads: [],
    manualCosts: [],
    legacyReports: [],
    imports: []
  };
}

function deepMerge(base, override) {
  if (!override || typeof override !== 'object') return base;
  const out = Array.isArray(base) ? [...base] : { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      out[key] = deepMerge(base && base[key] && typeof base[key] === 'object' ? base[key] : {}, value);
    } else if (value !== undefined) {
      out[key] = value;
    }
  }
  return out;
}

function getDataFile(userDataPath) {
  return path.join(userDataPath, 'amazon-profit-data.json');
}

function loadData(userDataPath) {
  const file = getDataFile(userDataPath);
  if (!fs.existsSync(file)) return defaultData();
  try {
    const raw = fs.readFileSync(file, 'utf8');
    const parsed = JSON.parse(raw);
    const base = defaultData();
    const merged = deepMerge(base, parsed);
    merged.settings = deepMerge(base.settings, parsed.settings || {});
    merged.settings.ratesToCny = {
      ...base.settings.ratesToCny,
      ...((parsed.settings && parsed.settings.ratesToCny) || {})
    };
    for (const key of ['asins', 'orders', 'ads', 'manualCosts', 'legacyReports', 'imports']) {
      if (!Array.isArray(merged[key]) && !(key === 'asins' && typeof merged[key] === 'object')) {
        merged[key] = key === 'asins' ? {} : [];
      }
    }
    return merged;
  } catch (error) {
    const backup = `${file}.corrupt-${Date.now()}.json`;
    try { fs.copyFileSync(file, backup); } catch (_) {}
    const fresh = defaultData();
    fresh.lastLoadError = error.message;
    fresh.backupFile = backup;
    return fresh;
  }
}

function saveData(userDataPath, data) {
  const file = getDataFile(userDataPath);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  const payload = { ...data, updatedAt: new Date().toISOString() };
  fs.writeFileSync(tmp, JSON.stringify(payload, null, 2), 'utf8');
  fs.renameSync(tmp, file);
  return file;
}

module.exports = { defaultData, loadData, saveData, getDataFile };
