'use client';
import {useEffect,useState} from 'react';
import {VERSION,newerVersion} from '../lib/version.mjs';
export default function VersionNotice(){
 const [version,setVersion]=useState(null);
 useEffect(()=>{let live=true,busy=false;async function check(){if(busy)return;busy=true;try{const r=await fetch('/api/health?check='+Date.now(),{cache:'no-store',credentials:'same-origin'});if(r.ok){const d=await r.json();if(live&&d.service==='ccs360-rondas-web'&&newerVersion(d.version,VERSION))setVersion(d.version)}}catch{}finally{busy=false}};const visible=()=>{if(document.visibilityState==='visible')check()};check();const timer=setInterval(visible,60000);document.addEventListener('visibilitychange',visible);window.addEventListener('focus',visible);return()=>{live=false;clearInterval(timer);document.removeEventListener('visibilitychange',visible);window.removeEventListener('focus',visible)}},[]);
 if(!version)return null;
 return <div className="versionnotice" role="status"><div><strong>Nova versão disponível · V{version}</strong><small>Salve qualquer edição em andamento antes de atualizar.</small></div><button type="button" onClick={()=>{const u=new URL(window.location.href);u.searchParams.set('_v',version+'-'+Date.now());window.location.replace(u.href)}}>Atualizar agora</button></div>;
}
