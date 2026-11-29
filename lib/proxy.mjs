import {createHash} from 'node:crypto';
const base='https://clapheuojapbqqrblnfj.supabase.co';
const ACCESS='__Host-rondas-access', REFRESH='__Host-rondas-refresh';
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'no-store'}});
const cookie=(name,value,clear=false)=>`${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; Secure; SameSite=Strict${clear?'; Max-Age=0':''}`;
function setCookies(r,session){r.headers.append('Set-Cookie',cookie(ACCESS,session?.access_token||'',!session));r.headers.append('Set-Cookie',cookie(REFRESH,session?.refresh_token||'',!session));return r;}
function readCookie(req,name){try{return decodeURIComponent((req.headers.get('cookie')||'').split(';').map(v=>v.trim()).find(v=>v.startsWith(name+'='))?.slice(name.length+1)||'')}catch{return ''}}
function claims(token){try{return JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString('utf8'))}catch{return {}}}
function validSession(s){return typeof s?.access_token==='string'&&typeof s?.refresh_token==='string'&&s.access_token.length>0&&s.refresh_token.length>0&&s.access_token.length<3500&&s.refresh_token.length<3500&&Number.isFinite(claims(s.access_token).exp)}
const roleAllowed=p=>['admin','central'].includes(p);
// Perfil confirmado em rondas-auth (me) antes de qualquer rota de dados. Cache curto por hash do token
// (nunca além da validade do token) evita uma chamada extra a cada atualização automática.
const ROLE_TTL_MS=60000,ROLE_CACHE_MAX=1000,roleCache=new Map();
export function resetRoleCache(){roleCache.clear()}
async function roleFor(token,send){
 const key=createHash('sha256').update(token).digest('hex'),now=Date.now(),hit=roleCache.get(key);
 if(hit&&hit.until>now)return {ok:true,papel:hit.papel};
 const a=await send('/functions/v1/rondas-auth',{action:'me'},token);
 if(!a.r.ok)return {ok:false,a};
 const exp=Number(claims(token).exp)*1000;
 roleCache.set(key,{papel:a.result?.papel,until:Math.min(now+ROLE_TTL_MS,Number.isFinite(exp)?exp:now+ROLE_TTL_MS)});
 if(roleCache.size>ROLE_CACHE_MAX){for(const [k,v] of roleCache)if(v.until<=now)roleCache.delete(k);if(roleCache.size>ROLE_CACHE_MAX)roleCache.clear()}
 return {ok:true,papel:a.result?.papel};
}
export async function proxy(req,kind,upstream=fetch){
 try{
 const origin=req.headers.get('origin'),expected=process.env.APP_ORIGIN||new URL(req.url).origin;if(origin!==expected)return reply(403,{error:'Origem não permitida'});
 if(!req.headers.get('content-type')?.startsWith('application/json'))return reply(415,{error:'Formato inválido'});
 const reader=req.body?.getReader();let size=0;const chunks=[];if(reader){while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>(kind==='pontos'?900000:kind==='central'?512000:16000)){await reader.cancel();return reply(413,{error:'Requisição muito grande'});}chunks.push(value)}}
 let d;try{d=JSON.parse(Buffer.concat(chunks).toString('utf8'))}catch{return reply(400,{error:'JSON inválido'})}if(!d||typeof d!=='object'||Array.isArray(d))return reply(400,{error:'Dados inválidos'});
 if(kind==='central'&&size>16000&&!['import_preview','import_commit'].includes(d.action))return reply(413,{error:'Requisição muito grande'});
 if(['irregularidades','validacoes'].includes(kind)&&!(kind==='irregularidades'?['listar','detalhar','tratar']:['listar','detalhar','decidir']).includes(d.action))return reply(400,{error:'Ação inválida'});
 if(kind==='controle-turnos'&&!['opcoes','listar','historico','detalhar','foto'].includes(d.action))return reply(400,{error:'Ação inválida'});
 if(kind==='escalas'&&!['opcoes','listar','criar_equipe','editar_equipe','criar_escala','encerrar_escala','calendario','auditoria','substituir_escala'].includes(d.action))return reply(400,{error:'Ação inválida'});
 if(kind==='historico'&&!['postos','turnos','trajeto','auditoria'].includes(d.action))return reply(400,{error:'Ação inválida'});
 if(kind==='monitoramento'&&d.action!=='snapshot')return reply(400,{error:'Ação inválida'});
 if(kind==='gestao'&&!['listar','detalhar'].includes(d.action))return reply(400,{error:'Ação inválida'});
 if(kind==='auth'&&!['login','me','session','criar_usuario'].includes(d.action))return reply(400,{error:'Ação inválida'});
 const key=process.env.SUPABASE_ANON_KEY;if(!key)return reply(503,{error:'Configuração SUPABASE_ANON_KEY ausente'});
 const send=async(endpoint,body,token=key)=>{const r=await upstream(base+endpoint,{method:'POST',headers:{apikey:key,Authorization:'Bearer '+token,'Content-Type':'application/json'},body:JSON.stringify(body),cache:'no-store',redirect:'error',signal:AbortSignal.timeout(20000)});let result={};try{result=await r.json()}catch{}return {r,result}};
 const err=({r,result})=>reply(r.status,{error:typeof result.error==='string'?result.error.slice(0,250):'Falha no serviço: '+r.status});
 const info=(access,papel)=>{const c=claims(access);return {papel,login:typeof c.email==='string'?c.email.replace(/@rondas\.sisbaixada\.tech$/i,''):'Operador',expires_at:c.exp}};
 const access=readCookie(req,ACCESS),refresh=readCookie(req,REFRESH);
 if(kind==='auth'&&d.action==='login'){
 const a=await send('/functions/v1/rondas-auth',d);if(!a.r.ok)return err(a);
 if(!validSession(a.result))return reply(502,{error:'Sessão não recebida'});
 if(!roleAllowed(a.result.papel)){await send('/auth/v1/logout?scope=local',{},a.result.access_token).catch(()=>{});return setCookies(reply(403,{error:'Acesso exclusivo da Central'}),null)}
 return setCookies(reply(200,info(a.result.access_token,a.result.papel)),a.result);
 }
 if(kind==='auth'&&d.action==='session'){
 if(!access&&!refresh)return reply(401,{error:'Autenticação obrigatória'});
 let token=access,rotated=null;
 if(!access||!(claims(access).exp>Date.now()/1000+120)){
 if(!refresh)return setCookies(reply(401,{error:'Sessão expirada'}),null);
 const a=await send('/auth/v1/token?grant_type=refresh_token',{refresh_token:refresh});
 if(!a.r.ok){if([400,401,403].includes(a.r.status))return setCookies(reply(401,{error:'Sessão expirada'}),null);return err(a)}
 if(!validSession(a.result))return reply(502,{error:'Renovação inválida'});
 rotated=a.result;token=rotated.access_token;
 }
 const a=await send('/functions/v1/rondas-auth',{action:'me'},token);
 if(!a.r.ok){const response=err(a);return [401,403].includes(a.r.status)?setCookies(response,null):rotated?setCookies(response,rotated):response;}
 if(!roleAllowed(a.result.papel))return setCookies(reply(403,{error:'Acesso exclusivo da Central'}),null);
 const r=reply(200,info(token,a.result.papel));return rotated?setCookies(r,rotated):r;
 }
 if(kind==='logout'){
 try{let token=access;if(refresh&&!(claims(access).exp>Date.now()/1000)){const a=await send('/auth/v1/token?grant_type=refresh_token',{refresh_token:refresh});if(!a.r.ok)return setCookies(reply(200,{ok:true,remote_revoked:false}),null);token=a.result.access_token;}
 if(!token)return setCookies(reply(200,{ok:true}),null);
 const a=await send('/auth/v1/logout?scope=local',{},token);return setCookies(reply(200,{ok:true,remote_revoked:a.r.ok}),null);
 }catch{return setCookies(reply(200,{ok:true,remote_revoked:false}),null)}
 }
 if(!access)return reply(401,{error:'Autenticação obrigatória'});
 const role=await roleFor(access,send);if(!role.ok)return err(role.a);if(!roleAllowed(role.papel))return reply(403,{error:'Acesso exclusivo da Central'});
 const a=await send('/functions/v1/rondas-'+kind,d,access);if(!a.r.ok)return err(a);
 return reply(200,a.result);
 }catch{return reply(502,{error:'Não foi possível comunicar com o Supabase.'})}
}
