'use client';
import {useState,useEffect,useRef} from 'react';
import {RefreshCw} from 'lucide-react';
const actions={criar_equipe:'Criação de equipe',editar_equipe:'Edição de equipe',criar_escala:'Criação de escala',encerrar_escala:'Encerramento de vigência',substituir_escala:'Substituição de escala'};
const fmt=v=>new Date(v).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'});
export default function AuditoriaEscalas({unidade,call,onAuthError}){
 const [rows,R]=useState([]),[page,P]=useState(1),[more,M]=useState(false),[busy,B]=useState(true),[error,E]=useState(''),[detail,D]=useState(null);
 const seq=useRef(0);
 async function load(){const n=++seq.current;B(true);E('');D(null);try{const r=await call('escalas',{action:'auditoria',unidade_id:unidade,page});if(n===seq.current){R(r.rows||[]);M(!!r.mais)}}catch(e){if(n===seq.current){R([]);M(false);if(e.status===401)onAuthError(e);else E(e.message)}}finally{if(n===seq.current)B(false)}}
 useEffect(()=>{load();return()=>{seq.current++}},[unidade,page]);
 useEffect(()=>{window.addEventListener('rondas-escalas-refresh',load);return()=>window.removeEventListener('rondas-escalas-refresh',load)},[unidade,page]);
 return <article className="panel"><div className="toolbar"><div><h2>Auditoria de equipes e escalas</h2><p>Histórico de alterações da unidade selecionada. Somente leitura.</p></div><button disabled={busy} onClick={load}><RefreshCw size={16}/> Atualizar</button></div>
 {error&&<div role="alert" className="error">{error}</div>}
 {busy?<p>Consultando histórico…</p>:<><div className="tablewrap"><table><thead><tr>{['Data e hora','Operação','Referência','Responsável','Origem','Detalhes'].map(h=><th key={h}>{h}</th>)}</tr></thead><tbody>{rows.map(r=><tr key={r.id}><td>{fmt(r.created_at)}</td><td>{actions[r.acao]||r.acao}</td><td>{r.referencia}</td><td>{r.ator}</td><td>{r.origem}</td><td><button onClick={()=>D(r)}>Ver alteração</button></td></tr>)}</tbody></table></div>{!rows.length&&!error&&<p>Nenhuma alteração encontrada.</p>}<div className="pagination"><button disabled={page<=1} onClick={()=>P(p=>p-1)}>Anterior</button><span>Página {page}</span><button disabled={!more} onClick={()=>P(p=>p+1)}>Próxima</button></div></>}
 {detail&&<div className="overlay" onClick={()=>D(null)}><div className="modal esc-modal" onClick={e=>e.stopPropagation()}><div className="toolbar"><h2>{actions[detail.acao]||detail.acao}</h2><button onClick={()=>D(null)}>Fechar</button></div><p>{detail.referencia} · {fmt(detail.created_at)} · {detail.ator}</p><div className="pointfields">{[['Antes',detail.dados_anteriores],['Depois',detail.dados_novos]].map(([label,val])=><div key={label}><strong>{label}</strong><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:12}}>{val?JSON.stringify(val,null,2):'—'}</pre></div>)}</div></div></div>}
 </article>
}
