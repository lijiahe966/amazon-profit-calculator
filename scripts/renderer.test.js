const {test}=require('node:test');const assert=require('node:assert/strict');const fs=require('node:fs'),vm=require('node:vm');
test('dashboard and essential pages render against synthetic data',async()=>{
 const nodes=new Map();const make=()=>({value:'ALL',innerHTML:'',textContent:'',classList:{toggle(){},add(){},remove(){}},addEventListener(){},options:[],style:{}});
 const doc={getElementById(id){if(!nodes.has(id))nodes.set(id,make());return nodes.get(id)},querySelectorAll(){return []},addEventListener(){},body:make()};
 const mock={version:2,stores:[{id:'a',name:'Demo Store'}],scopedCosts:{},orders:[{storeId:'a',marketplace:'US',orderId:'TEST1',asin:'TESTASIN01',sku:'TEST',dateKey:new Date().toISOString().slice(0,10),currency:'USD',quantity:1,itemPrice:10,status:'Shipped'}],asins:{TESTASIN01:{productCost:1,costCurrency:'USD',fbaFee:2,feeCurrency:'USD'}},ads:[],manualCosts:[],legacyReports:[],imports:[],settings:{autoUpdateRates:false,ratesToCny:{CNY:1,USD:7}}};
 const ctx=vm.createContext({console,document:doc,window:{api:{getData:async()=>mock,saveData:async()=>{},onOcrProgress(){}}},Intl,Date,Map,Set,setTimeout,clearTimeout,crypto:require('node:crypto').webcrypto});ctx.self=ctx;
 for(const file of ['shared/orders.js','shared/stores.js','shared/calculator.js','renderer/multistore.js','renderer/app.js'])vm.runInContext(fs.readFileSync(require('node:path').join(__dirname,'..','src',file),'utf8'),ctx);
 await new Promise(r=>setTimeout(r,10));
 assert.ok(!doc.body.innerHTML.includes('启动失败'),doc.body.innerHTML);
 assert.match(doc.getElementById('view-dashboard').innerHTML,/店铺经营对比/);
 assert.match(doc.getElementById('view-dashboard').innerHTML,/ASIN 广告前贡献利润排名/);
 for(const tab of ['orders','stores','asins','ads','records']){vm.runInContext('setTab('+JSON.stringify(tab)+')',ctx);assert.ok(doc.getElementById('view-'+tab).innerHTML.length>100,tab);}
});
