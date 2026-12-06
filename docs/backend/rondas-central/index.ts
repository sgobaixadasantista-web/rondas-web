
import postgres from "npm:postgres@3.4.7";
const db=postgres(Deno.env.get("SUPABASE_DB_URL")!,{max:1,prepare:false,idle_timeout:10,connect_timeout:10});
const base=Deno.env.get("SUPABASE_URL")!;
const key=Deno.env.get("SUPABASE_ANON_KEY")!;
const specs:Record<string,string[]>={trechos:["codigo","nome","ativo"],unidades:["trecho_id","codigo","nome","ativo"],postos:["unidade_id","codigo","nome","tipo","ativo","empresa_id","veiculo_config"],colaboradores:["matricula","nome","ativo","empresa_id"],empresas:["codigo","nome","ativo"],equipes:["codigo","nome","ativo"],turnos:["codigo","nome","hora_inicio","hora_fim","ativo"]};
const uid=(x:unknown)=>typeof x==="string"&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const out=(status:number,data:unknown)=>new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
class Fail extends Error{constructor(public status:number,message:string){super(message)}}
Deno.serve(async req=>{
 if(req.method!=="POST")return out(405,{error:"Metodo nao permitido"});
 try{
 const token=req.headers.get("Authorization");
 if(!token||!/^Bearer \S+$/.test(token))throw new Fail(401,"Autenticacao obrigatoria");
 const raw=await req.text();if(raw.length>512000)throw new Fail(413,"Requisicao muito grande");
 let b:any;try{b=JSON.parse(raw)}catch{throw new Fail(400,"JSON invalido")}
 if(!b||typeof b!=="object"||Array.isArray(b))throw new Fail(400,"Dados invalidos");
 if(raw.length>16000&&!["import_preview","import_commit"].includes(b.action))throw new Fail(413,"Requisicao muito grande");
 const auth=await fetch(base+"/functions/v1/rondas-auth",{method:"POST",headers:{Authorization:token,apikey:key,"Content-Type":"application/json"},body:JSON.stringify({action:"me"}),signal:AbortSignal.timeout(10000)});
 if(!auth.ok)throw new Fail(auth.status===401?401:auth.status===403?403:502,"Sessao nao validada");
 const who=await auth.json();if(!uid(who.user_id)||!["admin","central"].includes(who.papel))throw new Fail(403,"Acesso negado");
 const result=await db.begin(async tx=>{
 const [profile]=await tx`select papel from rondas.perfis where user_id=${who.user_id}::uuid and ativo and papel in ('admin','central') for share`;
 if(!profile)throw new Fail(403,"Acesso negado");
 if(b.action==="dashboard"){
 const [r]=await tx`select (select count(*)::int from rondas.rondas where tipo='programada' and (horario_previsto at time zone 'America/Sao_Paulo')::date=(now() at time zone 'America/Sao_Paulo')::date and not(status='cancelada' and inicio_real is null)) previstas,(select count(*)::int from rondas.rondas where status='em_andamento') andamento,(select count(*)::int from rondas.rondas where status='concluida' and (termino_real at time zone 'America/Sao_Paulo')::date=(now() at time zone 'America/Sao_Paulo')::date) concluidas,(select count(*)::int from rondas.alertas where status<>'resolvido') alertas,(select count(*)::int from rondas.postos where ativo) postos,(select count(*)::int from rondas.colaboradores where ativo) colaboradores`;
 const latest=await tx`select r.id,p.codigo posto,r.tipo,r.status,r.horario_previsto from rondas.rondas r join rondas.postos p on p.id=r.posto_id order by r.horario_previsto desc limit 10`;return {...r,latest};
 }
 if(b.action==="usuarios"){const rows=await tx`select p.user_id,u.email,p.papel,p.ativo,s.codigo posto from rondas.perfis p join auth.users u on u.id=p.user_id left join rondas.postos s on s.id=p.posto_id order by u.email limit 100`;return {rows};}
 if(b.action==="opcoes"){
 const trechos=await tx`select id,codigo,nome from rondas.trechos where ativo order by codigo limit 1000`;
 const unidades=await tx`select id,codigo,nome from rondas.unidades where ativo order by codigo limit 1000`;
 const postos=await tx`select id,codigo,nome from rondas.postos where ativo order by codigo limit 1000`;const empresas=await tx`select id,codigo,nome from rondas.empresas where ativo order by codigo`;return {trechos,unidades,postos,empresas};
 }

 if(["import_preview","import_commit"].includes(b.action)){
 if(profile.papel!=="admin")throw new Fail(403,"Importacao exclusiva de administrador");
 if(!uid(b.empresa_id)||!Array.isArray(b.rows)||b.rows.length<1||b.rows.length>1000)throw new Fail(400,"Informe empresa e ate 1000 colaboradores");
 const [company]=await tx`select id,codigo from rondas.empresas where id=${b.empresa_id}::uuid and ativo for update`;
 if(!company)throw new Fail(400,"Empresa inexistente ou inativa");
 const rows=b.rows.map((r:any,i:number)=>({linha:i+2,matricula:typeof r?.matricula==="string"?r.matricula.trim():"",nome:typeof r?.nome==="string"?r.nome.trim():""}));
 const normalized=await tx`select ord::int as idx,upper(btrim(value->>'matricula')) as mat from jsonb_array_elements(${tx.json(rows)}::jsonb) with ordinality as t(value,ord) order by ord`;
 const counts=new Map<string,number>();for(const r of normalized)counts.set(r.mat,(counts.get(r.mat)||0)+1);
 const existing=await tx`select upper(btrim(matricula)) as mat from rondas.colaboradores where empresa_id=${company.id}::uuid and upper(btrim(matricula)) in (select upper(btrim(value->>'matricula')) from jsonb_array_elements(${tx.json(rows)}::jsonb))`;
 const known=new Set(existing.map(r=>r.mat));const report=rows.map((r:any,i:number)=>{const m=normalized[i]?.mat;return {...r,status:!r.matricula||r.matricula.length>60||!r.nome||r.nome.length>200||/[\u0000-\u001f]/.test(r.matricula+r.nome)?"invalido":(counts.get(m)||0)>1?"duplicado_arquivo":known.has(m)?"existente":"novo"}});
 const valid=report.filter((r:any)=>r.status==="novo");
 const digest=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(JSON.stringify([company.id,report]))))).map(x=>x.toString(16).padStart(2,"0")).join("");
 if(b.action==="import_preview")return {rows:report,total:rows.length,novos:valid.length,digest};
 if(b.confirmar!==true||b.digest!==digest||!valid.length)throw new Fail(409,"Previa alterada ou sem novos registros; valide novamente");
 const inserted=await tx`insert into rondas.colaboradores(id,matricula,nome,empresa_id,ativo) select gen_random_uuid(),value->>'matricula',value->>'nome',${company.id}::uuid,true from jsonb_array_elements(${tx.json(valid)}::jsonb) on conflict do nothing returning id,matricula,nome,empresa_id,ativo`;
 if(inserted.length!==valid.length)throw new Fail(409,"Conflito durante importacao; valide novamente");
 await tx`insert into rondas.auditoria(ator_id,origem,acao,entidade,entidade_id,dados_novos) select ${who.user_id}::uuid,${profile.papel},'importar','colaboradores',(value->>'id')::uuid,value from jsonb_array_elements(${tx.json(inserted)}::jsonb)`;
 return {total:rows.length,inseridos:inserted.length,ignorados:rows.length-inserted.length,rows:report.map((r:any)=>({...r,status:r.status==="novo"?"importado":r.status}))};
 }

 if(b.action==="export_colaboradores"){
 const company=b.empresa_id??null;
 if(company!==null&&!uid(company))throw new Fail(400,"Filtro de empresa invalido");
 const q=typeof b.q==="string"?b.q.slice(0,100):"";
 const filter="%"+q+"%";
 const rows=await tx`select e.nome as empresa,c.matricula,c.nome,c.ativo from rondas.colaboradores c join rondas.empresas e on e.id=c.empresa_id where (${company}::uuid is null or c.empresa_id=${company}::uuid) and (c.nome ilike ${filter} or c.matricula ilike ${filter}) order by c.matricula,c.id limit 10001`;
 if(rows.length>10000)throw new Fail(422,"Limite de 10000 registros; refine os filtros");
 return {rows,total:rows.length};
 }
 if(typeof b.table!=="string"||!Object.hasOwn(specs,b.table))throw new Fail(400,"Cadastro invalido");
 const table=b.table,fields=specs[table],label=table==="colaboradores"?"matricula":"codigo";
 if(b.action==="list"){
 const page=Number(b.page??1);if(!Number.isSafeInteger(page)||page<1||page>100000)throw new Fail(400,"Pagina invalida");
 const q=typeof b.q==="string"?b.q.slice(0,100):"";
 const filter="%"+q+"%";
 const company=b.empresa_id??null;
 if(company!==null&&(!["postos","colaboradores"].includes(table)||!uid(company)))throw new Fail(400,"Filtro de empresa invalido");
 const condition=company===null?tx`true`:tx`empresa_id=${company}::uuid`;
 const rows=await tx`select id,${tx(fields)} from rondas.${tx(table)} where (nome ilike ${filter} or ${tx(label)} ilike ${filter}) and ${condition} order by ${tx(label)},id limit 20 offset ${(page-1)*20}`;
 const [count]=await tx`select count(*)::int total from rondas.${tx(table)} where (nome ilike ${filter} or ${tx(label)} ilike ${filter}) and ${condition}`;return {rows,total:count.total,page};
 }
 if(!["create","update"].includes(b.action)||!b.data||typeof b.data!=="object"||Array.isArray(b.data))throw new Fail(400,"Acao invalida");
 const data:Record<string,any>={};
 let previousCompany:any=null;
 let previousVehicle:any=null;
 if(table==="postos"&&b.data.veiculo_config===undefined){if(b.action==="update"){if(!uid(b.id))throw new Fail(400,"Identificador invalido");const [existing]=await tx`select veiculo_config from rondas.postos where id=${b.id}::uuid for update`;if(!existing)throw new Fail(404,"Registro inexistente");previousVehicle=existing.veiculo_config;}else{const [d]=await tx`select column_default from information_schema.columns where table_schema='rondas' and table_name='postos' and column_name='veiculo_config'`;if(!d?.column_default)throw new Fail(400,"Informe a exigencia de veiculo");}}
 if(b.action==="update"&&["postos","colaboradores"].includes(table)&&b.data.empresa_id===undefined){if(!uid(b.id))throw new Fail(400,"Identificador invalido");const [existing]=await tx`select empresa_id from rondas.${tx(table)} where id=${b.id}::uuid for update`;if(!existing)throw new Fail(404,"Registro inexistente");previousCompany=existing.empresa_id;}
 for(const f of fields){
 if(f==="veiculo_config"){if(b.data[f]===undefined&&b.action==="create")continue;const vehicle=b.data[f]??previousVehicle;if(b.data[f]!==undefined&&!["obrigatorio","sem_veiculo"].includes(b.data[f]))throw new Fail(400,"Exigencia de veiculo invalida");data[f]=vehicle;continue;}
 const v=f==="empresa_id"&&b.data[f]===undefined?previousCompany:b.data[f];if(f==="ativo"){if(typeof v!=="boolean")throw new Fail(400,"Status invalido");data[f]=v;}
 else if(f.endsWith("_id")){if(!uid(v))throw new Fail(400,"Vinculo invalido");data[f]=v;}
 else if(f.startsWith("hora_")){if(typeof v!=="string"||!/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/.test(v))throw new Fail(400,"Horario invalido");data[f]=v;}
 else{if(typeof v!=="string"||!v.trim()||v.length>200)throw new Fail(400,"Campo invalido: "+f);data[f]=v.trim();}
 }
 if(data.empresa_id){const [company]=await tx`select id from rondas.empresas where id=${data.empresa_id}::uuid and ativo for share`;if(!company)throw new Fail(400,"Empresa inexistente ou inativa");}
 let old=null,row;
 if(b.action==="update"){
 if(!uid(b.id))throw new Fail(400,"Identificador invalido");
 [old]=await tx`select id,${tx(fields)} from rondas.${tx(table)} where id=${b.id}::uuid for update`;if(!old)throw new Fail(404,"Registro inexistente");
 [row]=await tx`update rondas.${tx(table)} set ${tx(data,Object.keys(data))} where id=${b.id}::uuid returning id,${tx(fields)}`;
 }else{[row]=await tx`insert into rondas.${tx(table)} ${tx(data,Object.keys(data))} returning id,${tx(fields)}`;}
 await tx`insert into rondas.auditoria(ator_id,origem,acao,entidade,entidade_id,dados_anteriores,dados_novos) values(${who.user_id}::uuid,${profile.papel},${b.action},${table},${row.id}::uuid,${old?tx.json(old):null},${tx.json(row)})`;
 return {row};
 });return out(200,result);
 }catch(e:any){if(e instanceof Fail)return out(e.status,{error:e.message});if(["23505","23503","23514","22P02"].includes(e?.code))return out(409,{error:"Conflito de cadastro ou dados invalidos"});console.error("rondas-central",e?.code??"erro");return out(500,{error:"Falha interna"});}
});
