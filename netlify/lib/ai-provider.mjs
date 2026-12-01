import {schema} from './ai-contract.mjs';

const value=(env,key)=>typeof env[key]==='string'?env[key].trim():'';
// Groq accepts a JSON Schema subset. Keep length limits in validateIntent rather
// than depending on optional array constraints at the provider boundary.
function groqSchema(node){
 if(Array.isArray(node))return node.map(groqSchema);
 if(!node||typeof node!=='object')return node;
 const result=Object.fromEntries(Object.entries(node).filter(([key])=>!['minItems','maxItems'].includes(key)).map(([key,val])=>[key,groqSchema(val)]));
 if(Array.isArray(result.type)&&result.type.includes('array')){const {type,...rest}=result;return {anyOf:type.map(type=>type==='array'?{...rest,type}:{type})};}
 return result;
}
export function getAIConfig(env=process.env){
 const provider=value(env,'AI_PROVIDER').toLowerCase()||(value(env,'GROQ_API_KEY')?'groq':'openai');
 if(!['groq','openai'].includes(provider))throw Error('Unsupported AI provider');
 const keyName=provider==='groq'?'GROQ_API_KEY':'OPENAI_API_KEY';
 return {provider,keyName,apiKey:value(env,keyName),model:value(env,provider==='groq'?'GROQ_MODEL':'OPENAI_MODEL')||(provider==='groq'?'openai/gpt-oss-20b':'gpt-5-mini')};
}

export function createAIRequest(config,{instructions,text}){
 if(config.provider==='groq')return {
  url:'https://api.groq.com/openai/v1/chat/completions',
  payload:{model:config.model,messages:[{role:'system',content:instructions},{role:'user',content:text}],
   reasoning_effort:'low',max_completion_tokens:2000,stream:false,
   response_format:{type:'json_schema',json_schema:{name:'finance_intent',strict:true,schema:groqSchema(schema)}}}
 };
 if(config.provider==='openai')return {
  url:'https://api.openai.com/v1/responses',
  payload:{model:config.model,store:false,reasoning:{effort:'minimal'},max_output_tokens:2000,instructions,input:text,
   text:{format:{type:'json_schema',name:'finance_intent',strict:true,schema}}}
 };
 throw Error('Unsupported AI provider');
}

export function readAIOutput(provider,data){
 let output;
 if(provider==='groq'){
  const choice=data?.choices?.[0];
  if(choice?.finish_reason!=='stop'||choice.message?.refusal||choice.message?.tool_calls?.length)throw Error('Incomplete AI response');
  output=choice.message?.content;
 }else if(provider==='openai'){
  if(data?.status!=='completed')throw Error('Incomplete AI response');
  output=data.output?.filter(item=>item.type==='message').flatMap(item=>item.content||[]).find(item=>item.type==='output_text')?.text;
 }else throw Error('Unsupported AI provider');
 if(typeof output!=='string'||!output.trim())throw Error('Missing AI output');
 return JSON.parse(output);
}
