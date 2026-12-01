import baseEnglish from './translations/en.json' with {type:'json'};
import marketingEnglish from './translations/marketing-en.json' with {type:'json'};
import experienceEnglish from './translations/experience-en.json' with {type:'json'};
import basicChatEnglish from './translations/basic-chat-en.json' with {type:'json'};
import authEnglish from './translations/auth-en.json' with {type:'json'};
import navigationEnglish from './translations/navigation-en.json' with {type:'json'};
import paymentEnglish from './translations/payment-en.json' with {type:'json'};
import transactionsEnglish from './translations/transactions-en.json' with {type:'json'};
import transactionActionsEnglish from './translations/transaction-actions-en.json' with {type:'json'};
const english={...baseEnglish,...marketingEnglish,...experienceEnglish,...basicChatEnglish,...authEnglish,...navigationEnglish,...paymentEnglish,...transactionsEnglish,...transactionActionsEnglish};
let language='id';
export const getLanguage=()=>language;
export const getLocale=()=>language==='en'?'en-US':'id-ID';
export function setLanguage(value){language=value==='en'?'en':'id';return language}
export function translate(text,params={},lang=language){
 if(typeof text!=='string')return text;
 const normalized=text.trim();
 const translated=Object.hasOwn(english,text)?english[text]:Object.hasOwn(english,normalized)?english[normalized]:undefined;
 const result=lang==='en'&&translated!==undefined?text.replace(normalized,()=>translated):text;
 return result.replace(/\{(\w+)\}/g,(match,key)=>Object.hasOwn(params,key)?String(params[key]):match);
}
export const tr=translate;
