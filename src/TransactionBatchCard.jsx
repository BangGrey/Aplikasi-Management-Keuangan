import React from 'react';
import {ReceiptText} from 'lucide-react';
import {tr} from './language.mjs';
import {rupiah} from './assistant.mjs';
import TeachForm from './TeachForm.jsx';
import './transaction-batch.css';

export default function TransactionBatchCard({message,busy,active,learningReady,demo,onSave,onCancel,onReceipt,onTeach}){
 const batch=message.batch;if(!batch||message.dismissed)return null;
 return <section className="transaction-batch-card" aria-label={tr('Transaksi dalam pesan ini')}>
  <strong>{tr('{saved} dari {total} transaksi tersimpan',{saved:batch.saved.length,total:batch.items.length})}</strong>
  <ul>{batch.items.map(item=>{const saved=batch.saved.find(row=>row.id===item.id);return <li key={item.id}>
   <div className="batch-item-heading"><b>{item.title}</b><span>{tr(item.type==='income'?'Pemasukan':'Pengeluaran')} · {rupiah(item.amount)}</span></div>
   {batch.deletedIds?.includes(item.id)?<small>{tr('Transaksi ini sudah dihapus.')}</small>:saved?<><button className="chat-receipt" onClick={()=>onReceipt(saved)}><ReceiptText size={16}/>{tr('Nota · ')}{rupiah(saved.amount)}</button><TeachForm transaction={saved} onTeach={onTeach} disabled={busy||!active||!learningReady} demo={demo}/></>:<small>{tr(batch.attempted?'Belum dikonfirmasi':'Menunggu persetujuan')}</small>}
  </li>})}</ul>
  {!batch.done&&<div className="proposal-actions"><button type="button" disabled={busy||!active||!learningReady} onClick={()=>onSave(batch.id)}>{batch.attempted?tr('Coba lagi'):tr('Simpan {count} transaksi',{count:batch.items.length})}</button>{!batch.attempted&&<button type="button" disabled={busy} onClick={()=>onCancel(batch.id)}>{tr('Batal')}</button>}</div>}
  {batch.attempted&&!batch.done&&<small>{tr('Coba lagi memakai ID yang sama. Transaksi yang sudah tersimpan tidak dicatat ulang.')}</small>}
 </section>;
}
