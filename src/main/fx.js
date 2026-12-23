'use strict';

const DEFAULT_TIMEOUT_MS = 10000;

async function fetchJson(url, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: { accept: 'application/json', 'user-agent': 'AmazonProfitCalculator/0.1' }
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return await response.json();
  } finally {
    clearTimeout(timer);
  }
}

function normalizeCurrency(code) {
  return String(code || '').trim().toUpperCase();
}

function deriveCnyRates(usdRates, wantedCurrencies = []) {
  const cnyPerUsd = Number(usdRates && usdRates.CNY);
  if (!Number.isFinite(cnyPerUsd) || cnyPerUsd <= 0) {
    throw new Error('汇率源缺少有效的 CNY 报价');
  }

  const result = { CNY: 1, USD: cnyPerUsd };
  const currencies = new Set([
    'USD', 'CNY', 'CAD', 'EUR', 'GBP', 'AUD', 'JPY', 'MXN', 'ZAR',
    ...(wantedCurrencies || []).map(normalizeCurrency).filter(Boolean)
  ]);

  for (const currency of currencies) {
    if (currency === 'CNY' || currency === 'USD') continue;
    const unitsPerUsd = Number(usdRates[currency]);
    if (Number.isFinite(unitsPerUsd) && unitsPerUsd > 0) {
      result[currency] = Number((cnyPerUsd / unitsPerUsd).toFixed(8));
    }
  }
  return result;
}

async function fromOpenErApi(wantedCurrencies) {
  const data = await fetchJson('https://open.er-api.com/v6/latest/USD');
  if (!data || data.result !== 'success' || !data.rates) {
    throw new Error(data && data['error-type'] ? data['error-type'] : 'open.er-api.com 返回异常');
  }
  return {
    provider: 'open.er-api.com',
    base: 'USD',
    rateDate: data.time_last_update_utc || '',
    fetchedAt: new Date().toISOString(),
    usdRates: data.rates,
    ratesToCny: deriveCnyRates(data.rates, wantedCurrencies)
  };
}

async function fromFrankfurter(wantedCurrencies) {
  const symbols = Array.from(new Set(
    (wantedCurrencies || [])
      .map(normalizeCurrency)
      .filter((c) => c && c !== 'USD')
  )).join(',');
  const query = symbols ? `&symbols=${encodeURIComponent(symbols)}` : '';
  const urls = [
    `https://api.frankfurter.dev/v1/latest?base=USD${query}`,
    `https://api.frankfurter.app/latest?from=USD${query.replace('symbols=', '&to=')}`
  ];

  let lastError = null;
  for (const url of urls) {
    try {
      const data = await fetchJson(url);
      if (!data || !data.rates || data.rates.CNY == null) throw new Error('Frankfurter 返回缺少 CNY');
      const usdRates = { ...data.rates, USD: 1 };
      return {
        provider: 'frankfurter.app',
        base: 'USD',
        rateDate: data.date || '',
        fetchedAt: new Date().toISOString(),
        usdRates,
        ratesToCny: deriveCnyRates(usdRates, wantedCurrencies)
      };
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError || new Error('Frankfurter 汇率源不可用');
}

async function getLatestRates(wantedCurrencies = []) {
  const errors = [];
  for (const provider of [fromOpenErApi, fromFrankfurter]) {
    try {
      return await provider(wantedCurrencies);
    } catch (error) {
      errors.push(`${provider.name}: ${error.message}`);
    }
  }
  throw new Error(`实时汇率获取失败：${errors.join('；')}`);
}

module.exports = { getLatestRates, deriveCnyRates };
