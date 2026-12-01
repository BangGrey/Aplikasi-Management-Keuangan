import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('bulk recategorization is atomic, owner-scoped, category-filtered and idempotent without changing amounts',async()=>{
 const db=new PGlite(),user='10000000-0000-4000-8000-000000000001',other='10000000-0000-4000-8000-000000000002';
 const ids=Array.from({length:4},(_,i)=>'20000000-0000-4000-8000-'+String(i+1).padStart(12,'0'));
 const names=['Baby care set termo','Bantal menyusui','Handuk bayi','Private record'];
 const changes=ids.slice(0,3).map((record_id,i)=>({record_id,request_id:'30000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),expected_snapshot:{title:names[i],type:'expense',amount:(i+1)*10000,category:'Lainnya',date:'2026-12-01'}}));
 const auth=async id=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated')};
 const apply=(items=changes,target='Belanja',source='Lainnya')=>db.query('select reclassify_assistant_transactions($1,$2,$3) as result',[items,target,source]);
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;`);
  for(const name of ['schema','assistant','learning','premium','trial-premium','assistant-transactions-memory','assistant-bulk-categories'])await db.exec(await fs.readFile(new URL('../supabase/'+name+'.sql',import.meta.url),'utf8'));
  await db.exec(await fs.readFile(new URL('../supabase/assistant-bulk-categories.sql',import.meta.url),'utf8'));
  await db.query('insert into auth.users values($1),($2)',[user,other]);
  await db.query("update profiles set paid_until=now()+interval '1 month'");
  for(let i=0;i<ids.length;i++)await db.query("insert into transactions(id,user_id,title,type,amount,category,date) values($1,$2,$3,'expense',$4,'Lainnya','2026-12-01')",[ids[i],i===3?other:user,names[i],(i+1)*10000]);
  await auth(user);
  const stale=changes.map((row,i)=>i===1?{...row,expected_snapshot:{...row.expected_snapshot,amount:999}}:row);
  await assert.rejects(()=>apply(stale),/Transaction changed/);
  assert.ok((await db.query('select category from transactions')).rows.every(row=>row.category==='Lainnya'));
  assert.equal((await db.query('select * from assistant_transaction_operations')).rows.length,0,'a failure must roll back preceding updates and operation records');
  await assert.rejects(()=>apply([changes[0],{...changes[1],record_id:ids[3]}]),/Transaction not found/);
  assert.equal((await db.query('select * from assistant_transaction_operations')).rows.length,0);
  await assert.rejects(()=>apply([changes[0],changes[0]]),/Duplicate/);
  await assert.rejects(()=>apply(changes,'Belanja','Tagihan'),/Source category changed/);
  await assert.rejects(()=>apply(changes,'fake'),/Invalid category/);
  assert.equal((await apply()).rows[0].result.length,3);
  assert.deepEqual((await db.query('select category,amount from transactions order by id')).rows.map(row=>[row.category,Number(row.amount)]),[['Belanja',10000],['Belanja',20000],['Belanja',30000]]);
  await apply();assert.equal((await db.query('select * from assistant_transaction_operations')).rows.length,3);
  assert.ok((await db.query('select examples from assistant_memories')).rows.every(row=>Number(row.examples)===1));
  await db.query("update transactions set category='Tagihan' where id=$1",[ids[0]]);await apply();assert.equal((await db.query('select category from transactions where id=$1',[ids[0]])).rows[0].category,'Tagihan','retry cannot replace a later manual correction');
  await auth(other);assert.equal((await db.query('select category from transactions')).rows[0].category,'Lainnya');await assert.rejects(()=>apply(),/Conflicting/);
  await db.exec('reset role');await db.query("update profiles set paid_until=now()-interval '1 day',trial_ends_at=now()-interval '1 day' where id=$1",[user]);await auth(user);await assert.rejects(()=>apply(),/Premium/);
  await db.exec('reset role;set role anon');await assert.rejects(()=>apply(),/permission denied/);
 }finally{await db.close()}
});
