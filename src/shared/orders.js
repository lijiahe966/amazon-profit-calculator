(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.OrderLib = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const FIELD_LABELS = {
    orderId: '亚马逊订单号',
    orderItemId: '订单商品行号',
    lastUpdatedDate: '订单最后更新日期',
    date: '购买日期',
    status: '订单状态',
    fulfillment: '配送渠道',
    salesChannel: '销售渠道（自动识别站点）',
    currency: '币种',
    asin: 'ASIN',
    sku: 'SKU',
    productName: '商品名称',
    shop: '原店铺名称（可选）',
    qty: '数量',
    itemPrice: '商品金额',
    shipping: '运费收入',
    tax: '税金',
    promo: '商品促销折扣',
    shipPromo: '运费促销折扣'
  };

  const ALIASES = {
    orderId: ['amazonorderid', 'orderid', 'amazonordercode', 'ordersid'],
    lastUpdatedDate: ['lastupdateddate','lastupdated','last-update-date'],
    orderItemId: ['orderitemid', 'order-item-id', 'orderitemcode', '订单商品行号'],
    date: ['purchasedate', 'orderdate', 'purchase-date', '下单时间', '订单日期'],
    status: ['orderstatus', 'status', '订单状态'],
    fulfillment: ['fulfillmentchannel', 'fulfillment', 'deliverychannel', '配送方式'],
    salesChannel: ['sales-channel', 'saleschannel', 'sales channel', '销售渠道'],
    currency: ['currency', 'currencycode', '币种', '货币'],
    asin: ['asin', 'asinid'],
    sku: ['sellersku', 'sku', 'merchantsku'],
    productName: ['productname', 'title', 'itemname', '商品名称'],
    shop: ['shop', 'store', '店铺'],
    qty: ['quantity', 'qty', 'quantityordered', '数量'],
    itemPrice: ['itemprice', 'productprice', 'product-sales', 'productsales', 'salesprice', '商品金额', '销售额'],
    shipping: ['shippingprice', 'shippingcharge', 'shippingsales', 'shippingcredits', '运费', '运费收入'],
    tax: ['itemtax', 'taxamount', 'tax', '产品税', '税金'],
    promo: ['itempromotiondiscount', 'promotiondiscount', 'productpromotiondiscount', 'promodiscount', '商品优惠'],
    shipPromo: ['shippromotiondiscount', 'ship-promotion-discount', '运费优惠']
  };

  function normalizeHeader(value) {
    return String(value == null ? '' : value)
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5]/g, '');
  }

  function autoMap(headers) {
    const normalized = headers.map(normalizeHeader);
    const mapping = {};
    for (const field of Object.keys(ALIASES)) {
      let index = -1;
      for (const alias of ALIASES[field]) {
        const target = normalizeHeader(alias);
        index = normalized.findIndex((h) => h === target);
        if (index >= 0) break;
      }
      if (index < 0) {
        for (const alias of ALIASES[field]) {
          const target = normalizeHeader(alias);
          if (!target || target.length < 4) continue;
          index = normalized.findIndex((h) => h.includes(target));
          if (index >= 0) break;
        }
      }
      mapping[field] = index >= 0 ? index : '';
    }
    return mapping;
  }

  function parseAmount(value) {
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    let s = String(value == null ? '' : value).trim();
    if (!s) return 0;
    const negativeByParentheses = /^\(.*\)$/.test(s);
    s = s.replace(/[^\d.,\-]/g, '');
    if (!s || s === '-' || s === '.') return 0;

    const lastComma = s.lastIndexOf(',');
    const lastDot = s.lastIndexOf('.');
    if (lastComma > lastDot) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/,/g, '');
    }
    let n = parseFloat(s);
    if (!Number.isFinite(n)) n = 0;
    if (negativeByParentheses) n = -Math.abs(n);
    return n;
  }

  const MONTHS = {
    jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
    jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
  };

  function pad2(n) { return String(n).padStart(2, '0'); }

  function excelSerialToDate(serial) {
    const n = Number(serial);
    if (!Number.isFinite(n) || n < 20000 || n > 80000) return null;
    // Excel 1900 日期系统的实际纪元为 1899-12-30（含闰年兼容处理）。
    return new Date(Date.UTC(1899, 11, 30) + Math.round(n * 86400000));
  }

  function normalizeDateRaw(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
    const s = String(value == null ? '' : value).trim();
    if (/^\d+(?:\.\d+)?$/.test(s)) {
      const date = excelSerialToDate(s);
      if (date) return date.toISOString();
    }
    return s;
  }

  function parseDateKey(value) {
    if (value instanceof Date && !Number.isNaN(value.getTime())) {
      return value.toISOString().slice(0, 10);
    }
    const s = normalizeDateRaw(value);
    if (!s) return '';

    let m = s.match(/(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return `${m[1]}-${pad2(Number(m[2]))}-${pad2(Number(m[3]))}`;

    m = s.match(/([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})/);
    if (m) {
      const month = MONTHS[m[1].slice(0, 3).toLowerCase()];
      if (month) return `${m[3]}-${month}-${pad2(Number(m[2]))}`;
    }

    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
    }
    return s.slice(0, 10);
  }

  function dateKeyInTimezone(value, timeZone) {
    const raw = normalizeDateRaw(value);
    if (!raw) return '';
    if (!timeZone || timeZone === 'report') return parseDateKey(raw);

    const date = new Date(raw);
    if (Number.isNaN(date.getTime())) return parseDateKey(raw);

    try {
      if (timeZone === 'utc') return date.toISOString().slice(0, 10);
      // en-CA 的日期格式为 YYYY-MM-DD；timeZone 使用 IANA 时区名。
      return new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(date);
    } catch (_) {
      return parseDateKey(raw);
    }
  }

  function makeDedupKey(order) {
    const itemId = String(order.orderItemId || '').trim();
    if (itemId) return `order-item:${itemId}`;

    const basis = [
      order.orderId, order.asin, order.sku, order.dateKey,
      order.quantity, order.itemPrice, order.shippingPrice
    ].map((x) => String(x == null ? '' : x)).join('|');
    let hash = 0;
    for (let i = 0; i < basis.length; i += 1) {
      hash = ((hash << 5) - hash + basis.charCodeAt(i)) | 0;
    }
    return `o_${Math.abs(hash).toString(16)}_${basis.length}`;
  }

  // Identify the marketplace by the report channel, never by currency.
  const CHANNEL_MARKETS = Object.freeze({
    'amazon.com':'US', 'amazon.ca':'CA', 'amazon.co.uk':'UK', 'amazon.de':'DE',
    'amazon.fr':'FR', 'amazon.co.za':'ZA', 'amazon.it':'IT', 'amazon.es':'ES',
    'amazon.com.au':'AU', 'amazon.co.jp':'JP', 'amazon.com.mx':'MX',
    'amazon.nl':'NL', 'amazon.se':'SE', 'amazon.pl':'PL', 'amazon.com.be':'BE',
    'amazon.sg':'SG', 'amazon.ae':'AE', 'amazon.sa':'SA', 'amazon.com.tr':'TR',
    'amazon.in':'IN', 'amazon.com.br':'BR', 'amazon.eg':'EG', 'amazon.ie':'IE'
  });
  function marketFromSalesChannel(value) {
    const channel = String(value ?? '').trim().toLowerCase()
      .replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/+$/, '');
    return Object.prototype.hasOwnProperty.call(CHANNEL_MARKETS, channel) ? CHANNEL_MARKETS[channel] : '';
  }
  function channelSummary(rows, column) {
    const counts = {}, unknown = new Set();
    let unknownCount = 0;
    for (const row of rows || []) {
      const value = column === '' || column == null ? '' : row[column];
      const market = marketFromSalesChannel(value);
      if (!market) { unknownCount++; unknown.add(String(value ?? '').trim() || '（空白）'); }
      else counts[market] = (counts[market] || 0) + 1;
    }
    return {counts, unknownCount, unknown: [...unknown]};
  }

  function rowToOrder(row, mapping, fileName, rowNumber) {
    const get = (field) => {
      const idx = mapping[field];
      return idx === '' || idx == null || idx < 0 ? '' : (row[idx] == null ? '' : row[idx]);
    };

    const dateRaw = normalizeDateRaw(get('date'));
    const asin = String(get('asin')).trim().toUpperCase();
    const orderId = String(get('orderId')).trim();
    const sku = String(get('sku')).trim();
    const shop = String(get('shop')).trim();
    const quantityRaw = String(get('qty')).trim();
    const quantity = quantityRaw && Number.isFinite(Number(quantityRaw)) && Number(quantityRaw)>=0 ? Math.round(Number(quantityRaw)) : null;

    const order = {
      dedupKey: '',
      orderId,
      orderItemId: String(get('orderItemId')).trim(),
      lastUpdatedDate: normalizeDateRaw(get('lastUpdatedDate')),
      dateRaw,
      dateKey: parseDateKey(dateRaw),
      dateKeyUtc: dateKeyInTimezone(dateRaw, 'utc'),
      status: String(get('status')).trim(),
      fulfillmentChannel: String(get('fulfillment')).trim(),
      salesChannel: String(get('salesChannel')).trim(),
      marketplace: marketFromSalesChannel(get('salesChannel')),
      currency: (String(get('currency')).trim().toUpperCase() || 'USD').slice(0, 3),
      asin,
      sku,
      shop,
      productName: String(get('productName')).trim(),
      quantity,
      itemPrice: parseAmount(get('itemPrice')),
      shippingPrice: parseAmount(get('shipping')),
      tax: parseAmount(get('tax')),
      itemPromotionDiscount: Math.abs(parseAmount(get('promo'))),
      shipPromotionDiscount: Math.abs(parseAmount(get('shipPromo'))),
      sourceFile: fileName || '',
      sourceRow: rowNumber || 0,
      importedAt: new Date().toISOString()
    };
    order.dedupKey = makeDedupKey(order);
    return order;
  }

  function buildOrders(rows, mapping, fileName) {
    if (!Array.isArray(rows)) return [];
    return rows
      .map((row, i) => rowToOrder(row, mapping, fileName, i + 2))
      .filter((o) => o.orderId || o.asin || o.sku);
  }

  return {
    FIELD_LABELS,
    ALIASES,
    normalizeHeader,
    autoMap,
    parseAmount,
    parseDateKey,
    dateKeyInTimezone,
    buildOrders,
    makeDedupKey,
    marketFromSalesChannel,
    channelSummary
  };
});
