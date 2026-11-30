// Order by when a record was entered, including backdated transactions.
// Older demo records have no creation time; their transaction date is the fallback.
export function newestTransactions(rows){
 return rows.map((row,index)=>({row,index,time:Date.parse(row.created_at||row.date)||0,
  fraction:Number((row.created_at?.match(/\.(\d+)/)?.[1]||'').slice(3).padEnd(6,'0'))}))
  .sort((a,b)=>b.time-a.time||b.fraction-a.fraction||b.index-a.index).map(({row})=>row);
}

export async function loadTransactions(db,userId){
 const rows=[];
 for(let offset=0;;offset+=1000){
  const {data,error}=await db.from('transactions').select('*').eq('user_id',userId)
   .order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+999);
  if(error)throw error;
  rows.push(...data);if(data.length<1000)return rows;
 }
}
