import { useLanguage } from "./Language.jsx";import { tr, getLanguage } from "./language.mjs";import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import AssistantCompanion, { useAssistantPanel } from './AssistantCompanion.jsx';
import { Bot, Send, X, ReceiptText, Settings2, Crown, PiggyBank } from 'lucide-react';
import { parseName, parseTransactions, parseFinancialQuery, summarizeTransactions, rupiah, localDate } from './assistant.mjs';
import { applyMemory } from './learning.mjs';
import useLearning from './useLearning.jsx';
import TeachForm from './TeachForm.jsx';
import { CharacterSticker } from './CharacterDecorations.jsx';
import { parseSavingsDeposit, matchSavingsGoals } from './savings-assistant.mjs';
import { parseGoalCreation,validateGoalDraft } from './savings-goals.mjs';
import GoalCreationCard from './GoalCreationCard.jsx';
import ChatBubble,{AssistantAvatar} from './ChatBubble.jsx';
import {basicChatReply} from './basic-chat.mjs';
import TransactionBatchCard from './TransactionBatchCard.jsx';
import './savings-assistant.css';
import {parseTransactionAction,matchTransactionTargets} from './transaction-actions.mjs';
import TransactionActionCard from './TransactionActionCard.jsx';
import useCommandMemory from './useCommandMemory.jsx';
import {parseBulkCategoryChange,restoreCategoryDraft,categoryChangeCandidates,MAX_CATEGORY_RECORDS} from './bulk-categories.mjs';
import {validateCategoryDraft} from './ai-intents.mjs';
import BulkCategoryCard from './BulkCategoryCard.jsx';
const introduction = 'Halo! Saya asisten keuangan kamu. Kamu ingin menamai saya sebagai apa?';
function stored(key, fallback) {try {return JSON.parse(localStorage.getItem(key)) ?? fallback;} catch {return fallback;}}
export default function PremiumAssistant(props) {useLanguage();
  return props.premium ? <Assistant {...props} active={true} /> : <LockedAssistant onSubscribe={props.onSubscribe} theme={props.theme} />;
}
function LockedAssistant({ onSubscribe, theme }) {useLanguage();
  const [opened, setOpened] = useState(false);
  useAssistantPanel(opened, setOpened);
  return <><AssistantCompanion theme={theme} opened={opened} premium={false} onToggle={() => setOpened(!opened)} />{opened && createPortal(<section id="financial-assistant-panel" className="assistant-chat companion-panel assistant-locked" aria-label={tr("Asisten khusus premium")}><button className="close" aria-label={tr("Tutup")} onClick={() => setOpened(false)}><X size={20} /></button><span className="premium-lock-icon"><Crown size={32} /></span><h2>{tr("Teman keuangan")}<br />{tr("khusus Premium.")}</h2><p>{tr("Catat lewat chat, tanyakan saldo, dan ajari asisten kebiasaanmu dengan Premium atau trial aktif.")}</p><p>{tr("Asisten terbuka selama trial Premium atau langganan masih aktif.")}</p><button className="primary" onClick={() => {setOpened(false);onSubscribe();}}>{tr("Buka dengan Premium")}</button></section>, document.body)}</>;
}
function Assistant({ db, session, active, onRecord, onRead, onMutate, onReclassify, onCorrect, onReceipt, onSubscribe, onLoadGoals, onDeposit, onCreateGoal, theme,userName,userAvatar }) {useLanguage();
  const key = `kantong-assistant-${session?.user.id || 'demo'}`;
  const [opened, setOpened] = useState(false),[name, setName] = useState(''),[messages, setMessages] = useState(() => stored(key + '-chat', [])),[input, setInput] = useState(''),[busy, setBusy] = useState(false),[loading, setLoading] = useState(true),[renaming, setRenaming] = useState(false),[loadError, setLoadError] = useState('');
  useAssistantPanel(opened, setOpened);
  const lock = useRef(false),pending = useRef(null),end = useRef(null);
  const learning = useLearning(db, session, onCorrect);
  const commandMemory=useCommandMemory(db,session);
  const [commandSource,setCommandSource]=useState('');
  const [categoryDraft,setCategoryDraft]=useState(()=>{try{const saved=localStorage.getItem(key+'-category-draft');return saved!==null?validateCategoryDraft(JSON.parse(saved)):restoreCategoryDraft(messages)}catch{return null}});
  useEffect(()=>{localStorage.setItem(key+'-category-draft',JSON.stringify(categoryDraft))},[categoryDraft,key]);
  const [aiEnabled, setAiEnabled] = useState(() => stored(key + '-ai-enabled-providers-v2', false));
  const [goalDraft,setGoalDraft]=useState(()=>{const d=stored(key+'-goal-draft',null);return d&&typeof d.title==='string'&&typeof d.id==='string'&&(d.target===null||Number.isSafeInteger(d.target)&&d.target>0)&&Number.isSafeInteger(d.initialSaved)&&d.initialSaved>=0?d:null});
  useEffect(()=>{if(goalDraft)localStorage.setItem(key+'-goal-draft',JSON.stringify(goalDraft));else localStorage.removeItem(key+'-goal-draft')},[goalDraft,key]);
  useEffect(() => {localStorage.setItem(key + '-ai-enabled-providers-v2', JSON.stringify(aiEnabled));}, [aiEnabled, key]);
  useEffect(() => {let alive = true;(async () => {try {let value = stored(key + '-name', '');if (session) {const { data, error } = await db.from('assistant_preferences').select('name').eq('user_id', session.user.id).maybeSingle();if (error) throw error;value = data?.name || '';}if (alive) setName(value);} catch {if (alive) setLoadError('Nama asisten belum bisa dimuat. Periksa koneksi dan jalankan migrasi assistant.sql.');} finally {if (alive) setLoading(false);}})();return () => {alive = false;};}, []);
  useEffect(() => {localStorage.setItem(key + '-chat', JSON.stringify(messages.slice(-60)));}, [messages, key]);
  useEffect(() => {end.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });}, [messages, busy, opened]);
  const say = (text) => setMessages((m) => [...m, { role: 'assistant', text:tr(text) }]);
  async function applyAIIntent(result,text){
    if(result.kind==='transaction_categories'){await startCategoryBatch(result.change,text);return;}
    if(result.kind==='transaction_update'||result.kind==='transaction_delete'){await startTransactionAction(result.mutation,text);return;}
    if(result.kind==='query'){say(summarizeTransactions(await onRead(result.query),result.query));return;}
    if(result.kind==='savings_deposit'){await startSavings(result.deposit,text,true);return;}
    if(result.kind==='savings_create'){stageGoal(result.goal);return;}
    if(result.kind==='transactions'){await startTransactionBatch(result.transactions,text,true);return;}
    if(result.kind==='transaction'){
      const proposal=applyMemory({...result.transaction,id:crypto.randomUUID()},learning.memories,learning.knowledge);
      setMessages(rows=>[...rows,{role:'assistant',text:tr('Saya memahami {type} {title}: {amount} ({category}). Periksa sebelum disimpan.',{type:tr(proposal.type==='income'?'Pemasukan':'Pengeluaran').toLowerCase(),title:proposal.title,amount:rupiah(proposal.amount),category:tr(proposal.category)}),proposal}]);return;
    }
    say(result.message);
  }
  async function askAI(text,fallback='AI belum tersedia.'){
    const remembered=commandMemory.recall(text,goalDraft||categoryDraft);
    if(remembered){setCommandSource('memory');await applyAIIntent(remembered,text);return;}
    if(!aiEnabled){say(tr(fallback));return;}
    if(!session){say(tr('AI lanjutan tersedia setelah masuk ke akun. Mode demo tetap mendukung perintah sederhana dan memori kategori lokal.'));return;}
    const response=await fetch('/.netlify/functions/assistant-ai',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+session.access_token},body:JSON.stringify({text,today:localDate(),language:getLanguage(),categoryDraft,goalDraft:goalDraft?{title:goalDraft.title,target:goalDraft.target,initialSaved:goalDraft.initialSaved}:null})});
    const result=await response.json();if(!response.ok){say(result.error||tr('AI belum tersedia.'));return;}
    commandMemory.remember(result,text,goalDraft||categoryDraft);setCommandSource(result.remembered?'memory':'model');
    await applyAIIntent(result,text);
  }
  async function startCategoryBatch(change,sourceText){
    const pendingCategory=messages.find(m=>m.categoryBatch?.sourceText===sourceText&&!m.categoryBatch.done&&!m.dismissed);
    if(pendingCategory){const old=pendingCategory.categoryBatch;if(old.attempted||old.category===change.category&&old.fromCategory===change.fromCategory&&old.type===change.type){say(tr('Permintaan ini masih menunggu. Gunakan kartu sebelumnya untuk melanjutkan.'));return;}setMessages(rows=>rows.map(m=>m===pendingCategory?{...m,dismissed:true}:m));}
    const rows=await onRead({from:null,to:'9999-12-31'}),matches=categoryChangeCandidates(change,rows);
    if(!matches.candidates.length){say(tr('Tidak ada transaksi yang cocok pada kategori sumber. Periksa nama atau kategori asal.'));return;}
    if(matches.candidates.length>MAX_CATEGORY_RECORDS){say(tr('Daftar cocok dengan lebih dari 100 transaksi. Persempit daftar nama terlebih dahulu.'));return;}
    const categoryBatch={...change,...matches,id:crypto.randomUUID(),sourceText,operationIds:Object.fromEntries(matches.candidates.map(row=>[row.id,crypto.randomUUID()])),attempted:false,done:false};
    setCategoryDraft(null);setMessages(rows=>[...rows,{role:'assistant',text:tr('Periksa daftar berikut. Hanya transaksi yang dicentang akan diubah; nominal tetap sama.'),categoryBatch}]);
  }
  function toggleCategoryRecord(id,recordId){setMessages(rows=>rows.map(m=>m.categoryBatch?.id===id&&!m.categoryBatch.attempted?{...m,categoryBatch:{...m.categoryBatch,selectedIds:m.categoryBatch.selectedIds.includes(recordId)?m.categoryBatch.selectedIds.filter(value=>value!==recordId):[...m.categoryBatch.selectedIds,recordId]}}:m));}
  function cancelCategoryBatch(id){setMessages(rows=>rows.map(m=>m.categoryBatch?.id===id&&!m.categoryBatch.attempted?{...m,dismissed:true,text:tr('Perubahan transaksi dibatalkan.')}:m));}
  async function acceptCategoryBatch(id){
    const message=messages.find(m=>m.categoryBatch?.id===id),request=message?.categoryBatch;
    if(lock.current||!active||!request||request.done||message.dismissed||!request.selectedIds.length)return;
    lock.current=true;setBusy(true);setMessages(rows=>rows.map(m=>m===message?{...m,categoryBatch:{...request,attempted:true},text:tr('Sedang memperbarui kategori transaksi…')}:m));
    try{
      const result=await onReclassify(request);for(const row of result.transactions)learning.acceptCorrection(row);
      setMessages(rows=>rows.map(m=>{
        if(m.categoryBatch?.id===id)return {...m,categoryBatch:{...request,attempted:true,done:true},text:tr('{count} transaksi sudah dipindahkan ke kategori {category}. Nominal tidak berubah.',{count:result.ids.length,category:tr(request.category)})};
        const update=row=>result.transactions.find(latest=>latest.id===row?.id)||row;
        if(m.transaction)return {...m,transaction:update(m.transaction)};
        if(m.batch)return {...m,batch:{...m.batch,items:m.batch.items.map(update),saved:m.batch.saved.map(update)}};
        if(m.actionRequest?.done&&m.actionRequest.result?.transaction)return {...m,actionRequest:{...m.actionRequest,result:{...m.actionRequest.result,transaction:update(m.actionRequest.result.transaction)}}};
        return m;
      }));
    }catch(error){const changed=/Transaction changed|Transaction not found|Source category changed/.test(error.message||'');setMessages(rows=>rows.map(m=>m.categoryBatch?.id===id?{...m,dismissed:changed,text:tr(changed?'Transaksi sudah berubah atau dihapus. Kirim ulang perintah agar saya membaca data terbaru.':'Perubahan kategori belum dapat dikonfirmasi. Gunakan Coba lagi pada kartu yang sama. Pastikan migrasi kategori massal sudah dijalankan.')}:m));}
    finally{lock.current=false;setBusy(false);}
  }
  async function startTransactionAction(mutation,sourceText){
    if(messages.some(m=>m.actionRequest?.sourceText===sourceText&&!m.actionRequest.done&&!m.dismissed)){say(tr('Permintaan ini masih menunggu. Gunakan kartu sebelumnya untuk melanjutkan.'));return;}
    const rows=await onRead({from:null,to:'9999-12-31'}),candidates=matchTransactionTargets(mutation.target,rows,mutation.type);
    if(!candidates.length){say(tr('Saya tidak menemukan transaksi bernama “{title}”. Sebutkan nama yang lebih lengkap.',{title:mutation.target}));return;}
    const actionRequest={...mutation,id:crypto.randomUUID(),sourceText,candidates,selectedId:candidates.length===1?candidates[0].id:null,attempted:false,done:false};
    setMessages(rows=>[...rows,{role:'assistant',text:tr(candidates.length>1?'Ada beberapa transaksi yang cocok. Pilih satu, lalu periksa perubahan sebelum mengonfirmasi.':'Periksa transaksi berikut sebelum mengubah atau menghapusnya.'),actionRequest}]);
  }
  function selectTransactionAction(id,selectedId){setMessages(rows=>rows.map(m=>m.actionRequest?.id===id&&!m.actionRequest.attempted?{...m,actionRequest:{...m.actionRequest,selectedId}}:m));}
  function cancelTransactionAction(id){setMessages(rows=>rows.map(m=>m.actionRequest?.id===id&&!m.actionRequest.attempted?{...m,dismissed:true,text:tr('Perubahan transaksi dibatalkan.')}:m));}
  async function acceptTransactionAction(id){
    const message=messages.find(m=>m.actionRequest?.id===id),request=message?.actionRequest;
    if(lock.current||!active||!request||request.done||message.dismissed)return;
    const selected=request.candidates.find(row=>row.id===request.selectedId);if(!selected)return;
    lock.current=true;setBusy(true);
    setMessages(rows=>rows.map(m=>m===message?{...m,actionRequest:{...request,attempted:true},text:tr('Sedang memperbarui transaksi…')}:m));
    try{
      const result=await onMutate(request,selected);
      if(request.category!==null&&result.transaction)learning.acceptCorrection(result.transaction);
      setMessages(rows=>rows.map(m=>{
        if(m.actionRequest?.id===id)return {...m,actionRequest:{...request,attempted:true,done:true,result},text:tr(request.action==='delete'?'Transaksi “{title}” sudah dihapus. Saldo dan ringkasan diperbarui.':'Transaksi “{title}” sudah diperbarui. Saldo dan ringkasan diperbarui.',{title:selected.title})};
        if(m.transaction?.id===selected.id)return {...m,transaction:result.transaction||undefined,transactionRemoved:!result.transaction};
        if(m.actionRequest?.done&&m.actionRequest.result?.id===selected.id)return {...m,actionRequest:{...m.actionRequest,result:{...m.actionRequest.result,transaction:result.transaction||null}}};
        if(m.proposal?.id===selected.id)return {...m,proposal:undefined,transaction:result.transaction||undefined,transactionRemoved:!result.transaction,dismissed:!result.transaction};
        if(m.batch?.items.some(item=>item.id===selected.id))return {...m,batch:{...m.batch,items:m.batch.items.map(item=>item.id===selected.id&&result.transaction?result.transaction:item),saved:m.batch.saved.flatMap(item=>item.id===selected.id?(result.transaction?[result.transaction]:[]):[item]),deletedIds:result.transaction?m.batch.deletedIds:[...new Set([...(m.batch.deletedIds||[]),selected.id])]}};
        return m;
      }));
    }catch(error){
      const changed=/Transaction changed|Transaction not found/.test(error.message||'');
      setMessages(rows=>rows.map(m=>m.actionRequest?.id===id?{...m,dismissed:changed,text:tr(changed?'Transaksi sudah berubah atau dihapus. Kirim ulang perintah agar saya membaca data terbaru.':'Perubahan belum dapat dikonfirmasi. Gunakan Coba lagi pada kartu ini agar operasi yang sama tidak dijalankan dua kali.')}:m));
    }finally{lock.current=false;setBusy(false);}
  }
  async function forgetCommands(){
    if(lock.current||!confirm(tr('Hapus seluruh memori perintah pribadi? Catatan transaksi tetap tersimpan.')))return;
    lock.current=true;setBusy(true);try{await commandMemory.forget();say(tr('Memori perintah pribadi sudah dihapus.'));}catch(error){say(error.message);}finally{lock.current=false;setBusy(false);}
  }
  function cancelGoal(id=goalDraft?.id){
    setGoalDraft(null);setMessages(rows=>rows.map(m=>m.creation?.id===id&&!m.creation.attempted?{...m,dismissed:true,text:tr('Pembuatan tabungan dibatalkan.')}:m));
  }
  function stageGoal(partial){
    const draft={id:goalDraft?.id||crypto.randomUUID(),title:partial.title??goalDraft?.title??'',target:partial.target??goalDraft?.target??null,initialSaved:partial.initialSaved??goalDraft?.initialSaved??0};
    setGoalDraft(draft);
    // Edits replace an unsubmitted preview; attempted requests are immutable for safe retry.
    setMessages(rows=>rows.map(m=>m.creation?.id===draft.id&&!m.creation.attempted?{...m,dismissed:true}:m));
    if(!draft.title){say(tr('Apa nama target tabungan barumu?'));return;}
    if(draft.target===null){say(tr('Saya siapkan tabungan “{title}” dengan tabungan awal {initial}. Berapa total target dana yang ingin kamu kumpulkan? Contoh: “target 500 juta”.',{title:draft.title,initial:rupiah(draft.initialSaved)}));return;}
    if(!validateGoalDraft(draft)){say(tr('Nominal tabungan harus rupiah bulat, target lebih dari 0, saldo awal minimal 0, dan masing-masing maksimal Rp1 triliun.'));return;}
    setMessages(rows=>[...rows,{role:'assistant',text:tr('Periksa rencana tabungan berikut. Tekan Buat tabungan ini untuk menyimpan, atau tulis koreksi target dan tabungan awal.'),creation:draft}]);
  }
  async function acceptGoal(id){
    const message=messages.find(m=>m.creation?.id===id&&!m.dismissed&&!m.creationSaved);if(lock.current||!active||!message)return;
    const request=message.creation;
    lock.current=true;setBusy(true);if(goalDraft?.id===id)setGoalDraft(null);
    setMessages(rows=>rows.map(m=>m===message?{...m,creation:{...request,attempted:true},text:tr('Sedang membuat tabungan…')}:m));
    try{
      const saved=await onCreateGoal(request);
      setMessages(rows=>rows.map(m=>m.creation?.id===id&&!m.dismissed?{...m,creationSaved:true,text:tr('Tabungan “{title}” berhasil dibuat. Target {target}, total terkumpul saat ini {saved}.',{title:saved.title,target:rupiah(saved.target),saved:rupiah(saved.saved)})}:m));
    }catch(error){setMessages(rows=>rows.map(m=>m.creation?.id===id&&!m.dismissed?{...m,dismissed:error.message==='Created goal no longer exists',text:tr(error.message==='Created goal no longer exists'?'Tabungan yang dibuat sebelumnya sudah dihapus. Percobaan ulang tidak membuatnya kembali.':'Pembuatan tabungan belum dapat dikonfirmasi. Periksa koneksi dan konfigurasi, lalu tekan Coba lagi pada kartu yang sama agar tidak membuat duplikat.')}:m))}
    finally{lock.current=false;setBusy(false)}
  }
  async function commitSavings(request,goal) {
    setMessages(rows=>rows.map(m=>m.savings?.id===request.id?{...m,savings:{...m.savings,selectedGoalId:goal.id,attempted:true},text:tr('Sedang menambahkan tabungan…')}:m));
    try {
      const saved=await onDeposit({id:request.id,goalId:goal.id,amount:request.amount});
      setMessages(rows=>rows.map(m=>m.savings?.id===request.id?{...m,savingsSaved:true,text:tr('Saya menambahkan {amount} ke tabungan “{title}”. Total terkumpul sekarang {saved} dari target {target}.',{amount:rupiah(request.amount),title:saved.title,saved:rupiah(saved.saved),target:rupiah(saved.target)})}:m));
    }catch(error){
      setMessages(rows=>rows.map(m=>m.savings?.id===request.id?{...m,text:tr(error.message==='Goal not found'?'Target tabungan sudah tidak tersedia. Periksa halaman Tabungan.':'Penambahan tabungan belum dapat dikonfirmasi. Periksa koneksi dan konfigurasi, lalu gunakan tombol Coba lagi pada pesan ini agar tidak tercatat dua kali.'),dismissed:error.message==='Goal not found'}:m));
    }
  }
  async function startSavings(deposit,sourceText,confirmFirst=false) {
    if(messages.some(m=>m.savings?.sourceText===sourceText&&!m.savingsSaved&&!m.dismissed)){say(tr('Permintaan tabungan ini masih menunggu. Gunakan pilihan target atau tombol Coba lagi pada pesan sebelumnya.'));return;}
    const matches=matchSavingsGoals(deposit.target,await onLoadGoals());
    if(!matches.length){say(tr('Saya belum menemukan target tabungan yang cocok dengan “{target}”. Sebutkan nama yang lebih lengkap atau buat target terlebih dahulu di menu Tabungan.',{target:deposit.target}));return;}
    const request={...deposit,id:crypto.randomUUID(),sourceText,candidates:matches.map(g=>({id:g.id,title:g.title}))};
    setMessages(rows=>[...rows,{role:'assistant',text:tr(matches.length>1?'Ada beberapa target yang cocok. Pilih tabungan untuk menerima {amount}.':'Tambahkan {amount} ke target berikut?',{amount:rupiah(deposit.amount)}),savings:request}]);
    if(matches.length===1&&!confirmFirst)await commitSavings(request,matches[0]);
  }
  async function acceptSavings(id,goalId) {
    const message=messages.find(m=>m.savings?.id===id),request=message?.savings;
    if(lock.current||!active||!request||message.savingsSaved||message.dismissed||request.attempted&&request.selectedGoalId!==goalId)return;
    const goal=request.candidates.find(g=>g.id===goalId);if(!goal)return;
    lock.current=true;setBusy(true);try{await commitSavings(request,goal)}finally{lock.current=false;setBusy(false)}
  }
  async function accept(index) {
    if (lock.current || !active) return;const proposal = messages[index]?.proposal;if (!proposal || messages[index].transaction || messages[index].dismissed) return;
    lock.current = true;setBusy(true);try {const saved = await onRecord(proposal);setMessages((m) => m.map((r, i) => i === index ? { role: 'assistant', text: tr('{title} sudah dicatat: {amount}.', {title:saved.title,amount:rupiah(saved.amount)}), transaction: saved } : r));} catch {say(tr("Belum berhasil menyimpan. Silakan coba lagi."));} finally {lock.current = false;setBusy(false);}
  }
  async function commitTransactionBatch(request){
    let saved=[...request.saved];
    const update=(done=false)=>setMessages(rows=>rows.map(m=>m.batch?.id===request.id?{...m,batch:{...request,attempted:true,saved:[...saved],done},text:done?tr('{count} transaksi berhasil dicatat secara terpisah. Nota setiap transaksi tersedia di bawah.',{count:saved.length}):tr('Tersimpan {saved} dari {total} transaksi. Sisanya belum dapat dikonfirmasi; gunakan Coba lagi.',{saved:saved.length,total:request.items.length})}:m));
    setMessages(rows=>rows.map(m=>m.batch?.id===request.id?{...m,batch:{...request,attempted:true},text:tr('Sedang mencatat {count} transaksi…',{count:request.items.length})}:m));
    for(const item of request.items){
      if(request.deletedIds?.includes(item.id)||saved.some(row=>row.id===item.id))continue;
      try{saved.push(await onRecord(item));}catch{update();return;}
    }
    update(true);
  }
  async function startTransactionBatch(items,sourceText,confirmFirst=false){
    if(!learning.ready){say(tr('Memori masih dimuat. Coba lagi sebentar.'));return;}
    if(messages.some(m=>m.batch?.sourceText===sourceText&&!m.batch.done&&!m.dismissed)){say(tr('Permintaan transaksi ini masih menunggu. Gunakan tombol pada pesan sebelumnya agar tidak tercatat dua kali.'));return;}
    const batch={id:crypto.randomUUID(),sourceText,items:items.map(item=>applyMemory({...item,id:crypto.randomUUID()},learning.memories,learning.knowledge)),saved:[],attempted:false,done:false};
    setMessages(rows=>[...rows,{role:'assistant',text:confirmFirst?tr('Periksa transaksi berikut sebelum disimpan.'):tr('Sedang mencatat {count} transaksi…',{count:items.length}),batch}]);
    if(!confirmFirst)await commitTransactionBatch(batch);
  }
  async function acceptBatch(id){
    const message=messages.find(m=>m.batch?.id===id);if(lock.current||!active||!learning.ready||!message||message.dismissed||message.batch.done)return;
    lock.current=true;setBusy(true);try{await commitTransactionBatch(message.batch)}finally{lock.current=false;setBusy(false)}
  }
  function cancelBatch(id){setMessages(rows=>rows.map(m=>m.batch?.id===id&&!m.batch.attempted?{...m,dismissed:true,text:tr('Pencatatan transaksi dibatalkan.')}:m));}
  async function teach(transaction, category, term) {
    if (lock.current || !active) return false;lock.current = true;setBusy(true);
    try {await learning.learn(transaction, category, term);setMessages(rows=>rows.map(row=>row.transaction?.id===transaction.id?{...row,transaction:{...row.transaction,category}}:row.batch?{...row,batch:{...row.batch,saved:row.batch.saved.map(item=>item.id===transaction.id?{...item,category}:item)}}:row));say(tr("Saya ingat: {p0} termasuk {p1}. Koreksi catatan ini juga sudah disimpan.{p2}", { p0: transaction.title, p1: tr(category), p2: term ? ' '+tr('Saran bersama menunggu tinjauan admin.') : '' }));return true;} catch {say(tr("Koreksi belum tersimpan. Periksa koneksi dan migrasi learning.sql."));return false;} finally {lock.current = false;setBusy(false);}
  }
  async function forget() {if (lock.current || !confirm(tr("Hapus seluruh memori kategori pribadi dan saran yang belum diterbitkan? Catatan keuangan tetap tersimpan."))) return;lock.current = true;setBusy(true);try {await learning.forget();say(tr("Memori kategori pribadi dan saran antrean sudah dihapus. Pengetahuan bersama yang sudah ditinjau tidak dihapus."));} catch (e) {say(e.message);} finally {lock.current = false;setBusy(false);}}
  async function send(e) {e.preventDefault();const text = input.trim();if (!text || lock.current || loading || loadError) return;lock.current = true;setBusy(true);setCommandSource('local');setInput('');setMessages((m) => [...m, { role: 'user', text }]);
    try {
      if (!active) {say(tr("Trial kamu sudah berakhir. Berlangganan untuk menamai asisten dan mencatat transaksi baru."));return;}
      const basicReply=basicChatReply(text,{userName,assistantName:name,renaming});
      if(basicReply){say(basicReply);return;}
      const candidate = parseName(text, !name || renaming);
      if (!name || renaming || candidate) {if (!candidate) {say(tr("Pilih nama 1–30 karakter berupa huruf, misalnya “Muchi”."));return;}if (session) {const { error } = await db.from('assistant_preferences').upsert({ user_id: session.user.id, name: candidate });if (error) throw error;} else localStorage.setItem(key + '-name', JSON.stringify(candidate));setName(candidate);setRenaming(false);say(tr("Baiklah, mulai sekarang saya akan bernama {p0}. Ada yang bisa dibantu? Coba “tambahkan pengeluaran untuk membeli kopi 5000”.", { p0: candidate }));return;}
      const categoryChange=parseBulkCategoryChange(text,categoryDraft);
      if(categoryChange){
        if(categoryChange.cancel){setCategoryDraft(null);say(tr('Perubahan transaksi dibatalkan.'));}
        else if(categoryChange.error)say(tr(categoryChange.error));
        else{setCategoryDraft(categoryChange.draft);if(categoryChange.targets.length)await startCategoryBatch({...categoryChange.draft,targets:categoryChange.targets},text);else say(tr('Sebutkan daftar nama transaksi yang akan dipindahkan ke {category}, dipisahkan koma atau baris baru.',{category:tr(categoryChange.draft.category)}));}
        return;
      }
      const action=parseTransactionAction(text);if(action){if(action.error)await askAI(text,action.error);else await startTransactionAction(action.mutation,text);return;}
      const creation=parseGoalCreation(text,goalDraft);
      if(creation){if(creation.cancel){cancelGoal();say(tr('Pembuatan tabungan dibatalkan.'))}else if(creation.error)say(creation.error);else stageGoal(creation.draft);return;}
      const savings=parseSavingsDeposit(text);
      if(savings){if(savings.error){if(!/\b(jangan|tidak|bukan|contoh|misal|kalau|jika|not|never|if)\b|n['’]t/i.test(text))await askAI(text,savings.error);else say(savings.error)}else await startSavings(savings.deposit,text);return;}
      const question = parseFinancialQuery(text);
      if (question) {if (question.error) {await askAI(text,question.error);return;}const rows = await onRead(question.query);say(summarizeTransactions(rows, question.query));return;}
      const result = parseTransactions(text);if (result.error) {await askAI(text,result.error);return;}
      if(result.transactions.length>1){await startTransactionBatch(result.transactions,text);return;}
      // Reuse the same transaction id after a lost response, so retries cannot insert twice.
      if (pending.current?.text !== text) pending.current = { text, id: crypto.randomUUID() };
      if (!learning.ready) {say(tr("Memori masih dimuat. Coba lagi sebentar."));return;}
      const saved = await onRecord(applyMemory({ ...result.transactions[0], id: pending.current.id }, learning.memories, learning.knowledge));
      pending.current = null;
      setMessages((m) => [...m, { role: 'assistant', text: tr('{type} sudah saya catat: {title}, {amount} ({category}). Nota pencatatannya siap di bawah ini.', {type:tr(saved.type==='income'?'Pemasukan':'Pengeluaran').toLowerCase(),title:saved.title,amount:rupiah(saved.amount),category:tr(saved.category)}), transaction: saved }]);
    } catch {say(tr("Permintaan belum berhasil diproses. Periksa koneksi atau status langganan, lalu coba lagi. Saya tidak menerbitkan nota atau angka ringkasan sebelum data berhasil diproses."));} finally {lock.current = false;setBusy(false);}
  }
  return <><AssistantCompanion theme={theme} name={name} busy={busy} opened={opened} premium={true} onToggle={() => setOpened(!opened)} />{opened && createPortal(<section id="financial-assistant-panel" className="assistant-chat companion-panel" aria-label={tr("Chat asisten keuangan")}><div className="assistant-header"><span className="assistant-avatar"><AssistantAvatar theme={theme}/></span><div><strong>{name || tr("Asisten keuangan")}</strong><small>{tr("Asisten keuangan · memori pribadi")}</small></div><button aria-label={tr("Ganti nama asisten")} disabled={busy || loading || !!loadError} onClick={() => {setRenaming(true);say(tr("Tentu! Kamu ingin mengganti nama saya menjadi apa?"));}}><Settings2 size={17} /></button><button aria-label={tr("Tutup chat")} onClick={() => setOpened(false)}><X size={19} /></button></div><details className="learning-settings"><summary>{tr("Memori & AI lanjutan · ")}{learning.memories.length}{tr(" pola pribadi")}</summary><p>{tr("Asisten belajar kategori dari koreksi. Penggunaan saja tidak melatih ulang model.")}</p><label><input type="checkbox" checked={aiEnabled} onChange={(e) => setAiEnabled(e.target.checked)} disabled={busy} />{tr("Aktifkan AI lanjutan untuk pesan yang belum dipahami")}</label><p>{tr("Jika aktif, pesan, memori kategori, draf tabungan, dan draf perubahan kategori dikirim ke penyedia AI aplikasi (Groq atau OpenAI), sesuai pengaturan pengelola. Daftar transaksi dan riwayat chat tidak dikirim. Maksimal 50 permintaan/hari per akun.")}</p>{learning.error && <p role="alert">{tr(learning.error)}</p>}<div className="memory-list">{learning.memories.map((m) => <div key={m.type + m.term}><span>{m.term} · {m.type === 'income' ? tr("masuk") : tr("keluar")}</span><strong>{tr(m.category)}</strong></div>)}</div><button disabled={busy || !learning.ready} onClick={forget}>{tr("Hapus memori & saran pribadi")}</button><div className="command-memory-info"><strong>{tr('Memori perintah: {count}',{count:commandMemory.records.length})}</strong><p>{tr('Perintah yang sama dikenali kembali tanpa memanggil model. Nama, angka, dan kategori yang berbeda tetap diperiksa; saldo dan transaksi selalu dibaca ulang.')}</p>{commandMemory.error&&<p role="alert">{tr(commandMemory.error)}</p>}<button type="button" disabled={busy} onClick={forgetCommands}>{tr('Hapus memori perintah')}</button></div></details><div className="assistant-messages" role="log" aria-live="polite"><ChatBubble theme={theme} name={name}>{tr(introduction)}</ChatBubble>{messages.map((m, i) => <ChatBubble role={m.role} theme={theme} name={name} userName={userName} userAvatar={userAvatar} key={i}><p>{m.text}</p><BulkCategoryCard message={m} busy={busy} onToggle={toggleCategoryRecord} onConfirm={acceptCategoryBatch} onCancel={cancelCategoryBatch}/><TransactionActionCard message={m} busy={busy} onSelect={selectTransactionAction} onConfirm={acceptTransactionAction} onCancel={cancelTransactionAction} onReceipt={onReceipt}/>{m.transactionRemoved&&<small>{tr("Transaksi ini sudah dihapus.")}</small>}<TransactionBatchCard message={m} busy={busy} active={active} learningReady={learning.ready&&!learning.error} demo={!session} onSave={acceptBatch} onCancel={cancelBatch} onReceipt={onReceipt} onTeach={teach}/><GoalCreationCard message={m} busy={busy} onConfirm={acceptGoal} onCancel={cancelGoal}/>{m.savingsSaved && <span className="savings-chat-status"><PiggyBank size={15}/>{tr("Tabungan berhasil diperbarui.")}</span>}{m.savingsSaved && <small className="savings-chat-note">{tr("Setoran ini hanya memperbarui progres tabungan; pemasukan dan pengeluaran tidak berubah.")}</small>}{m.savings && !m.savingsSaved && !m.dismissed && <div className="savings-chat-actions">{m.savings.candidates.map(goal=><button type="button" key={goal.id} disabled={busy||!active||m.savings.attempted&&m.savings.selectedGoalId!==goal.id} onClick={()=>acceptSavings(m.savings.id,goal.id)}><PiggyBank size={15}/>{m.savings.attempted?tr("Coba lagi")+" - ":""}{goal.title}</button>)}{!m.savings.attempted && <button type="button" className="savings-cancel" disabled={busy} onClick={()=>setMessages(rows=>rows.map(row=>row.savings?.id===m.savings.id?{...row,dismissed:true,text:tr("Penambahan tabungan dibatalkan.")}:row))}>{tr("Batal")}</button>}</div>}{m.transaction && <button className="chat-receipt" onClick={() => onReceipt(m.transaction)}><ReceiptText size={17} /><span>{tr("Nota · ")}{rupiah(m.transaction.amount)}</span></button>}{m.transaction && <TeachForm transaction={m.transaction} onTeach={teach} disabled={busy || !active || !learning.ready || !!learning.error} demo={!session} />} {m.proposal && !m.transaction && <div className="proposal-actions"><button disabled={busy || !active || m.dismissed} onClick={() => accept(i)}>{tr("Simpan transaksi ini")}</button><button disabled={busy || m.dismissed} onClick={() => setMessages((rows) => rows.map((r, j) => i === j ? { ...r, dismissed: true } : r))}>{m.dismissed ? tr("Dibatalkan") : tr("Batal")}</button></div>}</ChatBubble>)}{loading && <p className="chat-hint">{tr("Memuat asisten…")}</p>}{loadError && <p role="alert" className="chat-hint">{tr(loadError)}</p>}{busy && <p className="chat-hint">{tr("Memproses permintaan…")}</p>}<div ref={end} /></div>{!active && <button className="chat-upgrade" onClick={onSubscribe}>{tr("Lihat paket langganan →")}</button>}<p className="chat-hint">{tr("Catat satu atau beberapa transaksi hari ini. Gunakan nominal terpisah untuk tiap transaksi, atau satu nominal untuk belanja gabungan. Riwayat chat tersimpan di browser ini.")}</p>{commandSource&&<small className="command-source-status" role="status">{tr(commandSource==='memory'?'Dikenali dari memori perintah · tanpa panggilan model':commandSource==='model'?'Dipahami oleh AI · perintah yang didukung disimpan ke memori':'Diproses lokal · tanpa panggilan model')}</small>}<div className="assistant-suggestions">{['Catat pemasukan gaji 5 juta', 'Berapa saldo saat ini?', 'Total pemasukan bulan ini', 'Total pengeluaran bulan lalu', 'Tambahkan tabungan ke Jepang 500000'].map((example) => <button type="button" key={tr(example)} disabled={busy || loading || !name || renaming} onClick={() => setInput(tr(example))}>{tr(example)}</button>)}</div><form className="assistant-input" onSubmit={send}><input aria-label={tr("Pesan ke asisten")} placeholder={!name || renaming ? tr("Aku akan memanggil kamu Muchi") : tr("Contoh: beli kopi 5000")} value={input} onChange={(e) => setInput(e.target.value)} maxLength={500} disabled={busy || loading || !!loadError} /><button aria-label={tr("Kirim pesan")} disabled={busy || loading || !!loadError || !input.trim()}><Send size={18} /></button></form></section>, document.body)}</>;
}
