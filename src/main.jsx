import LanguageSwitch, { LanguageProvider, useLanguage } from "./Language.jsx";import { tr, getLocale } from "./language.mjs";import React, { useState, useEffect, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import { createClient } from '@supabase/supabase-js';
import { LayoutDashboard, ArrowDownLeft, ArrowUpRight, PiggyBank, Palette, Crown, Wallet, Plus, Search, ChevronRight, UserRound, X, Flower2, Download, Trash2, Menu, Check, TrendingUp, Coins } from 'lucide-react';
import './style.css';
import './brand.css';
import BrandMark from './BrandMark.jsx';
import ServiceInfo from './ServiceInfo.jsx';
import AuthForm from './AuthForm.jsx';
import Profile, { AccountBadge } from './Profile.jsx';
import ProfileDialog from './ProfileDialog.jsx';
import SidebarDrawer from './SidebarDrawer.jsx';
import GoldSavings from './GoldSavings.jsx';
import Assistant from './Assistant.jsx';
import Receipt from './Receipt.jsx';
import TransactionTable from './TransactionTable.jsx';
import CashflowChart from './CashflowChart.jsx';
import {summarizePeriod} from './summary.mjs';
import {mutateTransaction} from './transaction-actions.mjs';
import {reclassifyTransactions} from './bulk-categories.mjs';
import {newestTransactions,loadTransactions} from './transactions.mjs';
import ThemePicker from './ThemePicker.jsx';
import ThemeCharacter from './ThemeCharacter.jsx';
import Avatar,{useAvatar} from './Avatar.jsx';
import { getTheme, accessibleTheme } from './themes.mjs';
import { hasPaidSubscription,hasPremiumAccess,isPremiumTrial } from './premium.mjs';
import usePremium from './usePremium.jsx';
import { depositToSavings } from './savings-assistant.mjs';
import { createSavingsGoal } from './savings-goals.mjs';
import LandingPage from './LandingPage.jsx';
import Subscription from './Subscription.jsx';
import {findSubscriptionPlan} from './subscription-plans.mjs';
import useNavigation from './useNavigation.jsx';
import {pagePath,isPlainNavigation,profileBackground} from './routes.mjs';
import { CharacterSticker, CharacterBackdrop, CharacterWelcome } from './CharacterDecorations.jsx';
const configured = !!(import.meta.env.VITE_SUPABASE_URL && import.meta.env.VITE_SUPABASE_ANON_KEY);
const db = configured ? createClient(import.meta.env.VITE_SUPABASE_URL, import.meta.env.VITE_SUPABASE_ANON_KEY) : null;
const money = (n) => new Intl.NumberFormat(getLocale(), { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
const today = () => new Date().toLocaleDateString('en-CA');
const demoTransactions = [['Gaji bulanan', 'income', 8500000, 'Gaji', 2], ['Belanja mingguan', 'expense', 325000, 'Belanja', 4], ['Kopi & cerita', 'expense', 45000, 'Makanan', 7], ['Proyek freelance', 'income', 1750000, 'Freelance', 10], ['Langganan internet', 'expense', 280000, 'Tagihan', 12], ['Makan bersama teman', 'expense', 185000, 'Makanan', 15]].map(([title, type, amount, category, day], i) => ({ id: `demo-${i}`, title, type, amount, category, date: new Date(new Date().getFullYear(), new Date().getMonth(), Math.min(day, new Date().getDate())).toLocaleDateString('en-CA') }));
const demoGoals = [{ id: 'g1', title: 'Liburan ke Jepang', target: 20000000, saved: 8500000, emoji: '🌸' }, { id: 'g2', title: 'Dana darurat', target: 15000000, saved: 6750000, emoji: '🛟' }, { id: 'g3', title: 'Laptop impian', target: 18000000, saved: 4200000, emoji: '💻' }];
const nav = [['Ringkasan', LayoutDashboard], ['Pemasukan', ArrowDownLeft], ['Pengeluaran', ArrowUpRight], ['Tabungan', PiggyBank], ['Tema tampilan', Palette], ['Langganan', Crown], ['Profil', UserRound]];
function App() {useLanguage();
  const [route,navigate]=useNavigation();
  const [authReady,setAuthReady]=useState(!db),[authAction,setAuthAction]=useState('register'),[purchaseIntent,setPurchaseIntent]=useState(false);
  const [selectedPlan,setSelectedPlan]=useState(()=>{try{return findSubscriptionPlan(localStorage.getItem('keuanganmu-selected-plan'))?.id||'monthly'}catch{return 'monthly'}});
  const checkoutLock=useRef(false);
  useEffect(()=>{try{localStorage.setItem('keuanganmu-selected-plan',selectedPlan)}catch{}},[selectedPlan]);
  const [receipt, setReceipt] = useState(null);
  const [savingsMode, setSavingsMode] = useState('rupiah');
  const [summaryPeriod,setSummaryPeriod]=useState('all');
  const [theme, setTheme] = useState(() => getTheme(localStorage.getItem('kantong-theme')).id),[session, setSession] = useState(null),[profile, setProfile] = useState(null),[transactions, setTransactions] = useState(() => JSON.parse(localStorage.getItem('kantong-demo-transactions') || 'null') || demoTransactions),[goals, setGoals] = useState(() => JSON.parse(localStorage.getItem('kantong-demo-goals') || 'null') || demoGoals),[modal, setModal] = useState(null),[notice, setNotice] = useState(''),[query, setQuery] = useState(''),[month, setMonth] = useState(today().slice(0, 7)),[busy, setBusy] = useState(false),[mobile, setMobile] = useState(false);
  const screenRoute=profileBackground(route),page=screenRoute.page||'Ringkasan';
  function setPage(next){setMobile(false);if(next==='Profil'&&route.page==='Profil')return;navigate(pagePath(next,!session),next==='Profil'?{state:{profileBackgroundPath:screenRoute.path,profileFromApp:true}}:{});}
  function closeProfile(){if(route.state?.profileFromApp)window.history.back();else navigate(screenRoute.path,{replace:true});}
  function followPage(event,next){if(isPlainNavigation(event)){event.preventDefault();setPage(next);}}
  useEffect(()=>{setMobile(false);setModal(null);},[route.path]);
  useEffect(()=>{setQuery('');if(screenRoute.kind!=='public')document.documentElement.scrollTop=0;},[screenRoute.path]);
  useEffect(()=>{
    if(!authReady)return;
    if(session){setModal(previous=>previous==='auth'?null:previous);if(route.kind!=='app')navigate(pagePath(route.page||'Ringkasan'),{replace:true});}
    else if(!session&&route.kind==='app'){setAuthAction('login');setModal('auth');}
  },[authReady,session?.user.id,route.kind,route.page,navigate]);
  const premium = usePremium(profile, session),paidPremium=hasPaidSubscription(profile,session),trialPremium=isPremiumTrial(profile,session);
  const avatarUrl=useAvatar(db,session?.user.id,profile?.id===session?.user.id?profile?.avatar_path:null);
  const selectedTheme = accessibleTheme(theme, premium, localStorage.getItem('kantong-pastel-theme') || 'sage');
  function requirePremium() {if (!hasPremiumAccess(profile, session)) throw Error(tr("Fitur asisten memerlukan Premium atau trial Premium aktif."));}
  function chooseTheme(id) {if (getTheme(id).character && !premium) {setPage('Langganan');setNotice(tr("Tema karakter tersedia untuk Premium dan trial Premium aktif."));return;}setTheme(id);if (!getTheme(id).character) localStorage.setItem('kantong-pastel-theme', id);}
  const demo = !session,active = demo || profile && (new Date(profile.trial_ends_at) > new Date() || new Date(profile.paid_until) > new Date());
  useEffect(() => {document.documentElement.dataset.theme = selectedTheme.id;Object.entries(selectedTheme.colors).forEach(([key, value]) => document.documentElement.style.setProperty(key, value));localStorage.setItem('kantong-theme', theme);}, [theme, selectedTheme.id]);
  useEffect(() => {if (demo) {localStorage.setItem('kantong-demo-transactions', JSON.stringify(transactions));localStorage.setItem('kantong-demo-goals', JSON.stringify(goals));}}, [transactions, goals, demo]);
  async function refresh(s) {if (!s) return;const results = await Promise.all([db.from('profiles').select('*').eq('id', s.user.id).single(), loadTransactions(db,s.user.id).then(data=>({data,error:null})).catch(error=>({data:null,error})), db.from('goals').select('*')]);if (results.some((r) => r.error)) {setNotice(tr("Gagal memuat data. Periksa koneksi dan konfigurasi Supabase."));return;}setProfile(results[0].data);setTransactions(results[1].data);setGoals(results[2].data);}
  useEffect(() => {if (!db) return;let alive=true;db.auth.getSession().then(({ data,error }) => {if(!alive)return;if(error)throw error;setSession(data.session);setAuthReady(true);if (data.session) refresh(data.session);}).catch(()=>{if(alive){setAuthReady(true);setNotice(tr('Belum dapat memeriksa sesi. Silakan masuk kembali.'))}});const { data } = db.auth.onAuthStateChange((event, s) => {if(!alive)return;setSession(s);setAuthReady(true);if (s) setTimeout(() => {if(alive)refresh(s)}, 0);else {setProfile(null);setTransactions(demoTransactions);setGoals(demoGoals);if(event==='SIGNED_OUT')navigate('/beranda',{replace:true});}});return () => {alive=false;data.subscription.unsubscribe();}}, [navigate]);
  useEffect(()=>{if(session&&purchaseIntent){setPage('Langganan');setPurchaseIntent(false)}},[session?.user.id,purchaseIntent]);
  useEffect(() => {
    if (!session || !db) return;let alive = true;
    const update = async () => {const { data, error } = await db.from('profiles').select('*').eq('id', session.user.id).single();if (alive && !error) setProfile(data);};
    const timer = setInterval(update, 60000);window.addEventListener('focus', update);
    return () => {alive = false;clearInterval(timer);window.removeEventListener('focus', update);};
  }, [session?.user.id]);
  useEffect(() => {if (notice) {const timer = setTimeout(() => setNotice(''), 6000);return () => clearTimeout(timer);}}, [notice]);
  const allTime=page==='Ringkasan'&&summaryPeriod==='all';
  const {rows:filtered,income,expense}=summarizePeriod(transactions,allTime?null:month),saved=goals.reduce((a,g)=>a+Number(g.saved),0);
  const visible = newestTransactions(filtered.filter((t) => (page !== 'Pemasukan' || t.type === 'income') && (page !== 'Pengeluaran' || t.type === 'expense') && (t.title + ' ' + t.category + ' ' + tr(t.category)).toLowerCase().includes(query.toLowerCase())));
  const categoryTotals = Object.entries(filtered.filter((t) => t.type === 'expense').reduce((a, t) => ({ ...a, [t.category]: (a[t.category] || 0) + Number(t.amount) }), {})).sort((a, b) => b[1] - a[1]);
  const categoryColors = selectedTheme.chart;
  let categoryPosition = 0;const donutGradient = categoryTotals.map(([, n], i) => {const start = categoryPosition;categoryPosition += n / expense * 100;return `${categoryColors[i % categoryColors.length]} ${start}% ${categoryPosition}%`;}).join(',');
  function open(type) {if (!active) {setPage('Langganan');setNotice(tr("Trial sudah berakhir. Berlangganan untuk melanjutkan."));return;}setModal(type);}
  async function submit(e) {e.preventDefault();setBusy(true);const f = Object.fromEntries(new FormData(e.target));try {if (modal === 'goal') {const item = { title: f.title, target: Number(f.target), saved: 0, emoji: f.emoji };if (demo) setGoals([...goals, { ...item, id: crypto.randomUUID() }]);else {const { error } = await db.from('goals').insert({ ...item, user_id: session.user.id });if (error) throw error;await refresh(session);}} else if (modal?.kind === 'deposit') {if (demo) setGoals(goals.map((g) => g.id === modal.id ? { ...g, saved: Number(g.saved) + Number(f.amount) } : g));else {const { error } = await db.rpc('deposit_goal', { goal_id: modal.id, deposit_amount: Number(f.amount) });if (error) throw error;await refresh(session);}} else {const item = { title: f.title, type: f.type, amount: Number(f.amount), category: f.category, date: f.date };if (demo) setTransactions([...transactions, { ...item, id: crypto.randomUUID(), created_at: new Date().toISOString() }]);else {const { error } = await db.from('transactions').insert({ ...item, user_id: session.user.id });if (error) throw error;await refresh(session);}}setModal(null);} catch (err) {setNotice(err.message);} finally {setBusy(false);}}
  async function readForAssistant(period) {
    requirePremium();
    const rows = [];
    for (let offset = 0;; offset += 1000) {
      const { data, error } = await db.rpc('get_assistant_transactions', { period_from: period.from, period_to: period.to, start_row: offset });
      if (error) throw error;rows.push(...data);if (data.length < 1000) return rows;
    }
  }
  async function correctFromAssistant(transaction, category, sharedTerm) {
    requirePremium();
    const { error } = await db.rpc('learn_category', { record_id: transaction.id, new_category: category, shared_term: sharedTerm });if (error) throw error;
    setTransactions((rows) => rows.map((t) => t.id === transaction.id ? { ...t, category } : t));
  }
  async function recordFromAssistant(item) {
    requirePremium();
    const { data, error } = await db.rpc('save_assistant_transaction', { record_id: item.id, title_value: item.title, type_value: item.type, amount_value: item.amount, category_value: item.category, date_value: item.date }).single();
    if (error) throw error;setTransactions((rows) => rows.some((r) => r.id === data.id) ? rows : [...rows, data]);setMonth(data.date.slice(0, 7));setQuery('');return data;
  }
  async function mutateFromAssistant(request,row){
    requirePremium();const outcome=await mutateTransaction(db,request,row);
    const latest=await loadTransactions(db,session.user.id);setTransactions(latest);
    const transaction=latest.find(item=>item.id===outcome.id)||null;
    setReceipt(previous=>previous?.id===outcome.id?transaction:previous);
    return {...outcome,transaction};
  }
  async function reclassifyFromAssistant(request){
    requirePremium();const outcome=await reclassifyTransactions(db,request),ids=outcome.map(item=>item.id);
    const latest=await loadTransactions(db,session.user.id);setTransactions(latest);
    setReceipt(previous=>ids.includes(previous?.id)?latest.find(row=>row.id===previous.id)||null:previous);
    return {ids,transactions:latest.filter(row=>ids.includes(row.id))};
  }
  async function loadAssistantGoals() {
    requirePremium();const rows=[];
    for(let offset=0;;offset+=1000){const {data,error}=await db.from('goals').select('*').eq('user_id',session.user.id).order('id').range(offset,offset+999);if(error)throw error;rows.push(...data);if(data.length<1000)break;}
    setGoals(rows);return rows;
  }
  async function depositFromAssistant(deposit) {
    requirePremium();const saved=await depositToSavings(db,deposit);
    setGoals(rows=>rows.some(g=>g.id===saved.id)?rows.map(g=>g.id===saved.id?saved:g):[...rows,saved]);return saved;
  }
  async function createGoalFromAssistant(request){
    requirePremium();const saved=await createSavingsGoal(db,request);
    setGoals(rows=>rows.some(g=>g.id===saved.id)?rows.map(g=>g.id===saved.id?saved:g):[...rows,saved]);return saved;
  }
  async function remove(id, table) {if (!confirm(tr("Hapus catatan ini?"))) return;try {if (demo) {if (table === 'goals') setGoals(goals.filter((g) => g.id !== id));else setTransactions(transactions.filter((t) => t.id !== id));} else {const { error } = await db.from(table).delete().eq('id', id);if (error) throw error;await refresh(session);}} catch (e) {setNotice(e.message);}}
  function visitorAuth(action,planId){setAuthAction(action);if(findSubscriptionPlan(planId))setSelectedPlan(planId);setPurchaseIntent(!!planId);setModal('auth');}
  function enterDemo(){navigate('/demo');}
  async function checkout(planId=selectedPlan) {if(checkoutLock.current)return;if(!findSubscriptionPlan(planId)){setNotice(tr('Paket langganan tidak valid.'));return;}if (demo) {visitorAuth('register',planId);return;}checkoutLock.current=true;setBusy(true);try {const res = await fetch('/.netlify/functions/checkout', { method: 'POST', headers: { 'Content-Type':'application/json',Authorization: `Bearer ${session.access_token}` },body:JSON.stringify({planId}) });const data = await res.json();if (!res.ok) throw Error(data.error);window.location.assign(data.redirect_url);} catch (e) {setNotice(e.message);} finally {checkoutLock.current=false;setBusy(false);}}
  function exportCSV() {const rows = [['Tanggal', 'Nama', 'Jenis', 'Kategori', 'Jumlah'].map(label=>tr(label)), ...visible.map((t) => [t.date, t.title, tr(t.type==='income'?'Pemasukan':'Pengeluaran'), tr(t.category), t.amount])];const csv = '\uFEFF' + rows.map((r) => r.map((v) => '"' + String(v).replace(/"/g, '""').replace(/^[=+@-]/, "'$&") + '"').join(',')).join('\r\n');const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));const a = document.createElement('a');a.href = url;a.download = 'tabunganmu-transaksi.csv';a.click();URL.revokeObjectURL(url);}
  const days = demo ? 7 : profile ? Math.max(0, Math.ceil((new Date(profile.trial_ends_at) - Date.now()) / 86400000)) : 0;
  if(!authReady)return <div className="app-loading" role="status"><BrandMark/><p>{tr('Menyiapkan ruangmu…')}</p></div>;
  const showLanding=!session&&route.kind!=='demo';
  return <div className={showLanding?'public-shell':'shell'}>{showLanding?<LandingPage route={route} onNavigate={navigate} onAuth={visitorAuth} onDemo={enterDemo} selectedPlan={selectedPlan} onSelectPlan={setSelectedPlan}/>:<><SidebarDrawer open={mobile} onClose={()=>setMobile(false)}><a className="brand" href={pagePath('Ringkasan',demo)} onClick={event=>followPage(event,'Ringkasan')}><BrandMark /><span className="brand-word">tabungan<strong>mu</strong></span></a><p className="tagline">{tr("Sedikit dicatat, banyak manfaat.")}</p><div className="nav-label">{tr("RUANG TABUNGANMU")}</div><nav>{nav.map(([label, Icon], i) => <a className={route.page === label ? 'nav active' : 'nav'} key={label} href={pagePath(label,demo)} aria-current={route.page===label?'page':undefined} onClick={event=>followPage(event,label)}><Icon size={19} />{tr(label)}{i === 5 && <span className="pro">{tr("PRO")}</span>}</a>)}</nav><div className="sidebar-bottom"><div className="grow"><span className="sidebar-mascot"><ThemeCharacter kind={selectedTheme.character} emoji={selectedTheme.emoji} /></span><h4>{tr("Mimpi besar dimulai")}<br />{tr("dari langkah kecil.")}</h4><p>{tr("Rawat keuanganmu hari ini.")}</p></div><button className="account" onClick={() => session ? setPage('Profil') : setModal('auth')} aria-label={session ? tr("Buka profil") : tr("Masuk atau daftar")}><span className="avatar">{session?<Avatar src={avatarUrl} label={profile?.username||session.user.email}/>:tr("D")}</span><span><strong>{session ? profile?.username || session.user.email.split('@')[0] : tr("Teman Tabunganmu")}</strong><small>{demo ? tr("Akun demo") : <AccountBadge premium={premium} trial={trialPremium} />}</small></span><ChevronRight size={16} /></button></div></SidebarDrawer>
 <div className="main-shell"><header><div className="breadcrumb"><button className="mobile-menu" aria-controls="app-sidebar" aria-expanded={mobile} onClick={() => setMobile(!mobile)} aria-label={tr("Buka menu")}><Menu /></button>{tr("Ruang pribadimu ")}<ChevronRight size={14} /><strong>{tr(page)}</strong></div><div className="header-right"><LanguageSwitch /><CharacterSticker theme={selectedTheme} place="header" /><span className="live-dot" />{demo ? tr("Mode demo") : <AccountBadge premium={premium} />}<button className="avatar small" aria-label={session ? tr("Buka profil") : tr("Masuk atau daftar")} onClick={() => session ? setPage('Profil') : setModal('auth')}>{session ? session.user.email[0].toUpperCase() : tr("D")}</button></div></header><main><CharacterBackdrop theme={selectedTheme} /><div className="trial-banner"><span>✦</span><p>{demo ? <>{tr("Kamu sedang menjelajahi ")}<b>{tr("mode demo")}</b>{tr(". Daftar untuk mulai trial gratis 7 hari.")}</> : <> {paidPremium ? tr("Premium aktif, lanjutkan kebiasaan baikmu.") : days > 0 ? tr("Trial Premium kamu tersisa {p0} hari.", { p0: days }) : tr("Kelola keuangan, wujudkan lebih banyak mimpi.")}{tr(" Tema karakter dan asisten tersedia selama akses Premium aktif.")}</>}</p><button onClick={() => demo ? setModal('auth') : setPage('Langganan')}>{demo ? tr("Mulai trial gratis") : tr(paidPremium?"Perpanjang Premium":"Lihat langganan")} <ArrowUpRight size={15} /></button></div>
 <div className="page-heading"><div><div className="eyebrow">{tr("YOUR MONEY, YOUR LITTLE WORLD")}</div><h1>{page === 'Ringkasan' ? tr("Keuangan tenang, hati senang.") : page === 'Tabungan' ? tr("Satu per satu, mimpi jadi nyata.") : page === 'Profil' ? tr("Akunmu, ruang pribadimu.") : page === 'Tema tampilan' ? tr("Ruangmu, warna favoritmu.") : page === 'Langganan' ? profile?.paid_until ? tr('Perpanjang Premium') : tr("Investasi kecil untuk dirimu.") : page === 'Pemasukan' ? tr("Setiap rezeki, tercatat rapi.") : tr("Belanja sadar, dompet terjaga.")} <span>{page === 'Ringkasan' ? '🌿' : ''}</span></h1><p>{page === 'Ringkasan' ? tr("Yuk, intip perjalanan keuanganmu. Hal baik dimulai dari kebiasaan kecil.") : page === 'Tabungan' ? tr("Beri nama mimpimu, lalu sisihkan sedikit demi sedikit.") : tr("Bikin urusan keuangan jadi lebih ringan bersama Tabunganmu.")}</p></div><div className="heading-actions">{!['Tema tampilan', 'Langganan', 'Profil'].includes(page) && !(page === 'Tabungan' && savingsMode === 'gold') && <button className="primary" onClick={() => open(page === 'Tabungan' ? 'goal' : 'transaction')}><Plus size={18} />{page === 'Tabungan' ? tr("Target baru") : tr("Catat transaksi")}</button>}<Assistant key={session?.user.id || 'demo'} premium={premium} db={db} session={session} active={active} onRecord={recordFromAssistant} onRead={readForAssistant} onMutate={mutateFromAssistant} onReclassify={reclassifyFromAssistant} onLoadGoals={loadAssistantGoals} onDeposit={depositFromAssistant} onCreateGoal={createGoalFromAssistant} userName={profile?.username||session?.user.email?.split("@")[0]} userAvatar={avatarUrl} onCorrect={correctFromAssistant} theme={selectedTheme} onReceipt={setReceipt} onSubscribe={() => setPage('Langganan')} /></div></div>
 <CharacterWelcome theme={selectedTheme} />
 {page === 'Tabungan' && <><div className="savings-tabs" role="tablist" aria-label={tr("Jenis tabungan")}><button role="tab" aria-selected={savingsMode === 'rupiah'} onClick={() => setSavingsMode('rupiah')}><PiggyBank size={16} />{tr(" Tabungan rupiah")}</button><button role="tab" aria-selected={savingsMode === 'gold'} onClick={() => setSavingsMode('gold')}><Coins size={16} />{tr(" Tabungan emas")}</button></div>{savingsMode === 'gold' && <GoldSavings key={session?.user.id || 'demo'} db={db} session={session} active={active} onSubscribe={() => setPage('Langganan')} />}</>}

 {['Ringkasan', 'Pemasukan', 'Pengeluaran'].includes(page) && <><div className="section-line summary-period-line"><h3>{tr(allTime?'Ringkasan semua waktu':page==='Ringkasan'?'Ringkasan bulan terpilih':'Gambaran bulan terpilih')}<span>↘</span></h3><div className="summary-period-filter">{page==='Ringkasan'&&<select aria-label={tr('Periode ringkasan')} value={summaryPeriod} onChange={event=>setSummaryPeriod(event.target.value)}><option value="all">{tr('Semua waktu')}</option><option value="month">{tr('Bulan tertentu')}</option></select>}<input aria-label={tr("Pilih bulan")} type="month" value={allTime?'':month} onChange={event=>{if(event.target.value){setMonth(event.target.value);if(page==='Ringkasan')setSummaryPeriod('month')}else if(page==='Ringkasan')setSummaryPeriod('all')}}/></div></div><div className="stats">{[[Wallet, allTime?'Total saldo':page==='Ringkasan'?'Saldo periode ini':'Saldo bulan ini', income - expense, allTime?'Dari seluruh pemasukan dikurangi seluruh pengeluaran':'Dari pemasukan dikurangi pengeluaran', 'balance'], [ArrowDownLeft, 'Total pemasukan', income, tr("{count} transaksi pemasukan", {count:filtered.filter((t)=>t.type==='income').length}), 'income'], [ArrowUpRight, 'Total pengeluaran', expense, tr("{count} transaksi pengeluaran", {count:filtered.filter((t)=>t.type==='expense').length}), 'expense'], [PiggyBank, 'Total tabungan', saved, tr("{count} mimpi sedang diusahakan", {count:goals.length}), 'saving']].map(([Icon, label, val, sub, cls]) => <div className={'stat ' + cls} key={label}><div><span className="stat-icon"><Icon size={19} /></span><span>{tr(label)}</span><span className="stat-dots">···</span></div><h2>{money(val)}</h2><p>{tr(sub)}</p><CharacterSticker theme={selectedTheme} place="stat" /></div>)}</div>
 {page === 'Ringkasan' && <div className="charts"><section className="panel"><div className="panel-title"><div><h3>{tr("Arus keuangan")}</h3><p>{tr(allTime?'Pemasukan & pengeluaran seluruh catatan':'Pemasukan & pengeluaran pada bulan terpilih')}</p></div><CharacterSticker theme={selectedTheme} place="panel" /><div className="legend"><span />{tr(" Masuk arus ")}<span />{tr(" Keluar arus")}</div></div><CashflowChart rows={filtered} month={allTime?null:month}/></section><section className="panel category-panel"><div className="panel-title"><div><h3>{tr("Ke mana uangmu pergi?")}</h3><p>{tr("Pengeluaran berdasarkan kategori")}</p></div><CharacterSticker theme={selectedTheme} place="panel" /><span>↗</span></div><div className="category-content"><div className="donut" style={{ background: expense ? `conic-gradient(${donutGradient})` : '#eee' }}><div><small>{tr("Total pengeluaran")}</small><strong>{money(expense)}</strong></div></div><div className="categories">{categoryTotals.map(([cat, n], i) => <div key={cat}><i style={{ background: categoryColors[i % categoryColors.length] }} /><span>{tr(cat)}</span><b>{Math.round(n / expense * 100)}%</b></div>)}{!expense && <p>{tr("Belum ada pengeluaran.")}</p>}</div></div></section></div>}
 <section className="panel transactions"><div className="panel-title"><div><h3>{page === 'Ringkasan' ? tr("Catatan transaksi") : tr("Catatan {page}", {page:tr(page).toLowerCase()})}</h3><p>{tr("Setiap rupiah punya cerita.")}</p></div><CharacterSticker theme={selectedTheme} place="panel" /><button className="text-button" onClick={exportCSV}><Download size={15} />{tr(" Ekspor CSV")}</button></div><div className="search"><Search size={17} /><input placeholder={tr("Cari nama atau kategori transaksi...")} value={query} onChange={(e) => setQuery(e.target.value)} /><span>{visible.length}{tr(" transaksi")}</span></div><TransactionTable rows={visible} resetKey={page+'|'+(allTime?'all':month)+'|'+query+'|'+(session?.user.id||'demo')+'|'+(visible[0]?.id||'')} onReceipt={setReceipt} onDelete={id=>active?remove(id,'transactions'):setPage('Langganan')}/></section></>}
 {(page === 'Ringkasan' || page === 'Tabungan' && savingsMode === 'rupiah') && <section className="goals-section"><div className="section-line"><h3>{tr("Pelan-pelan, jadi kenyataan ")}<span>✧</span></h3><button className="text-button" onClick={() => page === 'Tabungan' ? open('goal') : setPage('Tabungan')}>{page === 'Tabungan' ? tr("Tambah target") : tr("Semua tabungan")} <ChevronRight size={15} /></button></div><div className="goal-grid">{goals.map((g) => <div className="goal" key={g.id}><div className="goal-head"><span>{g.emoji}</span><button aria-label={tr("Hapus target")} className="delete" onClick={() => active ? remove(g.id, 'goals') : setPage('Langganan')}><Trash2 size={14} /></button></div><CharacterSticker theme={selectedTheme} place="goal" /><h3>{g.title}</h3><p><b>{money(g.saved)}</b> <span>/ {money(g.target)}</span></p><div className="progress"><span style={{ width: Math.min(100, g.saved / g.target * 100) + '%' }} /></div><div className="goal-foot"><span>{Math.round(g.saved / g.target * 100)}{tr("% terkumpul")}</span><button onClick={() => open({ kind: 'deposit', id: g.id })}><Plus size={13} />{tr(" Sisihkan")}</button></div></div>)}{!goals.length && <p>{tr("Belum ada target. Ayo buat mimpi pertamamu.")}</p>}</div></section>}
 {page === 'Ringkasan' && <button className="gold-overview-link" onClick={() => {setSavingsMode('gold');setPage('Tabungan');}}><Coins size={22} /><span>{tr("Punya tabungan emas? Catat gramnya dan pantau estimasi buyback.")}</span><small>{tr("Lihat tabungan emas")}</small><ChevronRight size={16} /></button>}

 {page === 'Tema tampilan' && <ThemePicker value={selectedTheme.id} onChange={chooseTheme} premium={premium} onUpgrade={() => setPage('Langganan')} />}
 {page === 'Langganan' && <Subscription session={session} premium={paidPremium} trial={trialPremium} profile={profile} demo={demo} busy={busy} loading={!!session&&profile?.id!==session.user.id} selected={selectedPlan} onSelect={setSelectedPlan} onCheckout={checkout} onRefresh={()=>refresh(session)}/>}
 <footer className="app-footer"><span><Flower2 size={15}/>{tr("Dibuat untuk hidup yang lebih teratur, bukan lebih rumit.")}</span><ServiceInfo/></footer></main></div></>}

 {receipt && <Receipt transaction={receipt} onClose={() => setReceipt(null)} />}
 {notice && <div role="status" className="toast">{tr(notice)}<button onClick={() => setNotice('')} aria-label={tr("Tutup pemberitahuan")}><X size={16} /></button></div>}
 {!showLanding&&route.page==='Profil'&&!modal&&<ProfileDialog onClose={closeProfile}><Profile compact key={session?.user.id || 'demo'} db={db} session={session} profile={profile?.id === session?.user.id ? profile : null} premium={premium} avatarUrl={avatarUrl} onAvatarChanged={path=>setProfile(previous=>previous?.id===session?.user.id?{...previous,avatar_path:path}:previous)} onSignIn={() => setModal('auth')} onSubscribe={() => setPage('Langganan')} onUsernameChanged={(username) => setProfile((previous) => previous?.id === session?.user.id ? { ...previous, username } : previous)} /></ProfileDialog>}
 {modal && <div className="overlay" onClick={() => !busy && setModal(null)}><div role="dialog" aria-modal="true" className="modal" onClick={(e) => e.stopPropagation()}><button className="close" aria-label={tr("Tutup")} onClick={() => setModal(null)}><X /></button><CharacterSticker theme={selectedTheme} place="modal" /><span className="modal-emoji">{modal === 'auth' ? '🌱' : modal === 'goal' ? '🌠' : modal?.kind === 'deposit' ? '🐷' : '📝'}</span><h2>{modal === 'auth' ? session ? tr("Username akunmu.") : tr("Selamat datang di Tabunganmu.") : modal === 'goal' ? tr("Beri ruang untuk mimpimu.") : modal?.kind === 'deposit' ? tr("Sedikit lebih dekat.") : tr("Catat cerita rupiahmu.")}</h2><p>{modal === 'auth' ? session ? tr("Pilih username untuk masuk tanpa mengetik email.") : tr("Daftar untuk trial gratis 7 hari. Tanpa kartu kredit.") : demo ? tr("Mode demo · data disimpan di browser ini.") : tr("Tersimpan aman di akun pribadimu.")}</p>{modal === 'auth' ? <AuthForm key={authAction} initialAction={authAction} db={db} session={session} profile={profile} onNotice={setNotice} onDone={() => {setModal(null);if(purchaseIntent)setPage('Langganan')}} onProfileChange={() => refresh(session)} /> : <form onSubmit={submit}>{modal === 'goal' ? <><label>{tr("Nama target")}<input name="title" maxLength="100" required placeholder={tr("Misalnya: Rumah impian")} /></label><label>{tr("Target dana (Rp)")}<input name="target" type="number" min="1" max="1000000000000" step="1" required /></label><label>{tr("Ikon")}<select name="emoji">{['🌸', '🏠', '💻', '✈️', '🛟', '🎓', '🚗'].map((s) => <option key={s} value={s}>{tr(s)}</option>)}</select></label></> : modal?.kind === 'deposit' ? <label>{tr("Jumlah yang disisihkan (Rp)")}<input name="amount" type="number" min="1" max="1000000000000" step="1" required /></label> : <><label>{tr("Nama transaksi")}<input name="title" required maxLength="100" placeholder={tr("Misalnya: Belanja mingguan")} /></label><div className="form-row"><label>{tr("Jenis")}<select name="type" defaultValue={page === 'Pemasukan' ? 'income' : 'expense'}><option value="expense">{tr("Pengeluaran")}</option><option value="income">{tr("Pemasukan")}</option></select></label><label>{tr("Jumlah (Rp)")}<input name="amount" type="number" min="1" max="1000000000000" step="1" required /></label></div><div className="form-row"><label>{tr("Kategori")}<select name="category">{['Makanan', 'Belanja', 'Transportasi', 'Tagihan', 'Hiburan', 'Kesehatan', 'Gaji', 'Freelance', 'Lainnya'].map((s) => <option key={s} value={s}>{tr(s)}</option>)}</select></label><label>{tr("Tanggal")}<input name="date" type="date" required defaultValue={today()} /></label></div></>}<button className="primary" disabled={busy}>{busy ? tr("Menyimpan…") : modal === 'auth' ? tr("Lanjutkan") : tr("Simpan")}<ChevronRight size={17} /></button></form>}</div></div>}
 </div>;
}
export const appRoot = createRoot(document.getElementById('root'));
appRoot.render(<LanguageProvider><App /></LanguageProvider>);
