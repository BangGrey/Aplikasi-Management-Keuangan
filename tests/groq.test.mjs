import {test} from 'node:test';
import assert from 'node:assert/strict';
import {getAIConfig,createAIRequest,readAIOutput} from '../netlify/lib/ai-provider.mjs';
import {createHandler} from '../netlify/functions/assistant-ai.mjs';

const date='2026-12-01',secret='test-groq-secret',config={provider:'groq',apiKey:secret,keyName:'GROQ_API_KEY',model:'openai/gpt-oss-20b'};
const event={httpMethod:'POST',headers:{authorization:'Bearer user-token'},body:JSON.stringify({text:'tolong catat camilan delapan ribu',today:date})};
const transaction={kind:'transaction',type:'expense',title:'Camilan',amount:8000,category:'Makanan'};
function fixture({intent=transaction,status=200,finish='stop',content,refusal,toolCalls,profile={id:'user-a',paid_until:'2026-12-15T00:00:00Z'},allowed=true,configuration=config}={}){
 const calls=[];
 const handler=createHandler({now:()=>Date.parse(date+'T12:00:00Z'),getConfig:()=>configuration,getAdmin:()=>({
  auth:{getUser:async()=>({data:{user:{id:'user-a'}},error:null})},
  rpc:async(name,args)=>{calls.push({quota:name,args});return {data:allowed,error:null}},
  from(table){calls.push({table});return {select(){return this},eq(key,value){calls.push({key,value});return this},order(){return this},single:async()=>({data:profile,error:null}),limit:async()=>({data:table==='assistant_memories'?[{term:'camilan',type:'expense',category:'Makanan'}]:[],error:null})}}
 }),request:async(url,options)=>{
  calls.push({url,headers:options.headers,payload:JSON.parse(options.body)});
  return {ok:status===200,status,json:async()=>{assert.equal(status,200,'Upstream error details must never be read or returned');return {choices:[{finish_reason:finish,message:{content:content===undefined?JSON.stringify(intent):content,refusal,tool_calls:toolCalls}}]}}};
 }});
 return {handler,calls};
}

test('provider configuration selects Groq with its own key and preserves explicit and legacy OpenAI settings',()=>{
 assert.deepEqual(getAIConfig({GROQ_API_KEY:'  example  '}),{...config,apiKey:'example'});
 assert.equal(getAIConfig({AI_PROVIDER:' GROQ ',GROQ_MODEL:' openai/gpt-oss-120b '}).model,'openai/gpt-oss-120b');
 assert.equal(getAIConfig({OPENAI_API_KEY:'legacy'}).provider,'openai');
 const both={GROQ_API_KEY:'groq-key',OPENAI_API_KEY:'openai-key'};
 assert.equal(getAIConfig(both).apiKey,'groq-key');assert.equal(getAIConfig({...both,AI_PROVIDER:'openai'}).apiKey,'openai-key');
 assert.equal(getAIConfig({AI_PROVIDER:'groq',OPENAI_API_KEY:'must-not-reuse'}).apiKey,'');
 assert.throws(()=>getAIConfig({AI_PROVIDER:'https://attacker.invalid'}));
});

test('Groq inference uses strict structured output and validates a proposal without reading financial records',async()=>{
 const {handler,calls}=fixture();
 const response=await handler({...event,body:JSON.stringify({...JSON.parse(event.body),provider:'openai',model:'untrusted',apiKey:'untrusted',transactions:[{title:'private history'}]})});
 assert.equal(response.statusCode,200);assert.equal(JSON.parse(response.body).transaction.date,date);
 const provider=calls.find(c=>c.url);assert.equal(provider.url,'https://api.groq.com/openai/v1/chat/completions');assert.equal(provider.headers.Authorization,'Bearer '+secret);
 const payload=provider.payload;assert.equal(payload.model,'openai/gpt-oss-20b');assert.equal(payload.response_format.type,'json_schema');assert.equal(payload.response_format.json_schema.strict,true);
 assert.equal(payload.messages.length,2);assert.equal(payload.messages[1].content,JSON.parse(event.body).text);assert.ok(payload.messages[0].content.includes('camilan'));
 assert.equal(payload.stream,false);assert.equal(payload.max_completion_tokens,2000);assert.equal(payload.reasoning_effort,'low');assert.equal(payload.store,undefined);
 assert.ok(!JSON.stringify(payload).includes(secret));assert.ok(!JSON.stringify(payload).includes('private history'));
 assert.ok(!calls.some(c=>['transactions','goals','orders'].includes(c.table)));assert.equal(calls.filter(c=>c.quota).length,1);
 assert.ok(!response.body.includes(secret));
});

test('Groq returns multiple transactions, bounded goal drafts, and queries through the existing application contract',async()=>{
 for(const [intent,kind] of [
  [{kind:'transactions',transactions:[{type:'expense',title:'Kopi',amount:5000,category:'Makanan'},{type:'expense',title:'Langganan netflix 1 bulan',amount:75000,category:'Hiburan'}]},'transactions'],
  [{kind:'savings_deposit',title:'Jepang',amount:500000},'savings_deposit'],
  [{kind:'savings_create',title:'Rumah impian',amount:null,initial_saved:500000},'savings_create'],
  [{kind:'query',query_kind:'balance',from:null,to:date},'query'],
 ]){
  const {handler,calls}=fixture({intent});const response=await handler({...event,body:JSON.stringify({...JSON.parse(event.body),language:'en',goalDraft:{title:'Rumah impian',target:null,initialSaved:500000}})});
  assert.equal(response.statusCode,200);assert.equal(JSON.parse(response.body).kind,kind);
  const prompt=calls.find(c=>c.url).payload.messages[0].content;assert.ok(prompt.includes('Bahasa untuk message dan label query: English'));assert.ok(prompt.includes('Rumah impian'));
  assert.ok(!calls.some(c=>['transactions','goals'].includes(c.table)));
 }
});

test('missing Groq credentials, expired Premium, and exhausted account quota stop before inference',async()=>{
 const missing=fixture({configuration:{...config,apiKey:''}}),missingResponse=await missing.handler(event);
 assert.equal(missingResponse.statusCode,503);assert.ok(missingResponse.body.includes('GROQ_API_KEY'));assert.ok(!missing.calls.some(c=>c.url||c.quota));
 const blocked=fixture({profile:{id:'user-a',paid_until:null,trial_ends_at:'2026-11-30T00:00:00Z'}});assert.equal((await blocked.handler(event)).statusCode,403);assert.ok(!blocked.calls.some(c=>c.url||c.quota));
 const trial=fixture({profile:{id:'user-a',paid_until:null,trial_ends_at:'2026-12-02T00:00:00Z'}});assert.equal((await trial.handler(event)).statusCode,200);
 const exhausted=fixture({allowed:false});assert.equal((await exhausted.handler(event)).statusCode,429);assert.ok(!exhausted.calls.some(c=>c.url));
 assert.equal((await trial.handler({...event,headers:{}})).statusCode,401);
});

test('provider quota and configuration errors are clear and never trigger a paid fallback or leak credentials',async()=>{
 for(const [status,expected] of [[429,429],[400,503],[401,503],[403,503],[404,503],[500,502]]){
  const {handler,calls}=fixture({status}),response=await handler(event);assert.equal(response.statusCode,expected);
  const inference=calls.filter(c=>c.url);assert.equal(inference.length,1);assert.ok(inference[0].url.includes('api.groq.com'));assert.ok(!response.body.includes(secret));
  assert.ok(!response.body.includes('user-token'));assert.ok(!response.body.includes('Bearer'));
 }
});

test('truncated, refused, tool-calling, malformed and financially invalid Groq outputs cannot become proposals',async()=>{
 for(const options of [
  {finish:'length'},{finish:'content_filter'},{refusal:'no'},{toolCalls:[{id:'unrequested'}]},
  {content:null},{content:''},{content:'not JSON'},
  {intent:{...transaction,amount:-1}},{intent:{...transaction,amount:1.5}},{intent:{...transaction,category:'fake'}},
  {intent:{kind:'transactions',transactions:[{...transaction},{...transaction,amount:0}]}},
 ]){
  const {handler,calls}=fixture(options),response=await handler(event);assert.equal(response.statusCode,502,JSON.stringify(options));assert.equal(JSON.parse(response.body).transaction,undefined);
  assert.equal(calls.filter(c=>c.url).length,1);assert.ok(!calls.some(c=>['transactions','goals'].includes(c.table)));
 }
});

test('OpenAI uses its existing Responses contract and provider output parsing fails closed',()=>{
 const request=createAIRequest({provider:'openai',model:'gpt-5-mini'},{instructions:'system',text:'message'});
 assert.equal(request.url,'https://api.openai.com/v1/responses');assert.equal(request.payload.store,false);assert.equal(request.payload.text.format.strict,true);assert.equal(request.payload.input,'message');
 assert.throws(()=>readAIOutput('groq',{choices:[]}));assert.throws(()=>readAIOutput('openai',{status:'incomplete'}));
 assert.throws(()=>createAIRequest({provider:'bad'},{}));
});
