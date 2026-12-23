(function(root,factory){if(typeof module==='object'&&module.exports)module.exports=factory();else root.StoreLib=factory();})(typeof self!=='undefined'?self:this,function(){
'use strict';
const UNKNOWN='unassigned';
const MARKETS=['US','CA','UK','DE','FR','ZA','IT','ES','AU','JP','MX','NL','SE','PL','BE','SG','AE','SA','TR','IN','BR','EG','IE','OTHER'];
const CURRENCIES={USD:'US',CAD:'CA',GBP:'UK',ZAR:'ZA',AUD:'AU',JPY:'JP',MXN:'MX'};
const marketOf=o=>o.marketplace||CURRENCIES[o.currency]||'OTHER';
const storeOf=o=>o.storeId||UNKNOWN;
const scopedKey=o=>JSON.stringify([storeOf(o),marketOf(o),String(o.orderId||''),o.orderItemId?'item:'+o.orderItemId:'sku:'+String(o.sku||'')+'|'+String(o.asin||'')]);
const costKey=(storeId,marketplace,asin)=>JSON.stringify([storeId,marketplace,asin]);
function migrate(data){
 data.stores=Array.isArray(data.stores)?data.stores:[]; data.scopedCosts=data.scopedCosts||{}; data.version=2;
 for(const name of ['orders','ads','manualCosts','imports'])for(const o of data[name]||[]){o.storeId=storeOf(o);o.marketplace=marketOf(o);}
 return data;
}
const filtered=(rows,storeIds,marketplace)=>rows.filter(o=>(!storeIds||storeIds.includes(storeOf(o)))&&(!marketplace||marketplace==='ALL'||marketOf(o)===marketplace));
function mergeOrders(existing,incoming){
 const result=existing.slice(), index=new Map(), stats={added:0,updated:0,duplicate:0,conflict:0};
 const addIndex=(o,i)=>{const key=scopedKey(o);const list=index.get(key)||[];list.push(i);index.set(key,list);};
 result.forEach(addIndex);
 const rank=s=>/cancel/i.test(s||'')?3:/shipped/i.test(s||'')&&!/unshipped/i.test(s||'')?2:/pending/i.test(s||'')?0:1;
 const fields=['status','quantity','itemPrice','shippingPrice','tax','itemPromotionDiscount','shipPromotionDiscount','currency','fulfillmentChannel'];
 const counts=new Map();incoming.forEach(o=>counts.set(scopedKey(o),(counts.get(scopedKey(o))||0)+1));
 for(const o of incoming){const k=scopedKey(o), matches=index.get(k)||[];
  if(!o.orderId||!o.asin||!/^\d{4}-\d{2}-\d{2}$/.test(o.dateKey||'')||!Number.isInteger(o.quantity)||o.quantity<0||(!o.orderItemId&&counts.get(k)>1)||matches.length>1){stats.conflict++;continue;}
  if(!matches.length){
   const pendingKey=scopedKey({...o,storeId:UNKNOWN}); if(storeOf(o)!==UNKNOWN&&index.has(pendingKey)){stats.conflict++;continue;}
   const next={...o,dedupKey:k};result.push(next);addIndex(next,result.length-1);stats.added++;continue;
  }
  const i=matches[0],old=result[i]; if(fields.every(f=>String(old[f]??'')===String(o[f]??''))){stats.duplicate++;continue;}
  if(rank(o.status)<rank(old.status)){stats.conflict++;continue;}
  if(old.lastUpdatedDate&&o.lastUpdatedDate&&o.lastUpdatedDate<old.lastUpdatedDate){stats.conflict++;continue;}
  if(rank(o.status)===rank(old.status)&&!(o.lastUpdatedDate&&old.lastUpdatedDate&&o.lastUpdatedDate>old.lastUpdatedDate)){stats.conflict++;continue;}
  result[i]={...old,...o,dedupKey:k};stats.updated++;
 }
 return {orders:result,...stats};
}
return {UNKNOWN,MARKETS,marketOf,storeOf,scopedKey,costKey,migrate,filtered,mergeOrders};
});
