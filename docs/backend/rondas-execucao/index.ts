
import postgres from "npm:postgres@3.4.7";
import {createClient} from "npm:@supabase/supabase-js@2.95.0";
const db=postgres(Deno.env.get("SUPABASE_DB_URL")!,{max:1,prepare:false});
const url=Deno.env.get("SUPABASE_URL")!,key=Deno.env.get("SUPABASE_ANON_KEY")!;
const storage=createClient(url,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!).storage.from("rondas-fotos-contingencias");
class Fail extends Error{constructor(public status:number,m:string){super(m)}}
const out=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const uuid=(x:any)=>{if(typeof x!=="string"||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(x))throw new Fail(400,"ID inválido");return x};
const num=(x:any,min:number,max:number)=>{if(typeof x!=="number"||!Number.isFinite(x)||x<min||x>max)throw new Fail(400,"GPS inválido ou impreciso");return x};

const canonical=(v:any):any=>Array.isArray(v)?v.map(canonical):v!==null&&typeof v==="object"?Object.fromEntries(Object.keys(v).sort().map(k=>[k,canonical(v[k])])):v;
async function hashRequest(b:any){
 const fields=b.action==="extra_start"?["action","roteiro_id","motivo"]:["action","ponto_id","metodo","uid_nfc","qr_token","motivo","latitude","longitude","precisao_m","mocked","jpeg","justificativa","respostas"];
 const data=Object.fromEntries(fields.filter(k=>Object.hasOwn(b,k)).map(k=>[k,b[k]]));
 const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify(canonical(data))));
 return Array.from(new Uint8Array(digest),v=>v.toString(16).padStart(2,"0")).join("");
}
Deno.serve(async req=>{
 if(req.method!=="POST")return out(405,{error:"Método inválido"});
 let uploaded:string|null=null;
 try{
 const token=req.headers.get("Authorization");if(!token?.startsWith("Bearer "))throw new Fail(401,"Autenticação obrigatória");
 const auth=await fetch(url+"/functions/v1/rondas-auth",{method:"POST",headers:{Authorization:token,apikey:key,"Content-Type":"application/json"},body:'{"action":"me"}'});
 if(!auth.ok)throw new Fail(401,"Sessão inválida");
 const who=await auth.json();if(who.papel!=="campo")throw new Fail(403,"Acesso exclusivo de campo");
 const raw=await req.text();if(raw.length>900000)throw new Fail(413,"Requisição grande");
 let b;try{b=JSON.parse(raw)}catch{throw new Fail(400,"JSON inválido")}
 if(!b||typeof b!=="object"||Array.isArray(b))throw new Fail(400,"JSON inválido");
 const sid=uuid(b.sessao_id),uid=uuid(who.user_id);
 const jwt=token.slice(7).split(".")[1].replace(/-/g,"+").replace(/_/g,"/");
 const authSid=uuid(JSON.parse(atob(jwt.padEnd(Math.ceil(jwt.length/4)*4,"="))).session_id);
 const result=await db.begin(async tx=>{
 const [s]=await tx`select posto_id,dispositivo_id from rondas.sessoes_operacionais where id=${sid}::uuid and user_id=${uid}::uuid`;
 if(!s)throw new Fail(403,"Sessão inválida");
 await tx`select id from rondas.postos where id=${s.posto_id}::uuid for update`;
 const [valid]=await tx`select rondas.validar_sessao(${uid}::uuid,${authSid}::uuid,${sid}::uuid) posto_id`;
 if(valid.posto_id!==s.posto_id)throw new Fail(403,"Posto inválido");
 const [turn]=await tx`select id from rondas.turnos_operacionais where posto_id=${s.posto_id}::uuid and sessao_id=${sid}::uuid and fim is null`;
 const audit=async(action:string,entity:string,id:string,data:any)=>tx`insert into rondas.auditoria(ator_id,origem,acao,entidade,entidade_id,posto_id,dados_novos) values(${uid}::uuid,'campo',${action},${entity},${id}::uuid,${s.posto_id}::uuid,${tx.json(data)})`;
 const registrarPassagem=async(rid:string,pid:string,r:any)=>{
 const [p]=await tx`select rp.*,pc.qr_provisorio,pc.status from rondas.ronda_pontos rp join rondas.pontos_controle pc on pc.id=rp.ponto_id where rp.id=${pid}::uuid and rp.ronda_id=${rid}::uuid for share of pc`;
 if(!p||p.status!=="ativo")throw new Fail(409,"Ponto indisponível");
 if((await tx`select id from rondas.ronda_registros where ronda_ponto_id=${pid}::uuid and status_validacao in ('validado','pendente')`).length)return null;
 if(r.sequencia_obrigatoria&&(await tx`select rp.id from rondas.ronda_pontos rp where rp.ronda_id=${rid}::uuid and rp.ordem<${p.ordem} and rp.obrigatorio and not exists(select 1 from rondas.ronda_registros rr where rr.ronda_ponto_id=rp.id and rr.status_validacao in ('validado','pendente'))`).length)throw new Fail(409,"Registre o ponto obrigatório anterior");
 const lat=num(b.latitude,-90,90),lon=num(b.longitude,-180,180),acc=num(b.precisao_m,0.01,Number(p.precisao_gps_m));
 if(b.mocked!==false)throw new Fail(400,"GPS simulado ou não confirmado");
 const rad=Math.PI/180,a=Math.sin((lat-p.latitude)*rad/2)**2+Math.cos(lat*rad)*Math.cos(p.latitude*rad)*Math.sin((lon-p.longitude)*rad/2)**2,dist=6371000*2*Math.asin(Math.sqrt(Math.min(1,a)));
 if(dist>p.raio_validacao_m)throw new Fail(409,"Fora do raio do ponto");
 let tag=null,qr=null,photo=null,reason=null,bytes:Uint8Array|null=null; let pending=false;
 const method=b.metodo;
 if(method==="nfc"){
 const n=String(b.uid_nfc??"").toUpperCase();if(!/^(?:[0-9A-F]{2}){4,32}$/.test(n))throw new Fail(400,"UID inválido");
 const [t]=await tx`select id from rondas.tags_nfc where ponto_id=${p.ponto_id}::uuid and uid_nfc=${n} and ativo`;if(!t)throw new Fail(409,"TAG não corresponde ao ponto");tag=t.id;
 }else if(method==="qr"){
 pending=!p.qr_provisorio;
 const q=uuid(b.qr_token);const [t]=await tx`select id from rondas.ponto_qrcodes where ponto_id=${p.ponto_id}::uuid and token=${q}::uuid and ativo`;if(!t)throw new Fail(409,"QR não corresponde ao ponto");qr=t.id;
 }else if(method==="excecao"){pending=true;}else throw new Fail(400,"Método inválido");
 if(method!=="nfc"){
 reason=typeof b.justificativa==="string"?b.justificativa.trim():"";if(!reason||reason.length>1000)throw new Fail(400,"Justificativa obrigatória");
 if(typeof b.jpeg!=="string"||b.jpeg.length>800000)throw new Fail(400,"Fotografia obrigatória");
 try{bytes=Uint8Array.from(atob(b.jpeg),x=>x.charCodeAt(0))}catch{throw new Fail(400,"Foto inválida")}
 if(bytes.length<4||bytes[0]!==255||bytes[1]!==216||bytes[2]!==255||bytes.at(-2)!==255||bytes.at(-1)!==217)throw new Fail(400,"JPEG inválido");
 photo=(pending?s.posto_id+"/":"")+rid+"/"+crypto.randomUUID()+".jpg";uploaded=photo;const up=await storage.upload(photo,bytes,{contentType:"image/jpeg",upsert:false});if(up.error)throw new Fail(502,"Falha no armazenamento");
 }
 const answers=b.respostas??{};if(typeof answers!=="object"||Array.isArray(answers))throw new Fail(400,"Respostas inválidas");
 for(const item of p.checklist_snapshot?.items??[]){
 const value=answers[item.id];
 if(value===undefined||value===null||value===""){if(item.obrigatorio)throw new Fail(400,"Responda: "+item.pergunta);continue;}
 const ok=item.tipo_resposta==="sim_nao"?["sim","nao"].includes(value):item.tipo_resposta==="conformidade"?["conforme","nao_conforme"].includes(value):item.tipo_resposta==="numero"?typeof value==="number"&&Number.isFinite(value):typeof value==="string"&&value.trim().length>0&&value.length<=1000;
 if(!ok)throw new Fail(400,"Resposta inválida");
 await tx`insert into rondas.checklist_respostas(id,ronda_ponto_id,checklist_item_id,pergunta_snapshot,resposta,registrado_em) values(gen_random_uuid(),${pid}::uuid,${item.id}::uuid,${item.pergunta},${tx.json(value)},now()) on conflict(ronda_ponto_id,checklist_item_id) do nothing`;
 }
 const eid=crypto.randomUUID();
 await tx`insert into rondas.ronda_registros(id,ronda_id,ronda_ponto_id,posto_id,dispositivo_id,tag_id,qrcode_id,metodo,latitude,longitude,precisao_m,distancia_ponto_m,registrado_em,justificativa,foto_path,status_validacao,validado_em,motivo_validacao) values(${eid}::uuid,${rid}::uuid,${pid}::uuid,${s.posto_id}::uuid,${s.dispositivo_id}::uuid,${tag}::uuid,${qr}::uuid,${method},${lat},${lon},${acc},${dist},now(),${reason},${photo},${pending?'pendente':'validado'},${pending?null:new Date().toISOString()}::timestamptz,${pending?null:method==='qr'?'QR provisório autorizado':'NFC validado'})`;
 if(pending){const ref=crypto.randomUUID();if(method==='qr'){const motivo=b.motivo;if(!['tag_danificada','tag_ausente','falha_leitura','nfc_inoperante','placa_danificada','outros'].includes(motivo))throw new Fail(400,'Motivo de contingência inválido');await tx`insert into rondas.contingencias(id,ronda_registro_id,motivo,observacao) values(${ref}::uuid,${eid}::uuid,${motivo},${reason})`;await tx`insert into rondas.evidencias(id,contingencia_id,bucket,objeto_path,ordem,bytes,capturado_em) values(gen_random_uuid(),${ref}::uuid,'rondas-fotos-contingencias',${photo},1,${bytes!.length},now())`;}else{await tx`insert into rondas.excecoes_operacionais(id,ronda_registro_id,motivo) values(${ref}::uuid,${eid}::uuid,${reason})`;await tx`insert into rondas.evidencias(id,excecao_id,bucket,objeto_path,ordem,bytes,capturado_em) values(gen_random_uuid(),${ref}::uuid,'rondas-fotos-contingencias',${photo},1,${bytes!.length},now())`;}}
 await audit("registrar_passagem","ronda_registros",eid,{ronda_id:rid,ponto_id:pid,metodo:method,distancia_m:dist,qr_provisorio:method==="qr"&&!pending,status_validacao:pending?"pendente":"validado"});return {id:eid,ponto:p.nome_snapshot,metodo:method,status_validacao:pending?"pendente":"validado",distancia_m:dist};
 };

 const efetivo=async()=>!!turn&&(await tx`select id from rondas.turno_colaboradores where turno_operacional_id=${turn.id}::uuid and saida is null limit 1`).length>0;
 const requireTurn=async()=>{if(!turn)throw new Fail(409,"Inicie o turno primeiro");if(!await efetivo())throw new Fail(409,"Confirme o efetivo presente");};
 const running=async()=> (await tx`select r.id,rt.nome roteiro,r.tipo,r.origem from rondas.rondas r join rondas.roteiros rt on rt.id=r.roteiro_id where r.posto_id=${s.posto_id}::uuid and r.status='em_andamento' limit 1`)[0]??null;
 const options=async()=>tx`select rt.id roteiro_id,rt.codigo,rt.nome,rt.modalidade,v.id versao_id,v.duracao_prevista_min,v.sequencia_obrigatoria,(select count(*)::int from rondas.roteiro_pontos x where x.roteiro_versao_id=v.id) pontos from rondas.roteiros rt join rondas.roteiro_postos a on a.roteiro_id=rt.id and a.posto_id=${s.posto_id}::uuid and a.ativo join rondas.postos ps on ps.id=a.posto_id and ps.ativo and ps.unidade_id=rt.unidade_id join rondas.roteiro_versoes v on v.roteiro_id=rt.id and v.status='publicado' where rt.ativo and exists(select 1 from rondas.roteiro_pontos x where x.roteiro_versao_id=v.id) and not exists(select 1 from rondas.roteiro_pontos x join rondas.pontos_controle pc on pc.id=x.ponto_id where x.roteiro_versao_id=v.id and (pc.status<>'ativo' or pc.latitude is null or pc.longitude is null or pc.foto_referencia_path is null or (not pc.qr_provisorio and not exists(select 1 from rondas.tags_nfc t where t.ponto_id=pc.id and t.ativo)) or not exists(select 1 from rondas.ponto_qrcodes q where q.ponto_id=pc.id and q.ativo))) order by rt.codigo,rt.id`;
 const motivoObrigatorio=async()=> (await tx`select coalesce((select valor='true'::jsonb from rondas.configuracoes where chave='ronda_extra_motivo_obrigatorio'),false) obrigatorio`)[0].obrigatorio===true;
 const snapshot=async(rid:string,vid:string,point:string|null)=>tx`insert into rondas.ronda_pontos(id,ronda_id,roteiro_versao_id,ponto_id,ordem,obrigatorio,nome_snapshot,latitude,longitude,raio_validacao_m,precisao_gps_m,checklist_snapshot) select gen_random_uuid(),${rid}::uuid,x.roteiro_versao_id,p.id,case when ${point}::uuid is null then x.ordem else 1 end,case when ${point}::uuid is null then x.obrigatorio else true end,p.nome,p.latitude,p.longitude,p.raio_validacao_m,p.precisao_gps_m,(select jsonb_build_object('id',c.id,'nome',c.nome,'items',coalesce((select jsonb_agg(to_jsonb(i) order by i.ordem) from rondas.checklist_itens i where i.checklist_id=c.id and i.ativo),'[]'::jsonb)) from rondas.checklists c where c.id=p.checklist_id and c.ativo) from rondas.roteiro_pontos x join rondas.pontos_controle p on p.id=x.ponto_id where x.roteiro_versao_id=${vid}::uuid and (${point}::uuid is null or p.id=${point}::uuid) returning id`;
 const pointOptions=async(pid:string)=>tx`select p.id,p.codigo,p.nome,p.qr_provisorio,p.status,p.raio_validacao_m,p.precisao_gps_m,rt.id roteiro_id,v.id versao_id,(select jsonb_build_object('id',c.id,'nome',c.nome,'items',coalesce((select jsonb_agg(to_jsonb(i) order by i.ordem) from rondas.checklist_itens i where i.checklist_id=c.id and i.ativo),'[]'::jsonb)) from rondas.checklists c where c.id=p.checklist_id and c.ativo) checklist_snapshot from rondas.pontos_controle p join rondas.roteiro_pontos x on x.ponto_id=p.id join rondas.roteiro_versoes v on v.id=x.roteiro_versao_id and v.status='publicado' join rondas.roteiros rt on rt.id=v.roteiro_id and rt.ativo and rt.unidade_id=p.unidade_id join rondas.roteiro_postos a on a.roteiro_id=rt.id and a.posto_id=${s.posto_id}::uuid and a.ativo join rondas.postos ps on ps.id=a.posto_id and ps.ativo and ps.unidade_id=rt.unidade_id where p.id=${pid}::uuid and p.latitude is not null and p.longitude is not null and p.foto_referencia_path is not null and exists(select 1 from rondas.ponto_qrcodes q where q.ponto_id=p.id and q.ativo) and (p.qr_provisorio or exists(select 1 from rondas.tags_nfc t where t.ponto_id=p.id and t.ativo)) order by rt.codigo,rt.id limit 1`;
 const pointAuthorized=async(pid:string)=>{const [p]=await pointOptions(pid);if(!p)throw new Fail(403,"Ponto não autorizado para este posto");if(p.status!=="ativo")throw new Fail(409,"Ponto indisponível");return p;};
 const pendingInRound=async(pid:string)=>(await tx`select r.id from rondas.ronda_pontos rp join rondas.rondas r on r.id=rp.ronda_id where r.posto_id=${s.posto_id}::uuid and r.status='em_andamento' and rp.ponto_id=${pid}::uuid and not exists(select 1 from rondas.ronda_registros rr where rr.ronda_ponto_id=rp.id and rr.status_validacao='validado') limit 1`)[0]?.id??null;
 const pointResult=async(rid:string,repetido:boolean)=>({repetido,ronda:(await tx`select id,status,origem from rondas.rondas where id=${rid}::uuid`)[0],registro:(await tx`select rr.id,rp.nome_snapshot ponto,rr.metodo,rr.status_validacao,rr.registrado_em,rr.distancia_ponto_m distancia_m from rondas.ronda_registros rr join rondas.ronda_pontos rp on rp.id=rr.ronda_ponto_id where rr.ronda_id=${rid}::uuid order by rr.recebido_em desc limit 1`)[0]});
 const fullDetail=async(rid:string)=>({ronda:(await tx`select r.id,r.status,r.inicio_real,r.termino_real,r.horario_previsto,r.prazo_inicio,r.prazo_conclusao,r.tipo,r.origem,rt.nome roteiro from rondas.rondas r join rondas.roteiros rt on rt.id=r.roteiro_id where r.id=${rid}::uuid`)[0],points:await tx`select rp.id,rp.nome_snapshot,rp.ordem,rp.obrigatorio,rp.checklist_snapshot,p.codigo,p.qr_provisorio,p.status ponto_status,exists(select 1 from rondas.ronda_registros rr where rr.ronda_ponto_id=rp.id and rr.status_validacao='validado') validado,exists(select 1 from rondas.ronda_registros rr where rr.ronda_ponto_id=rp.id and rr.status_validacao='pendente') pendente from rondas.ronda_pontos rp join rondas.pontos_controle p on p.id=rp.ponto_id where rp.ronda_id=${rid}::uuid order by rp.ordem`});
 if(b.action==="extra_options")return {turno_ativo:!!turn,efetivo_confirmado:await efetivo(),ronda_em_andamento:await running(),motivo_obrigatorio:await motivoObrigatorio(),roteiros:await options()};
 if(b.action==="point_resolve"){
 let found;
 if(b.metodo==="nfc"){const n=String(b.uid_nfc??"").toUpperCase();if(!/^(?:[0-9A-F]{2}){4,32}$/.test(n))throw new Fail(400,"UID inválido");[found]=await tx`select ponto_id from rondas.tags_nfc where uid_nfc=${n} and ativo`;if(!found)throw new Fail(404,"NFC não cadastrado");}
 else if(b.metodo==="qr"){const q=uuid(b.qr_token);[found]=await tx`select ponto_id from rondas.ponto_qrcodes where token=${q}::uuid and ativo`;if(!found)throw new Fail(404,"QR Code inválido");}
 else throw new Fail(400,"Método inválido");
 const p=await pointAuthorized(found.ponto_id);const pendingRoundId=await pendingInRound(p.id);return {ponto:{id:p.id,codigo:p.codigo,nome:p.nome,qr_provisorio:p.qr_provisorio,raio_validacao_m:p.raio_validacao_m,precisao_gps_m:p.precisao_gps_m,checklist_snapshot:p.checklist_snapshot},metodo:b.metodo,na_ronda_em_andamento:!!pendingRoundId,ronda_em_andamento_id:pendingRoundId};
 }
 if(b.action==="extra_start"||b.action==="point_register"){
 const requestId=uuid(b.request_id);if(!/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(requestId))throw new Fail(400,"request_id inválido");
 const hash=await hashRequest(b),[existing]=await tx`select id,request_hash,solicitado_por from rondas.rondas where posto_id=${s.posto_id}::uuid and request_id=${requestId}::uuid`;
 if(existing){if(existing.request_hash!==hash||existing.solicitado_por!==uid)throw new Fail(409,"Registro já processado com outros dados");return b.action==="extra_start"?{...await fullDetail(existing.id),repetido:true}:pointResult(existing.id,true);}
 await requireTurn();const rid=crypto.randomUUID();
 if(b.action==="extra_start"){
 const route=uuid(b.roteiro_id),o=(await options()).find(x=>x.roteiro_id===route);if(!o)throw new Fail(403,"Roteiro não autorizado para este posto");if(await running())throw new Fail(409,"Já existe ronda em andamento");
 const motivo=typeof b.motivo==="string"?b.motivo.trim():"";if(motivo.length>500||(!motivo&&await motivoObrigatorio()))throw new Fail(400,"Motivo inválido ou obrigatório");
 await tx`insert into rondas.rondas(id,posto_id,turno_operacional_id,dispositivo_id,roteiro_id,roteiro_versao_id,tipo,origem,solicitado_por,horario_previsto,prazo_inicio,prazo_conclusao,inicio_real,status,request_id,request_hash,motivo_solicitacao) values(${rid}::uuid,${s.posto_id}::uuid,${turn.id}::uuid,${s.dispositivo_id}::uuid,${o.roteiro_id}::uuid,${o.versao_id}::uuid,'extraordinaria','espontanea',${uid}::uuid,now(),now(),now()+make_interval(mins=>${o.duracao_prevista_min}::int),now(),'em_andamento',${requestId}::uuid,${hash},${motivo||null})`;
 if((await snapshot(rid,o.versao_id,null)).length!==o.pontos)throw new Fail(409,"Roteiro alterado; atualize e tente novamente");await audit("iniciar_ronda_extra","rondas",rid,{turno_id:turn.id});return {...await fullDetail(rid),repetido:false};
 }
 if(!["nfc","qr"].includes(b.metodo))throw new Fail(400,"Registro avulso exige leitura NFC ou QR Code");
 const p=await pointAuthorized(uuid(b.ponto_id));if(await pendingInRound(p.id))throw new Fail(409,"Este ponto faz parte da ronda em andamento. Registre pela ronda.");
 await tx`insert into rondas.rondas(id,posto_id,turno_operacional_id,dispositivo_id,roteiro_id,roteiro_versao_id,tipo,origem,solicitado_por,horario_previsto,prazo_inicio,prazo_conclusao,inicio_real,termino_real,status,request_id,request_hash) values(${rid}::uuid,${s.posto_id}::uuid,${turn.id}::uuid,${s.dispositivo_id}::uuid,${p.roteiro_id}::uuid,${p.versao_id}::uuid,'extraordinaria','ponto_avulso',${uid}::uuid,now(),now(),now(),now(),now(),'concluida',${requestId}::uuid,${hash})`;
 const [rp]=await snapshot(rid,p.versao_id,p.id);if(!rp)throw new Fail(409,"Ponto indisponível");const record=await registrarPassagem(rid,rp.id,{sequencia_obrigatoria:false});if(!record)throw new Fail(409,"Registro indisponível");if(record.status_validacao==="pendente")await tx`update rondas.rondas set status='em_validacao' where id=${rid}::uuid`;await audit("registrar_ponto_avulso","rondas",rid,{ponto_id:p.id,registro_id:record.id});return pointResult(rid,false);
 }
 if(b.action==="list"&&b.incluir_extras===true)return {turno_ativo:!!turn,rows:await tx`select r.id,r.status,r.horario_previsto,r.prazo_inicio,r.prazo_conclusao,r.inicio_real,r.termino_real,rt.nome roteiro,r.tipo,r.origem,(select count(*)::int from rondas.ronda_pontos rp where rp.ronda_id=r.id) pontos_total,(select count(*)::int from rondas.ronda_pontos rp where rp.ronda_id=r.id and exists(select 1 from rondas.ronda_registros rr where rr.ronda_ponto_id=rp.id and rr.status_validacao='validado')) pontos_validados,case when r.origem='ponto_avulso' then (select rp.nome_snapshot from rondas.ronda_pontos rp where rp.ronda_id=r.id limit 1) end ponto from rondas.rondas r join rondas.roteiros rt on rt.id=r.roteiro_id where r.posto_id=${s.posto_id}::uuid and (r.status='em_andamento' or (r.horario_previsto>=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' and r.horario_previsto<now()+interval '24 hours')) order by (r.status='em_andamento') desc,r.horario_previsto limit 100`};
 if(b.action==="list")return {turno_ativo:!!turn,rows:await tx`select r.id,r.status,r.horario_previsto,r.prazo_inicio,r.prazo_conclusao,r.inicio_real,rt.nome roteiro from rondas.rondas r join rondas.roteiros rt on rt.id=r.roteiro_id where r.posto_id=${s.posto_id}::uuid and r.tipo='programada' and (r.status='em_andamento' or (r.horario_previsto>=date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo' and r.horario_previsto<now()+interval '24 hours')) order by (r.status='em_andamento') desc,r.horario_previsto limit 100`};
 const rid=uuid(b.ronda_id);
 const [r]=await tx`select r.*,v.sequencia_obrigatoria from rondas.rondas r join rondas.roteiro_versoes v on v.id=r.roteiro_versao_id where r.id=${rid}::uuid and r.posto_id=${s.posto_id}::uuid and r.tipo in ('programada','extraordinaria') for update of r`;
 if(!r)throw new Fail(404,"Ronda inexistente");
 const detail=async()=>({ronda:(await tx`select id,status,inicio_real,termino_real,horario_previsto,prazo_inicio,prazo_conclusao from rondas.rondas where id=${rid}::uuid`)[0],points:await tx`select rp.id,rp.nome_snapshot,rp.ordem,rp.obrigatorio,rp.checklist_snapshot,p.codigo,p.qr_provisorio,p.status ponto_status,exists(select 1 from rondas.ronda_registros rr where rr.ronda_ponto_id=rp.id and rr.status_validacao='validado') validado,exists(select 1 from rondas.ronda_registros rr where rr.ronda_ponto_id=rp.id and rr.status_validacao='pendente') pendente from rondas.ronda_pontos rp join rondas.pontos_controle p on p.id=rp.ponto_id where rp.ronda_id=${rid}::uuid order by rp.ordem`});
 if(b.action==="detail")return r.tipo==="extraordinaria"||b.incluir_extras===true?fullDetail(rid):detail();
 if(r.origem==="ponto_avulso")throw new Fail(409,"Registro avulso já finalizado");
 if(!turn)throw new Fail(409,"Inicie o turno primeiro");
 if(!(await tx`select id from rondas.turno_colaboradores where turno_operacional_id=${turn.id}::uuid and saida is null limit 1`).length)throw new Fail(409,"Confirme o efetivo presente");
 if(b.action==="start"){
 if(r.status==="em_andamento"&&r.turno_operacional_id===turn.id&&r.dispositivo_id===s.dispositivo_id)return r.tipo==="extraordinaria"?fullDetail(rid):detail();
 if(!["programada","atrasada"].includes(r.status))throw new Fail(409,"Ronda indisponível");
 if(r.tipo==="programada"){if(!(await tx`select 1 where rondas.ronda_inicio_permitido(${rid}::uuid,${turn.id}::uuid,now())`).length)throw new Fail(409,"Ronda fora do período permitido para o turno atual");}else{if(r.origem!=="central"||r.inicio_real||(await tx`select 1 from rondas.rondas x join rondas.roteiro_postos rp on rp.roteiro_id=x.roteiro_id and rp.posto_id=x.posto_id and rp.ativo join rondas.roteiros rt on rt.id=x.roteiro_id and rt.ativo where x.id=${rid}::uuid and x.prazo_conclusao>=now()`).length===0)throw new Fail(409,"Ronda extraordinária indisponível");}
 if((await tx`select id from rondas.rondas where posto_id=${s.posto_id}::uuid and status='em_andamento'`).length)throw new Fail(409,"Já existe ronda em andamento");
 if(!(await tx`select id from rondas.ronda_pontos where ronda_id=${rid}::uuid limit 1`).length)throw new Fail(409,"Ronda sem pontos");
 await tx`update rondas.rondas set status='em_andamento',inicio_real=now(),turno_operacional_id=${turn.id}::uuid,dispositivo_id=${s.dispositivo_id}::uuid where id=${rid}::uuid`;
 await audit("iniciar_ronda","rondas",rid,{turno_id:turn.id});return r.tipo==="extraordinaria"?fullDetail(rid):detail();
 }
 if(r.status!=="em_andamento"||r.turno_operacional_id!==turn.id||r.dispositivo_id!==s.dispositivo_id)throw new Fail(409,"Ronda não pertence à operação ativa");
 if(b.action==="pass"){await registrarPassagem(rid,uuid(b.ronda_ponto_id),r);return r.tipo==="extraordinaria"?fullDetail(rid):detail();}
 if(b.action==="finish"){
 const [n]=await tx`select count(*) filter(where rp.obrigatorio and not exists(select 1 from rondas.ronda_registros rr where rr.ronda_ponto_id=rp.id and rr.status_validacao in ('validado','pendente')))::int faltantes from rondas.ronda_pontos rp where rp.ronda_id=${rid}::uuid`;
 const reason=typeof b.justificativa==="string"?b.justificativa.trim():"";if(n.faltantes&&(!reason||reason.length>1000))throw new Fail(400,"Justifique os pontos não realizados");
 const [q]=await tx`select count(*)::int pendentes from rondas.ronda_registros where ronda_id=${rid}::uuid and status_validacao='pendente'`;
 const status=q.pendentes?"em_validacao":n.faltantes?"incompleta":"concluida";
 await tx`update rondas.rondas set status=${status},termino_real=now(),justificativa=${n.faltantes?reason:null} where id=${rid}::uuid`;
 await audit("finalizar_ronda","rondas",rid,{status,faltantes:n.faltantes});return r.tipo==="extraordinaria"?fullDetail(rid):detail();
 }
 throw new Fail(400,"Ação inválida");
 });uploaded=null;return out(200,result);
 }catch(e:any){if(uploaded){try{const [linked]=await db`select exists(select 1 from rondas.ronda_registros where foto_path=${uploaded}) linked`;if(!linked.linked){const removed=await storage.remove([uploaded]);if(removed.error)console.error("rondas-execucao: compensation failed");}}catch{console.error("rondas-execucao: compensation deferred");}}return out(e instanceof Fail?e.status:e?.code==="42501"?403:e?.code==="23505"?409:500,{error:e instanceof Fail?e.message:"Operação não concluída"});}
});
