import {proxy} from '../../../lib/proxy.mjs';
export const runtime='nodejs';
export function POST(req){return proxy(req,'controle-turnos')}
