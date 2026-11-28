export function validPosition(r){return r.latitude!=null&&r.longitude!=null&&Number.isFinite(Number(r.latitude))&&Number.isFinite(Number(r.longitude))&&Math.abs(Number(r.latitude))<=90&&Math.abs(Number(r.longitude))<=180;}
export function ageMinutes(time,now=Date.now()){const n=Date.parse(time);return Number.isFinite(n)?Math.max(0,(now-n)/60000):null;}
export function monitorStatus(r,now=Date.now()){
 if(Number(r.criticos)>0)return 'critico';
 if(r.ronda_id&&r.prazo_conclusao&&Date.parse(r.prazo_conclusao)<now)return 'atraso';
 if(r.tracker_status&&Object.hasOwn(states,r.tracker_status)){
  if(r.tracker_status==='online'&&r.ronda_id)return 'andamento';
  return r.tracker_status;
 }
 const a=ageMinutes(r.recebido_em,now),t=ageMinutes(r.telemetria_em,now);
 if(Number(r.pendencias)>0)return 'atraso';if(r.ronda_id&&(a===null||a>5))return 'sem_comunicacao';if(r.ronda_id)return 'andamento';if(t===null||t>5)return 'sem_comunicacao';return 'aguardando';
}
export const states={critico:['Crítico','#dc2626'],atraso:['Atraso / pendência','#b45309'],sem_comunicacao:['Sem comunicação','#dc2626'],andamento:['Ronda em andamento','#15803d'],aguardando:['Aguardando ronda','#2563eb'],online:['Online · em serviço','#15803d'],gps_indisponivel:['GPS indisponível','#c2410c'],gps_desatualizado:['GPS desatualizado','#a16207'],aguardando_gps:['Aguardando GPS','#2563eb'],aguardando_tracker:['Aguardando Tracker','#64748b'],fora_turno:['Fora de turno','#64748b']};
export function mapPosition(r){return validPosition(r)&&r.turno_ativo!==false;}
