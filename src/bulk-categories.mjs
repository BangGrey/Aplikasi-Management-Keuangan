import {categories,memoryKey} from './learning.mjs';
import {categoryFor,matchTransactionTargets,transactionSnapshot} from './transaction-actions.mjs';
import {parseFinancialQuery} from './assistant.mjs';

export const MAX_CATEGORY_TARGETS=20,MAX_CATEGORY_RECORDS=100;
const categoryNames=[...categories,'makanan dan minuman','food & drinks','shopping','other','food','transport','bills','entertainment','health','salary'].sort((a,b)=>b.length-a.length).join('|');
const targetPattern=new RegExp('\\b(?:jadi|menjadi|ke|to)\\s+(?:(?:kategori|category|the)\\s+)*[“"\']?('+categoryNames+')\\b','gi');
const sourcePattern=new RegExp('\\b(?:dari|from)\\s+(?:(?:yang|kategori|category|the)\\s+)*[“"\']?('+categoryNames+')\\b','i');
const invalid='Sebutkan kategori tujuan dan maksimal 20 nama transaksi, dipisahkan koma atau baris baru.';
const validDraft=value=>value&&categories.includes(value.category)&&(value.fromCategory==null||categories.includes(value.fromCategory))&&value.fromCategory!==value.category&&(value.type==null||['income','expense'].includes(value.type));

export function splitTransactionNames(text){
 const names=[];let part='',quote=null;
 function flush(){const name=part.trim().replace(/^[-•\d]+[.)]\s*|^[-•]\s*/,'').replace(/^(?:dan|and)\s+/i,'').replace(/[.!?]+$/,'').trim();if(name)names.push(name);part='';}
 for(let i=0;i<text.length;i++){
  const char=text[i];
  if(quote){if(char===quote)quote=null;else part+=char;continue;}
  if(char==='"'||char==='“'){quote=char==='“'?'”':'"';continue;}
  if(char==="'"&&!part.trim()){quote="'";continue;}
  const connector=text.slice(i).match(/^\s+(?:dan|and)\s+/i);
  if(connector){flush();i+=connector[0].length-1;continue;}
  if(/[,;\n]/.test(char)){flush();continue;}part+=char;
 }
 if(quote)return null;flush();
 if(names.some(name=>name.length>100)||names.length>MAX_CATEGORY_TARGETS)return null;
 return [...new Map(names.map(name=>[memoryKey(name),name])).values()];
}

export function parseBulkCategoryChange(text,draft=null){
 if(typeof text!=='string'||text.length>500)return null;
 const value=text.trim(),hasContext=validDraft(draft);
 if(hasContext&&/^(?:batal|batalkan|cancel)[.!]?$/i.test(value))return {cancel:true};
 const mentionsCategory=/\b(kategori(?:nya)?|categor(?:y|ies))\b/i.test(value),change=/\b(?:ubah|mengubah|ganti|mengganti|update|change|reclassify|move)\b/i.test(value);
 const listMarker=/\b(?:beberapa|banyak|daftar|berikut|nama.nama|sekaligus|bulk|several|list|these|following)\b/i.test(value)||/[,;\n]/.test(value);
 if(!(mentionsCategory&&change&&listMarker)&&!hasContext)return null;
 if(hasContext&&!(mentionsCategory&&change)&&/^(?:tolong\s+|please\s+)?(?:beli|bayar|catat|tambah|hapus|ubah|ganti|koreksi|perbarui|perbaiki|edit|update|set|buat(?:kan)?|isi|setor|target|buy|pay|record|add|delete|change|create|deposit|save)\b/i.test(value))return null;
 if(hasContext&&!(mentionsCategory&&change)&&(parseFinancialQuery(value)||/^(?:berapa|what|how)\b|\?/i.test(value)))return null;
 if(/\b(jangan|tidak|bukan|contoh|misal(?:kan)?|kalau|jika|not|never|unless|example)\b|n['’]t/i.test(value))return {error:invalid};
 const destinations=[...value.matchAll(targetPattern)],destinationCategories=[...new Set(destinations.map(match=>categoryFor(match[1])))];
 if(destinationCategories.length>1)return {error:invalid};
 const category=destinationCategories[0]||draft?.category,source=value.match(sourcePattern),fromCategory=source?categoryFor(source[1]):draft?.fromCategory??null;
 const type=/\b(pengeluaran|expenses?)\b/i.test(value)?'expense':/\b(pemasukan|income)\b/i.test(value)?'income':draft?.type??null;
 const next={category,fromCategory,type};if(!validDraft(next))return {error:invalid};
 let list='';
 const colon=value.indexOf(':');
 if(colon>=0){list=value.slice(colon+1);const targetInList=[...list.matchAll(targetPattern)][0];if(targetInList)list=list.slice(0,targetInList.index);}
 else if(destinations.length){
  list=value.slice(0,destinations[0].index).replace(sourcePattern,'');
  list=list.replace(/^.*?\b(?:ubah|mengubah|ganti|mengganti|update|change|reclassify|move)\b\s*/i,'');
  list=list.replace(/^(?:(?:beberapa|banyak|daftar|nama|kategori(?:nya)?|transaksi|catatan|berikut|ini|yang|saya|ingin|mau|the|category|categories|transactions?|records?|following|these|several)\b[\s,]*)+/i,'').trim();
 }
 else if(hasContext){list=value.replace(/^(?:berikut(?:\s+ini)?\s+)?(?:(?:daftar|nama|transaksi|yang|mau|saya|ubah|kategori(?:nya)?)\b\s*)+/i,'').trim();}
 if(!list||/^(?:(?:beberapa|banyak|daftar|nama|kategori|transaksi|berikut|ini|yang|nya)\s*)+$/i.test(list))return {draft:next,targets:[]};
 const targets=splitTransactionNames(list);if(!targets?.length)return {error:invalid,draft:next};
 return {draft:next,targets};
}

export function restoreCategoryDraft(messages){
 for(const message of [...messages].reverse()){
  if(message.role!=='user')continue;
  if(/^(?:batal|batalkan|cancel)[.!]?$/i.test(message.text?.trim()||''))return null;
  const parsed=parseBulkCategoryChange(message.text);
  if(parsed?.draft)return parsed.draft;
 }
 return null;
}

export function categoryChangeCandidates(change,rows){
 const candidates=new Map(),selected=new Set(),missing=[],unchanged=[],ambiguous=[];
 const scoped=rows.filter(row=>!change.type||row.type===change.type);
 for(const name of change.targets){
  const matches=matchTransactionTargets(name,scoped),eligible=matches.filter(row=>row.category!==change.category&&(!change.fromCategory||row.category===change.fromCategory));
  if(!eligible.length){(matches.length&&matches.every(row=>row.category===change.category)?unchanged:missing).push(name);continue;}
  const exact=eligible.every(row=>memoryKey(row.title)===memoryKey(name)),autoSelect=exact||eligible.length===1;
  if(!autoSelect)ambiguous.push(name);
  for(const row of eligible){candidates.set(row.id,row);if(autoSelect)selected.add(row.id);}
 }
 return {candidates:[...candidates.values()],selectedIds:[...selected],missing,unchanged,ambiguous};
}

export async function reclassifyTransactions(db,request){
 const rows=request.candidates.filter(row=>request.selectedIds.includes(row.id));
 if(!rows.length||rows.length>MAX_CATEGORY_RECORDS||!categories.includes(request.category))throw Error('Invalid category batch');
 const changes=rows.map(row=>({request_id:request.operationIds[row.id],record_id:row.id,expected_snapshot:transactionSnapshot(row)}));
 const {data,error}=await db.rpc('reclassify_assistant_transactions',{changes,target_category:request.category,source_category:request.fromCategory??null});
 if(error)throw error;return data;
}
