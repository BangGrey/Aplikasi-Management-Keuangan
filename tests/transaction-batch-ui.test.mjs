import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import React,{act} from 'react';

test('assistant saves separate receipts, preserves shared purchases and duration, and retries a partial batch after reload without duplicates',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://tabunganmu.example/'}),previous=new Map();
 dom.window.HTMLElement.prototype.scrollIntoView=function(){};
 // An older OpenAI-only opt-in does not silently enable the new multi-provider setting.
 dom.window.localStorage.setItem('kantong-assistant-user-a-ai-enabled','true');
 const calls=[],saved=new Map(),receipts=[],apiCalls=[];let failTitle;
 const aiRows=[{type:'expense',title:'Camilan',amount:8000,category:'Makanan',date:'2026-11-30'},{type:'expense',title:'Langganan musik 1 bulan',amount:45000,category:'Hiburan',date:'2026-11-30'}];
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true,fetch:async(...args)=>{apiCalls.push(args);return {ok:true,json:async()=>({kind:'transactions',transactions:aiRows})}}})){
  previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 }
 const db={from:()=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{name:'Muchi'},error:null}),limit:async()=>({data:[],error:null})})};
 const server=await createServer({configFile:false,envFile:false,server:{watch:null}});let root;
 const click=async element=>{assert.ok(element);await act(async()=>element.click())};
 const submit=async message=>{
  await act(async()=>{const input=document.querySelector('.assistant-input input');Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(input,message);input.dispatchEvent(new dom.window.Event('input',{bubbles:true}))});
  await act(async()=>document.querySelector('.assistant-input').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})));
 };
 try{
  await server.pluginContainer.buildStart({});
  const {default:Assistant}=await server.ssrLoadModule('/src/Assistant.jsx'),{LanguageProvider}=await server.ssrLoadModule('/src/Language.jsx'),{getTheme}=await server.ssrLoadModule('/src/themes.mjs');
  const {createRoot}=await import('react-dom/client');
  const props={premium:true,active:true,session:{access_token:'test-session',user:{id:'user-a'}},db,theme:getTheme('mochi-cat'),userName:'user_01',onReceipt:row=>receipts.push(row),onRecord:async item=>{
   calls.push({...item});if(!saved.has(item.id))saved.set(item.id,{...item,created_at:new Date().toISOString()});
   if(item.title===failTitle){failTitle=null;throw Error('Response lost after commit')}
   return saved.get(item.id);
  }};
  const mount=async()=>{root=createRoot(document.getElementById('root'));await act(async()=>root.render(React.createElement(LanguageProvider,null,React.createElement(Assistant,props))));await click(document.querySelector('[aria-controls="financial-assistant-panel"]'))};
  await mount();
  assert.equal(document.querySelector('.learning-settings input[type="checkbox"]').checked,false);
  assert.ok(document.querySelector('.learning-settings').textContent.includes('Groq atau OpenAI'));
  await submit('beli kopi 5000 dan beli roti 10000');
  assert.equal(calls.length,2);assert.deepEqual(calls.map(r=>r.amount),[5000,10000]);assert.equal(document.querySelectorAll('.transaction-batch-card .chat-receipt').length,2);
  assert.ok(document.querySelector('.transaction-batch-card').textContent.includes('2 dari 2 transaksi tersimpan'));
  await click(document.querySelector('.transaction-batch-card .chat-receipt'));assert.equal(receipts[0].title,'Kopi');assert.equal(receipts[0].amount,5000);
  await submit('beli roti dan susu 15000');assert.equal(calls.length,3);assert.equal(calls[2].title,'Roti dan susu');assert.equal(calls[2].amount,15000);
  await submit('langganan netflix 1 bulan 75000');assert.equal(calls.length,4);assert.equal(calls[3].title,'Langganan netflix 1 bulan');assert.equal(calls[3].amount,75000);
  await submit('beli teh 3000 dan nasi 0');assert.equal(calls.length,4,'invalid later amounts must prevent all writes');
  failTitle='Biskuit';
  const command='beli teh 3000 dan biskuit 12000';await submit(command);assert.equal(calls.length,6);assert.equal(saved.size,6);
  let pending=[...document.querySelectorAll('.transaction-batch-card')].at(-1);assert.ok(pending.textContent.includes('1 dari 2 transaksi tersimpan'));assert.equal(pending.querySelectorAll('.chat-receipt').length,1,'no receipt until a save response is confirmed');
  await submit(command);assert.equal(calls.length,6,'an unresolved identical request reuses its existing card');
  const lostId=calls[5].id;
  await act(async()=>root.unmount());await mount();
  pending=[...document.querySelectorAll('.transaction-batch-card')].at(-1);const retry=[...pending.querySelectorAll('button')].find(b=>b.textContent==='Coba lagi');
  await act(async()=>{retry.click();retry.click()});assert.equal(calls.length,7);assert.equal(calls[6].id,lostId);assert.equal(saved.size,6);
  assert.equal([...document.querySelectorAll('.transaction-batch-card')].at(-1).querySelectorAll('.chat-receipt').length,2);
  const history=JSON.parse(localStorage.getItem('kantong-assistant-user-a-chat'));assert.ok(history.find(m=>m.batch?.sourceText===command).batch.done);
  // A generative response is a proposal: no rows are saved until the user confirms it.
  await click(document.querySelector('.learning-settings input[type="checkbox"]'));
  await submit('tadi aku jajan camilan dan langganan musik');assert.equal(apiCalls.length,1);assert.equal(calls.length,7);
  let proposal=[...document.querySelectorAll('.transaction-batch-card')].at(-1);assert.equal(proposal.querySelectorAll('.chat-receipt').length,0);assert.ok(proposal.textContent.includes('Langganan musik 1 bulan'));
  await click([...proposal.querySelectorAll('button')].find(b=>b.textContent==='Simpan 2 transaksi'));assert.equal(calls.length,9);
  await submit('tadi aku jajan lagi');proposal=[...document.querySelectorAll('.transaction-batch-card')].at(-1);await click([...proposal.querySelectorAll('button')].find(b=>b.textContent==='Batal'));assert.equal(calls.length,9);
  const language=await server.ssrLoadModule('/src/language.mjs');language.setLanguage('en');
  await submit('buy coffee 5000 and bread 10000');assert.equal(calls.length,11);assert.ok([...document.querySelectorAll('.transaction-batch-card')].at(-1).textContent.includes('2 of 2 transactions saved'));
  assert.ok(document.querySelector('.learning-settings').textContent.includes('Use advanced AI'));
 }finally{
  if(root)await act(async()=>root.unmount());await server.close();dom.window.close();
  for(const [key,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}
 }
});
