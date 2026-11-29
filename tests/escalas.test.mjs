import test from 'node:test';
import assert from 'node:assert/strict';
import {nightStart,groupCalendar} from '../lib/escalas.mjs';
import {proxy,resetRoleCache} from '../lib/proxy.mjs';
test('horários individualizados e limites',()=>{
 for(const [input,want] of [['04:00','16:00'],['06:00','18:00'],['07:00','19:00'],['11:59','23:59'],['00:00','12:00'],['12:00','—'],['06:60','—'],['','—']])assert.equal(nightStart(input),want);
});
test('calendário agrupa turno noturno pela data de Brasília',()=>{
 const rows=[{periodo:'noturno',inicio_previsto:'2026-11-30T00:00:00Z'},{periodo:'diurno',inicio_previsto:'2026-11-29T10:00:00Z'}];
 const g=groupCalendar(rows,'2026-11-29',2);
 assert.equal(g[0].rows.length,2);assert.equal(g[0].rows[0].periodo,'diurno');assert.equal(g[1].rows.length,0);
});
test('calendário mantém dias sem escala e atravessa o ano',()=>{
 const g=groupCalendar([],'2026-12-31',31);assert.equal(g.length,31);assert.equal(g[1].date,'2027-01-01');
 for(const [date,days] of [['2026-02-30',1],['2026-11-29',32],['2026-11-29',0]])assert.deepEqual(groupCalendar([],date,days),[]);
});
test('proxy escalas: acesso, origem e ações',async()=>{
 const priorKey=process.env.SUPABASE_ANON_KEY,priorOrigin=process.env.APP_ORIGIN;
 process.env.SUPABASE_ANON_KEY='test-key';process.env.APP_ORIGIN='https://example.test';
 try{
 const token='a.'+Buffer.from(JSON.stringify({exp:Math.floor(Date.now()/1000)+600})).toString('base64url')+'.b';
 const req=(action,cookie=true,origin='https://example.test')=>new Request('https://example.test/api/escalas',{method:'POST',headers:{origin,'content-type':'application/json',...(cookie?{cookie:'__Host-rondas-access='+token}:{})},body:JSON.stringify({action})});
 let calls=[];
 const upstream=role=>async(url,options)=>{calls.push({url,body:JSON.parse(options.body),authorization:options.headers.Authorization});return Response.json(url.endsWith('rondas-auth')?{papel:role}:{ok:true})};
 assert.equal((await proxy(req('excluir'),'escalas',upstream('admin'))).status,400);
 assert.equal((await proxy(req('listar',false),'escalas',upstream('admin'))).status,401);
 assert.equal((await proxy(req('listar',true,'https://other.test'),'escalas',upstream('admin'))).status,403);
 assert.equal(calls.length,0);
 resetRoleCache();assert.equal((await proxy(req('listar'),'escalas',upstream('campo'))).status,403);assert.equal(calls.length,1);
 for(const role of ['admin','central']){
 resetRoleCache();calls=[];
 for(const action of ['opcoes','listar','calendario','criar_equipe','editar_equipe','criar_escala','encerrar_escala','auditoria','substituir_escala']){
 const r=await proxy(req(action),'escalas',upstream(role));assert.equal(r.status,200);assert.equal(calls.at(-1).body.action,action);assert.ok(calls.at(-1).url.endsWith('rondas-escalas'));assert.equal(calls.at(-1).authorization,'Bearer '+token);
 }
 }
 }finally{resetRoleCache();if(priorKey===undefined)delete process.env.SUPABASE_ANON_KEY;else process.env.SUPABASE_ANON_KEY=priorKey;if(priorOrigin===undefined)delete process.env.APP_ORIGIN;else process.env.APP_ORIGIN=priorOrigin}
});
