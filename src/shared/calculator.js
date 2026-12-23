(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ProfitLib = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_RATES_TO_CNY = {
    CNY: 1,
    USD: 7.2,
    CAD: 5.3,
    EUR: 7.8,
    GBP: 9.1,
    AUD: 4.8,
    JPY: 0.049,
    MXN: 0.38
  };

  const DEFAULT_SETTINGS = {
    ratesToCny: { ...DEFAULT_RATES_TO_CNY },
    defaultReferralRate: 0.15,
    excludeCanceled: true,
    excludePending: false,
    dateGrouping: 'report',
    includeShippingInReferralBase: true,
    includeShippingIncome: true,
    excludedCadShopKeyword: '',
    autoUpdateRates: true,
    rateOverridesByDate: {},
    deductPromotions: true,
    applyFbaFee: true,
    fbaOnlyForAmazonFulfilled: false,
    itemPriceIncludesQuantity: true,
    defaultCostCurrency: 'CNY',
    defaultFeeCurrency: 'USD'
  };

  function num(value, fallback = 0) {
    const n = typeof value === 'number' ? value : parseFloat(String(value == null ? '' : value).replace(/,/g, ''));
    return Number.isFinite(n) ? n : fallback;
  }

  function round2(n) {
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function convertToCny(amount, currency, rates) {
    const c = String(currency || 'CNY').toUpperCase();
    const r = num(rates && rates[c], c === 'CNY' ? 1 : NaN);
    if (!Number.isFinite(r) || r <= 0) return null;
    return num(amount) * r;
  }

  function convertCurrency(amount, fromCurrency, toCurrency, rates) {
    const from = String(fromCurrency || 'CNY').toUpperCase();
    const to = String(toCurrency || 'CNY').toUpperCase();
    if (from === to) return num(amount);
    const fromRate = rates && rates[from];
    const toRate = rates && rates[to];
    if (!(num(fromRate, NaN)>0) || !(num(toRate, NaN)>0)) return null;
    return (num(amount) * fromRate) / toRate;
  }

  function isAmazonFulfilled(order) {
    const channel = String(order.fulfillmentChannel || '').toUpperCase();
    if (!channel) return true;
    return /AFN|AMAZON|FBA/.test(channel) && !/MFN|FBM|SELLER/.test(channel);
  }

  function resolveOrderDateKey(order, settings) {
    const mode = settings.dateGrouping || 'report';
    if (mode === 'utc') return order.dateKeyUtc || order.dateKey;
    if (mode === 'report' || !order.dateRaw) return order.dateKey;
    const date = new Date(order.dateRaw);
    if (Number.isNaN(date.getTime())) return order.dateKey;
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: mode,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(date);
    } catch (_) {
      return order.dateKey;
    }
  }

  function calculateOrder(order, asinConfig, settings) {
    const s = { ...DEFAULT_SETTINGS, ...(settings || {}) };
    const cfg = asinConfig || {};
    const qty = Math.max(0, Math.round(num(order.quantity, 1)));
    const currency = order.currency || s.defaultFeeCurrency || 'USD';

    const currencyOverrides = (cfg.feeOverrides && cfg.feeOverrides[currency]) || {};
    const itemTotal = s.itemPriceIncludesQuantity === false
      ? num(order.itemPrice) * qty
      : num(order.itemPrice);
    const includeShippingIncome = s.includeShippingIncome !== false;
    const shippingIncome = includeShippingIncome ? num(order.shippingPrice) : 0;
    const shippingPromotion = includeShippingIncome ? num(order.shipPromotionDiscount) : 0;
    const promo = s.deductPromotions === false
      ? 0
      : num(order.itemPromotionDiscount) + shippingPromotion;

    const shippingInReferralBase = includeShippingIncome &&
      s.includeShippingInReferralBase !== false;
    const referralBase = Math.max(
      0,
      itemTotal + (shippingInReferralBase ? shippingIncome : 0) -
        (s.deductPromotions === false ? 0 : num(order.itemPromotionDiscount))
    );
    const referralRateSource = currencyOverrides.referralRate !== undefined &&
      currencyOverrides.referralRate !== ''
      ? currencyOverrides.referralRate
      : cfg.referralRate;
    const referralRate = num(referralRateSource, s.defaultReferralRate);
    const referralFee = referralBase * referralRate;

    const applyFba = s.applyFbaFee !== false &&
      (!s.fbaOnlyForAmazonFulfilled || isAmazonFulfilled(order));
    const fbaFeeSource = currencyOverrides.fbaFee !== undefined &&
      currencyOverrides.fbaFee !== ''
      ? currencyOverrides.fbaFee
      : cfg.fbaFee;
    const feeCurrency = currencyOverrides.feeCurrency ||
      cfg.feeCurrency || s.defaultFeeCurrency || currency;
    const fbaUnitFee = applyFba ? num(fbaFeeSource) : 0;
    const fbaFeeOriginal = fbaUnitFee * qty;
    const fbaFee = convertCurrency(
      fbaFeeOriginal,
      feeCurrency,
      currency,
      s.ratesToCny
    ) || 0;

    const productCostOriginal = num(cfg.productCost) * qty;
    const productCost = convertCurrency(
      productCostOriginal,
      cfg.costCurrency || s.defaultCostCurrency || 'CNY',
      currency,
      s.ratesToCny
    );

    const otherUnitCost = num(cfg.otherUnitCost);
    const otherCost = convertCurrency(
      otherUnitCost * qty,
      cfg.otherCurrency || feeCurrency || s.defaultFeeCurrency || currency,
      currency,
      s.ratesToCny
    ) || 0;

    const shipping = shippingIncome;
    const netSales = itemTotal + shippingIncome - promo;
    const contribution = netSales - referralFee - fbaFee - (productCost || 0) - otherCost;

    const missing = [];
    if (productCost == null || (applyFba && convertCurrency(fbaFeeOriginal,feeCurrency,currency,s.ratesToCny)==null) || convertCurrency(otherUnitCost*qty,cfg.otherCurrency||feeCurrency||currency,currency,s.ratesToCny)==null) missing.push("缺少汇率");
    if (!cfg.productCost && cfg.productCost !== 0) missing.push('采购成本');
    if (applyFba && !fbaFeeSource && fbaFeeSource !== 0) missing.push('配送费');
    if (!referralRateSource && referralRateSource !== 0 && !s.defaultReferralRate) missing.push('佣金率');

    // 订单行保留 6 位小数，避免逐单四舍五入后再汇总产生额外误差；页面展示时仍格式化为分。
    const precision6 = (x) => Math.round((Number(x) || 0) * 1e6) / 1e6;

    return {
      dedupKey: order.dedupKey,
      dateKey: order.dateKey,
      currency,
      orderId: order.orderId,
      storeId: order.storeId || "unassigned",
      marketplace: order.marketplace || "OTHER",
      asin: order.asin,
      sku: order.sku,
      quantity: qty,
      itemTotal: precision6(itemTotal),
      shippingIncome: precision6(shipping),
      promotionDiscount: precision6(promo),
      netSales: precision6(netSales),
      referralRate,
      referralFee: precision6(referralFee),
      fbaFee: precision6(fbaFee),
      productCostOriginal: precision6(productCostOriginal),
      productCostCurrency: cfg.costCurrency || s.defaultCostCurrency || 'CNY',
      productCost: productCost == null ? null : precision6(productCost),
      otherCost: precision6(otherCost),
      contribution: precision6(contribution),
      missing,
      fulfillmentChannel: order.fulfillmentChannel || '',
      status: order.status || ''
    };
  }

  function inDateRange(dateKey, start, end) {
    if (start && dateKey < start) return false;
    if (end && dateKey > end) return false;
    return true;
  }

  function aggregate(input) {
    const {
      orders = [],
      asins = {},
      scopedCosts = {},
      ads = [],
      manualCosts = [],
      settings = DEFAULT_SETTINGS,
      startDate = '',
      endDate = '',
      currencyFilter = 'ALL'
    } = input || {};

    const rows = new Map();
    const ratesForDate = (dateKey) => ({
      ...settings.ratesToCny,
      ...((settings.rateOverridesByDate || {})[dateKey] || {})
    });
    const ensure = (dateKey, currency) => {
      const key = `${dateKey}__${currency}`;
      if (!rows.has(key)) {
        rows.set(key, {
          key,
          dateKey,
          ratesToCny: ratesForDate(dateKey),
          currency,
          orderCount: 0,
          quantity: 0,
          sales: 0,
          shippingIncome: 0,
          promotionDiscount: 0,
          referralFee: 0,
          fbaFee: 0,
          productCost: 0,
          otherCost: 0,
          adSpend: 0,
          manualCost: 0,
          contribution: 0,
          netProfit: 0,
          missingAsins: new Set(),
          orderProfits: []
        });
      }
      return rows.get(key);
    };

    const canceledStatus = /cancel|取消|closed|关闭/i;
    const pendingStatus = /pending|待处理|未发货/i;
    for (const originalOrder of orders) {
      const dateKey = resolveOrderDateKey(originalOrder, settings);
      if (!dateKey || !inDateRange(dateKey, startDate, endDate)) continue;
      if (settings.excludeCanceled !== false && canceledStatus.test(originalOrder.status || '')) continue;
      if (settings.excludePending === true && pendingStatus.test(originalOrder.status || '')) continue;
      const currency = originalOrder.currency || settings.defaultFeeCurrency || 'USD';
      if (currencyFilter !== 'ALL' && currency !== currencyFilter) continue;
      const excludedCadShopKeyword = String(settings.excludedCadShopKeyword || '').trim();
      if (currency === 'CAD' && excludedCadShopKeyword &&
          String(originalOrder.shop || '').includes(excludedCadShopKeyword)) continue;

      const scopedKey = JSON.stringify([originalOrder.storeId || "unassigned", originalOrder.marketplace || "OTHER", originalOrder.asin]);
      const asinConfig = { ...(asins[originalOrder.asin] || {}), ...(scopedCosts[scopedKey] || {}) };
      if (asinConfig.excludedFromProfit === true) continue;

      const order = { ...originalOrder, dateKey };
      const dateSettings = { ...settings, ratesToCny: ratesForDate(dateKey) };
      const calc = calculateOrder(order, asinConfig, dateSettings);
      const row = ensure(dateKey, currency);
      row.orderCount += 1;
      row.quantity += calc.quantity;
      row.sales += calc.netSales;
      row.shippingIncome += calc.shippingIncome;
      row.promotionDiscount += calc.promotionDiscount;
      row.referralFee += calc.referralFee;
      row.fbaFee += calc.fbaFee;
      row.productCost += calc.productCost || 0;
      row.otherCost += calc.otherCost;
      row.contribution += calc.contribution;
      if (calc.asin && calc.missing.length) row.missingAsins.add(calc.asin);
      row.orderProfits.push(calc);
    }

    for (const ad of ads) {
      if (!ad.dateKey || !inDateRange(ad.dateKey, startDate, endDate)) continue;
      const currency = ad.currency || settings.defaultFeeCurrency || 'USD';
      if (currencyFilter !== 'ALL' && currency !== currencyFilter) continue;
      const row = ensure(ad.dateKey, currency);
      row.adSpend += num(ad.amount);
    }

    for (const cost of manualCosts) {
      if (!cost.dateKey || !inDateRange(cost.dateKey, startDate, endDate)) continue;
      const currency = cost.currency || settings.defaultFeeCurrency || 'USD';
      if (currencyFilter !== 'ALL' && currency !== currencyFilter) continue;
      const row = ensure(cost.dateKey, currency);
      row.manualCost += num(cost.amount);
    }

    const daily = Array.from(rows.values()).map((r) => {
      const netProfitExact = r.contribution - r.adSpend - r.manualCost;
      r.netProfitExact = netProfitExact;
      r.adSpendExact = r.adSpend;
      r.salesExact = r.sales;
      r.sales = round2(r.sales);
      r.shippingIncome = round2(r.shippingIncome);
      r.promotionDiscount = round2(r.promotionDiscount);
      r.referralFee = round2(r.referralFee);
      r.fbaFee = round2(r.fbaFee);
      r.productCost = round2(r.productCost);
      r.otherCost = round2(r.otherCost);
      r.adSpend = round2(r.adSpend);
      r.manualCost = round2(r.manualCost);
      r.contribution = round2(r.contribution);
      r.netProfit = round2(netProfitExact);
      r.profitMargin = r.sales ? r.netProfit / r.sales : 0;
      r.missingAsins = Array.from(r.missingAsins).sort();
      r.cnyEquivalent = round2(convertToCny(netProfitExact, r.currency, r.ratesToCny));
      r.adCnyEquivalent = round2(convertToCny(r.adSpendExact, r.currency, r.ratesToCny));
      return r;
    }).sort((a, b) => (a.dateKey < b.dateKey ? 1 : a.dateKey > b.dateKey ? -1 : a.currency.localeCompare(b.currency)));

    const totalsByCurrency = {};
    for (const r of daily) {
      if (!totalsByCurrency[r.currency]) {
        totalsByCurrency[r.currency] = {
          currency: r.currency,
          sales: 0, referralFee: 0, fbaFee: 0, productCost: 0,
          adSpend: 0, manualCost: 0, netProfit: 0, orderCount: 0, quantity: 0
        };
      }
      const t = totalsByCurrency[r.currency];
      for (const k of ['sales', 'referralFee', 'fbaFee', 'productCost', 'adSpend', 'manualCost', 'netProfit']) {
        t[k] = round2(t[k] + r[k]);
      }
      t.orderCount += r.orderCount;
      t.quantity += r.quantity;
    }

    let netProfitCny = 0;
    let adSpendCny = 0;
    let salesCny = 0;
    let convertible = true;
    for (const r of daily) {
      const p = convertToCny(r.netProfitExact, r.currency, r.ratesToCny);
      const a = convertToCny(r.adSpendExact, r.currency, r.ratesToCny);
      const s = convertToCny(r.salesExact, r.currency, r.ratesToCny);
      if (p == null || a == null || s == null) {
        convertible = false;
      } else {
        netProfitCny += p;
        adSpendCny += a;
        salesCny += s;
      }
    }

    return {
      daily,
      totalsByCurrency: Object.values(totalsByCurrency),
      summaryCny: convertible ? {
        sales: round2(salesCny),
        adSpend: round2(adSpendCny),
        netProfit: round2(netProfitCny)
      } : null
    };
  }

  return {
    DEFAULT_SETTINGS,
    DEFAULT_RATES_TO_CNY,
    num,
    round2,
    convertToCny,
    convertCurrency,
    isAmazonFulfilled,
    resolveOrderDateKey,
    calculateOrder,
    aggregate
  };
});
