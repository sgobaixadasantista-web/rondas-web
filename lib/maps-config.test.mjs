import test from 'node:test';import assert from 'node:assert/strict';
import {GET,dynamic} from '../app/api/maps-config/route.js';
test('maps config returns runtime browser key and map id without caching',async()=>{process.env.GOOGLE_MAPS_API_KEY='chave-teste';process.env.GOOGLE_MAPS_MAP_ID='mapa-teste';const r=GET();assert.equal(dynamic,'force-dynamic');assert.match(r.headers.get('cache-control'),/no-store/);assert.deepEqual(await r.json(),{key:'chave-teste',mapId:'mapa-teste'});});
test('maps config without key signals OpenStreetMap fallback',async()=>{delete process.env.GOOGLE_MAPS_API_KEY;delete process.env.GOOGLE_MAPS_MAP_ID;assert.deepEqual(await GET().json(),{key:'',mapId:''});});
