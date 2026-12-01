import {test} from 'node:test';
import assert from 'node:assert/strict';
import {summarizePeriod,cashflowBins} from '../src/summary.mjs';

const rows=[
 {date:'2024-02-10',type:'income',amount:'1000000'},
 {date:'2024-02-11',type:'expense',amount:'200000'},
 {date:'2025-11-01',type:'income',amount:'2000000'},
 {date:'2025-11-30',type:'expense',amount:'500000'},
 {date:'2026-12-01',type:'income',amount:'3000000'},
 {date:'2026-12-31',type:'expense',amount:'750000'},
];

test('all-time balances include every month and previous years, while a selected month is isolated',()=>{
 const total=summarizePeriod(rows);assert.equal(total.rows.length,6);assert.equal(total.income,6000000);assert.equal(total.expense,1450000);assert.equal(total.balance,4550000);
 const previous=summarizePeriod(rows,'2025-11');assert.equal(previous.rows.length,2);assert.equal(previous.income,2000000);assert.equal(previous.expense,500000);assert.equal(previous.balance,1500000);
 const december=summarizePeriod(rows,'2026-12');assert.equal(december.rows.length,2);assert.equal(december.balance,2250000);
 assert.deepEqual(summarizePeriod(rows,'2025-12'),{rows:[],income:0,expense:0,balance:0});
 assert.equal(summarizePeriod([{date:'2024-01-01',type:'expense',amount:5000}]).balance,-5000);
});

test('all-time charts group different years separately and account for all recorded money',()=>{
 const bins=cashflowBins(rows);assert.deepEqual(bins.map(b=>b.label),['2024','2025','2026']);
 assert.equal(bins.reduce((sum,b)=>sum+b.income,0),6000000);assert.equal(bins.reduce((sum,b)=>sum+b.expense,0),1450000);
 const months=cashflowBins([rows[4],{date:'2026-11-30',type:'expense',amount:7000}],null,'en-US');
 assert.deepEqual(months.map(b=>b.key),['2026-11','2026-12']);assert.ok(months[0].label.includes('Nov'));assert.ok(months[1].label.includes('Dec'));
 const daily=cashflowBins(rows,'2026-12');assert.equal(daily.length,6);assert.equal(daily[0].income,3000000);assert.equal(daily[5].expense,750000);
 assert.equal(daily.reduce((sum,b)=>sum+b.income+b.expense,0),3750000,'other years must not leak into monthly bins');
 assert.deepEqual(cashflowBins([]),[]);
});
