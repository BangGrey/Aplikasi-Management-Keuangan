import React from 'react';
import {tr,getLocale} from './language.mjs';
import {rupiah} from './assistant.mjs';
import './transaction-actions.css';

export default function TransactionActionCard({message,busy,onSelect,onConfirm,onCancel,onReceipt}){
 const request=message.actionRequest;if(!request||message.dismissed)return null;
 const selected=request.candidates.find(row=>row.id===request.selectedId),deleting=request.action==='delete';
 return <section className="transaction-action-card" aria-label={tr('Periksa perubahan transaksi')}>
  <div className="transaction-action-candidates">{request.candidates.map(row=><label key={row.id} className={row.id===request.selectedId?'selected':''}>
   <input type="radio" name={'transaction-action-'+request.id} checked={row.id===request.selectedId} disabled={busy||request.attempted||request.done} onChange={()=>onSelect(request.id,row.id)}/>
   <span><b>{row.title}</b><small>{new Date(row.date+'T12:00:00').toLocaleDateString(getLocale())} · {tr(row.type==='income'?'Pemasukan':'Pengeluaran')}</small><small>{rupiah(row.amount)} · {tr(row.category)}</small></span>
  </label>)}</div>
  {selected&&<div className="transaction-action-preview">{deleting?<strong>{tr('Catatan yang dipilih akan dihapus.')}</strong>:<>{request.amount!==null&&<p>{tr('Nominal: {before} → {after}',{before:rupiah(selected.amount),after:rupiah(request.amount)})}</p>}{request.category!==null&&<p>{tr('Kategori: {before} → {after}',{before:tr(selected.category),after:tr(request.category)})}</p>}</>}</div>}
  {!request.done&&<div className="proposal-actions"><button type="button" disabled={busy||!selected} onClick={()=>onConfirm(request.id)}>{request.attempted?tr('Coba lagi'):tr(deleting?'Hapus transaksi terpilih':'Simpan perubahan')}</button>{!request.attempted&&<button type="button" disabled={busy} onClick={()=>onCancel(request.id)}>{tr('Batal')}</button>}</div>}
  {request.done&&request.result?.transaction&&<button type="button" className="chat-receipt" onClick={()=>onReceipt(request.result.transaction)}>{tr('Lihat nota terbaru')}</button>}
 </section>;
}
