import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {PGlite} from '@electric-sql/pglite';

test('transaction mutation RPC enforces ownership, optimistic checks, durable retries and command-memory isolation',async()=>{
 const db=new PGlite(),a='10000000-0000-4000-8000-000000000001',b='10000000-0000-4000-8000-000000000002',trial='10000000-0000-4000-8000-000000000003';
 const record='20000000-0000-4000-8000-000000000001',foreign='20000000-0000-4000-8000-000000000002',trialRecord='20000000-0000-4000-8000-000000000003',request='30000000-0000-4000-8000-000000000001';
 const snapshot={title:'Listrik',type:'expense',amount:100000,category:'Lainnya',date:'2026-12-01'};
 const auth=async id=>{await db.exec('reset role');await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);await db.exec('set role authenticated')};
 const mutate=(id=request,target=record,action='update',expected=snapshot,amount=150000,category='Tagihan')=>db.query('select mutate_assistant_transaction($1,$2,$3,$4,$5,$6) as result',[id,target,action,expected,amount,category]);
 try{
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated,anon,service_role;`);
  for(const name of ['schema','assistant','learning','premium','trial-premium','assistant-transactions-memory'])await db.exec(await fs.readFile(new URL('../supabase/'+name+'.sql',import.meta.url),'utf8'));
  await db.exec(await fs.readFile(new URL('../supabase/assistant-transactions-memory.sql',import.meta.url),'utf8'));
  await db.query('insert into auth.users values($1),($2),($3)',[a,b,trial]);
  await db.query("update profiles set paid_until=now()+interval '1 month' where id=any($1::uuid[])",[[a,b]]);
  await db.query("insert into transactions(id,user_id,title,type,amount,category,date) values($1,$2,'Listrik','expense',100000,'Lainnya','2026-12-01'),($3,$4,'Listrik','expense',100000,'Lainnya','2026-12-01'),($5,$6,'Listrik','expense',100000,'Lainnya','2026-12-01')",[record,a,foreign,b,trialRecord,trial]);
  await db.query("insert into assistant_command_memory(user_id,command_key,source_text,language,schema_version,intent) values($1,'id|contoh','contoh','id',1,'{}'),($2,'id|contoh','contoh','id',1,'{}')",[a,b]);
  await auth(a);
  assert.deepEqual((await mutate()).rows[0].result,{action:'update',id:record});
  assert.equal(Number((await db.query('select amount from transactions where id=$1',[record])).rows[0].amount),150000);
  assert.equal((await db.query('select category from assistant_memories')).rows[0].category,'Tagihan');
  await Promise.all([mutate(),mutate()]);assert.equal(Number((await db.query('select examples from assistant_memories')).rows[0].examples),1,'idempotent retries must not train the same correction twice');
  await assert.rejects(()=>mutate(request,record,'update',snapshot,160000),/Conflicting/);
  await db.query('update transactions set amount=200000 where id=$1',[record]);await mutate();assert.equal(Number((await db.query('select amount from transactions where id=$1',[record])).rows[0].amount),200000,'retry cannot overwrite a later manual edit');
  await assert.rejects(()=>mutate('30000000-0000-4000-8000-000000000002'),/Transaction changed/);
  for(const amount of [0,-1,.5,1e12+1])await assert.rejects(()=>mutate('30000000-0000-4000-8000-000000000002',record,'update',snapshot,amount),/Invalid/);
  await assert.rejects(()=>mutate('30000000-0000-4000-8000-000000000002',foreign),/Transaction not found/);
  await assert.rejects(()=>mutate('30000000-0000-4000-8000-000000000002',record,'update',snapshot,150000,'fake'),/Invalid/);
  assert.equal((await db.query('select * from assistant_transaction_operations')).rows.length,1,'failed operations roll back their ledger entries');
  const deletion='30000000-0000-4000-8000-000000000003',latest={...snapshot,amount:200000,category:'Tagihan'};
  assert.deepEqual((await mutate(deletion,record,'delete',latest,null,null)).rows[0].result,{action:'delete',id:record});
  await mutate(deletion,record,'delete',latest,null,null);assert.equal((await db.query('select * from transactions where id=$1',[record])).rows.length,0);
  const ledger=(await db.query('select * from assistant_transaction_operations')).rows;assert.equal(ledger.length,2);assert.ok(!JSON.stringify(ledger).includes('Listrik'));assert.ok(ledger.every(row=>!('amount' in row)&&!('category' in row)&&/^[a-f0-9]{32}$/.test(row.request_hash)&&Object.keys(row.result).sort().join(',')==='action,id'));
  assert.equal((await db.query('select * from assistant_command_memory')).rows.length,1);
  await assert.rejects(()=>db.query("insert into assistant_command_memory(user_id,command_key,source_text,language,schema_version,intent) values($1,'bad','bad','id',1,'{}')",[a]),/permission denied/);
  await db.query('delete from assistant_command_memory');assert.equal((await db.query('select * from assistant_command_memory')).rows.length,0);
  await auth(b);assert.equal((await db.query('select * from assistant_command_memory')).rows.length,1);assert.equal((await db.query('select * from assistant_transaction_operations')).rows.length,0);
  await assert.rejects(()=>mutate(deletion,record,'delete',latest,null,null),/Conflicting/);
  await auth(trial);assert.equal((await mutate('30000000-0000-4000-8000-000000000004',trialRecord)).rows[0].result.action,'update');
  await db.exec('reset role');await db.query("update profiles set paid_until=now()-interval '1 day',trial_ends_at=now()-interval '1 day' where id=$1",[a]);await auth(a);await assert.rejects(()=>mutate(),/Premium/);
  await db.exec('reset role;set role anon');await assert.rejects(()=>mutate(),/permission denied/);await assert.rejects(()=>db.query('select * from assistant_command_memory'),/permission denied/);
 }finally{await db.close()}
});
