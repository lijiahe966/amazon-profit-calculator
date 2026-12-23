'use strict';

const assert = require('assert');
const path = require('path');
const { parseOrderFile, buildOrdersFromParsed } = require('../src/main/importer');
const ProfitLib = require('../src/shared/calculator');

const file = path.join(__dirname, '..', 'samples', 'sample-orders.csv');
const parsed = parseOrderFile(file);
assert.strictEqual(parsed.totalRows, 4, '应解析 4 行样本');
assert.ok(parsed.detectedMapping.asin >= 0, '应自动识别 ASIN 列');
assert.ok(parsed.detectedMapping.date >= 0, '应自动识别日期列');

const orders = buildOrdersFromParsed(parsed, parsed.detectedMapping);
assert.strictEqual(orders.length, 4);
assert.strictEqual(orders[0].dateKey, '2026-12-20', '应保留亚马逊报表中的日期，不做时区回退');
assert.strictEqual(orders[1].quantity, 2);

const deduped = new Map();
for (const o of [...orders, ...orders]) deduped.set(o.dedupKey, o);
assert.strictEqual(deduped.size, 4, '重复导入应生成相同去重键');

const asins = {
  B0TEST001: { productCost: 20, costCurrency: 'CNY', fbaFee: 5, feeCurrency: 'USD', referralRate: 0.15 },
  B0TEST002: { productCost: 35, costCurrency: 'CNY', fbaFee: 6, feeCurrency: 'USD', referralRate: 0.15 }
};
const ads = [
  { dateKey: '2026-12-20', amount: 10, currency: 'USD' },
  { dateKey: '2026-12-21', amount: 8, currency: 'USD' }
];

const result = ProfitLib.aggregate({
  orders,
  asins,
  ads,
  manualCosts: [],
  settings: ProfitLib.DEFAULT_SETTINGS
});

assert.strictEqual(result.daily.length, 2, '取消订单排除后应有 2 个日期汇总');
const day20 = result.daily.find((r) => r.dateKey === '2026-12-20');
const day21 = result.daily.find((r) => r.dateKey === '2026-12-21');
assert.ok(day20 && day21);
assert.strictEqual(day20.orderCount, 2);
assert.strictEqual(day20.quantity, 3);
assert.ok(Math.abs(day20.sales - 81.99) < 0.01, `销售净额错误: ${day20.sales}`);
assert.ok(Math.abs(day20.referralFee - 12.2985) < 0.01, `佣金错误: ${day20.referralFee}`);
assert.ok(Math.abs(day20.fbaFee - 17) < 0.01, `FBA 错误: ${day20.fbaFee}`);
assert.ok(Math.abs(day20.productCost - 12.5) < 0.01, `采购成本折算错误: ${day20.productCost}`);
assert.ok(Math.abs(day20.adSpend - 10) < 0.01);
assert.ok(Math.abs(day20.netProfit - 30.1915) < 0.05, `12-20 净利润错误: ${day20.netProfit}`);
assert.ok(Math.abs(day21.netProfit - 9.7222) < 0.05, `12-21 净利润错误: ${day21.netProfit}`);
assert.deepStrictEqual(day20.missingAsins, []);

console.log('✅ 自测通过：列识别、日期、去重、取消单排除、汇率、佣金、FBA、采购成本和广告费计算均符合预期。');
console.table(result.daily.map((r) => ({
  date: r.dateKey,
  orders: r.orderCount,
  sales: r.sales,
  ads: r.adSpend,
  netProfit: r.netProfit
})));
