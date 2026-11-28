export function validPosition(r){return r.latitude!=null&&r.longitude!=null&&Number.isFinite(Number(r.latitude))&&Number.isFinite(Number(r.longitude))&&Math.abs(Number(r.latitude))<=90&&Math.abs(Number(r.longitude))<=180;}
export function ageMinutes(time,now=Date.now()){const n=Date.parse(time);return Number.isFinite(n)?Math.max(0,(now-n)/60000):null;}
export function trackerStatus(r){
 if(r.turno_ativo===false)return 'fora_turno';
 const known=['fora_turno','aguardando_tracker','sem_comunicacao','pausado','gps_indisponivel','aguardando_gps','gps_degradado','gps_desatualizado','sincronizando','online'];
 if(known.includes(r.tracker_status_v2))return r.tracker_status_v2;
 if(known.includes(r.tracker_status))return r.tracker_status;
 return null;
}
export function ageLabel(seconds){
 if(seconds==null||!Number.isFinite(Number(seconds))||Number(seconds)<0)return '—';
 const n=Math.floor(Number(seconds));if(n<60)return n+' s';
 if(n<3600)return Math.floor(n/60)+' min '+n%60+' s';
 return Math.floor(n/3600)+' h '+Math.floor(n%3600/60)+' min';
}
export function monitorStatus(r,now=Date.now()){
 if(Number(r.criticos)>0)return 'critico';
 if(r.ronda_id&&r.prazo_conclusao&&Date.parse(r.prazo_conclusao)<now)return 'atraso';
 const tracker=trackerStatus(r);
 if(tracker){if(tracker==='online'&&r.ronda_id)return 'andamento';return tracker;}
 const a=ageMinutes(r.recebido_em,now),t=ageMinutes(r.telemetria_em,now);
 if(Number(r.pendencias)>0)return 'atraso';if(r.ronda_id&&(a===null||a>5))return 'sem_comunicacao';if(r.ronda_id)return 'andamento';if(t===null||t>5)return 'sem_comunicacao';return 'aguardando';
}
export const states={critico:['Crítico','#dc2626'],atraso:['Atraso / pendência','#b45309'],sem_comunicacao:['Sem comunicação','#dc2626'],andamento:['Ronda em andamento','#15803d'],aguardando:['Aguardando ronda','#2563eb'],online:['Online · em serviço','#15803d'],gps_indisponivel:['GPS indisponível','#c2410c'],gps_desatualizado:['GPS desatualizado','#a16207'],gps_degradado:['GPS degradado','#a16207'],pausado:['GPS pausado','#b45309'],sincronizando:['Sincronizando','#2563eb'],aguardando_gps:['Aguardando GPS','#2563eb'],aguardando_tracker:['Aguardando Tracker','#64748b'],fora_turno:['Fora de turno','#64748b']};
// Sem comunicação: estado do Tracker quando informado; sem ele, a regra legada (app antigo).
export function communicationLost(r,now=Date.now()){const t=trackerStatus(r);return t?t==='sem_comunicacao':monitorStatus(r,now)==='sem_comunicacao';}
// Opções em cascata Trecho → Unidade → Posto a partir das linhas recebidas.
export function cascadeOptions(rows,{trecho='',unidade=''}={}){
 const uniq=(list,k)=>[...new Set(list.map(r=>r[k]).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'pt-BR',{numeric:true}));
 const inTrecho=rows.filter(r=>!trecho||r.trecho===trecho);
 const inUnidade=inTrecho.filter(r=>!unidade||r.unidade===unidade);
 return {trechos:uniq(rows,'trecho'),unidades:uniq(inTrecho,'unidade'),postos:uniq(inUnidade,'codigo')};
}
export function mapPosition(r){return validPosition(r)&&r.turno_ativo!==false;}
