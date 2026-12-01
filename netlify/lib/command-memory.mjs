import {commandKey,commandMemoryRecord,replayCommand,COMMAND_MEMORY_VERSION} from '../../src/command-memory.mjs';
export async function readCommandMemory(db,userId,body){
 const key=commandKey(body.text,body.language||'id',body.goalDraft||body.categoryDraft);if(!key)return null;
 try{
  const {data,error}=await db.from('assistant_command_memory').select('intent').eq('user_id',userId).eq('command_key',key).eq('schema_version',COMMAND_MEMORY_VERSION).maybeSingle();
  return !error&&data?replayCommand(data.intent,body.text,body.today):null;
 }catch{return null;}
}
export async function writeCommandMemory(db,userId,body,intent,now=Date.now()){
 const record=commandMemoryRecord(intent,body.text,body.today,body.language||'id',body.goalDraft||body.categoryDraft);if(!record)return false;
 try{const {error}=await db.from('assistant_command_memory').upsert({...record,user_id:userId,updated_at:new Date(now).toISOString()},{onConflict:'user_id,command_key'});return !error;}catch{return false;}
}
