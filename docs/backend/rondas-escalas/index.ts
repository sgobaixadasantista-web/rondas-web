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
 const raw=await req.text();if(raw.length>16000)return out(413,{error:"Requisição grande"});
 let b;try{b=JSON.parse(raw)}catch{return out(400,{error:"JSON inválido"})}
 if(!["opcoes","listar","criar_equipe","criar_escala"].includes(b?.action))return out(400,{error:"Ação inválida"});
 const result=await db.begin(async tx=>{
 const [profile]=await tx`select papel from rondas.perfis where user_id=${who.user_id}::uuid and ativo and papel in ('admin','central') for share`;
 if(!profile)throw new Fail(403,"Acesso negado");
 if(b.action==="opcoes")return {trechos:await tx`select id,codigo,nome from rondas.trechos where ativo order by codigo`,unidades:await tx`select id,trecho_id,codigo,nome from rondas.unidades where ativo order by nome`,postos:await tx`select id,unidade_id,codigo,nome from rondas.postos where ativo order by codigo`};
 if(!uuid(b.unidade_id))throw new Fail(400,"Unidade inválida");
 const [unit]=await tx`select id from rondas.unidades where id=${b.unidade_id}::uuid and ativo for update`;if(!unit)throw new Fail(404,"Unidade indisponível");
 if(b.action==="listar")return {equipes:await tx`select id,codigo,nome,ativo from rondas.equipes where unidade_id=${unit.id}::uuid order by codigo`,escalas:await tx`select e.*,p.codigo posto_codigo,a.nome alfa,b.nome bravo,c.nome charlie,d.nome delta from rondas.escalas_operacionais e left join rondas.postos p on p.id=e.posto_id join rondas.equipes a on a.id=e.equipe_alfa_id join rondas.equipes b on b.id=e.equipe_bravo_id join rondas.equipes c on c.id=e.equipe_charlie_id join rondas.equipes d on d.id=e.equipe_delta_id where e.unidade_id=${unit.id}::uuid order by e.vigencia_inicio desc`,previsoes:await tx`select p.id,p.codigo,c.* from rondas.postos p cross join lateral rondas.equipe_prevista_posto(p.id,clock_timestamp()) c where p.unidade_id=${unit.id}::uuid and p.ativo order by p.codigo`};
 const audit=async(acao:string,entidade:string,id:string,posto:string|null,data:any)=>tx`insert into rondas.auditoria(ator_id,origem,acao,entidade,entidade_id,posto_id,dados_novos) values(${who.user_id}::uuid,${profile.papel},${acao},${entidade},${id}::uuid,${posto}::uuid,${tx.json(data)})`;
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
 const date=(x:unknown)=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x);
 if(!date(b.data_base)||!date(b.vigencia_inicio)||(b.vigencia_fim!=null&&!date(b.vigencia_fim))||typeof b.inicio_diurno!=="string"||!/^(0\d|1[01]):[0-5]\d$/.test(b.inicio_diurno)||!Number.isInteger(b.tolerancia_min)||b.tolerancia_min<0||b.tolerancia_min>120)throw new Fail(400,"Horário, vigência ou tolerância inválidos");
 const [today]=await tx`select (now() at time zone 'America/Sao_Paulo')::date::text dia`;
 if(b.vigencia_inicio<today.dia||(b.vigencia_fim&&b.vigencia_fim<b.vigencia_inicio))throw new Fail(400,"Vigência deve começar hoje ou no futuro");
 const overlap=await tx`select id from rondas.escalas_operacionais where unidade_id=${unit.id}::uuid and posto_id is not distinct from ${posto}::uuid and daterange(vigencia_inicio,vigencia_fim,'[]') && daterange(${b.vigencia_inicio}::date,${b.vigencia_fim??null}::date,'[]')`;
 if(overlap.length)throw new Fail(409,"Já existe escala com vigência sobreposta neste escopo");
 const [row]=await tx`insert into rondas.escalas_operacionais(unidade_id,posto_id,data_base,inicio_diurno,vigencia_inicio,vigencia_fim,tolerancia_min,equipe_alfa_id,equipe_bravo_id,equipe_charlie_id,equipe_delta_id) values(${unit.id}::uuid,${posto}::uuid,${b.data_base}::date,${b.inicio_diurno}::time,${b.vigencia_inicio}::date,${b.vigencia_fim??null}::date,${b.tolerancia_min},${ids[0]}::uuid,${ids[1]}::uuid,${ids[2]}::uuid,${ids[3]}::uuid) returning *`;
 await audit("criar_escala","escalas_operacionais",row.id,posto,row);return {row};
 });return out(200,result);
 }catch(e:any){return out(e instanceof Fail?e.status:["23505","23514","22007","22008","22000"].includes(e?.code)?409:500,{error:e instanceof Fail?e.message:"Operação não concluída"});}
});
