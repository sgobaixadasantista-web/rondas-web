import test from 'node:test';import assert from 'node:assert/strict';import {brasiliaDate,newerVersion,VERSION} from './version.mjs';
import config from '../next.config.mjs';
import {GET,dynamic} from '../app/api/health/route.js';
test('export remains on previous Brasilia date after UTC midnight',()=>assert.equal(brasiliaDate(new Date('2026-11-28T00:30:00Z')),'2026-11-27'));
test('export changes at local midnight',()=>assert.equal(brasiliaDate(new Date('2026-11-28T03:00:00Z')),'2026-11-28'));
test('export year boundary in Brasilia',()=>assert.equal(brasiliaDate(new Date('2027-01-01T01:00:00Z')),'2026-12-31'));
test('semantic version compares numeric parts and rejects invalid input',()=>{assert.equal(newerVersion('1.5.10','1.5.2'),true);assert.equal(newerVersion('1.5.1'),false);assert.equal(newerVersion(VERSION),false);assert.equal(newerVersion('invalid'),false)});
test('health response reports current version and explicitly prevents caching',async()=>{const r=GET();assert.equal(dynamic,'force-dynamic');assert.match(r.headers.get('cache-control'),/no-store/);assert.equal((await r.json()).version,VERSION)});
test('HTML and API receive no-cache but static assets retain framework caching',async()=>{const h=await config.headers();for(const path of ['/','/api/:path*'])assert.match(h.find(x=>x.source===path).headers.find(x=>x.key==='Cache-Control').value,/no-store/);assert.equal(h.find(x=>x.source==='/:path*').headers.some(x=>x.key==='Cache-Control'),false)});
