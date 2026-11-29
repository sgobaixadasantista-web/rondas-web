export const VERSION='2.2.0';
export function brasiliaDate(now=new Date()){
 const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(now);
 const get=t=>parts.find(p=>p.type===t).value;
 return `${get('year')}-${get('month')}-${get('day')}`;
}
export function newerVersion(remote,local=VERSION){
 if(typeof remote!=='string'||!/^\d+\.\d+\.\d+$/.test(remote))return false;
 const a=remote.split('.').map(Number),b=local.split('.').map(Number);
 for(let i=0;i<3;i++){if(a[i]!==b[i])return a[i]>b[i]}
 return false;
}
