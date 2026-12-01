import React from 'react';
import {tr,getLocale} from './language.mjs';
import {rupiah} from './assistant.mjs';
import './transaction-actions.css';

export default function BulkCategoryCard({message,busy,onToggle,onConfirm,onCancel}){
 const request=message.categoryBatch;if(!request||message.dismissed)return null;
 return <section className="bulk-category-card transaction-action-card" aria-label={tr('Periksa perubahan kategori massal')}>
  <strong>{tr('Kategori tujuan: {category}',{category:tr(request.category)})}</strong>
  {request.fromCategory&&<small>{tr('Hanya dari kategori {category}',{category:tr(request.fromCategory)})}</small>}
  {request.missing.length>0&&<p>{tr('Tidak ditemukan pada kategori sumber: {names}',{names:request.missing.join(', ')})}</p>}
  {request.unchanged.length>0&&<p>{tr('Kategori sudah sesuai: {names}',{names:request.unchanged.join(', ')})}</p>}
  {request.ambiguous.length>0&&<p>{tr('Beberapa nama cocok dengan lebih dari satu catatan. Pilih catatan yang dimaksud.')}</p>}
  <div className="transaction-action-candidates">{request.candidates.map(row=><label key={row.id} className={request.selectedIds.includes(row.id)?'selected':''}><input type="checkbox" value={row.id} checked={request.selectedIds.includes(row.id)} disabled={busy||request.attempted||request.done} onChange={()=>onToggle(request.id,row.id)}/><span><b>{row.title}</b><small>{new Date(row.date+'T12:00:00').toLocaleDateString(getLocale())} · {tr(row.type==='income'?'Pemasukan':'Pengeluaran')} · {rupiah(row.amount)}</small><small>{tr(row.category)} → {tr(request.category)}</small></span></label>)}</div>
  <small>{tr('{count} transaksi dipilih',{count:request.selectedIds.length})}</small>
  {!request.done&&<div className="proposal-actions"><button type="button" disabled={busy||!request.selectedIds.length} onClick={()=>onConfirm(request.id)}>{request.attempted?tr('Coba lagi'):tr('Ubah kategori {count} transaksi',{count:request.selectedIds.length})}</button>{!request.attempted&&<button type="button" disabled={busy} onClick={()=>onCancel(request.id)}>{tr('Batal')}</button>}</div>}
 </section>;
}
