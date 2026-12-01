import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import React,{act} from 'react';
import {transactionSnapshot} from '../src/transaction-actions.mjs';

test('the reported multi-message request works locally, keeps its category after reload, and safely retries a selected batch',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://tabunganmu.example/'}),previous=new Map();dom.window.HTMLElement.prototype.scrollIntoView=function(){};
 const names=['Baby care set termo','Bantal menyusui','Handuk bayi','Internet','Handuk bayi'];
 let records=names.map((title,i)=>({id:'record-'+i,title,type:'expense',amount:(i+1)*10000,category:i===4?'Tagihan':'Lainnya',date:'2026-12-01'})),loseResponse=false;
 const ledger=new Map(),calls=[],api=[];
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(...args)=>{api.push(args);throw Error('Bulk recategorization must not depend on Groq')}})){
  previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 }
 localStorage.setItem('kantong-assistant-user-a-ai-enabled-providers-v2','true');
 // Recover the real legacy conversation, where the model asked for a list and the next request failed.
 localStorage.setItem('kantong-assistant-user-a-chat',JSON.stringify([
  {role:'user',text:'saya ingin mengubah beberapa kategori transaksi dari yang lainnya menjadi kategori belanja, bisakah kamu ubah daftar nama transaksi berikut dari kategori lainnya menjadi kategori belanja?'},
  {role:'assistant',text:'Silakan sebutkan daftar nama transaksi yang ingin Anda ubah kategorinya ke Belanja.'},
  {role:'user',text:'berikut daftar nama transaksi yang mau saya ubah kategori nya : Baby care set termo , Bantal menyusui , Handuk bayi'},
  {role:'assistant',text:'Konfigurasi penyedia AI belum dapat digunakan. Periksa API key, model, dan izin akses di Netlify.'}
 ]));
 const db={from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{name:'Bolu'},error:null}),limit:async()=>({data:[],error:null})})};
 const server=await createServer({configFile:false,envFile:false,server:{watch:null}});let root;
 const click=async element=>{assert.ok(element);await act(async()=>element.click())};
 const submit=async text=>{await act(async()=>{const input=document.querySelector('.assistant-input input');Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(input,text);input.dispatchEvent(new dom.window.Event('input',{bubbles:true}))});await act(async()=>document.querySelector('.assistant-input').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})))};
 const card=()=>[...document.querySelectorAll('.bulk-category-card')].at(-1);
 try{
  await server.pluginContainer.buildStart({});const {default:Assistant}=await server.ssrLoadModule('/src/Assistant.jsx'),{LanguageProvider}=await server.ssrLoadModule('/src/Language.jsx'),{getTheme}=await server.ssrLoadModule('/src/themes.mjs'),{createRoot}=await import('react-dom/client');
  const props={db,session:{user:{id:'user-a'},access_token:'test-only'},premium:true,active:true,theme:getTheme('mochi-cat'),userName:'nadila17',onRead:async()=>records.map(row=>({...row})),onReclassify:async request=>{
   calls.push(structuredClone(request));const selected=request.candidates.filter(row=>request.selectedIds.includes(row.id));
   for(const row of selected)if(!ledger.has(request.operationIds[row.id]))assert.deepEqual(transactionSnapshot(records.find(item=>item.id===row.id)),transactionSnapshot(row));
   for(const row of selected)if(!ledger.has(request.operationIds[row.id])){records=records.map(item=>item.id===row.id?{...item,category:request.category}:item);ledger.set(request.operationIds[row.id],row.id);}
   if(loseResponse){loseResponse=false;throw Error('Lost response after commit');}
   return {ids:selected.map(row=>row.id),transactions:records.filter(row=>request.selectedIds.includes(row.id))};
  }};
  const mount=async()=>{root=createRoot(document.getElementById('root'));await act(async()=>root.render(React.createElement(LanguageProvider,null,React.createElement(Assistant,props))));await click(document.querySelector('[aria-controls="financial-assistant-panel"]'))};
  await mount();
  assert.equal(JSON.parse(localStorage.getItem('kantong-assistant-user-a-category-draft')).category,'Belanja');
  await submit('saya ingin mengubah beberapa kategori transaksi dari yang lainnya menjadi kategori belanja, bisakah kamu ubah daftar nama transaksi berikut dari kategori lainnya menjadi kategori belanja?');
  assert.ok(document.body.textContent.includes('Sebutkan daftar nama transaksi yang akan dipindahkan ke Belanja'));assert.equal(api.length,0);
  assert.equal(JSON.parse(localStorage.getItem('kantong-assistant-user-a-category-draft')).fromCategory,'Lainnya');
  await act(async()=>root.unmount());await mount();
  await submit('berikut daftar nama transaksi yang mau saya ubah kategori nya : Baby care set termo , Bantal menyusui , Handuk bayi');
  assert.equal(api.length,0);assert.equal(card().querySelectorAll('input[type="checkbox"]').length,3);assert.equal(calls.length,0);assert.ok(card().textContent.includes('Lainnya → Belanja'));
  // Reusing the same list after correcting the destination must replace the old preview.
  const list='berikut daftar nama transaksi yang mau saya ubah kategori nya : Baby care set termo , Bantal menyusui , Handuk bayi';
  await submit('saya ingin mengubah beberapa kategori transaksi dari Lainnya menjadi Hiburan');await submit(list);assert.ok(card().textContent.includes('Kategori tujuan: Hiburan'));assert.equal(document.querySelectorAll('.bulk-category-card').length,1);
  await submit('saya ingin mengubah beberapa kategori transaksi dari Lainnya menjadi Belanja');await submit(list);assert.ok(card().textContent.includes('Kategori tujuan: Belanja'));assert.equal(calls.length,0);assert.equal(api.length,0);
  await click(card().querySelector('input[value="record-1"]'));await act(async()=>{const save=card().querySelector('.proposal-actions button');save.click();save.click()});
  assert.equal(calls.length,1);assert.deepEqual(records.map(row=>row.category),['Belanja','Lainnya','Belanja','Lainnya','Tagihan']);assert.deepEqual(records.map(row=>row.amount),[10000,20000,30000,40000,50000]);
  assert.ok(document.body.textContent.includes('2 transaksi sudah dipindahkan'));assert.equal(localStorage.getItem('kantong-assistant-user-a-category-draft'),'null');
  await submit('ubah kategori Bantal menyusui, Internet dari Lainnya menjadi Belanja');loseResponse=true;await click(card().querySelector('.proposal-actions button'));
  assert.ok([...card().querySelectorAll('input')].every(input=>input.disabled));const failedRequest=calls.at(-1);
  await act(async()=>root.unmount());await mount();await click(card().querySelector('.proposal-actions button'));
  assert.deepEqual(calls.at(-1).operationIds,failedRequest.operationIds);assert.deepEqual(calls.at(-1).selectedIds,failedRequest.selectedIds);assert.equal(ledger.size,4);assert.equal(api.length,0);
  const language=await server.ssrLoadModule('/src/language.mjs');language.setLanguage('en');await submit('change categories Baby care set termo, Bantal menyusui from shopping to other');assert.ok(card().textContent.includes('Destination category: Other'));assert.ok(card().textContent.includes('Change category for 2 transactions'));
 }finally{if(root)await act(async()=>root.unmount());await server.close();dom.window.close();for(const [key,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}}
});
