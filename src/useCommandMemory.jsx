import {useEffect,useState} from 'react';
import {commandMemoryRecord,recallCommand,COMMAND_MEMORY_VERSION} from './command-memory.mjs';
import {getLanguage,tr} from './language.mjs';
import {localDate} from './assistant.mjs';
function read(key){try{const rows=JSON.parse(localStorage.getItem(key));return Array.isArray(rows)?rows.filter(row=>row.schema_version===COMMAND_MEMORY_VERSION):[]}catch{return []}}
export default function useCommandMemory(db,session){
 const key='tabunganmu-command-memory-'+(session?.user.id||'demo');
 const [records,setRecords]=useState(()=>read(key)),[error,setError]=useState('');
 useEffect(()=>{try{localStorage.setItem(key,JSON.stringify(records.slice(-200)))}catch{}},[records,key]);
 useEffect(()=>{let alive=true;if(session)db.from('assistant_command_memory').select('command_key,source_text,language,schema_version,intent').eq('user_id',session.user.id).limit(1000).then(({data,error})=>{
  if(!alive)return;if(error)setError('Memori perintah belum tersinkron. Jalankan assistant-transactions-memory.sql; memori browser tetap tersedia.');
  else setRecords(data.filter(row=>row.schema_version===COMMAND_MEMORY_VERSION));
 }).catch(()=>{if(alive)setError('Memori perintah belum dapat dimuat. Periksa koneksi.');});return()=>{alive=false}},[db,session?.user.id]);
 function remember(intent,text,draft){const record=commandMemoryRecord(intent,text,localDate(),getLanguage(),draft);if(record)setRecords(rows=>[...rows.filter(row=>row.command_key!==record.command_key),record]);}
 async function forget(){if(session){const {error}=await db.from('assistant_command_memory').delete().eq('user_id',session.user.id);if(error)throw Error(tr('Memori perintah belum dapat dihapus. Periksa koneksi dan migrasi.'));}setRecords([]);localStorage.removeItem(key);}
 return {records,error,remember,forget,recall:(text,draft)=>recallCommand(records,text,localDate(),getLanguage(),draft)};
}
