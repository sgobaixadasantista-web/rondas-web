import {VERSION} from '../../../lib/version.mjs';
export const dynamic='force-dynamic';
export function GET(){return Response.json({ok:true,service:'ccs360-rondas-web',version:VERSION},{headers:{'Cache-Control':'no-store, no-cache, must-revalidate, max-age=0','Pragma':'no-cache','Expires':'0'}})}
