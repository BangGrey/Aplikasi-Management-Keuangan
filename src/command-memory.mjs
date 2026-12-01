import {validateIntent} from './ai-intents.mjs';
import {parsePeriod} from './assistant.mjs';
export const COMMAND_MEMORY_VERSION=1;
export function commandKey(text,language='id',draft=null){
 if(draft||typeof text!=='string'||!['id','en'].includes(language))return null;
 if(/\b(jangan|tidak|bukan|belum|batal|contoh|misal(?:kan)?|kalau|jika|mungkin|seandainya|not|never|without|if|unless|maybe|example)\b|n['’]t/i.test(text))return null;
 const normalized=text.normalize('NFKC').toLowerCase().trim().replace(/\s+/g,' ');
 return normalized&&normalized.length<=500?language+'|'+normalized:null;
}
export function replayCommand(intent,text,today){
 try{
  const kind=intent?.kind;
  if(kind==='transaction')return validateIntent({...intent.transaction,kind},today);
  if(kind==='transactions')return validateIntent({kind,transactions:intent.transactions},today);
  if(kind==='transaction_categories')return validateIntent({kind,targets:intent.change.targets,category:intent.change.category,source_category:intent.change.fromCategory,type:intent.change.type},today);
  if(['transaction_update','transaction_delete'].includes(kind))return validateIntent({kind,title:intent.mutation.target,type:intent.mutation.type,amount:intent.mutation.amount,category:intent.mutation.category},today);
  if(kind==='savings_deposit')return validateIntent({kind,title:intent.deposit.target,amount:intent.deposit.amount},today);
  if(kind==='savings_create')return validateIntent({kind,title:intent.goal.title,amount:intent.goal.target,initial_saved:intent.goal.initialSaved},today);
  if(kind==='query'){
   const period=parsePeriod(text,new Date(today+'T12:00:00'),intent.query.kind==='balance');if(period.error)return null;
   return validateIntent({kind,query_kind:intent.query.kind,from:period.from,to:period.to},today);
  }
 }catch{}
 return null;
}
export function commandMemoryRecord(intent,text,today,language='id',draft=null){
 const key=commandKey(text,language,draft),replayed=key&&replayCommand(intent,text,today);
 if(!replayed)return null;
 // Natural periods the deterministic parser cannot reproduce are not cached.
 if(intent.kind==='query'&&(intent.query.from!==replayed.query.from||intent.query.to!==replayed.query.to))return null;
 return {command_key:key,source_text:text.trim(),language,schema_version:COMMAND_MEMORY_VERSION,intent:replayed};
}
export function recallCommand(records,text,today,language='id',draft=null){
 const key=commandKey(text,language,draft);if(!key)return null;
 const record=records.find(row=>row.command_key===key&&row.schema_version===COMMAND_MEMORY_VERSION);
 return record?replayCommand(record.intent,text,today):null;
}
