import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseTransactionAction,matchTransactionTargets,transactionSnapshot} from '../src/transaction-actions.mjs';
import {validateIntent} from '../src/ai-intents.mjs';
import {commandKey,commandMemoryRecord,recallCommand} from '../src/command-memory.mjs';

test('transaction edits preserve the target name and parse exact IDR amounts and canonical categories',()=>{
 for(const command of ['ubah nominal listrik jadi 150000','ganti harga transaksi listrik menjadi 150rb','ganti harga dari transaksi listrik menjadi 150rb','change amount transaction listrik to 150000']){
  assert.deepEqual(parseTransactionAction(command).mutation,{action:'update',target:'listrik',type:null,amount:150000,category:null},command);
 }
 assert.equal(parseTransactionAction('ubah kategori transaksi listrik jadi Tagihan').mutation.category,'Tagihan');
 assert.equal(parseTransactionAction('change category electricity to bills').mutation.category,'Tagihan');
 assert.deepEqual(parseTransactionAction('ubah transaksi listrik jadi 150000 dan kategori Tagihan').mutation,{action:'update',target:'listrik',type:null,amount:150000,category:'Tagihan'});
 assert.equal(parseTransactionAction('hapus pengeluaran listrik').mutation.type,'expense');
 assert.equal(parseTransactionAction('hapus transaksi "listrik"').mutation.target,'listrik');
 for(const text of ['ubah nominal listrik jadi -1','ubah nominal listrik jadi 0','ubah nominal listrik jadi 1,5','ubah kategori listrik jadi tidak-valid','hapus semua transaksi','hapus tabungan Jepang','ubah nominal listrik jadi USD 5','ubah nominal listrik jadi 150000 dan air'])assert.ok(!parseTransactionAction(text)?.mutation,text);
 assert.equal(parseTransactionAction('beli kopi 5000'),null);
});

test('matching prefers complete names, keeps ambiguity and respects income/expense scope',()=>{
 const rows=[{id:'a',title:'Listrik',type:'expense'},{id:'b',title:'Listrik',type:'income'},{id:'c',title:'Tagihan listrik rumah',type:'expense'},{id:'d',title:'Listrik apartemen',type:'expense'}];
 assert.deepEqual(matchTransactionTargets('listrik',rows).map(row=>row.id),['a','b']);
 assert.deepEqual(matchTransactionTargets('listrik',rows,'expense').map(row=>row.id),['a']);
 assert.deepEqual(matchTransactionTargets('listrik rumah',rows).map(row=>row.id),['c']);
 assert.deepEqual(matchTransactionTargets('istri',rows),[]);
});

test('AI changes never accept invalid amounts, categories or unbounded deletion payloads',()=>{
 const update={kind:'transaction_update',title:'Listrik',amount:150000,category:'Tagihan',type:null};
 assert.equal(validateIntent(update,'2026-12-01').mutation.action,'update');
 for(const override of [{amount:0},{amount:-1},{amount:1.5},{amount:1e12+1},{category:'fake'},{type:'delete'},{title:''},{amount:null,category:null}])assert.throws(()=>validateIntent({...update,...override},'2026-12-01'));
 assert.equal(validateIntent({kind:'transaction_delete',title:'Listrik'},'2026-12-01').mutation.target,'Listrik');
 assert.throws(()=>validateIntent({kind:'transaction_delete',title:'Listrik',amount:100},'2026-12-01'));
});

test('remembered commands retain every name and number, renew transaction dates, and never retain record IDs',()=>{
 const text='tolong catat camilan delapan ribu',intent={kind:'transaction',transaction:{id:'must-not-reuse',title:'Camilan',amount:8000,type:'expense',category:'Makanan',date:'2026-12-01'}};
 const record=commandMemoryRecord(intent,text,'2026-12-01');assert.ok(record);
 const replay=recallCommand([record],' TOLONG  catat camilan delapan ribu ','2026-12-02');
 assert.equal(replay.transaction.date,'2026-12-02');assert.equal(replay.transaction.id,undefined);assert.equal(replay.transaction.amount,8000);
 assert.equal(recallCommand([record],'tolong catat camilan sembilan ribu','2026-12-02'),null);
 assert.equal(recallCommand([record],text,'2026-12-02','en'),null);
 assert.equal(commandKey(text,'id',{title:'unfinished draft'}),null);
 assert.equal(commandMemoryRecord({kind:'reply',message:'generic'},text,'2026-12-01'),null);
 assert.equal(recallCommand([{...record,schema_version:0}],text,'2026-12-01'),null);
 assert.notEqual(commandKey('kopi 5000'),commandKey('kopi -5000'));
});

test('query memory recalculates calendar ranges and never caches balance numbers or unsupported periods',()=>{
 const intent={kind:'query',query:{kind:'expense',from:'2026-12-01',to:'2026-12-31'}},text='pengeluaran bulan ini';
 const record=commandMemoryRecord(intent,text,'2026-12-01');assert.ok(record);
 const replay=recallCommand([record],text,'2027-01-05');assert.equal(replay.query.from,'2027-01-01');assert.equal(replay.query.to,'2027-01-31');
 assert.equal(commandMemoryRecord({...intent,query:{...intent.query,from:'2026-12-10'}},'pengeluaran akhir pekan','2026-12-01'),null);
 assert.equal(commandMemoryRecord(intent,text,'2026-12-01','id',{title:'Rumah',target:null,initialSaved:0}),null);
 const row={title:'Listrik',type:'expense',amount:'50000',category:'Tagihan',date:'2026-12-01',id:'not-in-snapshot'};
 assert.deepEqual(transactionSnapshot(row),{title:'Listrik',type:'expense',amount:50000,category:'Tagihan',date:'2026-12-01'});
});
