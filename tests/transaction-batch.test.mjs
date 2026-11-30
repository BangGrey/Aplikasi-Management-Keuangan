import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseTransactions} from '../src/assistant.mjs';
import {validateIntent} from '../netlify/lib/ai-contract.mjs';
import {newestTransactions,loadTransactions} from '../src/transactions.mjs';
const now=new Date(2026,10,30,12);

test('separate amounts produce separate records while a shared amount stays combined',()=>{
 for(const command of ['beli kopi 5000 dan beli roti 10000','beli kopi 5rb, roti 10rb','beli kopi Rp5.000; roti Rp10.000','beli kopi 5000\nroti 10000']){
  const {transactions}=parseTransactions(command,now);
  assert.deepEqual(transactions.map(({title,amount,type})=>({title,amount,type})),[{title:'Kopi',amount:5000,type:'expense'},{title:'Roti',amount:10000,type:'expense'}],command);
  assert.ok(transactions.every(row=>row.date==='2026-11-30'));
 }
 assert.deepEqual(parseTransactions('beli roti dan susu 15000',now).transactions.map(({title,amount})=>({title,amount})),[{title:'Roti dan susu',amount:15000}]);
 const mixed=parseTransactions('catat pemasukan gaji 5jt dan bonus 1jt lalu beli kopi 5000',now).transactions;
 assert.deepEqual(mixed.map(row=>row.type),['income','income','expense']);
 assert.deepEqual(mixed.map(row=>row.amount),[5000000,1000000,5000]);
 assert.deepEqual(parseTransactions('buy coffee 5000 and bread 10000',now).transactions.map(row=>row.title),['Coffee','Bread']);
});

test('duration and item counts remain in titles and never become payment amounts',()=>{
 const netflix=parseTransactions('langganan netflix 1 bulan 75000',now).transactions[0];
 assert.equal(netflix.title,'Langganan netflix 1 bulan');assert.equal(netflix.amount,75000);assert.equal(netflix.category,'Hiburan');
 const rows=parseTransactions('bayar netflix 1 bulan 75rb dan beli roti 2 bungkus 10000',now).transactions;
 assert.deepEqual(rows.map(row=>row.amount),[75000,10000]);
 assert.equal(rows[0].title,'Netflix 1 bulan');assert.equal(rows[1].title,'Roti 2 bungkus');
 assert.equal(parseTransactions('bayar internet Rp250.000 untuk 1 bulan',now).transactions[0].amount,250000);
});

test('an invalid or uncertain clause rejects the entire batch before any records are returned',()=>{
 for(const command of [
  'beli kopi 5000 dan roti 0','beli kopi 5000 dan roti -10000','beli kopi 5000 dan roti 1,5',
  'beli kopi 5000 dan roti 1000000000001','beli kopi 5000 dan roti USD 10',
  'beli kopi 5000 roti 10000','beli kopi 5000 dan 10000','beli kopi 5000 dan roti 10000 kemarin',
  'jangan beli kopi 5000 dan roti 10000','beli kopi 5000 dan jangan beli roti 10000',
  'kalau beli kopi 5000 dan roti 10000','contoh beli kopi 5000 dan roti 10000',
  'beli kopi 5000 atau roti 10000','beli kopi 5000 dan roti 10000 bulan lalu',
 ]){
  const result=parseTransactions(command,now);assert.ok(result.error,command);assert.equal(result.transactions,undefined,command);
 }
});

test('AI batch validation validates every item and sets dates in the application',()=>{
 const rows=[{type:'expense',title:'Kopi',amount:5000,category:'Makanan'},{type:'expense',title:'Langganan netflix 1 bulan',amount:75000,category:'Hiburan'}];
 const valid=validateIntent({kind:'transactions',transactions:rows},'2026-11-30');
 assert.equal(valid.transactions.length,2);assert.ok(valid.transactions.every(t=>t.date==='2026-11-30'));
 for(const invalid of [null,[],Array(21).fill(rows[0]),[rows[0],{...rows[1],amount:0}],[rows[0],{...rows[1],category:'fake'}],[rows[0],null]])assert.throws(()=>validateIntent({kind:'transactions',transactions:invalid},'2026-11-30'));
});

test('latest creation time wins even for backdated and same-day transactions without mutating data',()=>{
 const rows=[{id:'old',date:'2026-11-30',created_at:'2026-11-30T10:00:00Z'},{id:'recent',date:'2026-11-30',created_at:'2026-11-30T10:01:00Z'},{id:'backdated',date:'2026-11-01',created_at:'2026-11-30T10:02:00Z'}];
 assert.deepEqual(newestTransactions(rows).map(r=>r.id),['backdated','recent','old']);
 assert.equal(rows[0].id,'old');
 assert.deepEqual(newestTransactions([{id:'newest',date:'2026-11-30',created_at:'2026-11-30T10:00:00.123456Z'},{id:'older',date:'2026-11-30',created_at:'2026-11-30T10:00:00.123123Z'}]).map(r=>r.id),['newest','older'],'Supabase microseconds must not be lost');
 assert.deepEqual(newestTransactions([{id:'legacy-1',date:'2026-11-01'},{id:'legacy-2',date:'2026-11-01'},{id:'fresh',date:'2026-10-01',created_at:'2026-11-30T10:02:00Z'}]).map(r=>r.id),['fresh','legacy-2','legacy-1']);
});

test('transactions beyond the Supabase default page are loaded for complete totals and exports',async()=>{
 const source=Array.from({length:1003},(_,i)=>({id:String(i)})),calls=[];
 const builder={select(){return this},eq(key,value){assert.equal(key,'user_id');assert.equal(value,'current-user');return this},order(){return this},async range(start,end){calls.push([start,end]);return {data:source.slice(start,end+1),error:null}}};
 const rows=await loadTransactions({from:table=>{assert.equal(table,'transactions');return builder}},'current-user');
 assert.equal(rows.length,1003);assert.deepEqual(calls,[[0,999],[1000,1999]]);
 await assert.rejects(()=>loadTransactions({from:()=>({...builder,range:async()=>({error:Error('offline')})})},'current-user'),/offline/);
});
