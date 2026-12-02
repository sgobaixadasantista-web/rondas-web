'use client';
import {useState,useEffect,useRef} from 'react';
import {Users,CarFront,Clock,ShieldCheck,Eye,RefreshCw} from 'lucide-react';
import {brasiliaDate} from '../lib/version.mjs';
import {previsto,situacao,resumo,movimentacoes} from '../lib/controle-turnos.mjs';
const fmt=v=>v?new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}):'—';
const km=v=>v==null?'—':Number(v).toLocaleString('pt-BR')+' km';
const equipe=v=>v?.split('.').pop()||'—';
const fotoLabel=v=>({placa:'Foto da placa',odometro_inicial:'Foto do odômetro inicial',odometro_final:'Foto do odômetro final'}[v]||v);
const STATUS_VISUAL={
 'Em operação':['#166534','#dcfce7','Turno em operação.'],
 'Sem confirmação':['#92400e','#fef3c7','Prazo excedido; não comprova posto descoberto.'],
 'Efetivo reduzido':['#9a3412','#ffedd5','Efetivo abaixo do previsto.'],
 'Efetivo pendente':['#991b1b','#fee2e2','Efetivo pendente.'],
 'Veículo pendente':['#9a3412','#ffedd5','Veículo obrigatório pendente.'],
 'Turno anterior em andamento':['#6b21a8','#f3e8ff','Turno anterior não encerrado.'],
 'Aguardando confirmação':['#1e40af','#dbeafe','Aguardando confirmação.'],
 'Encerrado':['#475569','#f1f5f9','Turno encerrado.'],
 'Sem previsão válida':['#475569','#f1f5f9','Sem previsão válida na escala.'],
 'Em andamento':['#1e40af','#dbeafe','Turno ainda não encerrado.']
};
function TurnoStatusBadge({status,row}){
 const [color,background,description]=STATUS_VISUAL[status]||['#475569','#f1f5f9',''];
 const hint=[description,'Posto: '+row.codigo,'Efetivo: '+(row.efetivo??'—')+' / '+(row.efetivo_previsto??'—'),'Início previsto: '+fmt(row.inicio_previsto)].join('\n');
 return <span title={hint} style={{display:'inline-flex',alignItems:'center',gap:7,padding:'6px 9px',borderRadius:6,color,background,fontSize:12,fontWeight:600,lineHeight:1.3}}><span aria-hidden="true" style={{width:8,height:8,borderRadius:'50%',background:color,flexShrink:0}}/>{status}</span>;
}
function EfetivoProgress({row}){
 const value=Number(row.efetivo),target=Number(row.efetivo_previsto);
 const valid=row.efetivo!=null&&row.efetivo_previsto!=null&&Number.isFinite(value)&&Number.isFinite(target)&&target>0;
 const percent=valid?Math.max(0,Math.min(100,value/target*100)):0;
 const color=value>=target?'#16a34a':value>0?'#ea580c':'#dc2626';
 return <div style={{minWidth:64,display:'grid',gap:5}}><strong>{row.efetivo??'—'} / {row.efetivo_previsto??'—'}</strong>{valid&&<div role="progressbar" aria-label="Efetivo confirmado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(percent)} aria-valuetext={value+' de '+target} style={{height:4,borderRadius:4,background:'#e2e8f0',overflow:'hidden'}}><div style={{width:percent+'%',height:'100%',background:color,borderRadius:4}}/></div>}</div>;
}
const pct=(n,d)=>d>0?(100*n/d).toLocaleString('pt-BR',{maximumFractionDigits:1})+'%':'—';
const KPI_COLORS={navy:['#0b2942','#e8eff6'],green:['#166534','#dcfce7'],amber:['#92400e','#fef3c7'],blue:['#1e40af','#dbeafe'],orange:['#9a3412','#ffedd5']};
function TurnoCards({k,data,filter,setFilter}){
 const complete=!k.postosSemMeta&&k.efetivoPrevisto>0;
 const items=[
 ['Postos previstos',k.previstos,ShieldCheck,'navy','Total programado','@previstos'],
 ['Turnos ativos',k.ativos,Clock,'green','Turnos não encerrados','@ativos'],
 ['Sem confirmação',k.semConfirmacao,Clock,k.semConfirmacao?'amber':'green',pct(k.semConfirmacao,k.previstos)+' dos previstos','Sem confirmação'],
 ['Efetivo atual / previsto',k.efetivo+' / '+(k.postosSemMeta?'Parcial ('+k.efetivoPrevisto+')':k.efetivoPrevisto),Users,'blue',complete?pct(k.efetivo,k.efetivoPrevisto)+' confirmado':'Meta incompleta ou indisponível','@ativos'],
 ['Postos com efetivo reduzido',k.efetivoReduzido,Users,k.efetivoReduzido?'orange':'green',k.efetivoReduzido?'Abaixo do previsto':'Nenhum registro','Efetivo reduzido'],
 ['Veículo pendente em turno ativo',k.veiculosPendentes,CarFront,k.veiculosPendentes?'orange':'green',k.veiculosPendentes?'Requer atenção':'Nenhuma pendência','@veiculos']
 ];
 return <div className="kpis esc-kpis ct-kpis">{items.map(([label,value,Icon,tone,sub,key],i)=>{
 const [color,bg]=KPI_COLORS[tone];
 return <button type="button" key={label} className="ct-kpi" style={{'--ct-color':color,'--ct-bg':bg}} disabled={!data} aria-pressed={filter===key} title={'Filtrar: '+label} onClick={()=>setFilter(filter===key?'':key)}><div className="ct-kpi-main"><div><small>{label}</small><strong>{data?value:'—'}</strong></div><span className="ct-kpi-icon"><Icon size={20}/></span></div>{i===3&&data&&complete&&<div className="ct-kpi-track" role="progressbar" aria-label="Efetivo confirmado" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100,Math.max(0,Math.round(100*k.efetivo/k.efetivoPrevisto)))}><span style={{width:Math.min(100,Math.max(0,100*k.efetivo/k.efetivoPrevisto))+'%'}}/></div>}<small className="ct-kpi-sub">{data?sub:'Aguardando dados'}</small></button>
 })}<style jsx>{`
 .ct-kpis{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
 .ct-kpi{display:flex;flex-direction:column;align-items:stretch;justify-content:space-between;gap:7px;text-align:left;min-width:0;padding:12px;border:1px solid #e2e8f0;border-top:3px solid var(--ct-color);border-radius:10px;background:#fff;cursor:pointer;transition:box-shadow .15s,border-color .15s;color:#334155}
 .ct-kpi:hover:not(:disabled),.ct-kpi[aria-pressed=true]{box-shadow:0 0 0 2px var(--ct-color)}
 .ct-kpi:focus-visible{outline:2px solid var(--ct-color);outline-offset:2px}
 .ct-kpi:disabled{cursor:default}
 .ct-kpi-main{display:flex;justify-content:space-between;align-items:center;gap:6px}
 .ct-kpi-main>div{min-width:0}
 .ct-kpi small{display:block;font-size:11px;line-height:1.3;color:#475569;white-space:normal}
 .ct-kpi strong{display:block;font-size:23px;line-height:1.25;color:var(--ct-color);font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
 .ct-kpi-icon{display:grid;place-items:center;flex-shrink:0;width:34px;height:34px;border-radius:8px;background:var(--ct-bg);color:var(--ct-color)}
 .ct-kpi-track{height:4px;background:#e2e8f0;border-radius:4px;overflow:hidden}
 .ct-kpi-track span{display:block;height:100%;background:var(--ct-color)}
 @media(max-width:1200px){.ct-kpis{grid-template-columns:repeat(3,minmax(0,1fr))}}
 @media(max-width:640px){.ct-kpis{grid-template-columns:repeat(2,minmax(0,1fr))}}
 `}</style></div>
}
function Table({heads,children}){return <div className="tablewrap"><table><thead><tr>{heads.map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>}
function Foto({label,load}){const [url,U]=useState(''),[error,E]=useState(''),[busy,B]=useState(false);const seq=useRef(0);useEffect(()=>()=>{seq.current++},[]);async function abrir(){const n=++seq.current;B(true);E('');U('');try{const r=await load();if(n===seq.current)U(r.url)}catch(e){if(n===seq.current)E(e.message)}finally{if(n===seq.current)B(false)}}return <div className="ct-photo"><button type="button" onClick={abrir} disabled={busy}><Eye size={16}/>{busy?'Carregando…':label}</button>{error&&<small role="alert">{error}</small>}{url&&<><img src={url} alt={label} referrerPolicy="no-referrer" onError={()=>{U('');E('Foto indisponível. Solicite novamente.')}}/><button type="button" onClick={()=>U('')}>Ocultar foto</button></>}</div>}
export default function ControleTurnos({call,onAuthError}){
 const [opts,O]=useState({trechos:[],unidades:[],postos:[]}),[trecho,T]=useState(''),[unit,U]=useState(''),[tab,Tab]=useState('atual'),[posto,P]=useState(''),[de,De]=useState(brasiliaDate),[ate,Ate]=useState(brasiliaDate),[page,Page]=useState(1),[data,D]=useState(null),[err,E]=useState(''),[busy,B]=useState(false),[detail,Detail]=useState(null),[detailId,DetailId]=useState(''),[detailError,DE]=useState(''),[detailBusy,DB]=useState(false),[sub,Sub]=useState('geral'),[statusFilter,SF]=useState('');const seq=useRef(0),ds=useRef(0);
 const fail=e=>{if(e.status===401||e.status===403)onAuthError(e);else E(e.message)};
 useEffect(()=>{let live=true;call('controle-turnos',{action:'opcoes'}).then(r=>{if(!live)return;O(r);T(r.unidades?.[0]?.trecho_id||'');U(r.unidades?.[0]?.id||'')}).catch(e=>{if(live)fail(e)});return()=>{live=false;seq.current++;ds.current++}},[]);
 async function load(){const n=++seq.current;if(!unit){D(null);B(false);return}B(true);E('');try{const r=await call('controle-turnos',tab==='atual'?{action:'listar',unidade_id:unit}:{action:'historico',unidade_id:unit,posto_id:posto||null,de,ate,page});if(n===seq.current)D(r)}catch(e){if(n===seq.current){D(null);fail(e)}}finally{if(n===seq.current)B(false)}}
 function close(){ds.current++;Detail(null);DetailId('');DE('');DB(false)}
 useEffect(()=>{D(null);close();load();return()=>{seq.current++}},[unit,tab,posto,de,ate,page]);
 useEffect(()=>{const refresh=()=>load();window.addEventListener('rondas-controle-turnos-refresh',refresh);const timer=tab==='atual'&&unit?setInterval(()=>{if(document.visibilityState==='visible')load()},60000):null;return()=>{window.removeEventListener('rondas-controle-turnos-refresh',refresh);if(timer)clearInterval(timer)}},[unit,tab,posto,de,ate,page]);
 async function open(id){const n=++ds.current;DetailId(id);Detail(null);DE('');DB(true);Sub('geral');try{const r=await call('controle-turnos',{action:'detalhar',unidade_id:unit,turno_id:id});if(n===ds.current)Detail(r)}catch(e){if(n===ds.current){if(e.status===401||e.status===403)onAuthError(e);DE(e.message)}}finally{if(n===ds.current)DB(false)}}
 const rows=data?.rows||[],now=Date.parse(data?.consultado_em||''),k=resumo(rows,now),visible=tab==='atual'?rows.filter(r=>!statusFilter||(statusFilter==='@previstos'?previsto(r):statusFilter==='@ativos'?!!r.turno_id&&!r.fim:statusFilter==='@veiculos'?!!r.turno_id&&!r.fim&&r.veiculo_config==='obrigatorio'&&Number(r.veiculos)===0:situacao(r,now)===statusFilter)):rows;
 const picture=(tipo,id)=>call('controle-turnos',{action:'foto',unidade_id:unit,turno_id:detail.turno.turno_id,tipo,evidencia_id:id});
 return <div className="esc-shell ct-shell">
 <div className="filters"><label>Trecho<select value={trecho} onChange={e=>{T(e.target.value);U('');P('');Page(1)}}><option value="">Selecione</option>{opts.trechos.map(t=><option key={t.id} value={t.id}>{t.nome}</option>)}</select></label><label>Unidade<select value={unit} onChange={e=>{U(e.target.value);P('');Page(1)}}><option value="">Selecione</option>{opts.unidades.filter(u=>u.trecho_id===trecho).map(u=><option key={u.id} value={u.id}>{u.nome}</option>)}</select></label></div>
 <div className="pointtabs">{[['atual','Turnos em andamento'],['historico','Histórico de turnos']].map(([v,n])=><button key={v} aria-pressed={tab===v} onClick={()=>{Tab(v);Page(1);P('');SF('')}}>{n}</button>)}</div>
 {err&&<div className="error" role="alert">{err}</div>}
 {tab==='atual'?<><TurnoCards k={k} data={data} filter={statusFilter} setFilter={SF}/><div className="filters"><label>Situação<select value={statusFilter} onChange={e=>SF(e.target.value)}><option value="">Todas</option><option value="@previstos">Postos previstos</option><option value="@ativos">Turnos ativos</option><option value="@veiculos">Veículos pendentes em turnos ativos</option>{['Em operação','Efetivo pendente','Efetivo reduzido','Veículo pendente','Turno anterior em andamento','Sem confirmação','Aguardando confirmação','Encerrado','Sem previsão válida'].map(s=><option key={s}>{s}</option>)}</select></label><small>Efetivo previsto conforme escala vigente. Ausência de confirmação não comprova posto descoberto.</small></div></>:<div className="filters"><label>Posto<select value={posto} onChange={e=>{P(e.target.value);Page(1)}}><option value="">Todos</option>{opts.postos.filter(p=>p.unidade_id===unit).map(p=><option key={p.id} value={p.id}>{p.codigo}</option>)}</select></label><label>De<input type="date" value={de} onChange={e=>{De(e.target.value);Page(1)}}/></label><label>Até<input type="date" value={ate} min={de} onChange={e=>{Ate(e.target.value);Page(1)}}/></label><small>Data de início do turno (Brasília); até 31 dias.</small></div>}
 <article className="panel"><div className="toolbar"><h2>{tab==='atual'?'Confirmações do turno previsto':'Histórico de confirmações'}</h2><small>{busy?'Atualizando…':data?.consultado_em?fmt(data.consultado_em):''}</small></div>
 {!unit?<p>Selecione uma unidade.</p>:!data?<p>{busy?'Carregando…':err?'Consulta indisponível.':'Sem dados.'}</p>:<><Table heads={['Posto','Equipe','Previsto','Início real','Efetivo','Veículo','Situação','Detalhes']}>{visible.map(r=><tr key={r.turno_id||r.posto_id}><td><strong>{r.codigo}</strong><p>{r.nome}</p></td><td>{equipe(r.equipe_codigo_registrado||r.equipe_prevista)}</td><td>{fmt(r.inicio_previsto)}</td><td>{fmt(r.inicio)}</td><td>{tab==='atual'?<EfetivoProgress row={r}/>:r.efetivo}</td><td>{r.veiculo_config==='sem_veiculo'&&!r.veiculos?'N/A':r.veiculos||'—'}</td><td><TurnoStatusBadge status={tab==='atual'?situacao(r,now):r.fim?'Encerrado':'Em andamento'} row={r}/></td><td>{r.turno_id?<button onClick={()=>open(r.turno_id)}><Eye size={16}/> Ver</button>:'—'}</td></tr>)}</Table>{!visible.length&&<p className="empty">Nenhum registro encontrado.</p>}{tab==='historico'&&<div className="toolbar"><button disabled={busy||page===1} onClick={()=>Page(p=>p-1)}>Anterior</button><span>Página {page}</span><button disabled={busy||!data.mais} onClick={()=>Page(p=>p+1)}>Próxima</button></div>}</>}</article>
 {detailId&&<div className="overlay" onClick={close}><section className="modal pointmodal ct-modal" role="dialog" aria-modal="true" aria-label="Detalhes do turno" onClick={e=>e.stopPropagation()}><div className="toolbar"><h2>Confirmação de turno {detail?.turno.codigo||''}</h2><button onClick={close}>Fechar</button></div>{detailBusy&&<p>Carregando…</p>}{detailError&&<p className="error">{detailError}</p>}{detail&&<><div className="ct-summary"><div><small>Equipe registrada</small><strong>{equipe(detail.turno.equipe_codigo_registrado)}</strong></div><div><small>Início previsto</small><strong>{fmt(detail.turno.inicio_previsto)}</strong></div><div><small>Início real</small><strong>{fmt(detail.turno.inicio)}</strong></div><div><small>Encerramento</small><strong>{fmt(detail.turno.fim)}</strong></div><div><small>Validação do início</small><strong>{detail.turno.validacao_inicio||'—'}</strong></div><div><small>Configuração atual de veículo</small><strong>{detail.turno.veiculo_config}</strong></div></div>{detail.turno.justificativa_inicio&&<p>Justificativa: {detail.turno.justificativa_inicio}</p>}<div className="pointtabs">{[['geral','Geral'],['efetivo','Efetivo'],['veiculo','Veículos'],['historico','Movimentações']].map(([v,n])=><button key={v} aria-pressed={sub===v} onClick={()=>Sub(v)}>{n}</button>)}</div>
 {(sub==='geral'||sub==='efetivo')&&<><h3>Efetivo · {detail.colaboradores.length} registros</h3><div className="ct-items">{detail.colaboradores.map(c=><article key={c.id} className="ct-item"><strong>{c.nome_snapshot}</strong><p>Matrícula: {c.matricula_snapshot}</p><p>Entrada: {fmt(c.entrada)}</p><p>Saída: {fmt(c.saida)}</p><span className="status">{c.saida?'Saída registrada':detail.turno.fim?'Turno encerrado':'Presente'}</span>{c.tem_selfie?<Foto label="Ver selfie" load={()=>picture('selfie',c.id)}/>:<small>Sem selfie registrada</small>}</article>)}</div>{!detail.colaboradores.length&&<p>Sem registros de efetivo.</p>}</>}
 {(sub==='geral'||sub==='veiculo')&&<><h3>Veículos · {detail.veiculos.length} movimentações</h3>{detail.veiculos.map(v=><article className="ct-item" key={v.id}><div className="toolbar"><strong>{v.placa_snapshot}</strong><span className="status">{v.saida?'Saída registrada':'Sem saída registrada'}</span></div><div className="ct-summary"><div><small>Entrada</small><strong>{fmt(v.entrada)}</strong></div><div><small>Saída</small><strong>{fmt(v.saida)}</strong></div><div><small>Odômetro inicial</small><strong>{km(v.odometro_inicial)}</strong></div><div><small>Odômetro final</small><strong>{km(v.odometro_final)}</strong></div><div><small>Distância percorrida</small><strong>{km(v.km_percorrido)}</strong></div></div>{v.motivo_saida&&<p>Motivo: {v.motivo_saida}</p>}{v.justificativa_substituicao&&<p>Justificativa: {v.justificativa_substituicao}</p>}<div className="ct-items">{detail.evidencias.filter(e=>e.turno_veiculo_id===v.id).map(e=><Foto key={e.id} label={fotoLabel(e.tipo)} load={()=>picture('veiculo',e.id)}/>)}</div></article>)}{!detail.veiculos.length&&<p>Sem registro de veículo neste turno.</p>}</>}
 {sub==='historico'&&<ol className="audit-timeline"><li><small>{fmt(detail.turno.inicio)}</small><strong>Início do turno</strong></li>{movimentacoes(detail.colaboradores,detail.veiculos).map(e=><li key={e.key}><small>{fmt(e.hora)}</small><strong>{e.tipo}</strong><span>{e.descricao}</span></li>)}{detail.turno.fim&&<li><small>{fmt(detail.turno.fim)}</small><strong>Encerramento do turno</strong></li>}</ol>}</>}</section></div>}
 </div>;
}
