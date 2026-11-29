import postgres from "npm:postgres@3.4.7";
const db=postgres(Deno.env.get("SUPABASE_DB_URL")!,{max:1,prepare:false,idle_timeout:10,connect_timeout:10});
const out=(s:number,v:unknown)=>Response.json(v,{status:s,headers:{"Cache-Control":"no-store"}});
const uuid=(x:unknown)=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
Deno.serve(async req=>{try{
if(req.method!=="POST")return out(405,{error:"Método inválido"});
const token=req.headers.get("authorization");if(!token||!/^Bearer \S+$/.test(token))return out(401,{error:"Autenticação obrigatória"});
const auth=await fetch(Deno.env.get("SUPABASE_URL")+"/functions/v1/rondas-auth",{method:"POST",headers:{Authorization:token,apikey:Deno.env.get("SUPABASE_ANON_KEY")!,"Content-Type":"application/json"},body:JSON.stringify({action:"me"}),signal:AbortSignal.timeout(10000)});
if(!auth.ok)return out(auth.status===401?401:403,{error:"Sessão não validada"});
const who=await auth.json();if(!uuid(who.user_id)||!["admin","central"].includes(who.papel))return out(403,{error:"Acesso negado"});
const raw=await req.text();if(raw.length>4000)return out(413,{error:"Requisição muito grande"});let b;try{b=JSON.parse(raw)}catch{return out(400,{error:"JSON inválido"})}
if(!b||!["listar","detalhar","monitor","indicadores"].includes(b.action))return out(400,{error:"Ação inválida"});
const days=b.periodo==="30d"?29:b.periodo==="7d"?6:0;if(b.periodo&&!["hoje","7d","30d"].includes(b.periodo))return out(400,{error:"Período inválido"});
if(b.empresa_id&&!uuid(b.empresa_id))return out(400,{error:"Empresa inválida"});
if(b.action==="detalhar"&&!uuid(b.id))return out(400,{error:"ID inválido"});
const result=await db.begin(async tx=>{
const [p]=await tx`select papel from rondas.perfis where user_id=${who.user_id}::uuid and ativo and papel in ('admin','central') for share`;if(!p)return null;
if(b.action==="detalhar"){
const [row]=await tx`select r.id,r.status,r.tipo,r.horario_previsto,r.inicio_real,r.termino_real,r.prazo_inicio,r.prazo_conclusao,p.codigo posto,o.nome roteiro,r.origem,r.motivo_solicitacao,p.empresa_id,e.nome empresa from rondas.rondas r join rondas.postos p on p.id=r.posto_id left join rondas.empresas e on e.id=p.empresa_id left join rondas.roteiros o on o.id=r.roteiro_id where r.id=${b.id}::uuid`;
if(!row)return {missing:true};
const pontos=await tx`select rp.id,rp.ordem,rp.nome_snapshot,rp.obrigatorio,rr.metodo,rr.status_validacao,rr.registrado_em from rondas.ronda_pontos rp left join lateral(select metodo,status_validacao,registrado_em from rondas.ronda_registros where ronda_ponto_id=rp.id order by registrado_em desc limit 1) rr on true where rp.ronda_id=${b.id}::uuid order by rp.ordem`;return {row,pontos};}
if(b.action==="monitor"){const rows=await tx`select r.id,p.codigo posto,r.status,r.horario_previsto,r.prazo_conclusao,g.latitude,g.longitude,g.precisao_m,g.capturado_em,g.recebido_em from rondas.rondas r join rondas.postos p on p.id=r.posto_id left join rondas.ronda_ultima_posicao g on g.ronda_id=r.id and g.posto_id=r.posto_id where r.status='em_andamento' order by r.horario_previsto limit 200`;return {rows,at:new Date().toISOString()};}
if(b.action==="indicadores"){const rows=await tx`select p.codigo posto,sum(d.previstas)::int previstas,sum(d.elegiveis)::int elegiveis,sum(d.concluidas)::int concluidas,sum(d.pontuais)::int pontuais,sum(d.nao_realizadas)::int nao_realizadas,sum(d.irregularidades)::int irregularidades,sum(d.irregularidades_resolvidas)::int resolvidas,sum(d.pontos_previstos)::int pontos_previstos,sum(d.pontos_validados)::int pontos_validados from rondas.vw_indicadores_origem_diaria d join rondas.postos p on p.id=d.posto_id where d.dia between (now() at time zone 'America/Sao_Paulo')::date-${days}::int and (now() at time zone 'America/Sao_Paulo')::date group by p.codigo order by p.codigo`;return {rows};}
const page=Number(b.page??1);if(!Number.isInteger(page)||page<1||page>10000)return {invalid:true};const status=typeof b.status==="string"?b.status.slice(0,50):"";
const empresa=b.empresa_id||null;const modalidade=b.modalidade||'';if(!['','programada','extraordinaria','solicitada_central','ponto_avulso','extraordinaria_sem_origem'].includes(modalidade))return {invalid:true};
const rows=await tx`select r.id,r.posto,r.roteiro,r.tipo,r.origem,r.modalidade,r.empresa_id,r.empresa,r.ponto,r.status,r.horario_previsto,r.prazo_inicio,r.prazo_conclusao,r.inicio_real,r.termino_real,r.pontos_previstos::int,r.pontos_validados::int from rondas.vw_rondas_modalidades r where r.dia between (now() at time zone 'America/Sao_Paulo')::date-${days}::int and (now() at time zone 'America/Sao_Paulo')::date and (${status}='' or r.status=${status}) and (${empresa}::uuid is null or r.empresa_id=${empresa}::uuid) and (${modalidade}='' or r.modalidade=${modalidade}) order by r.horario_previsto desc,r.id limit 51 offset ${(page-1)*50}`;return {rows:rows.slice(0,50),more:rows.length>50};});
return !result?out(403,{error:"Acesso negado"}):result.missing?out(404,{error:"Ronda não encontrada"}):result.invalid?out(400,{error:"Página inválida"}):out(200,result);
}catch(e:any){console.error("rondas-gestao",e?.code??"erro");return out(500,{error:"Falha interna"});}});