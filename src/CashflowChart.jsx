import React from 'react';
import {useLanguage} from './Language.jsx';
import {tr,getLocale} from './language.mjs';
import {rupiah} from './assistant.mjs';
import {cashflowBins} from './summary.mjs';
import './summary.css';

export default function CashflowChart({rows,month=null}){
 useLanguage();
 const bins=cashflowBins(rows,month,getLocale()),max=Math.max(1,...bins.flatMap(bin=>[bin.income,bin.expense]));
 if(!rows.length)return <div className="empty">{tr('Belum ada transaksi dalam periode ini.')}</div>;
 return <div className="chart cashflow-timeline"><div className="chart-y">{[1,.75,.5,.25,0].map(n=><span key={n}>{max*n>=1000000?(max*n/1000000).toFixed(1)+tr(' jt'):Math.round(max*n/1000)+tr(' rb')}</span>)}</div>
  <div className="plot" style={bins.length>6?{minWidth:bins.length*54}:undefined}><div className="gridlines">{[0,1,2,3,4].map(i=><i key={i}/>)}</div>
   <div className="bars">{bins.map(bin=><div className="bar-group" key={bin.key}><div className="bar-pair"><div title={rupiah(bin.income)} style={{height:Math.max(2,bin.income/max*155)}}/><div title={rupiah(bin.expense)} style={{height:Math.max(2,bin.expense/max*155)}}/></div><span>{bin.label}</span></div>)}</div>
  </div>
 </div>;
}
