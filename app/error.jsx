'use client';
import {useEffect} from 'react';

// Tela de contingência: evita página em branco quando uma tela falha ao renderizar
// (por exemplo, resposta inesperada da API). Detalhes ficam apenas no console.
export default function Error({error,reset}){
 useEffect(()=>{console.error(error)},[error]);
 return <main className="loginarea" style={{minHeight:'100vh'}}>
  <section className="loginbox" role="alert">
   <small>CCS360 RONDAS</small>
   <h2>Não foi possível exibir esta tela</h2>
   <p>Ocorreu uma falha inesperada ao carregar os dados. Tente novamente; se persistir, recarregue a página ou acione o suporte.</p>
   <button type="button" className="primary" onClick={()=>reset()}>Tentar novamente</button>
   <button type="button" onClick={()=>window.location.reload()}>Recarregar página</button>
  </section>
 </main>;
}
