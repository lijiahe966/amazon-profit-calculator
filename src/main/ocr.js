'use strict';

const path = require('path');
const fs = require('fs');
const { createWorker } = require('tesseract.js');
const { parseAmount } = require('../shared/orders');

const MONEY_REGEX = /(?:(?:USD|CAD|RMB|CNY|EUR|GBP)\s*|[$€£¥]\s*)?([0-9]{1,3}(?:,[0-9]{3})+(?:\.[0-9]+)?|[0-9]+(?:\.[0-9]{1,2})?)/gi;

function compactText(value) {
  return String(value || '').replace(/\s+/g, '').toLowerCase();
}

function isMoneyToken(word) {
  const text = String(word && word.text ? word.text : '').trim();
  if (!text || /%$/.test(text)) return false;
  return /^(?:[$€£¥]|USD|CAD|RMB|CNY|EUR|GBP)?\s*[0-9][0-9,]*(?:\.\d{1,2})?$/i.test(text);
}

function wordCenterX(word) {
  const b = word.bbox || {};
  return ((Number(b.x0) || 0) + (Number(b.x1) || 0)) / 2;
}

function wordCenterY(word) {
  const b = word.bbox || {};
  return ((Number(b.y0) || 0) + (Number(b.y1) || 0)) / 2;
}

function groupWordsByLine(words) {
  const sorted = words
    .filter((w) => w && w.text && w.bbox && Number.isFinite(wordCenterY(w)))
    .sort((a, b) => wordCenterY(a) - wordCenterY(b) || wordCenterX(a) - wordCenterX(b));

  const lines = [];
  for (const word of sorted) {
    const y = wordCenterY(word);
    let line = lines.find((l) => Math.abs(l.y - y) <= 9);
    if (!line) {
      line = { y, words: [] };
      lines.push(line);
    }
    line.words.push(word);
    line.y = (line.y * (line.words.length - 1) + y) / line.words.length;
  }

  for (const line of lines) {
    line.words.sort((a, b) => wordCenterX(a) - wordCenterX(b));
    line.text = line.words.map((w) => w.text).join(' ');
    line.compact = compactText(line.text);
    line.x0 = Math.min(...line.words.map((w) => Number(w.bbox.x0) || 0));
    line.x1 = Math.max(...line.words.map((w) => Number(w.bbox.x1) || 0));
  }
  return lines.sort((a, b) => a.y - b.y);
}

function findCostColumnAnchor(lines) {
  const headerPattern = /(总成本|总支出|广告花费|花费|支出|消耗|spend|totalcost|cost)/;
  for (const line of lines) {
    if (line.y > 220) continue; // 表头通常位于截图顶部；避免把数据行误当列名。
    if (!headerPattern.test(line.compact)) continue;

    for (let i = 0; i < line.words.length; i += 1) {
      const word = line.words[i];
      const text = compactText(word.text);
      if (/成本|花费|支出|消耗|spend|cost/.test(text)) {
        return wordCenterX(word);
      }
      // 中文 OCR 可能把“总成本”拆成单字：总 + 成 + 本。
      if (text === '总') {
        const nearby = line.words.slice(i, i + 5);
        const tail = nearby.find((w) => /成|本|花|费|支|出/.test(compactText(w.text)));
        if (tail) return wordCenterX(tail);
        return wordCenterX(word) + 58;
      }
    }
  }
  return null;
}

function extractLayoutCandidates(ocrData) {
  if (!ocrData || !Array.isArray(ocrData.words)) return [];
  const lines = groupWordsByLine(ocrData.words);
  const anchorX = findCostColumnAnchor(lines);
  const candidates = [];

  for (const line of lines) {
    if (line.y < 110) continue; // 跳过表头本身。
    const isTotalRow = /总计|合计|total/.test(line.compact);
    const moneyWords = line.words.filter(isMoneyToken);
    if (!moneyWords.length) continue;

    for (const word of moneyWords) {
      const value = parseAmount(word.text);
      if (!Number.isFinite(value) || value <= 0 || value > 100000000) continue;
      const x = wordCenterX(word);
      const hasCurrency = /[$€£¥]|USD|CAD|RMB|CNY|EUR|GBP/i.test(word.text);

      let score = 20;
      if (anchorX != null) {
        const distance = Math.abs(x - anchorX);
        if (distance <= 70) score += 120;
        else if (distance <= 150) score += 55;
        else if (distance <= 260) score += 12;
        else score -= Math.min(40, distance / 12);
      }
      if (isTotalRow) score += 35;
      if (hasCurrency) score += 12;
      if (/^\d{1,3}(?:,\d{3})+/.test(word.text)) score -= 25; // 展示量等千分位整数。
      if (!/\.\d{2}$/.test(String(word.text).trim())) score -= 8;

      candidates.push({
        value,
        score,
        source: 'layout',
        line: line.text.trim().slice(0, 180),
        x: Math.round(x),
        y: Math.round(line.y)
      });
    }
  }

  return candidates
    .sort((a, b) => b.score - a.score)
    .slice(0, 8);
}

function extractAmountCandidates(text) {
  const lines = String(text || '').split(/\r?\n/);
  const candidates = [];
  const seen = new Set();

  lines.forEach((line, lineIndex) => {
    const lower = line.toLowerCase();
    const moneyLike = /spend|spent|cost|charge|total|budget|花费|支出|消耗|广告|费用|金额|总计/.test(lower);
    let match;
    MONEY_REGEX.lastIndex = 0;
    while ((match = MONEY_REGEX.exec(line)) !== null) {
      const after = line.slice(match.index + match[0].length, match.index + match[0].length + 1);
      if (after === '%') continue;
      const raw = match[0];
      const value = parseAmount(match[1]);
      if (!Number.isFinite(value) || value <= 0) continue;
      if (value > 100000000) continue;
      const looksLikeYear = /^(19|20)\d{2}$/.test(match[1]);
      const hasCurrency = /\$|USD|CAD|€|£|¥|RMB|CNY/.test(raw);
      const score = (moneyLike ? 10 : 0) + (hasCurrency ? 3 : 0) + (looksLikeYear ? -10 : 0);
      const key = `${value}|${lineIndex}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push({
        value,
        score,
        source: 'text',
        line: line.trim().slice(0, 180),
        lineIndex
      });
    }
  });

  return candidates
    .sort((a, b) => b.score - a.score || b.value - a.value)
    .slice(0, 12);
}

function mergeCandidates(...groups) {
  const map = new Map();
  for (const group of groups) {
    for (const candidate of group || []) {
      const key = `${candidate.value}|${candidate.line || ''}`;
      const existing = map.get(key);
      if (!existing || candidate.score > existing.score) map.set(key, candidate);
    }
  }
  return Array.from(map.values()).sort((a, b) => b.score - a.score).slice(0, 12);
}

async function recognizeAdImage(filePath, userDataPath, onProgress) {
  const cachePath = path.join(userDataPath, 'tesseract-cache');
  fs.mkdirSync(cachePath, { recursive: true });

  const worker = await createWorker(['eng', 'chi_sim'], 1, {
    cachePath,
    logger: (message) => {
      if (typeof onProgress === 'function' && message && message.status) {
        onProgress({ status: message.status, progress: message.progress || 0 });
      }
    }
  });

  try {
    const result = await worker.recognize(filePath);
    const text = result && result.data ? result.data.text || '' : '';
    const layoutCandidates = extractLayoutCandidates(result && result.data);
    const textCandidates = extractAmountCandidates(text);
    return {
      text,
      candidates: mergeCandidates(layoutCandidates, textCandidates),
      fileName: path.basename(filePath)
    };
  } finally {
    try { await worker.terminate(); } catch (_) {}
  }
}

module.exports = {
  recognizeAdImage,
  extractAmountCandidates,
  extractLayoutCandidates,
  groupWordsByLine,
  findCostColumnAnchor
};
