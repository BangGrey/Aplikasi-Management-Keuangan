import {test} from 'node:test';
import assert from 'node:assert/strict';
import {JSDOM} from 'jsdom';
import {createServer} from 'vite';
import React,{act} from 'react';
import {transactionSnapshot} from '../src/transaction-actions.mjs';
import {commandMemoryRecord} from '../src/command-memory.mjs';
import {localDate} from '../src/assistant.mjs';

test('chat asks which transaction, confirms changes/deletion, rejects stale snapshots, and remembers AI commands without extra calls',async()=>{
 const dom=new JSDOM('<div id="root"></div>',{url:'https://tabunganmu.example/'}),previous=new Map();dom.window.HTMLElement.prototype.scrollIntoView=function(){};
 let records=[{id:'first',title:'Listrik',date:'2026-11-01',type:'expense',amount:100000,category:'Lainnya'},{id:'second',title:'Listrik',date:'2026-12-01',type:'expense',amount:120000,category:'Lainnya'}],cloud=[],lostResponse=false,lostCreation=false;
 const operations=new Map(),calls=[],aiCalls=[],creations=[];
 const learnedText='tolong benarkan tagihan listrik sebesar seratus delapan puluh ribu';
 const learnedIntent={kind:'transaction_update',mutation:{action:'update',target:'Listrik',type:'expense',amount:180000,category:null}};
 for(const [key,value] of Object.entries({window:dom.window,document:dom.window.document,navigator:dom.window.navigator,localStorage:dom.window.localStorage,IS_REACT_ACT_ENVIRONMENT:true,confirm:()=>true,fetch:async(...args)=>{aiCalls.push(args);cloud=[{...commandMemoryRecord(learnedIntent,learnedText,localDate()),user_id:'user-a'}];return {ok:true,json:async()=>learnedIntent}}})){
  previous.set(key,Object.getOwnPropertyDescriptor(globalThis,key));Object.defineProperty(globalThis,key,{value,configurable:true,writable:true});
 }
 const db={from:table=>({select(){return this},eq(){return this},maybeSingle:async()=>({data:{name:'Muchi'},error:null}),limit:async()=>({data:table==='assistant_command_memory'?cloud:[],error:null}),delete(){return {eq:async()=>{cloud=[];return {error:null}}}}})};
 const server=await createServer({configFile:false,envFile:false,server:{watch:null}});let root;
 const click=async element=>{assert.ok(element);await act(async()=>element.click())};
 const submit=async text=>{await act(async()=>{const input=document.querySelector('.assistant-input input');Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,'value').set.call(input,text);input.dispatchEvent(new dom.window.Event('input',{bubbles:true}))});await act(async()=>document.querySelector('.assistant-input').dispatchEvent(new dom.window.Event('submit',{bubbles:true,cancelable:true})))};
 const card=()=>[...document.querySelectorAll('.transaction-action-card')].at(-1);
 const choose=async index=>click(card().querySelectorAll('input[type="radio"]')[index]);
 const confirm=()=>click(card().querySelector('.proposal-actions button'));
 try{
  await server.pluginContainer.buildStart({});const {default:Assistant}=await server.ssrLoadModule('/src/Assistant.jsx'),{LanguageProvider}=await server.ssrLoadModule('/src/Language.jsx'),{getTheme}=await server.ssrLoadModule('/src/themes.mjs'),{createRoot}=await import('react-dom/client');
  const props={db,session:{user:{id:'user-a'},access_token:'test-session'},premium:true,active:true,theme:getTheme('mochi-cat'),userName:'user_01',onRead:async()=>records.map(row=>({...row})),onRecord:async row=>{
   creations.push(row);if(!records.some(item=>item.id===row.id))records.push({...row});
   if(row.title==='Roti'&&lostCreation){lostCreation=false;throw Error('Lost creation response');}return {...records.find(item=>item.id===row.id)};
  },onMutate:async(request,row)=>{
   calls.push({id:request.id,recordId:row.id,action:request.action});
   if(!operations.has(request.id)){
    const actual=records.find(item=>item.id===row.id);if(!actual||JSON.stringify(transactionSnapshot(actual))!==JSON.stringify(transactionSnapshot(row)))throw Error('Transaction changed');
    if(request.action==='delete')records=records.filter(item=>item.id!==row.id);else records=records.map(item=>item.id===row.id?{...item,amount:request.amount??item.amount,category:request.category??item.category}:item);
    operations.set(request.id,{action:request.action,id:row.id});
   }
   if(lostResponse){lostResponse=false;throw Error('Response lost after commit');}
   return {...operations.get(request.id),transaction:records.find(item=>item.id===row.id)||null};
  }};
  const mount=async()=>{root=createRoot(document.getElementById('root'));await act(async()=>root.render(React.createElement(LanguageProvider,null,React.createElement(Assistant,props))));await click(document.querySelector('[aria-controls="financial-assistant-panel"]'))};
  await mount();await submit('ubah nominal listrik jadi 150000');assert.equal(calls.length,0);assert.equal(card().querySelectorAll('input[type="radio"]').length,2);assert.ok(card().querySelector('.proposal-actions button').disabled);
  await choose(1);assert.equal(calls.length,0,'choosing a transaction must not apply the edit');await confirm();assert.equal(records[1].amount,150000);assert.equal(records[0].amount,100000);
  await submit('ubah kategori transaksi listrik jadi Tagihan');await choose(1);await confirm();assert.equal(records[1].category,'Tagihan');assert.ok(document.querySelector('.memory-list').textContent.includes('Tagihan'));
  await submit('hapus pengeluaran listrik');await choose(1);lostResponse=true;await confirm();assert.equal(records.length,1);assert.ok(card().textContent.includes('Coba lagi'));
  const deletionId=calls.at(-1).id;await act(async()=>root.unmount());await mount();await confirm();assert.equal(calls.at(-1).id,deletionId);assert.equal(records.length,1);assert.equal(operations.size,3);
  assert.equal(document.querySelectorAll('.transaction-action-card .chat-receipt').length,0,'deleted transactions must not keep an active updated-receipt button');
  await submit('ubah nominal listrik jadi 170000');records[0]={...records[0],amount:115000};await confirm();assert.equal(records[0].amount,115000);assert.ok(document.body.textContent.includes('Transaksi sudah berubah atau dihapus'));
  await submit('hapus transaksi air');assert.ok(document.body.textContent.includes('Saya tidak menemukan transaksi'));assert.equal(records.length,1);
  await click(document.querySelector('.learning-settings input[type="checkbox"]'));await submit(learnedText);assert.equal(aiCalls.length,1);assert.equal(records[0].amount,115000,'AI inference cannot apply a change without confirmation');await confirm();assert.equal(records[0].amount,180000);
  await click(document.querySelector('.learning-settings input[type="checkbox"]'));await submit(learnedText);assert.equal(aiCalls.length,1);assert.ok(document.querySelector('.command-source-status').textContent.includes('Dikenali dari memori'));await confirm();
  await act(async()=>root.unmount());await mount();await submit(learnedText);assert.equal(aiCalls.length,1,'cloud memory survives remounts and keeps AI disabled');assert.ok(document.querySelector('.command-source-status').textContent.includes('Dikenali dari memori'));await confirm();
  await click([...document.querySelectorAll('.command-memory-info button')].find(button=>button.textContent==='Hapus memori perintah'));assert.equal(cloud.length,0);
  await submit(learnedText);assert.equal(aiCalls.length,1,'forgetting while model calls are disabled must not call the provider');assert.ok(document.querySelector('.command-memory-info').textContent.includes('0'));
  // A batch that lost a save response must not recreate a transaction deleted later.
  lostCreation=true;await submit('beli kopi 5000 dan roti 10000');assert.equal(creations.length,2);assert.ok(records.some(row=>row.title==='Roti'));
  await submit('hapus transaksi roti');await confirm();assert.ok(!records.some(row=>row.title==='Roti'));
  const batch=[...document.querySelectorAll('.transaction-batch-card')].at(-1);assert.ok(batch.textContent.includes('Transaksi ini sudah dihapus.'));
  await click([...batch.querySelectorAll('.proposal-actions button')].find(button=>button.textContent==='Coba lagi'));assert.equal(creations.length,2);assert.ok(!records.some(row=>row.title==='Roti'));
  const language=await server.ssrLoadModule('/src/language.mjs');language.setLanguage('en');await submit('change amount transaction Listrik to 190000');assert.ok(card().textContent.includes('Save changes'));await confirm();assert.equal(records.find(row=>row.title==='Listrik').amount,190000);
 }finally{if(root)await act(async()=>root.unmount());await server.close();dom.window.close();for(const [key,descriptor] of previous){if(descriptor)Object.defineProperty(globalThis,key,descriptor);else delete globalThis[key]}}
});
