import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parseBulkCategoryChange,splitTransactionNames,categoryChangeCandidates,restoreCategoryDraft} from '../src/bulk-categories.mjs';
import {validateIntent,validateCategoryDraft} from '../src/ai-intents.mjs';
import {commandMemoryRecord,recallCommand} from '../src/command-memory.mjs';

export const introduction='saya ingin mengubah beberapa kategori transaksi dari yang lainnya menjadi kategori belanja, bisakah kamu ubah daftar nama transaksi berikut dari kategori lainnya menjadi kategori belanja?';
export const followup='berikut daftar nama transaksi yang mau saya ubah kategori nya : Baby care set termo , Bantal menyusui , Handuk bayi';
const names=['Baby care set termo','Bantal menyusui','Handuk bayi'];
test('the reported conversation keeps the source and destination categories across its name-list follow-up',()=>{
 const first=parseBulkCategoryChange(introduction);assert.deepEqual(first,{draft:{category:'Belanja',fromCategory:'Lainnya',type:null},targets:[]});
 assert.deepEqual(parseBulkCategoryChange(followup,first.draft).targets,names);
 assert.deepEqual(parseBulkCategoryChange('Baby care set termo\nBantal menyusui\nHanduk bayi',first.draft).targets,names);
 const recovered=restoreCategoryDraft([{role:'user',text:introduction},{role:'assistant',text:'Silakan sebutkan daftar nama transaksi'},{role:'user',text:followup},{role:'assistant',text:'Konfigurasi penyedia AI belum dapat digunakan.'}]);assert.deepEqual(recovered,first.draft);
 assert.equal(parseBulkCategoryChange('beli kopi 5000',first.draft),null);assert.equal(parseBulkCategoryChange('ubah nominal listrik jadi 100000',first.draft),null);
 for(const unrelated of ['berapa saldo saat ini?','total pengeluaran bulan ini','pengeluaran bulan ini','income this month','buat tabungan rumah target 500 juta','target 750 juta','beli buku kategori novel 50000','update amount electricity to 100000'])assert.equal(parseBulkCategoryChange(unrelated,first.draft),null,unrelated);
 assert.deepEqual(parseBulkCategoryChange('batal',first.draft),{cancel:true});
 assert.equal(restoreCategoryDraft([{role:'user',text:introduction},{role:'user',text:'batal'}]),null);
});

test('category batches parse a full command, preserve quoted compound names and require an explicit destination',()=>{
 assert.deepEqual(parseBulkCategoryChange('ubah kategori Baby care set termo, Bantal menyusui, Handuk bayi dari Lainnya menjadi Belanja').targets,names);
 assert.deepEqual(parseBulkCategoryChange('change categories baby care, nursing pillow from other to shopping').draft,{category:'Belanja',fromCategory:'Lainnya',type:null});
 assert.deepEqual(splitTransactionNames('"Roti dan susu", "Toko, cabang A"; Handuk bayi'),['Roti dan susu','Toko, cabang A','Handuk bayi']);
 assert.deepEqual(splitTransactionNames('Bantal menyusui dan Handuk bayi'),['Bantal menyusui','Handuk bayi']);
 assert.equal(splitTransactionNames('"unclosed'),null);assert.equal(splitTransactionNames(Array(21).fill('Handuk').join(',')),null);
 assert.ok(parseBulkCategoryChange('jangan ubah kategori A,B ke Belanja').error);
 assert.ok(parseBulkCategoryChange('ubah kategori A,B ke kategori tidak-valid').error);
 assert.equal(parseBulkCategoryChange('ubah kategori listrik jadi Tagihan'),null,'single-record commands keep their existing flow');
});

test('candidate selection changes only named records in the source category and leaves fuzzy ambiguity to the user',()=>{
 const change={targets:names,category:'Belanja',fromCategory:'Lainnya',type:null};
 const rows=[{id:'a',title:names[0],category:'Lainnya'},{id:'b',title:names[1],category:'Lainnya'},{id:'c',title:names[2],category:'Tagihan'},{id:'d',title:'Unrelated',category:'Lainnya'},{id:'e',title:names[0],category:'Belanja'}].map(row=>({...row,type:'expense'}));
 const result=categoryChangeCandidates(change,rows);assert.deepEqual(result.selectedIds,['a','b']);assert.deepEqual(result.missing,[names[2]]);assert.ok(!result.candidates.some(row=>['c','d','e'].includes(row.id)));
 const ambiguous=categoryChangeCandidates({...change,targets:['Handuk bayi']},[{id:'1',title:'Handuk bayi biru',category:'Lainnya'},{id:'2',title:'Handuk bayi pink',category:'Lainnya'}]);assert.equal(ambiguous.candidates.length,2);assert.deepEqual(ambiguous.selectedIds,[]);
});

test('AI category batches are bounded, survive command memory, and never cache context-dependent name lists',()=>{
 const raw={kind:'transaction_categories',targets:names,category:'Belanja',source_category:'Lainnya',type:null};
 const result=validateIntent(raw,'2026-12-01');assert.deepEqual(result.change.targets,names);
 for(const fields of [{targets:[]},{targets:Array(21).fill('name')},{targets:[null]},{category:'invalid'},{source_category:'Belanja'},{amount:5000},{title:'cannot mix'}])assert.throws(()=>validateIntent({...raw,...fields},'2026-12-01'));
 assert.throws(()=>validateCategoryDraft({category:'Belanja',fromCategory:'Belanja'}));
 const text='ubah kategori Baby care, Handuk dari Lainnya menjadi Belanja',memory=commandMemoryRecord(result,text,'2026-12-01');assert.deepEqual(recallCommand([memory],text,'2027-01-01').change,result.change);
 assert.equal(commandMemoryRecord(result,followup,'2026-12-01','id',{category:'Belanja',fromCategory:'Lainnya',type:null}),null);
});
