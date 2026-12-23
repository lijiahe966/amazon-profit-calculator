const assert=require('node:assert/strict');
const {test}=require('node:test');
const S=require('../src/shared/stores');
const P=require('../src/shared/calculator');
const base={orderId:'TEST-001',orderItemId:'ITEM-001',asin:'TESTASIN01',sku:'test',dateKey:'2026-01-01',status:'Pending',quantity:2,itemPrice:20,currency:'USD',marketplace:'US',storeId:'a'};
test('repeat import, status upgrade and independent stores',()=>{
 let r=S.mergeOrders([], [base]);assert.equal(r.added,1);
 r=S.mergeOrders(r.orders,[base]);assert.equal(r.duplicate,1);
 r=S.mergeOrders(r.orders,[{...base,status:'Shipped'}]);assert.equal(r.updated,1);
 r=S.mergeOrders(r.orders,[base]);assert.equal(r.conflict,1);
 r=S.mergeOrders(r.orders,[{...base,storeId:'b'}]);assert.equal(r.added,1);
 assert.equal(r.orders.length,2);
 r=S.mergeOrders(r.orders,[{...base,status:'Cancelled'}]);assert.equal(r.updated,1);
});
test('unassigned migration preserves history and blocks double count',()=>{
 const d=S.migrate({version:1,orders:[{...base,storeId:undefined}],ads:[],manualCosts:[]});
 assert.equal(d.orders[0].storeId,'unassigned');assert.equal(d.version,2);
 assert.equal(S.mergeOrders(d.orders,[base]).conflict,1);
});
test('store filtering and costs reconcile to total',()=>{
 const orders=[base,{...base,storeId:'b',orderId:'TEST-002'}];
 const ads=[{storeId:'a',marketplace:'US',dateKey:base.dateKey,currency:'USD',amount:2},{storeId:'b',marketplace:'US',dateKey:base.dateKey,currency:'USD',amount:3}];
 const settings={...P.DEFAULT_SETTINGS,ratesToCny:{USD:7,CNY:1}};
 const asins={TESTASIN01:{productCost:1,costCurrency:'USD',fbaFee:2,feeCurrency:'USD',referralRate:0.1}};
 const scopedCosts={[S.costKey('b','US','TESTASIN01')]:{productCost:2}};
 const calc=ids=>P.aggregate({orders:S.filtered(orders,ids,'US'),ads:S.filtered(ads,ids,'US'),asins,scopedCosts,settings}).summaryCny;
 assert.equal(calc(null).netProfit,calc(['a']).netProfit+calc(['b']).netProfit);
 assert.equal(calc(['a']).sales,140);assert.equal(calc(['a']).adSpend,14);assert.equal(calc(['b']).adSpend,21);
 assert.equal(calc(['a']).netProfit,70);assert.equal(calc(['b']).netProfit,49);
});
