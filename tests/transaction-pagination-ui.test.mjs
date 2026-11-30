import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import {act} from 'react';

test('transaction pages show at most ten rows, keep full totals and exports, and reset on filters and new records',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://tabunganmu.example/demo'}),previous=new Map();
 dom.window.HTMLElement.prototype.scrollIntoView=function(){};
 const month=`${new Date().getFullYear()}-${String(new Date().getMonth()+1).padStart(2,'0')}`;
 const rows=Array.from({length:36},(_,i)=>({id:'row-'+i,title:'Catatan '+String(i).padStart(2,'0'),type:i%2?'income':'expense',amount:(i+1)*1000,category:i%2?'Gaji':'Makanan',date:month+(i===35?'-01':'-20'),created_at:new Date(Date.now()-(36-i)*1000).toISOString()}));
 dom.window.localStorage.setItem('kantong-demo-transactions',JSON.stringify(rows));
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,FormData:dom.window.FormData,confirm:()=>true,IS_REACT_ACT_ENVIRONMENT:true})){
  previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 }
 const server=await createServer({configFile:false,envFile:false,server:{watch:null},define:{'import.meta.env.VITE_SUPABASE_URL':'""','import.meta.env.VITE_SUPABASE_ANON_KEY':'""'}});let app,csvBlob;
 const originalCreate=URL.createObjectURL,originalRevoke=URL.revokeObjectURL;URL.createObjectURL=blob=>{csvBlob=blob;return 'blob:csv'};URL.revokeObjectURL=()=>{};
 const anchorClick=dom.window.HTMLAnchorElement.prototype.click;dom.window.HTMLAnchorElement.prototype.click=function(){if(!this.download)anchorClick.call(this)};
 const click=async element=>{assert.ok(element);await act(async()=>element.click())};
 const change=async(element,value,event='change')=>{assert.ok(element);await act(async()=>{const proto=element.tagName==='SELECT'?dom.window.HTMLSelectElement.prototype:dom.window.HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(element,value);element.dispatchEvent(new dom.window.Event(event,{bubbles:true}))})};
 const rendered=()=>[...document.querySelectorAll('.transactions tbody tr')];
 const pagination=()=>document.querySelector('.transaction-pagination');
 const next=()=>[...pagination().querySelectorAll('button')].find(b=>b.textContent.includes('Berikutnya'));
 const firstTitle=()=>rendered()[0]?.querySelector('strong').textContent;
 try{
  await server.pluginContainer.buildStart({});await act(async()=>{app=await server.ssrLoadModule('/src/main.jsx')});
  assert.equal(rendered().length,10);assert.equal(firstTitle(),'Catatan 35','entry time overrides the older transaction date');
  assert.ok(pagination().textContent.includes('1–10 dari 36'));
  assert.ok(document.querySelector('.stat.income').textContent.includes('18 transaksi pemasukan'));
  await click(document.querySelector('.transactions .panel-title .text-button'));
  assert.equal((await csvBlob.text()).trim().split('\r\n').length,37,'CSV must contain all filtered records, not just the page');
  await change(pagination().querySelector('select'),'4');assert.equal(rendered().length,6);
  assert.ok(next().disabled);assert.ok(pagination().textContent.includes('31–36 dari 36'));
  // Deleting every record on the last page clamps to the preceding page.
  for(let i=0;i<6;i++)await click(rendered().at(-1).querySelector('.delete'));
  assert.equal(pagination().querySelector('select').value,'3');assert.equal(rendered().length,10);
  await change(document.querySelector('.search input'),'Catatan 35','input');assert.equal(rendered().length,1);assert.equal(pagination().querySelector('select').value,'1');
  await change(document.querySelector('.search input'),'','input');assert.equal(rendered().length,10);
  await click([...document.querySelectorAll('.sidebar nav a')].find(a=>a.textContent.startsWith('Pemasukan')));
  assert.equal(rendered().length,10);assert.ok(rendered().every(row=>row.querySelector('.amount.income')));
  await click(next());assert.equal(rendered().length,5);
  await change(document.querySelector('[aria-label="Pilih bulan"]'),'2000-01');assert.equal(rendered().length,0);assert.equal(pagination(),null);
  await change(document.querySelector('[aria-label="Pilih bulan"]'),month);assert.equal(rendered().length,10);assert.equal(pagination().querySelector('select').value,'1');
  await click(next());
  await click([...document.querySelectorAll('.heading-actions button')].find(b=>b.textContent.includes('Catat transaksi')));
  const form=document.querySelector('.modal form');form.querySelector('[name=title]').value='Catatan paling baru';form.querySelector('[name=type]').value='income';form.querySelector('[name=amount]').value='90000';form.querySelector('[name=date]').value=month+'-01';
  await act(async()=>form.dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})));
  assert.equal(firstTitle(),'Catatan paling baru');assert.equal(pagination().querySelector('select').value,'1');
  const record=JSON.parse(localStorage.getItem('kantong-demo-transactions')).find(t=>t.title==='Catatan paling baru');assert.ok(record.created_at);
  await change(document.querySelector('.header-right .language-switch select'),'en');assert.ok(pagination().textContent.includes('Showing 1–10 of 16 transactions'));assert.ok(pagination().textContent.includes('Next'));
 }finally{
  if(app)await act(async()=>app.appRoot.unmount());await server.close();dom.window.close();URL.createObjectURL=originalCreate;URL.revokeObjectURL=originalRevoke;
  for(const [key,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}
 }
});
