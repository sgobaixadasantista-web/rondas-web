import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createMap} from './maps.mjs';

class Element {
 constructor(tag){this.tag=tag;this.style={};this.children=[];this.attrs={};}
 append(el){this.children.push(el);}
 setAttribute(key,value){this.attrs[key]=value;}
 remove(){}
}

test('Monitoramento: escudo mantém status, posição e pop-up; demais marcadores continuam redondos',async(t)=>{
 const markers=[], opened=[];
 class Marker {
  constructor(opts){this.opts=opts;this.handlers={};markers.push(this);}
  addEventListener(event,fn){this.handlers[event]=fn;}
 }
 class InfoWindow {
  close(){}
  setContent(el){this.content=el;}
  open(o){opened.push([o.anchor,this.content.textContent]);}
 }
 t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({key:'fixture'})}));
 const oldWindow=globalThis.window,oldDocument=globalThis.document;
 t.after(()=>{if(oldWindow===undefined)delete globalThis.window;else globalThis.window=oldWindow;if(oldDocument===undefined)delete globalThis.document;else globalThis.document=oldDocument;});
 globalThis.document={createElement:tag=>new Element(tag),createElementNS:(_ns,tag)=>new Element(tag)};
 globalThis.window={google:{maps:{importLibrary:async name=>({
  maps:{Map:class{}, InfoWindow, Circle:class{}, Polyline:class{}},
  marker:{AdvancedMarkerElement:Marker},core:{LatLngBounds:class{}},
 })[name]}}};
 const map=await createMap(new Element('host'),{center:[0,0],zoom:11});
 const coords=[-24,-46];
 for(const color of ['#15803d','#eab308','#dc2626'])map.marker(coords,{shape:'shield',radius:9,color,title:'EN0.006'});
 map.marker(coords,{color:'#0B2942',radius:9,label:'2'});
 for(const [i,color] of ['#15803d','#eab308','#dc2626'].entries()){
  const {opts}=markers[i];
  assert.deepEqual(opts.position,{lat:-24,lng:-46});
  assert.equal(opts.content.style.width,'18px');
  assert.equal(opts.content.style.transform,'translateY(50%)');
  const svg=opts.content.children[0];
  assert.equal(svg.tag,'svg');
  assert.equal(svg.children[0].attrs.fill,color);
  assert.equal(opts.title,'EN0.006');
 }
 const first=markers[0];first.handlers['gmp-click']();
 assert.deepEqual(opened,[[first,'EN0.006']]);
 assert.equal(markers[3].opts.content.style.borderRadius,'50%');
 assert.equal(markers[3].opts.content.textContent,'2');
 map.clear();
 assert.equal(first.map,null);
});
