'use client';
import {useEffect} from 'react';

// Acessibilidade comum a todos os modais (.overlay > .modal) da Central:
// role/aria-modal, nome acessível pelo título, foco inicial, Tab preso no modal,
// Escape aciona o botão "Fechar" do próprio modal (respeitando disabled durante
// operações) e o foco volta ao elemento que abriu o modal.
const FOCUSABLE='a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

function topModal(){const list=document.querySelectorAll('.overlay > .modal');return list[list.length-1]||null;}
function closeButton(modal){return [...modal.querySelectorAll('.toolbar button')].find(b=>b.textContent.trim()==='Fechar')||null;}
function focusables(modal){return [...modal.querySelectorAll(FOCUSABLE)].filter(e=>e.offsetParent!==null||e===document.activeElement);}

let seq=0;
function prepare(modal){
 if(modal.dataset.a11y)return;
 modal.dataset.a11y='1';
 if(!modal.getAttribute('role'))modal.setAttribute('role','dialog');
 modal.setAttribute('aria-modal','true');
 const title=modal.querySelector('h2');
 if(title&&!modal.getAttribute('aria-label')&&!modal.getAttribute('aria-labelledby')){
  if(!title.id)title.id='modal-title-'+(++seq);
  modal.setAttribute('aria-labelledby',title.id);
 }
 if(!modal.hasAttribute('tabindex'))modal.tabIndex=-1;
 if(!modal.contains(document.activeElement)){
  const first=focusables(modal).find(e=>e!==closeButton(modal))||modal;
  first.focus({preventScroll:true});
 }
}

export default function ModalA11y(){
 useEffect(()=>{
  let opener=null,open=false;
  const sync=()=>{
   const modal=topModal();
   if(modal&&!open){open=true;opener=document.activeElement instanceof HTMLElement?document.activeElement:null;}
   if(modal)prepare(modal);
   if(!modal&&open){open=false;if(opener&&opener.isConnected)opener.focus({preventScroll:true});opener=null;}
  };
  const keydown=e=>{
   const modal=topModal();
   if(!modal){if(e.key==='Escape'){const back=document.querySelector('.sidebar.open ~ .mobilebackdrop, .mobilebackdrop');if(back&&document.querySelector('.sidebar.open')){e.preventDefault();back.click();document.querySelector('.menubtn')?.focus();}}return;}
   if(e.key==='Escape'){const b=closeButton(modal);if(b&&!b.disabled){e.preventDefault();e.stopPropagation();b.click();}return;}
   if(e.key!=='Tab')return;
   const items=focusables(modal);if(!items.length){e.preventDefault();modal.focus();return;}
   const first=items[0],last=items[items.length-1];
   if(!modal.contains(document.activeElement)){e.preventDefault();first.focus();}
   else if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus();}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus();}
  };
  const observer=new MutationObserver(sync);
  observer.observe(document.body,{childList:true,subtree:true});
  document.addEventListener('keydown',keydown,true);
  sync();
  return()=>{observer.disconnect();document.removeEventListener('keydown',keydown,true);};
 },[]);
 return null;
}
