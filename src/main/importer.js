'use strict';

const fs = require('fs');
const XLSX = require('xlsx');
const OrderLib = require('../shared/orders');

function parseOrderFile(filePath) {
  const buffer = fs.readFileSync(filePath);
  const workbook = XLSX.read(buffer, { type: 'buffer', raw: false, cellDates: false });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('文件中没有可读取的工作表');

  const sheet = workbook.Sheets[sheetName];
  const matrix = XLSX.utils.sheet_to_json(sheet, {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false
  });

  const headerIndex = matrix.findIndex((row) => {
    const normalized = (row || []).map(OrderLib.normalizeHeader);
    const hasOrder = normalized.some((h) => h === 'amazonorderid' || h === 'orderid' || h.includes('amazonorderid'));
    const hasAsin = normalized.some((h) => h === 'asin' || h.includes('asin'));
    return hasOrder && hasAsin;
  });

  if (headerIndex < 0) {
    throw new Error('未识别到包含 Amazon Order ID 和 ASIN 的表头，请确认上传的是亚马逊订单报告（.csv/.xlsx/.xls）。');
  }

  const rawHeaders = matrix[headerIndex] || [];
  const headers = rawHeaders.map((h, i) => String(h == null || h === '' ? `未命名列 ${i + 1}` : h).trim());
  const rows = matrix
    .slice(headerIndex + 1)
    .filter((row) => Array.isArray(row) && row.some((cell) => String(cell == null ? '' : cell).trim() !== ''))
    .map((row) => headers.map((_, i) => (row[i] == null ? '' : row[i])));

  return {
    fileName: filePath.split(/[\\/]/).pop(),
    sheetName,
    headers,
    rows,
    detectedMapping: OrderLib.autoMap(headers),
    totalRows: rows.length
  };
}

function parseTableFile(filePath) {
  const buffer = fs.readFileSync(filePath);
  const workbook = XLSX.read(buffer, { type: 'buffer', raw: false, defval: '' });
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('文件中没有可读取的工作表');
  const matrix = XLSX.utils.sheet_to_json(workbook.Sheets[sheetName], {
    header: 1,
    raw: false,
    defval: '',
    blankrows: false
  });
  const headerIndex = matrix.findIndex((row) => (row || []).some((cell) => String(cell || '').trim() !== ''));
  if (headerIndex < 0) throw new Error('表格为空，未找到表头。');
  const headers = (matrix[headerIndex] || []).map((h, i) => String(h == null || h === '' ? `未命名列 ${i + 1}` : h).trim());
  const rows = matrix
    .slice(headerIndex + 1)
    .filter((row) => Array.isArray(row) && row.some((cell) => String(cell == null ? '' : cell).trim() !== ''))
    .map((row) => headers.map((_, i) => (row[i] == null ? '' : row[i])));
  return { fileName: filePath.split(/[\\/]/).pop(), headers, rows, totalRows: rows.length };
}

function buildOrdersFromParsed(parsed, mapping) {
  return OrderLib.buildOrders(parsed.rows || [], mapping, parsed.fileName || '');
}

module.exports = { parseOrderFile, parseTableFile, buildOrdersFromParsed };
