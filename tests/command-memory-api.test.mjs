import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHandler} from '../netlify/functions/assistant-ai.mjs';

test('cloud command memory is private, runs before quota/provider configuration, and refreshes dates',async()=>{
 const store=new Map(),calls=[];let user='account-a',day='2026-12-01',enabled=true,allowed=true;
 const intent={kind:'transaction',type:'expense',title:'Camilan',amount:8000,category:'Makanan'};
 const handler=createHandler({now:()=>Date.parse(day+'T12:00:00Z'),getConfig:()=>{if(!enabled)throw Error('no provider');return {provider:'groq',apiKey:'test-only',model:'openai/gpt-oss-20b'}},getAdmin:()=>({
  auth:{getUser:async()=>({data:{user:{id:user}},error:null})},rpc:async()=>{calls.push('quota');return {data:allowed,error:null}},
  from(table){let filters={};return {select(){return this},eq(key,value){filters[key]=value;return this},order(){return this},single:async()=>({data:{id:user,paid_until:'2027-01-01T00:00:00Z'},error:null}),limit:async()=>({data:[],error:null}),maybeSingle:async()=>({data:store.get(filters.user_id+'|'+filters.command_key)?.schema_version===filters.schema_version?store.get(filters.user_id+'|'+filters.command_key):null,error:null}),upsert:async row=>{assert.equal(table,'assistant_command_memory');store.set(row.user_id+'|'+row.command_key,{...row});return {error:null}}}}
 }),request:async()=>{calls.push('provider');return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify(intent)}}]})}}});
 const event=(text='tolong catat camilan delapan ribu',extra={})=>({httpMethod:'POST',headers:{authorization:'Bearer test-session'},body:JSON.stringify({text,today:day,...extra})});
 assert.equal((await handler(event())).statusCode,200);assert.deepEqual(calls,['quota','provider']);assert.equal(store.size,1);
 day='2026-12-02';enabled=false;allowed=false;
 const cached=await handler(event(' TOLONG  catat camilan delapan ribu '));assert.equal(cached.statusCode,200);const result=JSON.parse(cached.body);assert.equal(result.remembered,true);assert.equal(result.transaction.date,day);assert.deepEqual(calls,['quota','provider'],'a cache hit must not consume application quota or call a provider');
 user='account-b';assert.equal((await handler(event())).statusCode,503,'one account cannot reuse another account’s memory');
 user='account-a';assert.equal((await handler(event('tolong catat camilan sembilan ribu'))).statusCode,503,'a different amount is never replaced by a remembered amount');
 assert.equal((await handler(event(undefined,{goalDraft:{title:'Rumah',target:null,initialSaved:0}}))).statusCode,503,'unfinished drafts cannot reuse a context-free answer');
 assert.equal((await handler(event(undefined,{categoryDraft:{category:'Belanja',fromCategory:'Lainnya',type:null}}))).statusCode,503,'a category follow-up cannot reuse a context-free answer');
 store.clear();assert.equal((await handler(event())).statusCode,503,'deleted command memory cannot be replayed by the server');
});

test('invalid remembered output is ignored and ordinary replies are never learned',async()=>{
 let stored,providerCalls=0;
 const handler=createHandler({now:()=>Date.parse('2026-12-01T12:00:00Z'),getConfig:()=>({provider:'groq',apiKey:'test-only',model:'openai/gpt-oss-20b'}),getAdmin:()=>({auth:{getUser:async()=>({data:{user:{id:'a'}},error:null})},rpc:async()=>({data:true,error:null}),from(){return {select(){return this},eq(){return this},order(){return this},single:async()=>({data:{id:'a',paid_until:'2027-01-01T00:00:00Z'},error:null}),limit:async()=>({data:[],error:null}),maybeSingle:async()=>({data:{intent:{kind:'transaction',transaction:{type:'expense',title:'Wrong',amount:-1,category:'Makanan'}}},error:null}),upsert:async row=>{stored=row;return {error:null}}}}}),request:async()=>{providerCalls++;return {ok:true,json:async()=>({choices:[{finish_reason:'stop',message:{content:JSON.stringify({kind:'reply',message:'Sebutkan transaksi yang ingin dicatat.'})}}]})}}});
 const response=await handler({httpMethod:'POST',headers:{authorization:'Bearer test-session'},body:JSON.stringify({text:'tolong bantu',today:'2026-12-01'})});
 assert.equal(response.statusCode,200);assert.equal(providerCalls,1);assert.equal(stored,undefined);
});
