export const dynamic='force-dynamic';
// Entrega ao navegador a chave pública (de navegador) do Google Maps, lida do ambiente em tempo de execução.
// Restrinja a chave por domínio e à Maps JavaScript API no Google Cloud. Nunca use chave de servidor aqui.
export function GET(){return Response.json({key:process.env.GOOGLE_MAPS_API_KEY||'',mapId:process.env.GOOGLE_MAPS_MAP_ID||''},{headers:{'Cache-Control':'no-store, no-cache, must-revalidate, max-age=0','Pragma':'no-cache','Expires':'0'}})}
