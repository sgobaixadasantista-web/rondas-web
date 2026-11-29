import {createClient} from "npm:@supabase/supabase-js@2.49.4";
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

 if(!["opcoes","listar","historico","detalhar","foto"].includes(b?.action))return out(400,{error:"Ação inválida"});
 const result=await db.begin(async tx=>{
 const [profile]=await tx`select papel from rondas.perfis where user_id=${who.user_id}::uuid and ativo and papel in ('admin','central') for share`;
 if(!profile)throw new Fail(403,"Acesso negado");
 if(b.action==="opcoes")return {trechos:await tx`select id,codigo,nome from rondas.trechos where ativo order by codigo`,unidades:await tx`select id,trecho_id,codigo,nome from rondas.unidades where ativo order by nome`,postos:await tx`select id,unidade_id,codigo,nome from rondas.postos order by codigo`};
 if(!uuid(b.unidade_id))throw new Fail(400,"Unidade inválida");
 const [unit]=await tx`select id from rondas.unidades where id=${b.unidade_id}::uuid`;if(!unit)throw new Fail(404,"Unidade indisponível");
 if(b.action==="listar"){
 const rows=await tx`select p.id posto_id,p.codigo,p.nome,p.tipo,p.veiculo_config,v.configuracao,v.equipe_codigo equipe_prevista,v.inicio_previsto,v.fim_previsto,e.tolerancia_min,e.efetivo_previsto,t.id turno_id,t.inicio,t.fim,t.equipe_codigo_registrado,t.atraso_segundos,t.situacao_inicio,t.validacao_inicio,t.inicio_previsto turno_inicio_previsto,
 (select count(*)::int from rondas.turno_colaboradores c where c.turno_operacional_id=t.id and c.saida is null) efetivo,
 (select count(*)::int from rondas.turno_veiculos tv where tv.turno_operacional_id=t.id and tv.saida is null) veiculos
 from rondas.postos p cross join lateral rondas.equipe_prevista_posto(p.id,now()) v left join rondas.escalas_operacionais e on e.id=v.escala_id
 left join lateral (select t0.* from rondas.turnos_operacionais t0 where t0.posto_id=p.id and (t0.fim is null or t0.inicio_previsto=v.inicio_previsto) order by (t0.fim is null) desc,t0.inicio desc limit 1)t on true where p.unidade_id=${unit.id}::uuid and p.ativo order by p.codigo`;
 return {rows,consultado_em:new Date().toISOString()};
 }
 if(b.action==="historico"){
 const date=(x:unknown):x is string=>typeof x==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(x)&&Number.isFinite(Date.parse(x+"T00:00:00Z"))&&new Date(x+"T00:00:00Z").toISOString().slice(0,10)===x;
 const page=b.page??1;
 if(!date(b.de)||!date(b.ate)||b.ate<b.de||Date.parse(b.ate)-Date.parse(b.de)>30*86400000||!Number.isInteger(page)||page<1||page>10000||(b.posto_id!=null&&!uuid(b.posto_id)))throw new Fail(400,"Período, posto ou página inválidos (até 31 dias)");
 const rows=await tx`select t.id turno_id,p.id posto_id,p.codigo,p.nome,p.veiculo_config,t.inicio,t.fim,t.equipe_codigo_registrado,t.inicio_previsto,t.fim_previsto,t.atraso_segundos,t.situacao_inicio,t.validacao_inicio,(select count(*)::int from rondas.turno_colaboradores c where c.turno_operacional_id=t.id) efetivo,(select count(*)::int from rondas.turno_veiculos tv where tv.turno_operacional_id=t.id) veiculos from rondas.turnos_operacionais t join rondas.postos p on p.id=t.posto_id where p.unidade_id=${unit.id}::uuid and (${b.posto_id??null}::uuid is null or p.id=${b.posto_id??null}::uuid) and t.inicio>=${b.de}::date::timestamp at time zone 'America/Sao_Paulo' and t.inicio<(${b.ate}::date+1)::timestamp at time zone 'America/Sao_Paulo' order by t.inicio desc,t.id desc limit 21 offset ${(page-1)*20}`;
 return {rows:rows.slice(0,20),mais:rows.length>20};
 }
 if(!uuid(b.turno_id))throw new Fail(400,"Turno inválido");
 const [turno]=await tx`select t.id turno_id,p.id posto_id,p.codigo,p.nome,p.tipo,p.veiculo_config,t.inicio,t.fim,t.equipe_codigo_registrado,t.periodo_previsto,t.inicio_previsto,t.fim_previsto,t.atraso_segundos,t.tolerancia_inicio_min,t.motivo_inicio,t.justificativa_inicio,t.situacao_inicio,t.validacao_inicio from rondas.turnos_operacionais t join rondas.postos p on p.id=t.posto_id where t.id=${b.turno_id}::uuid and p.unidade_id=${unit.id}::uuid`;
 if(!turno)throw new Fail(404,"Turno indisponível");
 if(b.action==="detalhar"){
 const colaboradores=await tx`select id,matricula_snapshot,nome_snapshot,entrada,saida,selfie_path is not null tem_selfie from rondas.turno_colaboradores where turno_operacional_id=${turno.turno_id}::uuid order by entrada,id`;
 const veiculos=await tx`select id,placa_snapshot,entrada,saida,odometro_inicial,odometro_final,km_percorrido,motivo_saida,justificativa_substituicao from rondas.turno_veiculos where turno_operacional_id=${turno.turno_id}::uuid order by entrada,id`;
 const evidencias=await tx`select e.id,e.turno_veiculo_id,e.tipo,e.created_at from rondas.veiculo_evidencias e join rondas.turno_veiculos v on v.id=e.turno_veiculo_id where v.turno_operacional_id=${turno.turno_id}::uuid order by e.created_at,e.id`;
 return {turno,colaboradores,veiculos,evidencias};
 }
 if(!uuid(b.evidencia_id)||!["selfie","veiculo"].includes(b.tipo))throw new Fail(400,"Evidência inválida");
 const [file]=b.tipo==="selfie"?await tx`select selfie_path path from rondas.turno_colaboradores where id=${b.evidencia_id}::uuid and turno_operacional_id=${turno.turno_id}::uuid`:await tx`select e.objeto_path path from rondas.veiculo_evidencias e join rondas.turno_veiculos v on v.id=e.turno_veiculo_id where e.id=${b.evidencia_id}::uuid and v.turno_operacional_id=${turno.turno_id}::uuid`;
 if(!file?.path)throw new Fail(404,"Evidência indisponível");
 const bucket=b.tipo==="selfie"?"rondas-selfies-turno":"rondas-veiculos-evidencias";
 const storage=createClient(Deno.env.get("SUPABASE_URL")!,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data,error}=await storage.storage.from(bucket).createSignedUrl(file.path,60);
 if(error||!data?.signedUrl)throw new Fail(404,"Arquivo indisponível");
 return {url:data.signedUrl,validade_segundos:60};
 });
 return out(200,result);
 }catch(e){if(e instanceof Fail)return out(e.status,{error:e.message});console.error("controle-turnos",e instanceof Error?e.name:"Error");return out(500,{error:"Não foi possível consultar os turnos"})}
});
