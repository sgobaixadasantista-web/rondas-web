
import postgres from "npm:postgres@3.4.7";
const db=postgres(Deno.env.get("SUPABASE_DB_URL")!,{max:1,prepare:false,idle_timeout:10,connect_timeout:10});
const url=Deno.env.get("SUPABASE_URL")!, key=Deno.env.get("SUPABASE_ANON_KEY")!;
const out=(status:number,x:unknown)=>new Response(JSON.stringify(x),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const uuid=(x:unknown)=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
Deno.serve(async req=>{
 if(req.method!=="POST")return out(405,{error:"Método inválido"});
 try{
 const token=req.headers.get("Authorization");if(!token||!/^Bearer \S+$/.test(token))return out(401,{error:"Autenticação obrigatória"});
 const auth=await fetch(url+"/functions/v1/rondas-auth",{method:"POST",headers:{Authorization:token,apikey:key,"Content-Type":"application/json"},body:JSON.stringify({action:"me"}),signal:AbortSignal.timeout(10000)});
 if(!auth.ok)return out(auth.status===401?401:auth.status===403?403:502,{error:"Sessão não validada"});
 const who=await auth.json();if(!uuid(who.user_id)||!["admin","central"].includes(who.papel))return out(403,{error:"Acesso negado"});
 const raw=await req.text();if(raw.length>4000)return out(413,{error:"Requisição muito grande"});
 let b;try{b=JSON.parse(raw)}catch{return out(400,{error:"JSON inválido"})}
 if(!b||typeof b!=="object"||Array.isArray(b))return out(400,{error:"Dados inválidos"});
 const t=b.trecho_id||null,u=b.unidade_id||null,period=b.periodo||"hoje";
 if((t&&!uuid(t))||(u&&!uuid(u))||!["hoje","7d","30d"].includes(period))return out(400,{error:"Filtro inválido"});
 const days=period==="7d"?6:period==="30d"?29:0;
 const result=await db.begin(async tx=>{
 const [p]=await tx`select papel from rondas.perfis where user_id=${who.user_id}::uuid and ativo and papel in ('admin','central') for share`;if(!p)return null;
 const trechos=await tx`select id,codigo,nome from rondas.trechos where ativo order by codigo`;
 const unidades=await tx`select id,codigo,nome,trecho_id from rondas.unidades where ativo order by codigo`;
 const [r]=await tx`with escopo as (select p.id from rondas.postos p join rondas.unidades u on u.id=p.unidade_id where (${t}::uuid is null or u.trecho_id=${t}::uuid) and (${u}::uuid is null or u.id=${u}::uuid)), janela as (select (now() at time zone 'America/Sao_Paulo')::date-${days}::int ini,(now() at time zone 'America/Sao_Paulo')::date fim)
 select
 (select count(*)::int from rondas.rondas r,janela j where r.posto_id in(select id from escopo) and r.tipo='programada' and (r.horario_previsto at time zone 'America/Sao_Paulo')::date between j.ini and j.fim and not(r.status='cancelada' and r.inicio_real is null)) previstas,
 (select count(*)::int from rondas.rondas where posto_id in(select id from escopo) and status='em_andamento') andamento,
 (select count(*)::int from rondas.rondas r,janela j where r.posto_id in(select id from escopo) and r.status='concluida' and (r.termino_real at time zone 'America/Sao_Paulo')::date between j.ini and j.fim) concluidas,
 (select count(*)::int from rondas.alertas where status<>'resolvido' and (posto_id in(select id from escopo) or (posto_id is null and ${t}::uuid is null and ${u}::uuid is null))) alertas,
 (select count(*)::int from rondas.postos where ativo and id in(select id from escopo)) postos,
 (select count(*)::int from rondas.colaboradores c where c.ativo and ((${t}::uuid is null and ${u}::uuid is null) or exists(select 1 from rondas.posto_colaboradores pc where pc.colaborador_id=c.id and pc.ativo and pc.posto_id in(select id from escopo)))) colaboradores`;
 const latest=await tx`select r.id,p.codigo posto,r.tipo,r.origem,r.status,r.horario_previsto from rondas.rondas r join rondas.postos p on p.id=r.posto_id join rondas.unidades u on u.id=p.unidade_id where (${t}::uuid is null or u.trecho_id=${t}::uuid) and (${u}::uuid is null or u.id=${u}::uuid) and (r.horario_previsto at time zone 'America/Sao_Paulo')::date between (now() at time zone 'America/Sao_Paulo')::date-${days}::int and (now() at time zone 'America/Sao_Paulo')::date order by r.horario_previsto desc limit 10`;
 const [indicadores]=await tx`select coalesce(sum(d.irregularidades),0)::int irregularidades,coalesce(sum(d.irregularidades_resolvidas),0)::int irregularidades_resolvidas,coalesce(sum(d.passagens_nfc),0)::int passagens_nfc,coalesce(sum(d.passagens_qr),0)::int passagens_qr,coalesce(sum(d.passagens_excecao),0)::int passagens_excecao,coalesce(sum(d.pontos_previstos),0)::int pontos_previstos,coalesce(sum(d.pontos_validados),0)::int pontos_validados from rondas.vw_indicadores_origem_diaria d join rondas.postos p on p.id=d.posto_id join rondas.unidades un on un.id=p.unidade_id where (${t}::uuid is null or un.trecho_id=${t}::uuid) and (${u}::uuid is null or un.id=${u}::uuid) and d.dia between (now() at time zone 'America/Sao_Paulo')::date-${days}::int and (now() at time zone 'America/Sao_Paulo')::date`;
 const [fila]=await tx`select count(*)::int validacoes_pendentes from rondas.ronda_registros rr join rondas.postos p on p.id=rr.posto_id join rondas.unidades un on un.id=p.unidade_id where rr.status_validacao='pendente' and (${t}::uuid is null or un.trecho_id=${t}::uuid) and (${u}::uuid is null or un.id=${u}::uuid)`;
 const [modalidades]=await tx`select count(*) filter(where modalidade='programada' and status='concluida')::int programadas_concluidas,count(*) filter(where modalidade='extraordinaria' and status='concluida')::int extras_espontaneas_concluidas,count(*) filter(where modalidade='solicitada_central' and status='concluida')::int extras_central_concluidas,count(*) filter(where modalidade='extraordinaria_sem_origem' and status='concluida')::int extras_sem_origem_concluidas,count(*) filter(where modalidade='ponto_avulso' and status='concluida')::int avulsos_validados,count(*) filter(where modalidade='ponto_avulso' and status='em_validacao')::int avulsos_pendentes,count(*) filter(where modalidade='ponto_avulso' and status='incompleta')::int avulsos_incompletos from rondas.vw_rondas_modalidades where (${t}::uuid is null or trecho_id=${t}::uuid) and (${u}::uuid is null or unidade_id=${u}::uuid) and (termino_real at time zone 'America/Sao_Paulo')::date between (now() at time zone 'America/Sao_Paulo')::date-${days}::int and (now() at time zone 'America/Sao_Paulo')::date`;
 const [passagens]=await tx`select coalesce(sum(quantidade),0)::int passagens_total,coalesce(sum(quantidade) filter(where status_validacao='validado'),0)::int passagens_validadas_total,coalesce(sum(quantidade) filter(where status_validacao='pendente'),0)::int passagens_pendentes_periodo,coalesce(sum(quantidade) filter(where status_validacao='rejeitado'),0)::int passagens_rejeitadas_total,coalesce(sum(quantidade) filter(where metodo='nfc'),0)::int passagens_nfc_total,coalesce(sum(quantidade) filter(where metodo='qr'),0)::int passagens_qr_total,coalesce(sum(quantidade) filter(where metodo='excecao'),0)::int passagens_excecao_total from rondas.vw_passagens_modalidades_diaria where (${t}::uuid is null or trecho_id=${t}::uuid) and (${u}::uuid is null or unidade_id=${u}::uuid) and dia between (now() at time zone 'America/Sao_Paulo')::date-${days}::int and (now() at time zone 'America/Sao_Paulo')::date`;
 return {...r,...indicadores,...fila,...modalidades,...passagens,latest,trechos,unidades};
 });return result?out(200,result):out(403,{error:"Acesso negado"});
 }catch(e:any){console.error("rondas-dashboard",e?.code??"erro");return out(500,{error:"Falha interna"});}
});
