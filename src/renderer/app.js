'use strict';

const { DEFAULT_SETTINGS } = ProfitLib;

let data = null;
let saveTimer = null;
let toastTimer = null;

const ui = {
  tab: 'dashboard',
  startDate: '',
  endDate: '',
  datePreset: 'last30',
  store: 'ALL', stores: ['ALL'], market: 'ALL',
  currency: 'ALL',
  selectedDayKey: '',
  pendingImport: null,
  ocr: null,
  adForm: { dateKey: todayKey(), currency: 'USD', amount: '', note: '', ocrText: '', fileName: '' }
};

const PAGE_COPY = {
  stores: ['店铺管理','独立管理店铺、归属历史记录及配置商品成本。'],
  dashboard: ['经营看板', '按订单日期、币种、ASIN 成本和广告花费汇总每日净利润。'],
  orders: ['订单导入', '导入亚马逊订单报告 CSV/XLSX，系统会自动识别列并按订单行去重。'],
  asins: ['ASIN 成本与配送费', '一次填写并永久保存每个 ASIN 的采购成本、FBA 配送费、佣金率和其他单件成本。'],
  ads: ['广告费识别', '上传广告后台截图，识别花费金额；识别结果可人工校正后按日期保存。'],
  records: ['每日利润记录', '查看、导出每日利润快照，并记录广告以外的其他日费用。'],
  settings: ['设置与本地数据', '维护汇率、计算口径、备份和恢复数据。所有数据仅保存在本机。']
};

function todayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function shiftDaysKey(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return todayKey(d);
}

function startOfWeekKey() {
  const d = new Date();
  // 周一作为一周开始：getDay() 中周日为 0。
  const offset = (d.getDay() + 6) % 7;
  d.setDate(d.getDate() - offset);
  return todayKey(d);
}

function startOfMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

function applyDatePreset(preset) {
  const end = todayKey();
  ui.datePreset = preset;
  if (preset === 'today') {
    ui.startDate = end;
  } else if (preset === 'last3') {
    ui.startDate = shiftDaysKey(-2);
  } else if (preset === 'last7') {
    ui.startDate = shiftDaysKey(-6);
  } else if (preset === 'last30') {
    ui.startDate = shiftDaysKey(-29);
  } else if (preset === 'thisWeek') {
    ui.startDate = startOfWeekKey();
  } else if (preset === 'thisMonth') {
    ui.startDate = startOfMonthKey();
  }
  if (preset !== 'custom') ui.endDate = end;
  ui.selectedDayKey = '';
  syncDateInputs();
}

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function num(value) {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function money(value, currency) {
  if (value == null || value === '' || !Number.isFinite(Number(value))) return '—';
  try {
    return new Intl.NumberFormat('zh-CN', {
      style: 'currency',
      currency: currency || 'USD',
      minimumFractionDigits: 2,
      maximumFractionDigits: 2
    }).format(Number(value));
  } catch (_) {
    return `${currency || ''} ${Number(value).toFixed(2)}`;
  }
}

function number2(value) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  return Number(value).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function percent(value) {
  if (!Number.isFinite(Number(value))) return '—';
  return `${(Number(value) * 100).toFixed(1)}%`;
}

function signedClass(value) {
  return Number(value) >= 0 ? 'positive' : 'negative';
}

function toast(message, type = '') {
  const el = document.getElementById('toast');
  el.textContent = message;
  el.className = `toast ${type}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 3600);
}

function scheduleSave() {
  document.getElementById('saveStatus').textContent = '保存中…';
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 350);
}

function buildSnapshots() {
  const all = ProfitLib.aggregate({
    orders: data.orders,
    asins: data.asins,
    scopedCosts: data.scopedCosts,
    ads: data.ads,
    manualCosts: data.manualCosts,
    settings: data.settings
  });
  data.dailySnapshots = all.daily.map((row) => {
    const { orderProfits, ...snapshot } = row;
    return { ...snapshot, calculatedAt: new Date().toISOString() };
  });
}

async function saveNow() {
  try {
    buildSnapshots();
    await window.api.saveData(data);
    const time = new Date().toLocaleTimeString('zh-CN', { hour12: false });
    document.getElementById('saveStatus').textContent = `已保存 ${time}`;
    return true;
  } catch (error) {
    document.getElementById('saveStatus').textContent = '保存失败';
    toast(`保存失败：${error.message}`, 'error');
    return false;
  }
}

function getResult(useFilters = true) {
  return ProfitLib.aggregate({orders:useFilters?getScoped(data.orders):data.orders,asins:data.asins,scopedCosts:data.scopedCosts,ads:useFilters?getScoped(data.ads):data.ads,manualCosts:useFilters?getScoped(data.manualCosts):data.manualCosts,settings:data.settings,startDate:useFilters?ui.startDate:'',endDate:useFilters?ui.endDate:'',currencyFilter:useFilters?ui.currency:'ALL'});
}

function setTab(tab) {
  ui.tab = tab;
  document.querySelectorAll('.nav-item').forEach((btn) => btn.classList.toggle('active', btn.dataset.tab === tab));
  document.querySelectorAll('.view').forEach((view) => view.classList.add('hidden'));
  document.getElementById(`view-${tab}`).classList.remove('hidden');
  document.getElementById('pageTitle').textContent = PAGE_COPY[tab][0];
  document.getElementById('pageHint').textContent = PAGE_COPY[tab][1];
  render();
}

function render() {
  if (!data) return;
  populateCurrencyOptions();
  updateStoreFilters();
  if (ui.tab === "stores") renderStores();
  if (ui.tab === 'dashboard') renderDashboard();
  if (ui.tab === 'orders') renderOrders();
  if (ui.tab === 'asins') renderAsins();
  if (ui.tab === 'ads') renderAds();
  if (ui.tab === 'records') renderRecords();
  if (ui.tab === 'settings') renderSettings();
}

function populateCurrencyOptions() {
  const select = document.getElementById('currencyFilter');
  const current = ui.currency || select.value;
  const currencies = new Set(['ALL', ...Object.keys(data.settings.ratesToCny || {})]);
  data.orders.forEach((o) => o.currency && currencies.add(o.currency));
  data.ads.forEach((a) => a.currency && currencies.add(a.currency));
  select.innerHTML = Array.from(currencies).map((c) => {
    if (c === 'ALL') return `<option value="ALL">全部折算 CNY</option>`;
    return `<option value="${esc(c)}">${esc(c)}</option>`;
  }).join('');
  select.value = current;
  ui.currency = select.value;
}

function missingAsinWarning(rows) {
  const missing = new Set();
  rows.forEach((r) => (r.missingAsins || []).forEach((a) => missing.add(a)));
  if (!missing.size) return '';
  return `<div class="card" style="margin-bottom:16px;border-color:#fde68a;background:#fffbeb;">
    <strong class="warning">有 ${missing.size} 个 ASIN 缺少成本或配送费</strong>
    <div class="help" style="margin-top:6px;">${Array.from(missing).slice(0, 20).map(esc).join('、')}${missing.size > 20 ? ' …' : ''}。未填写前，相关利润会偏高。</div>
  </div>`;
}

function dailyTable(rows, selectable = true) {
  if (!rows.length) {
    return `<div class="empty"><strong>当前条件下暂无数据</strong>导入订单报告或添加广告花费后，这里会生成每日利润。</div>`;
  }
  return `<div class="table-wrap">
    <table>
      <thead><tr>
        <th class="left">日期</th><th>币种</th><th>订单</th><th>件数</th>
        <th>销售净额</th><th>佣金</th><th>FBA/配送</th><th>采购成本</th>
        <th>广告花费</th><th>其他日费用</th><th>净利润</th><th>利润率</th><th>状态</th>
      </tr></thead>
      <tbody>
        ${rows.map((r) => `
          <tr data-action="${selectable ? 'select-day' : ''}" data-key="${esc(r.key)}" class="${ui.selectedDayKey === r.key ? 'selected' : ''}" style="${selectable ? 'cursor:pointer' : ''}">
            <td class="left"><strong>${esc(r.dateKey)}</strong></td>
            <td>${esc(r.currency)}</td>
            <td>${r.orderCount}</td>
            <td>${r.quantity}</td>
            <td>${money(r.sales, r.currency)}</td>
            <td>${money(r.referralFee, r.currency)}</td>
            <td>${money(r.fbaFee, r.currency)}</td>
            <td>${money(r.productCost, r.currency)}</td>
            <td>${money(r.adSpend, r.currency)}</td>
            <td>${money(r.manualCost + r.otherCost, r.currency)}</td>
            <td class="${signedClass(r.netProfit)}"><strong>${money(r.netProfit, r.currency)}</strong></td>
            <td>${percent(r.profitMargin)}</td>
            <td>${r.missingAsins.length ? `<span class="tag amber">待补成本</span>` : `<span class="tag green">已核算</span>`}</td>
          </tr>`).join('')}
      </tbody>
    </table>
  </div>`;
}

function orderDetailTable(row) {
  if (!row || !row.orderProfits || !row.orderProfits.length) return '';
  return `<div class="card detail-panel">
    <h3>${esc(row.dateKey)} · ${esc(row.currency)} 订单明细
      <button class="btn small" data-action="export-orders-day" data-key="${esc(row.key)}">导出当日订单 CSV</button>
    </h3>
    <div class="table-wrap">
      <table>
        <thead><tr>
          <th class="left">订单号</th><th class="left">ASIN</th><th class="left">SKU</th><th>数量</th>
          <th>销售净额</th><th>佣金</th><th>配送费</th><th>采购成本</th><th>订单贡献</th><th>提示</th>
        </tr></thead>
        <tbody>
          ${row.orderProfits.map((o) => `<tr>
            <td class="left mono">${esc(o.orderId || '—')}</td>
            <td class="left asin-cell">${esc(o.asin || '—')}</td>
            <td class="left">${esc(o.sku || '—')}</td>
            <td>${o.quantity}</td>
            <td>${money(o.netSales, o.currency)}</td>
            <td>${money(o.referralFee, o.currency)}</td>
            <td>${money(o.fbaFee, o.currency)}</td>
            <td>${money(o.productCost, o.currency)}</td>
            <td class="${signedClass(o.contribution)}"><strong>${money(o.contribution, o.currency)}</strong></td>
            <td>${o.missing.length ? `<span class="tag amber">${esc(o.missing.join('/'))}</span>` : '<span class="tag green">完整</span>'}</td>
          </tr>`).join('')}
        </tbody>
      </table>
    </div>
    <p class="help" style="margin-top:10px;">广告花费和其他日费用在日级别扣除，不强行分摊到单个订单；上表“订单贡献”为扣除广告前的订单利润。</p>
  </div>`;
}

function renderDashboard() {
  const result = getResult(true);
  const selected = result.daily.find((r) => r.key === ui.selectedDayKey);
  const totals = result.totalsByCurrency;
  const kpis = result.summaryCny ? [
    { label: '折算销售额', value: `¥${number2(result.summaryCny.sales)}`, sub: '按设置汇率折算为人民币' },
    { label: '折算广告花费', value: `¥${number2(result.summaryCny.adSpend)}`, sub: '来自截图识别或手工录入' },
    { label: '预计经营利润', value: `¥${number2(result.summaryCny.netProfit)}`, sub: '已扣商品成本、佣金、配送、广告和其他费用', cls: signedClass(result.summaryCny.netProfit) },
    { label: '预计利润率', value: result.summaryCny.sales ? percent(result.summaryCny.netProfit / result.summaryCny.sales) : '—', sub: '预计利润 ÷ 销售净额' },
    { label: 'TACOS', value: result.summaryCny.sales ? percent(result.summaryCny.adSpend / result.summaryCny.sales) : '—', sub: '已录入广告费 ÷ 销售净额' },
    { label: '订单行数', value: totals.reduce((s, t) => s + t.orderCount, 0), sub: `共 ${totals.reduce((s, t) => s + t.quantity, 0)} 件` }
  ] : totals.map((t) => ({
    label: `${t.currency} 净利润`,
    value: money(t.netProfit, t.currency),
    sub: `销售 ${money(t.sales, t.currency)} · 广告 ${money(t.adSpend, t.currency)}`,
    cls: signedClass(t.netProfit)
  }));

  document.getElementById('view-dashboard').innerHTML = `
    ${missingAsinWarning(result.daily)}
    ${completeness(result)}
    <div class="grid kpi-grid">
      ${kpis.map((k) => `<div class="card">
        <div class="kpi-label">${esc(k.label)}</div>
        <div class="kpi-value ${k.cls || ''}">${k.value}</div>
        <div class="kpi-sub">${esc(k.sub || '')}</div>
      </div>`).join('')}
    </div>
    ${renderTrend(result)}
    ${renderStoreComparison()}
    ${productRanking(result)}
    <div class="card">
      <h3>每日利润
        <div class="badge-row">
          <button class="btn small" data-action="export-daily">导出每日汇总 CSV</button>
          <button class="btn small" data-action="export-orders">导出当前订单明细 CSV</button>
        </div>
      </h3>
      ${dailyTable(result.daily)}
    </div>
    ${selected ? orderDetailTable(selected) : ''}
  `;
}

function mappingOptions(field, headers, selectedIndex) {
  return `<select data-mapping="${field}">
    <option value="">不导入</option>
    ${headers.map((h, i) => `<option value="${i}" ${selectedIndex !== "" && selectedIndex != null && Number(selectedIndex) === i ? 'selected' : ''}>${esc(h)}</option>`).join('')}
  </select>`;
}

function importChannelSummary(pending){
 const summary=OrderLib.channelSummary(pending.rows,pending.mapping.salesChannel);
 const recognized=Object.entries(summary.counts).map(([market,count])=>market+'：'+count+' 行').join(' · ');
 const warning=summary.unknownCount?' <span class="tag amber">'+summary.unknownCount+' 行无法识别：'+esc(summary.unknown.slice(0,5).join('、'))+'；请核对 sales-channel 列后再导入。</span>':'';
 return esc(recognized||'未识别站点')+warning;
}

function renderOrders() {
  const pending = ui.pendingImport?.[0];
  const imports = data.imports || [];
  const recent = [...getScoped(data.orders)].sort((a, b) => (a.dateKey < b.dateKey ? 1 : -1)).slice(0, 100);

  document.getElementById('view-orders').innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <h3>导入亚马逊订单报告</h3>
      <p class="help">支持亚马逊后台下载的全部订单报告、日期范围报告等 TXT/CSV/XLSX/XLS 文件。支持同时选择多个文件，每份报告只需选择店铺；系统按 sales-channel 逐行识别站点。重复订单更新或提示冲突。</p>
      <div class="badge-row">
        <button class="btn primary" data-action="orders-choose">批量选择订单报告</button>
        <span class="tag gray">当前已保存 ${data.orders.length.toLocaleString()} 条订单行</span>
      </div>
    </div>

    ${pending ? `<div class="card" style="margin-bottom:16px;">
      <h3>确认列映射：${esc(pending.fileName)}（剩余 ${ui.pendingImport.length} 个文件） <span class="tag gray">${pending.totalRows} 行</span></h3>
      <div class="form-grid"><div class="field"><label for="importStore">所属店铺</label><select id="importStore">${shopOptions(pending.storeId|| (ui.store==='ALL'?'':ui.store))}</select></div><div class="field"><label>销售站点（自动识别）</label><div id="importChannelSummary" class="help" aria-live="polite">${importChannelSummary(pending)}</div></div></div>
      <div class="mapping-grid">
        ${Object.entries(OrderLib.FIELD_LABELS).map(([field, label]) => `
          <div class="field"><label>${esc(label)}</label>${mappingOptions(field, pending.headers, pending.mapping[field])}</div>
        `).join('')}
      </div>
      <div class="section-title">前 5 行预览</div>
      <div class="import-preview"><table>
        <thead><tr>${pending.headers.map((h) => `<th>${esc(h)}</th>`).join('')}</tr></thead>
        <tbody>${pending.rows.slice(0, 5).map((r) => `<tr>${r.map((c) => `<td title="${esc(c)}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>
      <div class="badge-row" style="margin-top:14px;">
        <button class="btn primary" data-action="orders-confirm">确认导入</button>
        <button class="btn" data-action="orders-cancel">取消</button>
      </div>
    </div>` : ''}

    <div class="grid" style="grid-template-columns:.8fr 1.2fr; gap:16px; align-items:start;">
      <div class="card">
        <h3>导入记录</h3>
        ${imports.length ? imports.slice(0, 20).map((x) => `<div class="list-row">
          <div class="list-main">
            <div class="list-title">${esc(x.fileName)}</div>
            <div class="list-sub">${esc(x.importedAt)} · ${esc(storeName(x.storeId))} · ${esc((x.marketplaces||[]).join(" / ")||x.marketplace||"")} · 新增 ${x.newCount} · 更新 ${x.updatedCount||0} · 重复 ${x.duplicateCount} · 冲突 ${x.conflictCount||0}</div>
          </div>
        </div>`).join('') : '<div class="empty">尚未导入文件</div>'}
      </div>
      <div class="card">
        <h3>最近订单</h3>
        ${recent.length ? `<div class="table-wrap"><table>
          <thead><tr><th class="left">店铺</th><th class="left">站点</th><th class="left">日期</th><th class="left">订单号</th><th class="left">ASIN</th><th>数量</th><th>金额</th><th>状态</th></tr></thead>
          <tbody>${recent.map((o) => `<tr>
            <td class="left">${esc(storeName(o.storeId))}</td><td>${esc(o.marketplace)}</td><td class="left">${esc(o.dateKey)}</td>
            <td class="left mono">${esc(o.orderId)}</td>
            <td class="left">${esc(o.asin)}</td>
            <td>${o.quantity}</td>
            <td>${money(o.itemPrice, o.currency)}</td>
            <td>${esc(o.status || '—')}</td>
          </tr>`).join('')}</tbody>
        </table></div>` : '<div class="empty">导入后显示最近订单</div>'}
      </div>
    </div>
  `;
}

function renderAsins() {
  const known = new Set([...Object.keys(data.asins || {}), ...data.orders.map((o) => o.asin).filter(Boolean)]);
  const asins = Array.from(known).sort();
  const latest = {};
  for (const o of data.orders) {
    if (o.asin && (!latest[o.asin] || o.dateKey > latest[o.asin].dateKey)) latest[o.asin] = o;
  }

  document.getElementById('view-asins').innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <h3>新增 ASIN</h3>
      <div class="form-grid">
        <div class="field"><label>ASIN</label><input id="newAsin" placeholder="输入 ASIN" /></div>
        <div class="field"><label>SKU（可选）</label><input id="newSku" placeholder="SKU" /></div>
        <div class="field" style="justify-content:end;"><button class="btn primary" data-action="asin-add">添加并填写成本</button></div>
      </div>
    </div>
    <div class="card">
      <h3><span>ASIN 成本表 <span class="tag gray">修改后自动保存并重新计算</span></span>
        <span class="badge-row" style="margin-top:0;">
          <button class="btn small" data-action="cost-template">导出成本模板</button>
          <button class="btn small primary" data-action="cost-import">批量导入成本 CSV</button>
        </span>
      </h3>
      ${asins.length ? `<div class="table-wrap asin-table"><table>
        <thead><tr>
          <th class="left">ASIN / 商品</th><th class="left">SKU</th>
          <th>采购单价</th><th>成本币种</th><th>美国 FBA</th><th>费用币种</th><th>加拿大 FBA</th>
          <th>佣金率 %</th><th>其他单件成本</th><th>其他币种</th><th></th>
        </tr></thead>
        <tbody>
          ${asins.map((asin) => {
            const c = data.asins[asin] || {};
            const o = latest[asin] || {};
            return `<tr data-asin-row="${esc(asin)}">
              <td class="left"><div class="asin-cell">${esc(asin)}</div><div class="sub" title="${esc(o.productName || c.category || '')}">${esc((o.productName || c.category || '').slice(0, 48))}</div><label class="sub" style="display:flex;gap:4px;align-items:center;margin-top:4px;"><input type="checkbox" data-asin-field="excludedFromProfit" ${c.excludedFromProfit ? 'checked' : ''} /> 不计利润</label></td>
              <td class="left"><input class="inline-input" data-asin-field="sku" value="${esc(c.sku || o.sku || '')}" /></td>
              <td><input class="inline-input" type="number" step="0.0001" min="0" data-asin-field="productCost" value="${c.productCost ?? ''}" placeholder="0.00" /></td>
              <td><select data-asin-field="costCurrency">${currencyOptions(c.costCurrency || data.settings.defaultCostCurrency)}</select></td>
              <td><input class="inline-input" type="number" step="0.01" min="0" data-asin-field="fbaFee" value="${c.fbaFee ?? ''}" placeholder="0.00" /></td>
              <td><select data-asin-field="feeCurrency">${currencyOptions(c.feeCurrency || data.settings.defaultFeeCurrency)}</select></td>
              <td><input class="inline-input" type="number" step="0.01" min="0" data-asin-field="cadFbaFee" value="${c.feeOverrides?.CAD?.fbaFee ?? ''}" placeholder="CAD" /></td>
              <td><input class="inline-input" type="number" step="0.1" min="0" max="100" data-asin-field="referralRatePercent" value="${c.referralRate == null ? '' : (c.referralRate * 100).toFixed(2)}" placeholder="${(data.settings.defaultReferralRate * 100).toFixed(1)}" /></td>
              <td><input class="inline-input" type="number" step="0.01" min="0" data-asin-field="otherUnitCost" value="${c.otherUnitCost ?? ''}" placeholder="0.00" /></td>
              <td><select data-asin-field="otherCurrency">${currencyOptions(c.otherCurrency || c.feeCurrency || data.settings.defaultFeeCurrency)}</select></td>
              <td><button class="btn small danger" data-action="asin-delete" data-asin="${esc(asin)}">删除配置</button></td>
            </tr>`;
          }).join('')}
        </tbody>
      </table></div>` : '<div class="empty"><strong>还没有 ASIN</strong>先导入订单，或手动新增 ASIN。</div>'}
      <p class="help" style="margin-top:12px;">采购价通常填 1688 采购单价（CNY）；美国 FBA 按 USD 填写，加拿大 FBA 按 CAD 填写。同一 ASIN 在不同站点的配送费会按订单币种自动选择；勾选“不计利润”的 ASIN 会保留订单但不进入利润汇总。</p>
    </div>
  `;
}

function currencyOptions(selected) {
  const currencies = Object.keys(data.settings.ratesToCny || {});
  if (!currencies.includes(selected)) currencies.unshift(selected);
  return currencies.map((c) => `<option value="${esc(c)}" ${c === selected ? 'selected' : ''}>${esc(c)}</option>`).join('');
}

function renderAds() {
  const form = ui.adForm;
  const ads = [...getScoped(data.ads)].sort((a, b) => (a.dateKey < b.dateKey ? 1 : -1)).slice(0, 100);
  document.getElementById('view-ads').innerHTML = `
    <div class="split">
      <div class="card">
        <h3>上传广告截图 / 手工录入</h3>
        <button class="btn primary" data-action="ads-upload">选择截图并 OCR 识别</button>
        <div id="ocrProgress" class="hidden" style="margin-top:12px;">
          <div class="progress"><div id="ocrBar"></div></div>
          <div class="help" id="ocrStatus">正在识别…</div>
        </div>
        ${form.fileName ? `<div class="tag green" style="margin-top:10px;">已识别：${esc(form.fileName)}</div>` : ''}
        <div class="form-grid" style="margin-top:14px;">
          ${storeFields("ad")}
          <div class="field"><label>广告日期</label><input type="date" id="adDate" value="${esc(form.dateKey)}" /></div>
          <div class="field"><label>币种</label><select id="adCurrency">${currencyOptions(form.currency)}</select></div>
          <div class="field"><label>广告花费</label><input type="number" step="0.01" min="0" id="adAmount" value="${esc(form.amount)}" placeholder="例如 128.45" /></div>
          <div class="field"><label>备注</label><input id="adNote" value="${esc(form.note)}" placeholder="Campaign / 店铺 / 站点" /></div>
        </div>
        ${ui.ocr && ui.ocr.candidates && ui.ocr.candidates.length ? `
          <div class="section-title">候选金额（点击填入）</div>
          <div class="candidate-list">
            ${ui.ocr.candidates.map((c, i) => `<button type="button" class="candidate" data-action="ad-candidate" data-value="${c.value}" title="${esc(c.line)}">${number2(c.value)} · ${esc(c.line.slice(0, 36))}</button>`).join('')}
          </div>` : ''}
        <div class="section-title">OCR 原文（可核对）</div>
        <textarea class="ocr-text" id="adOcrText" placeholder="识别出的文字会显示在这里。若识别不准，可直接修改金额后保存。">${esc(form.ocrText)}</textarea>
        <div class="badge-row" style="margin-top:12px;">
          <button class="btn primary" data-action="ads-save">保存当日广告费</button>
          <button class="btn" data-action="ads-reset">清空表单</button>
        </div>
      </div>
      <div class="card">
        <h3>已保存广告花费 <span class="tag gray">${data.ads.length} 条</span></h3>
        ${ads.length ? ads.map((a) => `<div class="list-row">
          <div class="list-main">
            <div class="list-title">${esc(storeName(a.storeId))} · ${esc(a.marketplace)} · ${esc(a.dateKey)} · ${money(a.amount, a.currency)} ${a.source === 'ocr' ? '<span class="tag green">截图识别</span>' : '<span class="tag gray">手工</span>'}</div>
            <div class="list-sub">${esc(a.note || a.fileName || '')} ${a.ocrText ? '· ' + esc(a.ocrText.slice(0, 100).replace(/\s+/g, ' ')) : ''}</div>
          </div>
          <button class="btn small danger" data-action="ad-delete" data-id="${esc(a.id)}">删除</button>
        </div>`).join('') : '<div class="empty">暂无广告记录</div>'}
      </div>
    </div>
  `;
}

function legacyReportsTable() {
  const rows = [...(data.legacyReports || [])].reverse();
  if (!rows.length) return '';
  const adKeys = Array.from(new Set(rows.flatMap((r) => Object.keys(r).filter((key) =>
    /^ads\d+$/i.test(key) || /Ad(?:Spend|Usd)$/i.test(key)
  )))).sort();
  const cols = [
    ['dateLabel', '原始日期'], ['sales', '销售额'], ['orderCount', '订单数'],
    ['referralFee', '佣金'], ['fbaFee', 'FBA'], ['productCost', '产品成本'],
    ...adKeys.map((key, index) => [key, `广告渠道 ${String.fromCharCode(65 + index)}`]),
    ['profitUsd', '站点利润 USD'], ['combinedProfitUsd', '合计利润 USD'],
    ['combinedProfitCny', '合计利润 CNY'], ['perPersonCny', '人均 CNY']
  ];
  return `<div class="card" style="margin-top:16px;">
    <h3>旧 Excel 历史汇总归档 <span class="tag gray">${rows.length} 行</span></h3>
    <p class="help" style="margin:0 0 12px;">部分早期记录可能是区间汇总；以下按导入时的数值归档，不与订单明细重算结果混合。完整可计算日期以订单导入和每日快照为准。</p>
    <div class="table-wrap"><table>
      <thead><tr>${cols.map(([, label]) => `<th>${label}</th>`).join('')}</tr></thead>
      <tbody>${rows.map((r) => `<tr>${cols.map(([key]) => {
        const v = r[key];
        if (key === 'dateLabel') return `<td class="left">${esc(v || r.dateKey || '')}${r.aggregated ? ' <span class="tag gray">区间</span>' : ''}</td>`;
        return `<td>${v === '' || v == null ? '—' : number2(v)}</td>`;
      }).join('')}</tr>`).join('')}</tbody>
    </table></div>
  </div>`;
}

function renderRecords() {
  const result = getResult(true);
  const costs = [...getScoped(data.manualCosts)].sort((a, b) => (a.dateKey < b.dateKey ? 1 : -1)).slice(0, 100);
  const selected = result.daily.find((r) => r.key === ui.selectedDayKey);

  document.getElementById('view-records').innerHTML = `
    <div class="card" style="margin-bottom:16px;">
      <h3>添加其他日费用</h3>
      <div class="form-grid">
        ${storeFields("cost")}
        <div class="field"><label>日期</label><input type="date" id="costDate" value="${todayKey()}" /></div>
        <div class="field"><label>金额</label><input type="number" step="0.01" min="0" id="costAmount" placeholder="0.00" /></div>
        <div class="field"><label>币种</label><select id="costCurrency">${currencyOptions('USD')}</select></div>
        <div class="field"><label>类别</label><input id="costCategory" placeholder="退货、仓储、软件、测评等" /></div>
      </div>
      <div class="badge-row" style="margin-top:12px;">
        <input id="costNote" placeholder="备注（可选）" style="flex:1;min-width:240px;" />
        <button class="btn primary" data-action="manual-save">保存费用</button>
      </div>
    </div>
    <div class="card">
      <h3>每日利润记录
        <div class="badge-row">
          <button class="btn small" data-action="export-daily">导出 CSV</button>
        </div>
      </h3>
      ${dailyTable(result.daily)}
    </div>
    ${selected ? orderDetailTable(selected) : ''}
    ${legacyReportsTable()}
    <div class="card" style="margin-top:16px;">
      <h3>其他费用记录</h3>
      ${costs.length ? costs.map((c) => `<div class="list-row">
        <div class="list-main">
          <div class="list-title">${esc(storeName(c.storeId))} · ${esc(c.marketplace)} · ${esc(c.dateKey)} · ${money(c.amount, c.currency)} · ${esc(c.category || '其他')}</div>
          <div class="list-sub">${esc(c.note || '')}</div>
        </div>
        <button class="btn small danger" data-action="manual-delete" data-id="${esc(c.id)}">删除</button>
      </div>`).join('') : '<div class="empty">暂无其他日费用</div>'}
    </div>
  `;
}

function fxStatusText(s) {
  const fx = s.fx || {};
  if (!fx.fetchedAt) return '尚未联网更新；当前使用内置或上次手动保存的汇率。';
  const time = new Date(fx.fetchedAt);
  const timeText = Number.isNaN(time.getTime()) ? fx.fetchedAt : time.toLocaleString('zh-CN', { hour12: false });
  return `上次联网更新：${timeText}${fx.rateDate ? `（汇率日期 ${esc(fx.rateDate)}）` : ''}${fx.provider ? ` · 来源 ${esc(fx.provider)}` : ''}`;
}

function collectUsedCurrencies() {
  return Array.from(new Set([
    ...Object.keys(data.settings.ratesToCny || {}),
    ...data.orders.map((o) => o.currency).filter(Boolean),
    ...data.ads.map((a) => a.currency).filter(Boolean),
    ...data.manualCosts.map((c) => c.currency).filter(Boolean)
  ]));
}

async function refreshRates(silent = false) {
  if (!window.api || !window.api.getLatestRates) {
    if (!silent) toast('当前版本不支持联网汇率更新', 'error');
    return false;
  }
  const statusEl = document.getElementById('fxStatus');
  if (statusEl) statusEl.textContent = '正在获取实时汇率…';
  try {
    const res = await window.api.getLatestRates(collectUsedCurrencies());
    if (!res || !res.ok) throw new Error((res && res.error) || '汇率服务无响应');
    data.settings.ratesToCny = {
      ...data.settings.ratesToCny,
      ...(res.ratesToCny || {})
    };
    data.settings.fx = {
      provider: res.provider,
      rateDate: res.rateDate,
      fetchedAt: res.fetchedAt,
      base: res.base || 'USD'
    };
    await saveNow();
    render();
    if (!silent) toast('实时汇率已更新', 'success');
    return true;
  } catch (error) {
    if (statusEl) statusEl.textContent = `联网更新失败，继续使用当前汇率：${error.message}`;
    if (!silent) toast(`汇率更新失败：${error.message}`, 'error');
    return false;
  }
}

function renderSettings() {
  const s = data.settings;
  document.getElementById('view-settings').innerHTML = `
    <div class="grid" style="grid-template-columns:1.1fr .9fr; gap:16px; align-items:start;">
      <div class="card">
        <h3>汇率（1 单位外币折合多少人民币）</h3>
        <div class="badge-row" style="margin-bottom:10px;">
          <button class="btn primary" data-action="fx-refresh">联网更新实时汇率</button>
          <label class="field checkbox" style="margin:0;"><input type="checkbox" data-setting="autoUpdateRates" ${s.autoUpdateRates !== false ? 'checked' : ''} /> 启动时自动更新</label>
        </div>
        <p class="help" id="fxStatus" style="margin-top:0;">${fxStatusText(s)}</p>
        <div class="settings-grid">
          ${Object.entries(s.ratesToCny).map(([c, r]) => `
            <div class="field"><label>${esc(c)} → CNY</label><input type="number" step="0.00000001" data-rate="${esc(c)}" value="${esc(r)}" /></div>
          `).join('')}
        </div>
        <p class="help">联网汇率以 USD 为基准交叉换算为“1 单位外币兑 CNY”。手动修改会保留到下一次联网更新；关闭自动更新后可长期使用自定义汇率。</p>
        <div class="section-title">计算口径</div>
        <div class="form-grid">
          <div class="field"><label>默认佣金率（%）</label><input type="number" step="0.1" data-setting="defaultReferralRatePercent" value="${(s.defaultReferralRate * 100).toFixed(2)}" /></div>
          <div class="field"><label>订单日期归属时区</label>
            <select data-setting="dateGrouping">
              <option value="report" ${s.dateGrouping === 'report' ? 'selected' : ''}>按报表显示日期</option>
              <option value="utc" ${s.dateGrouping === 'utc' ? 'selected' : ''}>UTC</option>
              <option value="America/Los_Angeles" ${s.dateGrouping === 'America/Los_Angeles' ? 'selected' : ''}>亚马逊太平洋时间</option>
              <option value="America/Toronto" ${s.dateGrouping === 'America/Toronto' ? 'selected' : ''}>多伦多时间</option>
              <option value="Asia/Shanghai" ${s.dateGrouping === 'Asia/Shanghai' ? 'selected' : ''}>北京时间</option>
            </select>
          </div>
          <div class="field checkbox"><input type="checkbox" data-setting="excludeCanceled" ${s.excludeCanceled ? 'checked' : ''} /> 排除取消订单</div>
          <div class="field checkbox"><input type="checkbox" data-setting="excludePending" ${s.excludePending ? 'checked' : ''} /> 排除 Pending 未确认订单</div>
          <div class="field checkbox"><input type="checkbox" data-setting="includeShippingInReferralBase" ${s.includeShippingInReferralBase ? 'checked' : ''} /> 佣金基数包含运费收入</div>
          <div class="field checkbox"><input type="checkbox" data-setting="includeShippingIncome" ${s.includeShippingIncome !== false ? 'checked' : ''} /> 利润计入运费收入及运费促销</div>
          <div class="field"><label>CAD 排除店铺关键词（可选）</label><input type="text" data-setting="excludedCadShopKeyword" value="${esc(s.excludedCadShopKeyword || '')}" placeholder="店铺名称包含该词时，其 CAD 订单不计入" /></div>
          <div class="field checkbox"><input type="checkbox" data-setting="deductPromotions" ${s.deductPromotions ? 'checked' : ''} /> 扣除促销折扣</div>
          <div class="field checkbox"><input type="checkbox" data-setting="applyFbaFee" ${s.applyFbaFee ? 'checked' : ''} /> 计算配送/FBA 费用</div>
          <div class="field checkbox"><input type="checkbox" data-setting="fbaOnlyForAmazonFulfilled" ${s.fbaOnlyForAmazonFulfilled ? 'checked' : ''} /> 仅亚马逊配送订单计 FBA</div>
          <div class="field checkbox"><input type="checkbox" data-setting="itemPriceIncludesQuantity" ${s.itemPriceIncludesQuantity ? 'checked' : ''} /> 报表商品金额已乘数量</div>
        </div>
        <p class="help" style="margin-top:12px;">净利润公式：销售净额 = 商品金额 + 运费收入 - 促销折扣；订单贡献 = 销售净额 - 佣金 - 配送费 - 采购成本 - 其他单件成本；日净利润 = 订单贡献 - 广告费 - 其他日费用。税金作为代收项未计入收入。</p>
      </div>
      <div class="card">
        <h3>数据备份</h3>
        <p class="help">所有订单、ASIN 成本、广告和每日记录均保存在本机 JSON 数据库中，不上传服务器。建议定期导出备份。</p>
        <div class="badge-row">
          <button class="btn primary" data-action="settings-export">导出全部数据 JSON</button>
          <button class="btn" data-action="settings-import">导入备份 JSON</button>
          <button class="btn" data-action="open-data">打开数据目录</button>
        </div>
        <div class="section-title">存储信息</div>
        <div class="help" id="dataPath">读取中…</div>
        <div class="help" style="margin-top:8px;">版本：${esc(data.version || 1)} · 订单 ${data.orders.length} · 广告 ${data.ads.length} · ASIN ${Object.keys(data.asins).length}</div>
        <div class="card danger-zone" style="margin-top:18px;box-shadow:none;">
          <h3 class="negative">危险操作</h3>
          <p class="help">清空本机全部订单、成本、广告和费用记录。建议先导出 JSON 备份。</p>
          <button class="btn danger" data-action="settings-clear">清空全部数据</button>
        </div>
      </div>
    </div>
  `;
  window.api.getDataPath().then((p) => { const el = document.getElementById('dataPath'); if (el) el.textContent = p; });
}

function toCsv(rows, columns) {
  const escapeCell = (v) => {
    if (v == null) return '';
    const s = Array.isArray(v) ? v.join(' / ') : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const head = columns.map((c) => escapeCell(c.label)).join(',');
  const body = rows.map((r) => columns.map((c) => escapeCell(typeof c.value === 'function' ? c.value(r) : r[c.key])).join(',')).join('\n');
  return `${head}\n${body}`;
}

const DAILY_CSV_COLUMNS = [
  { key: 'dateKey', label: '日期' }, { key: 'currency', label: '币种' },
  { key: 'orderCount', label: '订单数' }, { key: 'quantity', label: '件数' },
  { key: 'sales', label: '销售净额' }, { key: 'referralFee', label: '佣金' },
  { key: 'fbaFee', label: '配送费' }, { key: 'productCost', label: '采购成本' },
  { key: 'otherCost', label: '其他单件成本' }, { key: 'adSpend', label: '广告费' },
  { key: 'manualCost', label: '其他日费用' }, { key: 'netProfit', label: '净利润' },
  { key: 'profitMargin', label: '利润率' }, { key: 'missingAsins', label: '待补成本ASIN' }
];

const ORDER_CSV_COLUMNS = [
  { key: 'dateKey', label: '日期' }, { key: 'orderId', label: '订单号' },
  { key: 'storeId', label: '店铺ID' }, { key: 'marketplace', label: '站点' }, { key: 'asin', label: 'ASIN' }, { key: 'sku', label: 'SKU' },
  { key: 'quantity', label: '数量' }, { key: 'netSales', label: '销售净额' },
  { key: 'referralFee', label: '佣金' }, { key: 'fbaFee', label: '配送费' },
  { key: 'productCost', label: '采购成本' }, { key: 'otherCost', label: '其他成本' },
  { key: 'contribution', label: '订单贡献' }, { key: 'missing', label: '缺失项' }
];

async function exportDaily(dayKey = '') {
  const result = getResult(true);
  let rows = result.daily;
  if (dayKey) rows = rows.filter((r) => r.key === dayKey);
  if (!rows.length) return toast('没有可导出的数据', 'error');
  const csv = toCsv(rows, DAILY_CSV_COLUMNS);
  const name = dayKey ? `amazon-daily-${dayKey.replace('__', '-')}.csv` : `amazon-daily-${ui.startDate || 'all'}_${ui.endDate || 'all'}.csv`;
  const res = await window.api.saveCsv(name, csv);
  if (!res.canceled) toast('CSV 已导出', 'success');
}

async function exportOrders(dayKey = '') {
  const result = getResult(true);
  let rows = result.daily.flatMap((r) => r.orderProfits || []);
  if (dayKey) rows = rows.filter((o) => `${o.dateKey}__${o.currency}` === dayKey);
  if (!rows.length) return toast('没有可导出的订单明细', 'error');
  const csv = toCsv(rows, ORDER_CSV_COLUMNS);
  const res = await window.api.saveCsv(`amazon-orders-${ui.startDate || 'all'}.csv`, csv);
  if (!res.canceled) toast('订单明细已导出', 'success');
}

async function handleAction(action, el, event) {
  if (/^(store-|fee-assign|override-)/.test(action)) return storeAction(action,el);
  if (action === 'reset-dates') {
    applyDatePreset('last30');
    render();
  }
  if (action === 'fx-refresh') {
    await refreshRates(false);
  }
  if (action === 'select-day') {
    ui.selectedDayKey = ui.selectedDayKey === el.dataset.key ? '' : el.dataset.key;
    render();
  }
  if (action === 'export-daily') await exportDaily();
  if (action === 'export-orders') await exportOrders();
  if (action === 'export-orders-day') await exportOrders(el.dataset.key);

  if (action === 'orders-choose') await chooseOrderFile();
  if (action === 'orders-confirm') await confirmImport();
  if (action === 'orders-cancel') { ui.pendingImport = null; render(); }

  if (action === 'asin-add') addAsin();
  if (action === 'asin-delete') deleteAsin(el.dataset.asin);
  if (action === 'cost-template') await exportCostTemplate();
  if (action === 'cost-import') await importCostCsv();

  if (action === 'ads-upload') await uploadAdImage();
  if (action === 'ads-save') saveAd();
  if (action === 'ads-reset') { ui.ocr = null; ui.adForm = { dateKey: todayKey(), currency: ui.adForm.currency || 'USD', amount: '', note: '', ocrText: '', fileName: '' }; render(); }
  if (action === 'ad-candidate') {
    document.getElementById('adAmount').value = el.dataset.value;
  }
  if (action === 'ad-delete') {
    data.ads = data.ads.filter((a) => a.id !== el.dataset.id);
    scheduleSave(); render();
  }

  if (action === 'manual-save') saveManualCost();
  if (action === 'manual-delete') {
    data.manualCosts = data.manualCosts.filter((c) => c.id !== el.dataset.id);
    scheduleSave(); render();
  }

  if (action === 'settings-export') {
    buildSnapshots();
    const res = await window.api.exportJson(data);
    if (!res.canceled) toast('备份已导出', 'success');
  }
  if (action === 'settings-import') await importBackup();
  if (action === 'settings-clear') await clearAll();
  if (action === 'open-data') await window.api.openDataFolder();
}

async function chooseOrderFile(){
 try{if(!data.stores.length){toast('请先在店铺管理中新增店铺','error');setTab('stores');return;}const res=await window.api.parseOrderFile();if(res.canceled)return;ui.pendingImport=(res.files||[]).map(p=>({...p,mapping:{...p.detectedMapping}}));render();if(res.errors?.length)toast(res.errors.join('；'),'error');}catch(e){toast(e.message,'error');}
}
async function confirmImport(){
 const p=ui.pendingImport?.[0];if(!p)return;
 try {
   const storeId=document.getElementById('importStore').value;
   if(!storeId||storeId==='unassigned')return toast('必须选择实际店铺','error');
   const mapping={}; document.querySelectorAll('[data-mapping]').forEach(select=>mapping[select.dataset.mapping]=select.value===''?'':Number(select.value));
   if(['orderId','asin','date','currency','qty','itemPrice','salesChannel'].some(k=>mapping[k]===''||mapping[k]==null))return toast('必须匹配订单号、ASIN、日期、币种、数量、金额及 sales-channel','error');
   const {orders}=await window.api.buildOrders(p,mapping);
   if(!orders.length)return toast('文件没有可导入的订单','error');
   const unknown=orders.filter(o=>!o.marketplace);
   if(unknown.length)return toast(unknown.length+' 行 sales-channel 为空或无法识别，未导入，请修正报告或列映射','error');
   const marketplaces=[...new Set(orders.map(o=>o.marketplace))].sort();
   const merged=StoreLib.mergeOrders(data.orders,orders.map(o=>({...o,storeId})));
   data.orders=merged.orders;data.imports.unshift({fileName:p.fileName,storeId,marketplace:marketplaces.length===1?marketplaces[0]:'MULTI',marketplaces,importedAt:new Date().toISOString(),total:orders.length,newCount:merged.added,updatedCount:merged.updated,duplicateCount:merged.duplicate,conflictCount:merged.conflict});
   const saved=await saveNow();if(!saved){render();return;}ui.pendingImport.shift();render();
   toast('新增 '+merged.added+' · 更新 '+merged.updated+' · 重复 '+merged.duplicate+' · 冲突 '+merged.conflict,merged.conflict?'error':'success');
 }catch(e){toast(e.message,'error');}
}

function addAsin() {
  const asin = document.getElementById('newAsin').value.trim().toUpperCase();
  const sku = document.getElementById('newSku').value.trim();
  if (!asin) return toast('请输入 ASIN', 'error');
  if (!data.asins[asin]) {
    data.asins[asin] = {
      sku,
      productCost: '',
      costCurrency: data.settings.defaultCostCurrency,
      fbaFee: '',
      feeCurrency: data.settings.defaultFeeCurrency,
      referralRate: '',
      otherUnitCost: '',
      otherCurrency: data.settings.defaultFeeCurrency,
      updatedAt: new Date().toISOString()
    };
    scheduleSave();
    render();
  } else {
    toast('该 ASIN 已存在');
  }
}

function deleteAsin(asin) {
  if (!asin) return;
  if (!confirm(`删除 ${asin} 的成本配置？历史订单不会删除，但该 ASIN 将按缺成本计算。`)) return;
  delete data.asins[asin];
  scheduleSave();
  render();
}

function getAsinExportRows() {
  const known = new Set([...Object.keys(data.asins || {}), ...data.orders.map((o) => o.asin).filter(Boolean)]);
  const latest = {};
  for (const o of data.orders) {
    if (o.asin && (!latest[o.asin] || o.dateKey > latest[o.asin].dateKey)) latest[o.asin] = o;
  }
  return Array.from(known).sort().map((asin) => {
    const c = data.asins[asin] || {};
    const o = latest[asin] || {};
    return {
      asin,
      sku: c.sku || o.sku || '',
      productName: c.productName || o.productName || '',
      productCost: c.productCost ?? '',
      costCurrency: c.costCurrency || data.settings.defaultCostCurrency,
      fbaFee: c.fbaFee ?? '',
      feeCurrency: c.feeCurrency || data.settings.defaultFeeCurrency,
      referralRatePercent: c.referralRate == null ? '' : Number((c.referralRate * 100).toFixed(2)),
      otherUnitCost: c.otherUnitCost ?? '',
      otherCurrency: c.otherCurrency || c.feeCurrency || data.settings.defaultFeeCurrency
    };
  });
}

async function exportCostTemplate() {
  const rows = getAsinExportRows();
  if (!rows.length) return toast('请先导入订单，或手动新增 ASIN', 'error');
  const columns = [
    { key: 'asin', label: 'ASIN' },
    { key: 'sku', label: 'SKU' },
    { key: 'productName', label: '商品名称' },
    { key: 'productCost', label: '采购单价' },
    { key: 'costCurrency', label: '成本币种' },
    { key: 'fbaFee', label: 'FBA配送费' },
    { key: 'feeCurrency', label: '费用币种' },
    { key: 'referralRatePercent', label: '佣金率百分比' },
    { key: 'otherUnitCost', label: '其他单件成本' },
    { key: 'otherCurrency', label: '其他费用币种' }
  ];
  const csv = toCsv(rows, columns);
  const res = await window.api.saveCsv('asin-cost-template.csv', csv);
  if (!res.canceled) toast('成本模板已导出，请填写后再导入', 'success');
}

function findColumnIndex(normalizedHeaders, aliases) {
  for (const alias of aliases) {
    const target = OrderLib.normalizeHeader(alias);
    const exact = normalizedHeaders.findIndex((h) => h === target);
    if (exact >= 0) return exact;
  }
  for (const alias of aliases) {
    const target = OrderLib.normalizeHeader(alias);
    if (target.length < 3) continue;
    const fuzzy = normalizedHeaders.findIndex((h) => h.includes(target));
    if (fuzzy >= 0) return fuzzy;
  }
  return -1;
}

async function importCostCsv() {
  try {
    const res = await window.api.parseCostFile();
    if (res.canceled) return;
    const { headers, rows } = res.parsed;
    const normalized = headers.map(OrderLib.normalizeHeader);
    const idx = {
      asin: findColumnIndex(normalized, ['asin', 'ASIN']),
      sku: findColumnIndex(normalized, ['sku', '卖家SKU']),
      productName: findColumnIndex(normalized, ['商品名称', 'productName', 'product-name']),
      productCost: findColumnIndex(normalized, ['采购单价', '采购成本', '产品成本', 'productCost', 'cost']),
      costCurrency: findColumnIndex(normalized, ['成本币种', '采购币种', 'costCurrency']),
      fbaFee: findColumnIndex(normalized, ['FBA配送费', '配送费', 'fbaFee', 'fulfillmentFee']),
      feeCurrency: findColumnIndex(normalized, ['费用币种', '配送费币种', 'feeCurrency']),
      referralRate: findColumnIndex(normalized, ['佣金率百分比', '佣金率', 'referralRate', 'commissionRate']),
      otherUnitCost: findColumnIndex(normalized, ['其他单件成本', '其他成本', 'otherUnitCost']),
      otherCurrency: findColumnIndex(normalized, ['其他费用币种', 'otherCurrency'])
    };
    if (idx.asin < 0) throw new Error('成本表中未找到 ASIN 列，请使用导出的模板。');

    let updated = 0;
    for (const row of rows) {
      const asin = String(row[idx.asin] || '').trim().toUpperCase();
      if (!asin) continue;
      const existing = data.asins[asin] || {};
      const get = (i) => (i >= 0 ? row[i] : '');
      const referralRaw = get(idx.referralRate);
      let referralRate = existing.referralRate;
      if (referralRaw !== '' && referralRaw != null) {
        const n = OrderLib.parseAmount(referralRaw);
        referralRate = n > 1 ? n / 100 : n;
      }
      data.asins[asin] = {
        ...existing,
        sku: String(get(idx.sku) || existing.sku || '').trim(),
        productName: String(get(idx.productName) || existing.productName || '').trim(),
        productCost: get(idx.productCost) === '' ? existing.productCost : OrderLib.parseAmount(get(idx.productCost)),
        costCurrency: String(get(idx.costCurrency) || existing.costCurrency || data.settings.defaultCostCurrency).trim().toUpperCase(),
        fbaFee: get(idx.fbaFee) === '' ? existing.fbaFee : OrderLib.parseAmount(get(idx.fbaFee)),
        feeCurrency: String(get(idx.feeCurrency) || existing.feeCurrency || data.settings.defaultFeeCurrency).trim().toUpperCase(),
        referralRate,
        otherUnitCost: get(idx.otherUnitCost) === '' ? existing.otherUnitCost : OrderLib.parseAmount(get(idx.otherUnitCost)),
        otherCurrency: String(get(idx.otherCurrency) || existing.otherCurrency || existing.feeCurrency || data.settings.defaultFeeCurrency).trim().toUpperCase(),
        updatedAt: new Date().toISOString()
      };
      updated += 1;
    }
    await saveNow();
    render();
    toast(`已导入/更新 ${updated} 个 ASIN 成本`, 'success');
  } catch (error) {
    toast(`成本导入失败：${error.message}`, 'error');
  }
}

async function uploadAdImage() {
  const progressEl = document.getElementById('ocrProgress');
  const bar = document.getElementById('ocrBar');
  const status = document.getElementById('ocrStatus');
  if (progressEl) progressEl.classList.remove('hidden');
  try {
    const res = await window.api.recognizeAdImage();
    if (res.canceled) {
      if (progressEl) progressEl.classList.add('hidden');
      return;
    }
    ui.ocr = res;
    const best = res.candidates && res.candidates[0] ? res.candidates[0].value : '';
    ui.adForm = {
      ...ui.adForm,
      amount: best,
      ocrText: res.text || '',
      fileName: res.fileName || '',
      dateKey: ui.adForm.dateKey || todayKey()
    };
    render();
    toast(best ? `识别完成，候选金额 ${best}` : '识别完成，请手工填写金额', best ? 'success' : '');
  } catch (error) {
    if (progressEl) progressEl.classList.add('hidden');
    toast(`OCR 失败：${error.message}。可直接手工录入。`, 'error');
  }
}

function saveAd() {
  const storeId=document.getElementById("adStore").value,marketplace=document.getElementById("adMarket").value;
  if(!storeId||!marketplace||storeId==="unassigned")return toast("请选择店铺与站点","error");
  const dateKey = document.getElementById('adDate').value;
  const amount = parseFloat(document.getElementById('adAmount').value);
  const currency = document.getElementById('adCurrency').value;
  const note = document.getElementById('adNote').value.trim();
  const ocrText = document.getElementById('adOcrText') ? document.getElementById('adOcrText').value : ui.adForm.ocrText;
  if (!dateKey) return toast('请选择广告日期', 'error');
  if (!Number.isFinite(amount) || amount < 0) return toast('请输入有效广告金额', 'error');

  if(data.ads.some(a=>a.storeId===storeId&&a.marketplace===marketplace&&a.currency===currency&&a.dateKey===dateKey&&a.amount===amount&&a.note===note))return toast("相同广告记录已存在","error");
  data.ads.push({
    id: `ad_${Date.now()}_${Math.random().toString(16).slice(2, 7)}`,
    dateKey, amount, currency, note, ocrText, storeId, marketplace,
    fileName: ui.adForm.fileName,
    source: ui.ocr ? 'ocr' : 'manual',
    createdAt: new Date().toISOString()
  });
  ui.adForm = { dateKey, currency, amount: '', note: '', ocrText: '', fileName: '' };
  ui.ocr = null;
  scheduleSave();
  render();
  toast('广告花费已保存', 'success');
}

function saveManualCost() {
  const storeId=document.getElementById("costStore").value,marketplace=document.getElementById("costMarket").value;
  if(!storeId||!marketplace||storeId==="unassigned")return toast("请选择店铺与站点","error");
  const dateKey = document.getElementById('costDate').value;
  const amount = parseFloat(document.getElementById('costAmount').value);
  const currency = document.getElementById('costCurrency').value;
  const category = document.getElementById('costCategory').value.trim();
  const note = document.getElementById('costNote').value.trim();
  if (!dateKey || !Number.isFinite(amount)) return toast('请填写日期和有效金额', 'error');
  data.manualCosts.push({
    id: `cost_${Date.now()}_${Math.random().toString(16).slice(2, 7)}`,
    dateKey, amount, currency, category, note, storeId, marketplace,
    createdAt: new Date().toISOString()
  });
  scheduleSave();
  render();
  toast('其他费用已保存', 'success');
}

async function importBackup() {
  try {
    const res = await window.api.importJson();
    if (res.canceled) return;
    const imported = res.data;
    if (!imported || !Array.isArray(imported.orders)) throw new Error('备份文件格式不正确');
    data = {
      ...imported,
      settings: { ...DEFAULT_SETTINGS, ...(imported.settings || {}) },
      dailySnapshots: Array.isArray(imported.dailySnapshots) ? imported.dailySnapshots : []
    };
    StoreLib.migrate(data);
    await saveNow();
    render();
    toast('备份已导入', 'success');
  } catch (error) {
    toast(`导入失败：${error.message}`, 'error');
  }
}

async function clearAll() {
  if (!confirm('确定清空全部本地数据？此操作不可恢复，建议先导出 JSON。')) return;
  if (!confirm('再次确认：真的要删除所有订单、ASIN、广告和费用记录吗？')) return;
  data = {
    version: 2, stores: [], scopedCosts: {},
    createdAt: new Date().toISOString(),
    settings: { ...DEFAULT_SETTINGS, ratesToCny: { ...DEFAULT_SETTINGS.ratesToCny } },
    columnMap: {}, asins: {}, orders: [], ads: [], manualCosts: [], legacyReports: [], imports: [], dailySnapshots: []
  };
  ui.selectedDayKey = '';
  await saveNow();
  render();
  toast('已清空全部数据');
}

function syncDateInputs() {
  const start = document.getElementById('startDate');
  const end = document.getElementById('endDate');
  const preset = document.getElementById('datePreset');
  if (start) start.value = ui.startDate;
  if (end) end.value = ui.endDate;
  if (preset) preset.value = ui.datePreset || 'custom';
}

function bindEvents() {
  const dropdown=document.getElementById('storeFilter');
  document.getElementById('storeFilterOptions').addEventListener('change',e=>{
    const id=e.target.dataset.filterStore;if(id)selectStoreFilter(id,e.target.checked);
  });
  document.addEventListener('click',e=>{if(dropdown.open && !dropdown.contains(e.target))dropdown.open=false;});
  dropdown.addEventListener('keydown',e=>{if(e.key==='Escape'){dropdown.open=false;document.getElementById('storeFilterSummary').focus();}});
  document.getElementById('marketFilter').addEventListener('change',e=>{ui.market=e.target.value;ui.selectedDayKey='';render();});
  document.querySelectorAll('.nav-item').forEach((btn) => {
    btn.addEventListener('click', () => setTab(btn.dataset.tab));
  });

  document.getElementById('datePreset').addEventListener('change', (e) => {
    applyDatePreset(e.target.value);
    render();
  });
  document.getElementById('startDate').addEventListener('change', (e) => {
    ui.startDate = e.target.value;
    ui.datePreset = 'custom';
    ui.selectedDayKey = '';
    syncDateInputs();
    render();
  });
  document.getElementById('endDate').addEventListener('change', (e) => {
    ui.endDate = e.target.value;
    ui.datePreset = 'custom';
    ui.selectedDayKey = '';
    syncDateInputs();
    render();
  });
  document.getElementById('currencyFilter').addEventListener('change', (e) => { ui.currency = e.target.value; ui.selectedDayKey = ''; render(); });

  document.addEventListener('click', async (event) => {
    const el = event.target.closest('[data-action]');
    if (!el) return;
    await handleAction(el.dataset.action, el, event);
  });

  document.addEventListener('change', (event) => {
    if(event.target.dataset.storeName){const st=data.stores.find(s=>s.id===event.target.dataset.storeName);const name=event.target.value.trim();if(st&&name&&!data.stores.some(s=>s.id!==st.id&&s.name===name)){st.name=name;scheduleSave();render();}else{toast("店铺名称不能为空或重复","error");render();}return;}
    if(event.target.id==='importStore'&&ui.pendingImport?.length){ui.pendingImport[0].storeId=event.target.value;return;}
    const mapping = event.target.closest('[data-mapping]');
    if (mapping && ui.pendingImport?.length) {
      ui.pendingImport[0].mapping[mapping.dataset.mapping] = mapping.value === '' ? '' : Number(mapping.value);
      if(mapping.dataset.mapping==='salesChannel')document.getElementById('importChannelSummary').innerHTML=importChannelSummary(ui.pendingImport[0]);
      return;
    }

    const asinInput = event.target.closest('[data-asin-field]');
    if (asinInput) {
      const row = asinInput.closest('[data-asin-row]');
      const asin = row.dataset.asinRow;
      const field = asinInput.dataset.asinField;
      if (!data.asins[asin]) data.asins[asin] = {};
      const cfg = data.asins[asin];
      if (asinInput.type === 'checkbox') {
        cfg[field] = asinInput.checked;
      } else if (field === 'referralRatePercent') {
        cfg.referralRate = asinInput.value === '' ? '' : Math.max(0, Number(asinInput.value) / 100);
      } else if (field === 'cadFbaFee') {
        if (!cfg.feeOverrides || typeof cfg.feeOverrides !== 'object') cfg.feeOverrides = {};
        if (!cfg.feeOverrides.CAD) cfg.feeOverrides.CAD = { feeCurrency: 'CAD' };
        cfg.feeOverrides.CAD.fbaFee = asinInput.value === '' ? '' : Number(asinInput.value);
        cfg.feeOverrides.CAD.feeCurrency = 'CAD';
      } else if (['productCost', 'fbaFee', 'otherUnitCost'].includes(field)) {
        cfg[field] = asinInput.value === '' ? '' : Number(asinInput.value);
      } else {
        cfg[field] = asinInput.value;
      }
      cfg.updatedAt = new Date().toISOString();
      scheduleSave();
      return;
    }

    const rate = event.target.closest('[data-rate]');
    if (rate) {
      data.settings.ratesToCny[rate.dataset.rate] = Number(rate.value);
      scheduleSave();
      return;
    }

    const setting = event.target.closest('[data-setting]');
    if (setting) {
      const key = setting.dataset.setting;
      if (setting.type === 'checkbox') data.settings[key] = setting.checked;
      else if (key === 'defaultReferralRatePercent') data.settings.defaultReferralRate = Number(setting.value) / 100;
      else data.settings[key] = setting.value;
      scheduleSave();
      if (key === 'autoUpdateRates' && setting.checked) refreshRates(false);
    }
  });

  if (window.api && window.api.onOcrProgress) {
    window.api.onOcrProgress((p) => {
      const bar = document.getElementById('ocrBar');
      const status = document.getElementById('ocrStatus');
      if (bar && p.progress) bar.style.width = `${Math.round(p.progress * 100)}%`;
      if (status && p.status) status.textContent = `识别中：${p.status} ${p.progress ? Math.round(p.progress * 100) + '%' : ''}`;
    });
  }
}

async function init() {
  try {
    data = StoreLib.migrate(await window.api.getData());
    data.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
    data.settings.ratesToCny = { ...DEFAULT_SETTINGS.ratesToCny, ...(data.settings.ratesToCny || {}) };
    for (const key of ['asins', 'orders', 'ads', 'manualCosts', 'legacyReports', 'imports']) {
      if (!data[key]) data[key] = key === 'asins' ? {} : [];
    }
    applyDatePreset('last30');
    bindEvents();
    syncDateInputs();
    setTab('dashboard');
    await saveNow();
    if (data.settings.autoUpdateRates !== false) {
      refreshRates(true);
    }
  } catch (error) {
    document.body.innerHTML = `<div style="padding:40px;font-family:sans-serif;"><h2>启动失败</h2><pre>${esc(error.stack || error.message)}</pre></div>`;
  }
}

init();
