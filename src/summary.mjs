export function summarizePeriod(transactions,month=null){
 const rows=month?transactions.filter(row=>row.date.startsWith(month)):transactions;
 const income=rows.filter(row=>row.type==='income').reduce((total,row)=>total+Number(row.amount),0);
 const expense=rows.filter(row=>row.type==='expense').reduce((total,row)=>total+Number(row.amount),0);
 return {rows,income,expense,balance:income-expense};
}

export function cashflowBins(rows,month=null,locale='id-ID'){
 if(month){
  const bins=Array.from({length:6},(_,i)=>({key:String(i),label:`${i*5+1}–${i===5?'31':i*5+5}`,income:0,expense:0}));
  rows.filter(row=>row.date.startsWith(month)).forEach(row=>{bins[Math.min(5,Math.floor((Number(row.date.slice(-2))-1)/5))][row.type]+=Number(row.amount)});
  return bins;
 }
 // Across years, compare yearly totals. Within one year, compare months.
 // All bins together always account for every record in the selected period.
 const yearly=new Set(rows.map(row=>row.date.slice(0,4))).size>1,bins=new Map();
 for(const row of rows){
  const key=row.date.slice(0,yearly?4:7);
  if(!bins.has(key))bins.set(key,{key,label:yearly?key:new Intl.DateTimeFormat(locale,{month:'short',year:'2-digit'}).format(new Date(key+'-01T12:00:00')),income:0,expense:0});
  bins.get(key)[row.type]+=Number(row.amount);
 }
 return [...bins.values()].sort((a,b)=>a.key.localeCompare(b.key));
}
