import postgres from "npm:postgres@3.4.7";
const db=postgres(Deno.env.get("SUPABASE_DB_URL")!,{max:1,prepare:false});
const out=(status:number,data:unknown)=>Response.json(data,{status,headers:{"Cache-Control":"no-store"}});
const uuid=(x:unknown)=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
class Fail extends Error{constructor(public status:number,message:string){super(message)}}
Deno.serve(async req=>{try{
 if(req.method!=="POST")return out(405,{error:"Método inválido"});
 const token=req.headers.get("Authorization");if(!token||!/^Bearer \S+$/.test(token))return out(401,{error:"Autenticação obrigatória"});
 const auth=await fetch(Deno.env.get("SUPABASE_URL")+"/functions/v1/rondas-auth",{method:"POST",headers:{Authorization:token,apikey:Deno.env.get("SUPABASE_ANON_KEY")!,"Content-Type":"application/json"},body:JSON.stringify({action:"me"}),signal:AbortSignal.timeout(10000)});
 if(!auth.ok)return out(auth.status===401?401:403,{error:"Sessão inválida"});
 const who=await auth.json();if(!["admin","central"].includes(who.papel)||!uuid(who.user_id))return out(403,{error:"Acesso negado"});
 const reader=req.body?.getReader();let size=0;const chunks:Uint8Array[]=[];if(reader){while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>16000){await reader.cancel();return out(413,{error:"Requisição grande"})}chunks.push(value)}}const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.byteLength}const raw=new TextDecoder().decode(bytes);
 let b;try{b=JSON.parse(raw)}catch{return out(400,{error:"JSON inválido"})}
 if(!["opcoes","listar","criar_equipe","criar_escala","calendario","encerrar_escala","editar_equipe","auditoria","substituir_escala"].includes(b?.action))return out(400,{error:"Ação inválida"});
 const result=await db.begin(async tx=>{
 const [profile]=await tx`select papel from rondas.perfis where user_id=${who.user_id}::uuid and ativo and papel in ('admin','central') for share`;
 if(!profile)throw new Fail(403,"Acesso negado");
 if(b.action==="opcoes")return {trechos:await tx`select id,codigo,nome from rondas.trechos where ativo order by codigo`,unidades:await tx`select id,trecho_id,codigo,nome from rondas.unidades where ativo order by nome`,postos:await tx`select id,unidade_id,codigo,nome from rondas.postos where ativo order by codigo`};
 if(!uuid(b.unidade_id))throw new Fail(400,"Unidade inválida");
 const [unit]=await tx`select id from rondas.unidades where id=${b.unidade_id}::uuid and ativo for update`;if(!unit)throw new Fail(404,"Unidade indisponível");
 if(b.action==="listar")return {equipes:await tx`select id,codigo,nome,ativo from rondas.equipes where unidade_id=${unit.id}::uuid order by codigo`,escalas:await tx`select e.*,p.codigo posto_codigo,a.nome alfa,b.nome bravo,c.nome charlie,d.nome delta from rondas.escalas_operacionais e left join rondas.postos p on p.id=e.posto_id join rondas.equipes a on a.id=e.equipe_alfa_id join rondas.equipes b on b.id=e.equipe_bravo_id join rondas.equipes c on c.id=e.equipe_charlie_id join rondas.equipes d on d.id=e.equipe_delta_id where e.unidade_id=${unit.id}::uuid order by e.vigencia_inicio desc`,previsoes:await tx`select p.id,p.codigo,c.* from rondas.postos p cross join lateral rondas.equipe_prevista_posto(p.id,clock_timestamp()) c where p.unidade_id=${unit.id}::uuid and p.ativo order by p.codigo`};
 if(b.action==="auditoria"){
 const page=b.page??1;if(!Number.isInteger(page)||page<1||page>10000)throw new Fail(400,"Página inválida");
 const rows=await tx`select a.id,a.acao,a.entidade,a.entidade_id,a.origem,a.created_at,a.dados_anteriores,a.dados_novos,coalesce(p.codigo,eq.codigo,'Padrão da unidade') referencia,case when a.ator_id is null then 'Sistema' else coalesce(u.email,'Usuário indisponível') end ator from rondas.auditoria a left join rondas.equipes eq on a.entidade='equipes' and eq.id=a.entidade_id left join rondas.escalas_operacionais s on a.entidade='escalas_operacionais' and s.id=a.entidade_id left join rondas.postos p on p.id=s.posto_id left join auth.users u on u.id=a.ator_id where eq.unidade_id=${unit.id}::uuid or s.unidade_id=${unit.id}::uuid order by a.created_at desc,a.id desc limit 21 offset ${(page-1)*20}`;
 return {rows:rows.slice(0,20),mais:rows.length>20};
 }
 const audit=async(acao:string,entidade:string,id:string,posto:string|null,data:any,anterior:any=null)=>tx`insert into rondas.auditoria(ator_id,origem,acao,entidade,entidade_id,posto_id,dados_anteriores,dados_novos) values(${who.user_id}::uuid,${profile.papel},${acao},${entidade},${id}::uuid,${posto}::uuid,${anterior===null?null:tx.json(anterior)},${tx.json(data)})`;
 const date=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
 const [today]=await tx`select (now() at time zone 'America/Sao_Paulo')::date::text dia`;
 if(b.action==="calendario"){
   if(!uuid(b.posto_id)||!date(b.data_inicio)||!Number.isInteger(b.dias)||b.dias<1||b.dias>31)throw new Fail(400,"Posto, data ou período inválido");
   if(!(await tx`select id from rondas.postos where id=${b.posto_id}::uuid and unidade_id=${unit.id}::uuid and ativo`).length)throw new Fail(404,"Posto indisponível");
   // Consult each candidate shift at its own start; return only effective shifts.
   return {turnos:await tx`with dias as (select ${b.data_inicio}::date+i dia from generate_series(0,${b.dias-1}::int)i), candidatos as (select distinct (d.dia+e.inicio_diurno+h.offset_h*interval '1 hour') at time zone 'America/Sao_Paulo' instante from dias d join rondas.escalas_operacionais e on e.unidade_id=${unit.id}::uuid and (e.posto_id is null or e.posto_id=${b.posto_id}::uuid) and d.dia>=e.vigencia_inicio and (e.vigencia_fim is null or d.dia<=e.vigencia_fim) cross join (values(0),(12)) h(offset_h)) select distinct v.* from candidatos c cross join lateral rondas.equipe_prevista_posto(${b.posto_id}::uuid,c.instante)v where v.inicio_previsto=c.instante order by inicio_previsto`};
 }
 if(b.action==="editar_equipe"){
   if(!uuid(b.equipe_id)||typeof b.nome!=="string"||!b.nome.trim()||b.nome.trim().length>120||typeof b.ativo!=="boolean")throw new Fail(400,"Equipe inválida");
   const [old]=await tx`select * from rondas.equipes where id=${b.equipe_id}::uuid and unidade_id=${unit.id}::uuid for update`;
   if(!old)throw new Fail(404,"Equipe indisponível");
   if(!b.ativo){
     const used=await tx`select 1 from rondas.escalas_operacionais where unidade_id=${unit.id}::uuid and (vigencia_fim is null or vigencia_fim>=${today.dia}::date-1) and ${old.id}::uuid in (equipe_alfa_id,equipe_bravo_id,equipe_charlie_id,equipe_delta_id) union all select 1 from rondas.turnos_operacionais where equipe_id=${old.id}::uuid and fim is null limit 1`;
     if(used.length)throw new Fail(409,"Equipe vinculada a escala vigente/futura ou turno ativo");
   }
   const [row]=await tx`update rondas.equipes set nome=${b.nome.trim().toUpperCase()},ativo=${b.ativo} where id=${old.id}::uuid returning *`;
   await audit("editar_equipe","equipes",row.id,null,row,old);return {row};
 }
 if(['criar_escala','substituir_escala'].includes(b.action)&&b.efetivo_previsto!==undefined&&(!Number.isInteger(b.efetivo_previsto)||b.efetivo_previsto<1||b.efetivo_previsto>100))throw new Fail(400,"Efetivo previsto deve ser inteiro entre 1 e 100");
 if(b.action==="substituir_escala"){
   if(!uuid(b.escala_id)||!date(b.vigencia_inicio)||b.vigencia_inicio<=today.dia||typeof b.justificativa!=="string"||b.justificativa.trim().length<10||b.justificativa.trim().length>1000||!Number.isInteger(b.tolerancia_min)||b.tolerancia_min<0||b.tolerancia_min>120)throw new Fail(400,"Informe data futura, tolerância e justificativa de 10 a 1000 caracteres");
   const [old]=await tx`select e.*,e.vigencia_inicio::text inicio_texto from rondas.escalas_operacionais e where e.id=${b.escala_id}::uuid and e.unidade_id=${unit.id}::uuid for update`;
   if(!old)throw new Fail(404,"Escala indisponível");
   if(!old.posto_id||old.vigencia_fim!==null||old.inicio_texto>today.dia)throw new Fail(409,"Substituição disponível apenas para escala vigente de posto com fim indeterminado");
   if(!(await tx`select id from rondas.postos where id=${old.posto_id}::uuid and unidade_id=${unit.id}::uuid and ativo for share`).length)throw new Fail(409,"Posto indisponível");
   const ids=[b.equipe_alfa_id,b.equipe_bravo_id,b.equipe_charlie_id,b.equipe_delta_id];
   if(ids.some(x=>!uuid(x))||new Set(ids).size!==4)throw new Fail(400,"Selecione quatro equipes distintas");
   for(const id of ids)if(!(await tx`select id from rondas.equipes where id=${id}::uuid and unidade_id=${unit.id}::uuid and ativo for share`).length)throw new Fail(400,"Equipe inválida para unidade");
   const conflict=await tx`select id from rondas.escalas_operacionais where unidade_id=${unit.id}::uuid and id<>${old.id}::uuid and ((posto_id=${old.posto_id}::uuid and daterange(vigencia_inicio,vigencia_fim,'[]') && daterange(${b.vigencia_inicio}::date-1,null,'[]')) or (posto_id is null and inicio_diurno<>${old.inicio_diurno}::time and daterange(vigencia_inicio,vigencia_fim,'[]') && daterange(${b.vigencia_inicio}::date-1,${b.vigencia_inicio}::date,'[]')))`;
   if(conflict.length)throw new Fail(409,"Há escalas conflitantes; revise a cobertura antes da substituição");
   const [closed]=await tx`update rondas.escalas_operacionais set vigencia_fim=${b.vigencia_inicio}::date-1 where id=${old.id}::uuid returning *`;
   const [row]=await tx`insert into rondas.escalas_operacionais(unidade_id,posto_id,data_base,inicio_diurno,vigencia_inicio,vigencia_fim,tolerancia_min,efetivo_previsto,equipe_alfa_id,equipe_bravo_id,equipe_charlie_id,equipe_delta_id) select unidade_id,posto_id,data_base,inicio_diurno,${b.vigencia_inicio}::date,null,${b.tolerancia_min},${b.efetivo_previsto??old.efetivo_previsto},${ids[0]}::uuid,${ids[1]}::uuid,${ids[2]}::uuid,${ids[3]}::uuid from rondas.escalas_operacionais where id=${old.id}::uuid returning *`;
   if(!row)throw new Fail(409,"Não foi possível criar a nova escala");
   // Verify the actual effective schedule immediately before and at the handover.
   const checks=await tx`select v.escala_id,v.configuracao from rondas.escalas_operacionais s cross join (values(interval '-1 second'),(interval '0 seconds')) d(delta) cross join lateral rondas.equipe_prevista_posto(s.posto_id,((s.vigencia_inicio+s.inicio_diurno) at time zone 'America/Sao_Paulo')+d.delta) v where s.id=${row.id}::uuid order by d.delta`;
   if(checks.length!==2||checks[0].escala_id!==old.id||checks[1].escala_id!==row.id||checks.some(v=>v.configuracao!=="configurada"))throw new Fail(409,"Transição sem cobertura regular; operação revertida");
   const {inicio_texto,...previous}=old;
   await audit("encerrar_escala","escalas_operacionais",old.id,old.posto_id,{...closed,justificativa:b.justificativa.trim(),substituida_por:row.id},previous);
   await audit("substituir_escala","escalas_operacionais",row.id,row.posto_id,{...row,justificativa:b.justificativa.trim(),substitui:old.id});
   return {row,anterior:closed};
 }
 if(b.action==="encerrar_escala"){
   if(!uuid(b.escala_id)||!date(b.vigencia_fim)||b.vigencia_fim<today.dia||typeof b.justificativa!=="string"||b.justificativa.trim().length<10||b.justificativa.trim().length>1000)throw new Fail(400,"Informe data futura ou atual e justificativa de 10 a 1000 caracteres");
   const [old]=await tx`select * from rondas.escalas_operacionais where id=${b.escala_id}::uuid and unidade_id=${unit.id}::uuid for update`;
   if(!old)throw new Fail(404,"Escala indisponível");
   const [bounds]=await tx`select vigencia_inicio::text inicio,vigencia_fim::text fim from rondas.escalas_operacionais where id=${old.id}::uuid`;
   if(b.vigencia_fim<bounds.inicio||(bounds.fim!==null&&b.vigencia_fim>bounds.fim))throw new Fail(409,"Não é permitido ampliar ou invalidar vigência por esta operação");
   const [row]=await tx`update rondas.escalas_operacionais set vigencia_fim=${b.vigencia_fim}::date where id=${old.id}::uuid returning *`;
   await audit("encerrar_escala","escalas_operacionais",row.id,row.posto_id,{...row,justificativa:b.justificativa.trim()},old);return {row};
 }
 if(b.action==="criar_equipe"){
 const codigo=typeof b.codigo==="string"?b.codigo.trim().toUpperCase():"",nome=typeof b.nome==="string"?b.nome.trim().toUpperCase():"";
 if(!codigo||codigo.length>80||!nome||nome.length>120)throw new Fail(400,"Código ou nome inválido");
 const [row]=await tx`insert into rondas.equipes(codigo,nome,unidade_id) values(${codigo},${nome},${unit.id}::uuid) returning id,codigo,nome,unidade_id`;
 await audit("criar_equipe","equipes",row.id,null,row);return {row};
 }
 const posto=b.posto_id??null;if(posto!==null&&!uuid(posto))throw new Fail(400,"Posto inválido");
 if(posto!==null&&!(await tx`select id from rondas.postos where id=${posto}::uuid and unidade_id=${unit.id}::uuid and ativo for share`).length)throw new Fail(400,"Posto não pertence à unidade");
 const ids=[b.equipe_alfa_id,b.equipe_bravo_id,b.equipe_charlie_id,b.equipe_delta_id];if(ids.some(x=>!uuid(x))||new Set(ids).size!==4)throw new Fail(400,"Selecione quatro equipes distintas");
 for(const id of ids)if(!(await tx`select id from rondas.equipes where id=${id}::uuid and unidade_id=${unit.id}::uuid and ativo for share`).length)throw new Fail(400,"Equipe inválida para unidade");
 if(!date(b.data_base)||!date(b.vigencia_inicio)||(b.vigencia_fim!=null&&!date(b.vigencia_fim))||typeof b.inicio_diurno!=="string"||!/^(0\d|1[01]):[0-5]\d$/.test(b.inicio_diurno)||!Number.isInteger(b.tolerancia_min)||b.tolerancia_min<0||b.tolerancia_min>120)throw new Fail(400,"Horário, vigência ou tolerância inválidos");
 if(b.vigencia_inicio<today.dia||(b.vigencia_fim&&b.vigencia_fim<b.vigencia_inicio))throw new Fail(400,"Vigência deve começar hoje ou no futuro");
 const overlap=await tx`select id from rondas.escalas_operacionais where unidade_id=${unit.id}::uuid and posto_id is not distinct from ${posto}::uuid and daterange(vigencia_inicio,vigencia_fim,'[]') && daterange(${b.vigencia_inicio}::date,${b.vigencia_fim??null}::date,'[]')`;
 if(overlap.length)throw new Fail(409,"Já existe escala com vigência sobreposta neste escopo");
 // Adjacent date ranges with different starting hours can overlap in actual time.
 const transition=await tx`select id from rondas.escalas_operacionais where unidade_id=${unit.id}::uuid and posto_id is not distinct from ${posto}::uuid and inicio_diurno<>${b.inicio_diurno}::time and (vigencia_fim=${b.vigencia_inicio}::date-1 or vigencia_inicio=${b.vigencia_fim??null}::date+1)`;
 if(transition.length)throw new Fail(409,"Mudança de horário entre vigências consecutivas requer planejamento da transição");
 const [row]=await tx`insert into rondas.escalas_operacionais(unidade_id,posto_id,data_base,inicio_diurno,vigencia_inicio,vigencia_fim,tolerancia_min,efetivo_previsto,equipe_alfa_id,equipe_bravo_id,equipe_charlie_id,equipe_delta_id) values(${unit.id}::uuid,${posto}::uuid,${b.data_base}::date,${b.inicio_diurno}::time,${b.vigencia_inicio}::date,${b.vigencia_fim??null}::date,${b.tolerancia_min},${b.efetivo_previsto??2},${ids[0]}::uuid,${ids[1]}::uuid,${ids[2]}::uuid,${ids[3]}::uuid) returning *`;
 await audit("criar_escala","escalas_operacionais",row.id,posto,row);return {row};
 });return out(200,result);
 }catch(e:any){return out(e instanceof Fail?e.status:["23505","23514","22007","22008","22000"].includes(e?.code)?409:500,{error:e instanceof Fail?e.message:"Operação não concluída"});}
});
