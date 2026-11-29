import {brasiliaDate} from './version.mjs';
export function nightStart(value){
 if(typeof value!=='string'||!/^(0\d|1[01]):[0-5]\d$/.test(value))return '—';
 return String(Number(value.slice(0,2))+12).padStart(2,'0')+value.slice(2);
}
export function groupCalendar(rows,start,days){
 if(!Array.isArray(rows)||!Number.isInteger(days)||days<1||days>31||typeof start!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(start))return [];
 const base=new Date(start+'T12:00:00Z');
 if(!Number.isFinite(base.getTime())||base.toISOString().slice(0,10)!==start)return [];
 const byDay=new Map();
 for(const row of rows){if(!row?.inicio_previsto)continue;const t=new Date(row.inicio_previsto);if(!Number.isFinite(t.getTime()))continue;const key=brasiliaDate(t);if(!byDay.has(key))byDay.set(key,[]);byDay.get(key).push(row);}
 return Array.from({length:days},(_,i)=>{const d=new Date(base);d.setUTCDate(d.getUTCDate()+i);const date=d.toISOString().slice(0,10);return {date,rows:(byDay.get(date)||[]).sort((a,b)=>new Date(a.inicio_previsto)-new Date(b.inicio_previsto))}});
}
