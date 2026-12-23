# 亚马逊每日利润计算器

一个完全本地运行的 Electron 桌面应用，用于把亚马逊订单报告、广告截图 OCR、ASIN 采购成本/FBA 费用合并为每日利润记录。支持 macOS 和 Windows 安装包。

> 数据保存在本机用户目录，不上传服务器。应用不连接亚马逊卖家 API；订单报告和广告截图均由你手动导出/上传。

## 功能

- 导入亚马逊订单报告（`.csv` / `.xlsx` / `.xls`），自动识别常见列名并允许人工调整映射。
- 按订单行生成去重键，重复导入同一报告不会重复累计。
- 按订单日期、币种汇总销售额、促销、佣金、FBA/配送费、采购成本和订单贡献。
- 每个 ASIN 单独保存：
  - 1688 采购单价及币种；
  - FBA/配送费及币种；
  - 销售佣金率；
  - 其他单件成本。
- 上传广告后台截图，使用本地 OCR 识别金额；识别结果可点选候选金额并人工校正。
- 按日期保存广告花费和退货、仓储、软件等其他日费用。
- 每日利润表、订单明细、缺失成本 ASIN 提醒。
- 今日、近 3 天、近 7 天、本周、本月、近一个月等日期快捷筛选。
- 联网获取实时汇率并交叉换算为兑 CNY 汇率；支持启动自动更新、手动刷新和离线汇率兜底。
- 支持按日期锁定历史汇率，避免更新当前汇率后重算已核对的历史日报。
- 导出每日汇总和订单明细 CSV。
- JSON 全量备份/恢复。
- 自动保存每日汇总快照。

## 利润口径

应用默认使用以下公式，可在“设置与数据”中调整部分口径：

```text
销售净额 = 商品金额 + 运费收入 - 商品/运费促销折扣

佣金 = 销售净额 × ASIN 佣金率（未填写时使用默认佣金率）

采购成本（订单币种）= 采购单价 × 数量 × 采购币种对 CNY 汇率 / 订单币种对 CNY 汇率

订单贡献 = 销售净额 - 佣金 - FBA/配送费 - 采购成本 - 其他单件成本

日净利润 = 当日订单贡献合计 - 当日广告花费 - 当日其他费用
```

说明：

- 商品税/销售税作为代收项，默认不计入销售收入。
- 广告花费和其他日费用在日级别扣除，不强行分摊到单个订单。
- 默认排除状态为 `Canceled` 的订单。
- 当前版本主要覆盖订单报告中的已成交订单；退款、A-to-z、仓储费等若未出现在订单报告中，可先录入“其他日费用”，后续版本可接入退款/交易报告。
- 若报表中的 `item-price` 是单价而非数量合计，请在设置中关闭“报表商品金额已乘数量”。

## 本地开发

要求 Node.js 22+。

```bash
npm install
npm test
npm start
```

## 构建安装包

### macOS

```bash
npm run dist:mac
```

产物位于 `dist/`：

- `Amazon-Profit-Calculator-<version>-mac-arm64.dmg`：Apple Silicon（M 系列）
- `Amazon-Profit-Calculator-<version>-mac-x64.dmg`：Intel Mac

### Windows

在 Windows 上执行：

```bash
npm run dist:win
```

产物为 `dist/Amazon-Profit-Calculator-<version>-windows-x64.exe` 安装程序。

也可以推送到 GitHub 后通过 GitHub Actions 自动构建：

1. 推送代码到 GitHub 仓库的 `main` 分支；
2. 在 Actions 页面下载 `macos-installers` / `windows-installer` 工件；
3. 推送 `v0.1.0` 格式的 tag 时，会自动创建 Release 并上传安装包。

```bash
git tag v0.1.0
git push origin v0.1.0
```

> 未购买 Apple Developer 代码签名证书和 Windows 代码签名证书时，系统可能提示“未知开发者”或 SmartScreen 警告。这是未签名个人安装包的正常提示，不代表应用包含恶意代码。正式分发建议后续配置签名证书。

## 数据存储位置

- macOS：`~/Library/Application Support/amazon-profit-calculator/amazon-profit-data.json`
- Windows：`%APPDATA%\amazon-profit-calculator\amazon-profit-data.json`

可在“设置与数据”中点击“打开数据目录”。建议定期导出 JSON 备份。

## 订单报告字段

应用会自动匹配常见亚马逊报告列名，包括：

- `amazon-order-id` / `order-id`
- `purchase-date`
- `order-status`
- `fulfillment-channel`
- `currency`
- `asin` / `seller-sku`
- `quantity`
- `item-price`
- `shipping-price`
- `item-tax`
- `item-promotion-discount`
- `ship-promotion-discount`

如果你的报告列名未被识别，可在导入预览页手动映射。映射会保存到本地，下次导入同类型报告时自动使用。

## 广告 OCR

OCR 使用 `tesseract.js`，首次识别中文/英文截图时可能需要下载语言模型，之后会缓存到本地。截图识别可能受分辨率、语言、后台版式影响，请务必在保存前核对日期、币种和金额。

## 示例数据

`samples/sample-orders.csv` 提供了一份示例订单报告，可用于测试导入和利润计算。

## 后续可扩展

- 接入亚马逊日期范围交易报告，自动处理退款、平台扣费和 FBA 仓储费。
- 支持按 SKU/ASIN 分摊广告活动花费。
- 增加利润趋势图、广告 ACOS/TACOS 和库存周转。
- 支持多店铺、多站点和多币种合并报表。
- 增加自动更新和代码签名。
