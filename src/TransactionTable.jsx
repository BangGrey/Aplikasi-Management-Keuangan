import React,{useEffect,useState} from 'react';
import {ArrowDownLeft,ArrowUpRight,ChevronLeft,ChevronRight,Trash2} from 'lucide-react';
import {useLanguage} from './Language.jsx';
import {tr,getLocale} from './language.mjs';
import {rupiah} from './assistant.mjs';
import './transactions.css';

const PAGE_SIZE=10;
export default function TransactionTable({rows,resetKey,onReceipt,onDelete}){
 useLanguage();
 const [page,setPage]=useState(1),pages=Math.max(1,Math.ceil(rows.length/PAGE_SIZE));
 useEffect(()=>setPage(1),[resetKey]);
 useEffect(()=>setPage(value=>Math.min(value,pages)),[pages]);
 const current=Math.min(page,pages),start=(current-1)*PAGE_SIZE;
 return <><div className="table-scroll"><table><thead><tr><th>{tr('TRANSAKSI')}</th><th>{tr('KATEGORI')}</th><th>{tr('TANGGAL')}</th><th className="right">{tr('JUMLAH')}</th><th>{tr('NOTA')}</th><th/></tr></thead><tbody>{rows.slice(start,start+PAGE_SIZE).map(t=><tr key={t.id}>
  <td><span className={'transaction-icon '+t.type}>{t.type==='income'?<ArrowDownLeft size={17}/>:<ArrowUpRight size={17}/>}</span><strong>{t.title}</strong></td>
  <td><span className="pill">{tr(t.category)}</span></td><td>{new Date(t.date+'T00:00:00').toLocaleDateString(getLocale(),{day:'numeric',month:'short',year:'numeric'})}</td>
  <td className={'right amount '+t.type}>{t.type==='income'?'+':'−'} {rupiah(t.amount)}</td>
  <td><button className="text-button" aria-label={tr('Lihat nota ')+t.title} onClick={()=>onReceipt(t)}>{tr('Nota')}</button></td>
  <td><button className="delete" aria-label={tr('Hapus ')+t.title} onClick={()=>onDelete(t.id)}><Trash2 size={14}/></button></td>
 </tr>)}</tbody></table>{!rows.length&&<div className="empty">{tr('Belum ada catatan. Mulai dengan transaksi pertamamu 🌱')}</div>}</div>
 {!!rows.length&&<nav className="transaction-pagination" aria-label={tr('Halaman transaksi')}>
  <p role="status">{tr('Menampilkan {start}–{end} dari {total} transaksi',{start:start+1,end:Math.min(start+PAGE_SIZE,rows.length),total:rows.length})}</p>
  <div className="transaction-page-controls"><button type="button" disabled={current===1} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/>{tr('Sebelumnya')}</button>
   <label>{tr('Halaman')} <select aria-label={tr('Pilih halaman transaksi')} value={current} onChange={event=>setPage(Number(event.target.value))}>{Array.from({length:pages},(_,i)=><option key={i+1} value={i+1}>{i+1}</option>)}</select> {tr('dari {pages}',{pages})}</label>
   <button type="button" disabled={current===pages} onClick={()=>setPage(current+1)}>{tr('Berikutnya')}<ChevronRight size={16}/></button></div>
 </nav>}</>;
}
