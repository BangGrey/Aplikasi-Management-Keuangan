import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import {act} from 'react';

test('overview defaults to all history and switches totals, charts, records, and exports together when choosing a month',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://tabunganmu.example/demo'}),previous=new Map();
 dom.window.HTMLElement.prototype.scrollIntoView=function(){};
 const year=new Date().getFullYear(),month=`${year}-${String(new Date().getMonth()+1).padStart(2,'0')}`;
 const rows=[
  {date:`${year-2}-02-10`,type:'income',amount:1000000},
  {date:`${year-2}-02-11`,type:'expense',amount:200000},
  {date:`${year-1}-11-01`,type:'income',amount:2000000},
  {date:`${year-1}-11-30`,type:'expense',amount:500000},
  {date:month+'-01',type:'income',amount:3000000},
  {date:month+'-02',type:'expense',amount:750000},
  ...Array.from({length:8},()=>({date:`${year-2}-03-01`,type:'expense',amount:1000})),
 ].map((row,i)=>({...row,id:'row-'+i,title:'Catatan '+i,category:row.type==='income'?'Gaji':'Makanan',created_at:new Date(Date.now()-(20-i)*1000).toISOString()}));
 dom.window.localStorage.setItem('kantong-demo-transactions',JSON.stringify(rows));
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,FormData:dom.window.FormData,IS_REACT_ACT_ENVIRONMENT:true})){
  previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 }
 const server=await createServer({configFile:false,envFile:false,server:{watch:null},define:{'import.meta.env.VITE_SUPABASE_URL':'""','import.meta.env.VITE_SUPABASE_ANON_KEY':'""'}});let app,blob;
 const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;URL.createObjectURL=value=>{blob=value;return 'blob:csv'};URL.revokeObjectURL=()=>{};
 const originalClick=dom.window.HTMLAnchorElement.prototype.click;dom.window.HTMLAnchorElement.prototype.click=function(){if(!this.download)originalClick.call(this)};
 const click=async element=>{assert.ok(element);await act(async()=>element.click())};
 const change=async(element,value)=>{assert.ok(element);await act(async()=>{const prototype=element.tagName==='SELECT'?dom.window.HTMLSelectElement.prototype:dom.window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(prototype,'value').set.call(element,value);element.dispatchEvent(new dom.window.Event('change',{bubbles:true}))})};
 const money=value=>new Intl.NumberFormat('id-ID',{style:'currency',currency:'IDR',maximumFractionDigits:0}).format(value);
 const expectTotals=(income,expense)=>{assert.equal(document.querySelector('.stat.income h2').textContent,money(income));assert.equal(document.querySelector('.stat.expense h2').textContent,money(expense));assert.equal(document.querySelector('.stat.balance h2').textContent,money(income-expense));};
 const scope=()=>document.querySelector('[aria-label="Periode ringkasan"]'),date=()=>document.querySelector('[aria-label="Pilih bulan"]');
 try{
  await server.pluginContainer.buildStart({});await act(async()=>{app=await server.ssrLoadModule('/src/main.jsx')});
  assert.equal(scope().value,'all');assert.equal(date().value,'');expectTotals(6000000,1458000);
  assert.ok(document.querySelector('.stat.balance').textContent.includes('Total saldo'));
  assert.deepEqual([...document.querySelectorAll('.bar-group>span')].map(n=>n.textContent),[String(year-2),String(year-1),String(year)]);
  assert.equal(document.querySelectorAll('.transactions tbody tr').length,10);
  await click(document.querySelector('.transactions .panel-title button'));assert.equal((await blob.text()).trim().split('\r\n').length,15);
  await change(document.querySelector('.transaction-pagination select'),'2');assert.equal(document.querySelectorAll('.transactions tbody tr').length,4);
  // Selecting a date directly opts into a specific month and resets pagination.
  await change(date(),`${year-1}-11`);assert.equal(scope().value,'month');expectTotals(2000000,500000);
  assert.equal(document.querySelector('.transaction-pagination select').value,'1');assert.equal(document.querySelectorAll('.transactions tbody tr').length,2);assert.equal(document.querySelectorAll('.bar-group').length,6);
  assert.ok(document.querySelector('.stat.balance').textContent.includes('Saldo periode ini'));
  await click(document.querySelector('.transactions .panel-title button'));assert.equal((await blob.text()).trim().split('\r\n').length,3);
  await change(date(),'1999-01');expectTotals(0,0);assert.equal(document.querySelectorAll('.transactions tbody tr').length,0);assert.ok(document.querySelector('.charts').textContent.includes('Belum ada transaksi dalam periode ini.'));
  await change(scope(),'all');expectTotals(6000000,1458000);assert.equal(date().value,'');assert.equal(document.querySelectorAll('.transactions tbody tr').length,10);
  // Recording a new transaction must not silently switch all-time back to a month.
  await click([...document.querySelectorAll('.heading-actions button')].find(b=>b.textContent.includes('Catat transaksi')));
  const form=document.querySelector('.modal form');form.querySelector('[name=title]').value='Pengeluaran baru';form.querySelector('[name=amount]').value='750';
  await act(async()=>form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})));
  assert.equal(scope().value,'all');expectTotals(6000000,1458750);
  // Other financial pages still use the selected month; the overview keeps its all-time scope.
  await click(document.querySelector('.sidebar nav a[href="/demo/pemasukan"]'));assert.equal(scope(),null);assert.equal(date().value,'1999-01');expectTotals(0,0);
  await change(date(),month);expectTotals(3000000,750750);
  await click(document.querySelector('.sidebar nav a[href="/demo"]'));assert.equal(scope().value,'all');expectTotals(6000000,1458750);
  await change(document.querySelector('.header-right .language-switch select'),'en');assert.ok(document.querySelector('.stats').textContent.includes('Total balance'));assert.ok(document.querySelector('.summary-period-line').textContent.includes('All time'));
 }finally{
  if(app)await act(async()=>app.appRoot.unmount());await server.close();dom.window.close();URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;
  for(const [key,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}
 }
});
