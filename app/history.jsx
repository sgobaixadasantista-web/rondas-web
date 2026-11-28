'use client';
import {useEffect,useRef,useState} from 'react';
import {createMap} from '../lib/maps.mjs';
import {validPosition,ageLabel} from '../lib/monitor.mjs';
const date=x=>x?new Date(x).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}):'—';
const coord=r=>[Number(r.latitude),Number(r.longitude)];
const period=days=>{const end=Date.now();return {inicio:new Date(end-days*86400000).toISOString(),fim:new Date(end).toISOString()}};
function Trajectory({rows,selected}){
 const host=useRef(null),map=useRef(null);
 const [ready,R]=useState(false),[error,E]=useState('');
 useEffect(()=>{let live=true;createMap(host.current,{center:[-24.02,-46.46],zoom:11,onError:m=>{if(live)E(m)}}).then(m=>{if(!live){m.destroy();return}map.current=m;if(m.notice)E(m.notice);R(true)}).catch(()=>{if(live)E('Mapa indisponível; consulte a tabela.')});return()=>{live=false;map.current?.destroy();map.current=null}},[]);
 useEffect(()=>{const m=map.current;if(!ready||!m)return;m.clear();const good=rows.filter(validPosition);if(!good.length)return;
 // Do not connect gaps longer than five minutes or invalid points.
 let segment=[],previous=null;
 const draw=()=>{if(segment.length>1)m.polyline(segment,{color:'#2563eb'});segment=[]};
 for(const r of rows){if(!validPosition(r)){draw();previous=null;continue}
 const time=Date.parse(r.capturado_em);if(previous===null||!Number.isFinite(time)||time-previous>300000||time<previous)draw();
 segment.push(coord(r));previous=Number.isFinite(time)?time:null;}draw();
 m.marker(coord(good[0]),{radius:8,color:'#15803d',title:'Primeira posição · '+date(good[0].capturado_em)});
 if(good.length>1)m.marker(coord(good[good.length-1]),{radius:8,color:'#b91c1c',title:'Última posição · '+date(good[good.length-1].capturado_em)});
 m.fit(good.map(coord),{padding:40,maxZoom:17});m.resize();
 },[ready,rows]);
 useEffect(()=>{if(!ready||!map.current||!selected)return;const r=rows.find(x=>x.id===selected);if(validPosition(r||{}))map.current.setView(coord(r),17)},[ready,rows,selected]);
 return <><div className="monitor-map" ref={host} role="region" aria-label="Trajeto histórico GPS"/>{error&&<p className="error" role="alert">{error}</p>}</>;
}
const auditLabels={iniciar_turno:'Início do turno',encerrar_turno:'Encerramento do turno',tracker_pausar:'Pausa confirmada pela telemetria',tracker_retomar:'Retomada confirmada pela telemetria',tracker_pausa_local:'Pausa registrada no aparelho',tracker_retomada_local:'Retomada registrada no aparelho'};
function AuditTimeline({data}){
 const rows=data.rows||[];
 return <section aria-label="Auditoria do turno"><h3>Linha do tempo operacional · {data.turno?.posto}</h3><p className="dashboardnote">Eventos ordenados pelo recebimento no servidor. O horário local é informado pelo aparelho e não é verificado. A ação local e a confirmação da telemetria são registros distintos; não devem ser contadas como duas pausas.</p>
 {rows.length?<ol className="audit-timeline">{rows.map(r=><li key={r.id}><strong>{auditLabels[r.acao]||r.acao}</strong><span>{r.fonte==='dispositivo'?'Registro do aparelho':'Registro do servidor'}</span>{r.fonte==='dispositivo'&&<small>Horário informado: {date(r.ocorrido_em)}</small>}<small>Registro no servidor: {date(r.registrado_em)}</small></li>)}</ol>:<p>Nenhum evento de auditoria encontrado para este turno.</p>}</section>
}
export default function History({call,onAuthError}){
 const [posts,P]=useState([]),[post,S]=useState(''),[days,D]=useState('1'),[turns,T]=useState([]),[turn,U]=useState(''),[range,Q]=useState(null),[data,A]=useState(null),[err,E]=useState(''),[busy,B]=useState(false),[limited,L]=useState(false),[page,G]=useState(0),[selected,X]=useState(''),[audit,J]=useState(null);
 const generation=useRef(0),live=useRef(false);
 async function run(action,body,apply){const g=++generation.current;B(true);E('');try{const r=await call('historico',{action,...body});if(live.current&&g===generation.current){apply(r);L(!!r.limited)}}catch(e){if(live.current&&g===generation.current){E(e.message);if(e.status===401||e.status===403)onAuthError?.(e)}}finally{if(live.current&&g===generation.current)B(false)}}
 useEffect(()=>{live.current=true;run('postos',{},r=>P(r.rows||[]));return()=>{live.current=false;generation.current++}},[]);
 function reset(){generation.current++;B(false);E('');T([]);U('');Q(null);A(null);J(null);X('');G(0);L(false)}
 const rows=data?.rows||[];
 return <article className="panel"><div className="toolbar"><h2>Histórico GPS</h2><button disabled={busy} onClick={()=>{reset();S('');run('postos',{},r=>P(r.rows||[]))}}>Atualizar postos</button></div>
 <div className="filters"><label>Posto<select value={post} onChange={e=>{reset();S(e.target.value)}}><option value="">Selecione</option>{posts.map(p=><option key={p.id} value={p.id}>{p.codigo} · {p.nome}</option>)}</select></label>
 <label>Período<select value={days} onChange={e=>{reset();D(e.target.value)}}><option value="1">Últimas 24 horas</option><option value="3">Últimos 3 dias</option><option value="7">Últimos 7 dias</option></select></label>
 <button disabled={busy||!post} onClick={()=>{const p=period(Number(days));T([]);U('');A(null);J(null);X('');G(0);Q(p);run('turnos',{posto_id:post,...p},r=>T(r.rows||[]))}}>Consultar turnos</button>
 <label>Turno<select value={turn} onChange={e=>{generation.current++;B(false);U(e.target.value);A(null);J(null);X('');G(0);E('')}}><option value="">Selecione</option>{turns.map(t=><option key={t.id} value={t.id}>{date(t.inicio)} · {t.fim?'Encerrado':'Ativo'} · {t.pontos} posições</option>)}</select></label>
 <button disabled={busy||!turn||!range} onClick={()=>{A(null);J(null);X('');G(0);run('trajeto',{turno_id:turn,...range},A)}}>Exibir trajeto</button><button disabled={busy||!turn} onClick={()=>{J(null);run('auditoria',{turno_id:turn},J)}}>Consultar auditoria</button></div>
 {busy&&<p role="status">Consultando histórico…</p>}{err&&<p className="error" role="alert">{err}</p>}{limited&&<p className="error" role="alert">Limite da consulta atingido. Resultado parcial.</p>}
 {!busy&&range&&!turns.length&&!err&&<p>Nenhum turno com posições neste período.</p>}
 {data&&<><p><strong>{data.turno?.posto} · {rows.length} posições recebidas</strong> — {date(data.turno?.inicio)} até {data.turno?.fim?date(data.turno.fim):'turno ativo'}</p>
 {rows.length>0?<><Trajectory rows={rows} selected={selected}/><p className="dashboardnote">Linhas unem apenas amostras consecutivas com intervalo de até cinco minutos; não representam navegação nem percurso confirmado entre pontos. Verde: primeira posição; vermelho: última.</p>
 <div className="tablewrap"><table><thead><tr>{['Captura','Recebimento','Atraso','Precisão','Velocidade','Latitude','Longitude','Mapa'].map(n=><th key={n}>{n}</th>)}</tr></thead><tbody>{rows.slice(page*20,page*20+20).map(r=><tr key={r.id}><td>{date(r.capturado_em)}</td><td>{date(r.recebido_em)}</td><td>{ageLabel(r.atraso_s)}</td><td>{r.precisao_m==null?'—':Number(r.precisao_m).toFixed(1)+' m'}</td><td>{r.velocidade_m_s==null?'—':(Number(r.velocidade_m_s)*3.6).toFixed(1)+' km/h'}</td><td>{r.latitude==null?'—':Number(r.latitude).toFixed(6)}</td><td>{r.longitude==null?'—':Number(r.longitude).toFixed(6)}</td><td><button disabled={!validPosition(r)} onClick={()=>X(r.id)}>Localizar</button></td></tr>)}</tbody></table></div><div className="pagination"><span>{page*20+1}–{Math.min(rows.length,page*20+20)} de {rows.length}</span><button disabled={page===0} onClick={()=>G(p=>p-1)}>Anterior</button><button disabled={(page+1)*20>=rows.length} onClick={()=>G(p=>p+1)}>Próxima</button></div></>:<p>Nenhuma posição no intervalo consultado.</p>}</>}
 {audit&&<AuditTimeline data={audit}/>}
 <p className="dashboardnote">Retenção GPS de sete dias. Dados de posição são restritos à sessão autenticada da Central.</p></article>
}
