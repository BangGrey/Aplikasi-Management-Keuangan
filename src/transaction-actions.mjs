import {categories,memoryKey} from './learning.mjs';
import {parseExpense} from './assistant.mjs';

const aliases={food:'Makanan','food & drinks':'Makanan','makanan dan minuman':'Makanan',shopping:'Belanja',transport:'Transportasi',bills:'Tagihan',entertainment:'Hiburan',health:'Kesehatan',salary:'Gaji',freelance:'Freelance',other:'Lainnya'};
export const categoryFor=value=>categories.find(category=>category.toLowerCase()===value.trim().toLowerCase())||aliases[value.trim().toLowerCase()];
export function parseTransactionAction(text){
 if(typeof text!=='string')return null;
 let value=text.trim().replace(/^(?:tolong|mohon|please)\s+/i,'');
 if(!/^(?:ubah|ganti|koreksi|perbarui|perbaiki|edit|update|change|set|hapus(?:kan)?|delete|remove)\b/i.test(value))return null;
 const invalid={error:'Sebutkan nama transaksi dan perubahan, misalnya “ubah nominal listrik jadi 150000”, “ubah kategori listrik jadi Tagihan”, atau “hapus transaksi listrik”.'};
 if(value.length>500||/\b(jangan|tidak|bukan|belum|batal|contoh|misal(?:kan)?|kalau|jika|mungkin|semua|seluruh|not|never|without|if|unless|maybe|example|all)\b|n['’]t|\?/i.test(value))return invalid;
 if(/\b(tabungan|emas|akun|memori|savings?|gold|account|memory)\b/i.test(value))return invalid;
 const type=/\b(pengeluaran|expense)\b/i.test(value)?'expense':/\b(pemasukan|income)\b/i.test(value)?'income':null;
 const prefix='(?:(?:dari|from)\\s+)?(?:(?:transaksi|catatan|pengeluaran|pemasukan|transaction|record|expense|income)\\s+)?';
 const deletion=value.match(new RegExp('^(?:hapus(?:kan)?|delete|remove)\\s+'+prefix+'(.+?)\\s*[.!]?$','i'));
 const clean=target=>target.trim().replace(/\s+(?:harganya|nilainya|nominalnya|kategorinya)$/i,'').replace(/^[“”"']+|[“”"']+$/g,'').trim();
 if(deletion){const target=clean(deletion[1]);return target&&target.length<=100?{mutation:{action:'delete',target,type,amount:null,category:null}}:invalid;}
 const edit=value.match(new RegExp('^(?:ubah|ganti|koreksi|perbarui|perbaiki|edit|update|change|set)\\s+(?:(harga|nilai|nominal|jumlah|kategori|amount|price|category)\\s+)?'+prefix+'(.+?)\\s+(?:jadi|menjadi|ke|to|sebesar)\\s+(.+?)\\s*[.!]?$','i'));
 if(!edit)return invalid;
 const target=clean(edit[2]);if(!target||target.length>100)return invalid;
 let amount=null,category=null,tail=edit[3].trim();
 if(/^(kategori|category)$/i.test(edit[1]||''))category=categoryFor(tail);
 else{
  const categoryTail=tail.match(/\s+(?:dan\s+)?(?:kategori|category)\s+(.+)$/i);
  if(categoryTail){category=categoryFor(categoryTail[1]);if(!category)return invalid;tail=tail.slice(0,categoryTail.index).trim();}
  if(!edit[1]&&!categoryTail&&categoryFor(tail))category=categoryFor(tail);
  else{if(!/^(?:(?:rp\.?|IDR)\s*)?-?\d+(?:[.,]\d+)*(?:\s*(?:ribu|juta|rb|jt|k))?(?:\s*rupiah)?$/i.test(tail))return invalid;const parsed=parseExpense('catat placeholder '+tail);if(parsed.error)return invalid;amount=parsed.transaction.amount;}
 }
 if(amount===null&&!category)return invalid;
 return {mutation:{action:'update',target,type,amount,category}};
}

export function matchTransactionTargets(target,rows,type=null){
 const normalize=value=>memoryKey(value).replace(/[^\p{L}\p{N}]+/gu,' ').trim();
 const name=normalize(target),tokens=name.split(' ').filter(Boolean),scoped=rows.filter(row=>!type||row.type===type);
 if(!tokens.length)return [];
 const exact=scoped.filter(row=>normalize(row.title)===name);if(exact.length)return exact;
 return scoped.filter(row=>{const words=new Set(normalize(row.title).split(' '));return tokens.every(token=>words.has(token))});
}

export function transactionSnapshot(row){return {title:row.title,type:row.type,amount:Number(row.amount),category:row.category,date:row.date};}
export async function mutateTransaction(db,request,row){
 const {data,error}=await db.rpc('mutate_assistant_transaction',{request_id:request.id,record_id:row.id,action_value:request.action,expected_snapshot:transactionSnapshot(row),new_amount:request.amount??null,new_category:request.category??null});
 if(error)throw error;return data;
}
