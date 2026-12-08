// Adaptador de mapas da Central: Google Maps (principal) com fallback Leaflet/OpenStreetMap.
// A chave é de navegador (visível ao cliente) e deve estar restrita por domínio e à Maps JavaScript API.
// Coordenadas são sempre [latitude, longitude].

let configPromise, googlePromise;
const authListeners=new Set();
export const AUTH_MESSAGE='Google Maps recusou a chave (domínio não autorizado, API desativada ou faturamento inativo).';

export function mapsConfig(){
 if(!configPromise){
  configPromise=fetch('/api/maps-config',{cache:'no-store',credentials:'same-origin'})
   .then(r=>r.ok?r.json():{})
   .catch(()=>({}))
   .then(c=>({key:typeof c.key==='string'?c.key.trim():'',mapId:typeof c.mapId==='string'&&c.mapId.trim()?c.mapId.trim():'DEMO_MAP_ID'}));
 }
 return configPromise;
}

function loadGoogle(key){
 if(window.google?.maps?.importLibrary)return Promise.resolve(window.google.maps);
 if(googlePromise)return googlePromise;
 googlePromise=new Promise((resolve,reject)=>{
  const callback='__rondasGoogleMapsReady';
  const script=document.createElement('script');
  const finish=()=>{clearTimeout(timeout);delete window[callback];};
  const fail=()=>{finish();script.remove();reject(new Error('Não foi possível carregar o Google Maps.'));};
  const timeout=setTimeout(fail,20000);
  window[callback]=()=>{finish();resolve(window.google.maps);};
  window.gm_authFailure=()=>authListeners.forEach(fn=>fn(AUTH_MESSAGE));
  const params=new URLSearchParams({key,loading:'async',callback,v:'weekly',language:'pt-BR',region:'BR'});
  script.async=true;
  script.src=`https://maps.googleapis.com/maps/api/js?${params}`;
  script.onerror=fail;
  document.head.append(script);
 }).catch(e=>{googlePromise=undefined;throw e;});
 return googlePromise;
}

const ll=p=>({lat:Number(p[0]),lng:Number(p[1])});

function dot(o){
 const d=document.createElement('div');
 const size=(o.radius||8)*2+(o.label?6:0);
 Object.assign(d.style,{width:size+'px',height:size+'px',borderRadius:'50%',boxSizing:'border-box',background:o.fill||o.color,border:`2px solid ${o.color}`,opacity:o.fill?'1':'.85',display:'grid',placeItems:'center',color:'#0B2942',font:'700 11px Inter,Arial,sans-serif',transform:'translateY(50%)',boxShadow:'0 1px 3px #0b294266'});
 if(o.label)d.textContent=o.label;
 return d;
}

function shield(o,google=false){
 const size=(o.radius||8)*2;
 const d=document.createElement('div');
 Object.assign(d.style,{width:size+'px',height:size+'px',lineHeight:'0',filter:'drop-shadow(0 1px 2px #0b294266)'});
 if(google)d.style.transform='translateY(50%)';
 const ns='http://www.w3.org/2000/svg';
 const svg=document.createElementNS(ns,'svg');
 for(const [k,v] of Object.entries({viewBox:'0 0 24 24',width:'100%',height:'100%','aria-hidden':'true',focusable:'false'}))svg.setAttribute(k,v);
 const path=document.createElementNS(ns,'path');
 for(const [k,v] of Object.entries({d:'M12 1.6 21 5v6.3c0 4.9-3.6 8.4-9 11.1-5.4-2.7-9-6.2-9-11.1V5L12 1.6Z',fill:o.fill||o.color,stroke:'#fff','stroke-width':'1.5','stroke-linejoin':'round'}))path.setAttribute(k,v);
 svg.append(path);
 d.append(svg);
 return d;
}

async function googleMap(el,cfg,{center,zoom,onClick,onError}){
 await loadGoogle(cfg.key);
 const g=window.google.maps;
 const [{Map,InfoWindow,Circle,Polyline},{AdvancedMarkerElement},{LatLngBounds}]=await Promise.all([g.importLibrary('maps'),g.importLibrary('marker'),g.importLibrary('core')]);
 const map=new Map(el,{center:ll(center),zoom,mapId:cfg.mapId,streetViewControl:false,fullscreenControl:false,clickableIcons:false});
 const info=new InfoWindow();
 const listeners=[];
 let overlays=[];
 if(onError){authListeners.add(onError);}
 if(onClick)listeners.push(map.addListener('click',e=>{if(e.latLng)onClick(e.latLng.lat(),e.latLng.lng())}));
 const api={
  provider:'google',
  clear(){info.close();for(const o of overlays){if(o instanceof AdvancedMarkerElement)o.map=null;else o.setMap(null);}overlays=[];},
  marker(p,o={}){
   const mk=new AdvancedMarkerElement({map,position:ll(p),content:o.shape==='shield'?shield(o,true):dot(o),title:o.title||o.label||'',gmpClickable:!!o.title});
   if(o.title){mk.addEventListener('gmp-click',()=>{const s=document.createElement('div');s.textContent=o.title;s.style.color='#0B2942';s.style.fontWeight='600';info.setContent(s);info.open({map,anchor:mk});});}
   overlays.push(mk);
  },
  circle(p,o){overlays.push(new Circle({map,center:ll(p),radius:o.radius,strokeColor:o.color,strokeWeight:2,fillColor:o.color,fillOpacity:.2,clickable:false}));},
  polyline(c,o){overlays.push(new Polyline({map,path:c.map(ll),strokeColor:o.color,strokeWeight:3,strokeOpacity:o.dashed?0:1,clickable:false,icons:o.dashed?[{icon:{path:'M 0,-1 0,1',strokeOpacity:1,strokeColor:o.color,scale:3},offset:'0',repeat:'14px'}]:undefined}));},
  fit(c,o={}){
   if(c.length===1){map.setCenter(ll(c[0]));map.setZoom(o.maxZoom||15);return;}
   const b=new LatLngBounds();c.forEach(p=>b.extend(ll(p)));
   map.fitBounds(b,o.padding||30);
   if(o.maxZoom)g.event.addListenerOnce(map,'idle',()=>{if(map.getZoom()>o.maxZoom)map.setZoom(o.maxZoom);});
  },
  setView(p,z){map.setCenter(ll(p));map.setZoom(z);},
  getZoom(){return map.getZoom()??zoom;},
  resize(){},
  destroy(){api.clear();listeners.forEach(l=>l.remove());if(onError)authListeners.delete(onError);el.remove();},
 };
 return api;
}

async function leafletMap(el,{center,zoom,onClick,onError}){
 const {default:L}=await import('leaflet');
 const m=L.map(el).setView(center,zoom);
 L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,referrerPolicy:'strict-origin-when-cross-origin',attribution:'&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'})
  .on('tileerror',()=>onError?.('Mapa base indisponível. Verifique a conexão; as coordenadas continuam disponíveis.')).addTo(m);
 const layer=L.layerGroup().addTo(m);
 if(onClick)m.on('click',e=>onClick(e.latlng.lat,e.latlng.lng));
 return {
  provider:'osm',
  clear:()=>layer.clearLayers(),
  marker(p,o={}){
   const radius=o.radius||8;
   const mk=o.shape==='shield'
    ? L.marker(p,{icon:L.divIcon({className:'rondas-team-marker',html:shield(o),iconSize:[radius*2,radius*2],iconAnchor:[radius,radius]})})
    : L.circleMarker(p,{radius,color:o.color,fillColor:o.fill||o.color,fillOpacity:o.fill?1:.8});
   if(o.label)mk.bindTooltip(o.label,{permanent:true});
   else if(o.title){const s=document.createElement('span');s.textContent=o.title;mk.bindTooltip(s);}
   mk.addTo(layer);
  },
  circle:(p,o)=>L.circle(p,{radius:o.radius,color:o.color,fillOpacity:.2}).addTo(layer),
  polyline:(c,o)=>L.polyline(c,{color:o.color,dashArray:o.dashed?'6 5':undefined}).addTo(layer),
  fit:(c,o={})=>m.fitBounds(L.latLngBounds(c),{padding:[o.padding||30,o.padding||30],maxZoom:o.maxZoom}),
  setView:(p,z)=>m.setView(p,z),
  getZoom:()=>m.getZoom(),
  resize:()=>m.invalidateSize(),
  destroy:()=>{m.remove();el.remove();},
 };
}

// Cria o mapa no elemento. Retorna o adaptador; `notice` informa quando houve fallback.
// Cada instância desenha num contêiner próprio dentro do host; destroy() remove só esse contêiner
// (evita que uma instância descartada, p.ex. no StrictMode, apague o mapa ativo).
function surface(host){const el=document.createElement('div');el.style.cssText='width:100%;height:100%';host.append(el);return el;}
export async function createMap(host,opts){
 const cfg=await mapsConfig();
 let el=surface(host);
 let notice='';
 if(cfg.key){
  try{return await googleMap(el,cfg,opts);}
  catch(e){notice='Google Maps indisponível; exibindo OpenStreetMap. '+(e?.message||'');el.remove();el=surface(host);}
 }
 const map=await leafletMap(el,opts);
 map.notice=notice;
 return map;
}
