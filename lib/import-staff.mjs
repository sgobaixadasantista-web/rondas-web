// Leitura local de XLSX sem executar fórmulas ou macros.
const MAX=8*1024*1024;
const decode=new TextDecoder('utf-8',{fatal:true});
const nodes=(root,name)=>Array.from(root.getElementsByTagNameNS('*',name));
function xml(text){if(/<!DOCTYPE|<!ENTITY/i.test(text))throw Error('XML não permitido');const doc=new DOMParser().parseFromString(text,'application/xml');if(nodes(doc,'parsererror').length)throw Error('Planilha inválida');return doc}
async function unzip(file){
 if(file.size>MAX)throw Error('Arquivo excede 8 MB');
 const bytes=new Uint8Array(await file.arrayBuffer()),v=new DataView(bytes.buffer);
 const u16=p=>v.getUint16(p,true),u32=p=>v.getUint32(p,true);
 let end=bytes.length-22;while(end>=Math.max(0,bytes.length-65557)&&u32(end)!==0x06054b50)end--;
 if(end<Math.max(0,bytes.length-65557)||u16(end+4)||u16(end+6))throw Error('XLSX inválido');
 const n=u16(end+10),entries=new Map();let p=u32(end+16);
 if(n>1000)throw Error('Arquivo complexo demais');
 for(let i=0;i<n;i++){if(u32(p)!==0x02014b50)throw Error('ZIP inválido');const len=u16(p+28),name=decode.decode(bytes.subarray(p+46,p+46+len));entries.set(name,{flags:u16(p+8),method:u16(p+10),compressed:u32(p+20),size:u32(p+24),offset:u32(p+42)});p+=46+len+u16(p+30)+u16(p+32)}
 return async name=>{const e=entries.get(name);if(!e)return null;if(e.flags&1||e.size>MAX||e.compressed>MAX)throw Error('Entrada ZIP não suportada');const p=e.offset;if(u32(p)!==0x04034b50)throw Error('ZIP inválido');const start=p+30+u16(p+26)+u16(p+28);if(start+e.compressed>bytes.length)throw Error('ZIP truncado');let data=bytes.subarray(start,start+e.compressed);
 if(e.method===8){const reader=new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();const chunks=[];let total=0;while(true){const {done,value}=await reader.read();if(done)break;total+=value.length;if(total>MAX||total>e.size){await reader.cancel();throw Error('Planilha excede limite de descompressão')}chunks.push(value)}data=new Uint8Array(total);let pos=0;for(const c of chunks){data.set(c,pos);pos+=c.length}}
 else if(e.method!==0)throw Error('Compressão não suportada');if(data.length!==e.size)throw Error('ZIP truncado');return decode.decode(data)};
}
const plain=s=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase();
export async function readStaffXlsx(file){
 if(!/\.xlsx$/i.test(file.name))throw Error('Selecione um arquivo .xlsx');
 const read=await unzip(file),workbook=xml(await read('xl/workbook.xml')),rels=xml(await read('xl/_rels/workbook.xml.rels'));
 const sheet=nodes(workbook,'sheet')[0];if(!sheet)throw Error('Nenhuma aba encontrada');
 const rid=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id')||sheet.getAttribute('r:id');
 const rel=nodes(rels,'Relationship').find(x=>x.getAttribute('Id')===rid);const target=rel?.getAttribute('Target')||'';
 const path=target.startsWith('/')?target.slice(1):'xl/'+target;
 if(!/^xl\/worksheets\/[^/]+\.xml$/.test(path)||rel?.getAttribute('TargetMode')==='External')throw Error('Aba inválida');
 const shared=await read('xl/sharedStrings.xml'),strings=shared?nodes(xml(shared),'si').map(x=>nodes(x,'t').map(t=>t.textContent).join('')):[];
 const doc=xml(await read(path)),rows=nodes(doc,'row').map(row=>{const cells=new Map();for(const c of nodes(row,'c')){const col=(c.getAttribute('r')||'').match(/^[A-Z]+/)?.[0];if(!col)continue;const type=c.getAttribute('t'),v=nodes(c,'v')[0]?.textContent??'',formula=nodes(c,'f').length>0;
 let value=type==='s'?strings[Number(v)]??'':type==='inlineStr'?nodes(c,'t').map(t=>t.textContent).join(''):v;
 cells.set(col,{value,formula,text:['s','inlineStr','str'].includes(type)})}return cells});
 const nonempty=rows.filter(r=>[...r.values()].some(c=>c.value.trim()||c.formula));if(!nonempty.length)throw Error('Planilha vazia');
 const header=nonempty.shift(),mat=[...header].find(([,c])=>['matricula','re'].includes(plain(c.value)))?.[0],name=[...header].find(([,c])=>plain(c.value)==='nome')?.[0];if(!mat||!name||mat===name)throw Error('Cabeçalho obrigatório: Matrícula e Nome');
 if(nonempty.length>1000)throw Error('Limite de 1.000 registros por arquivo');
 return nonempty.map((r,i)=>{const m=r.get(mat),n=r.get(name);if(m?.formula||n?.formula)throw Error('Fórmula não permitida na linha '+(i+2));if(m?.value&&!m.text)throw Error('Matrícula na linha '+(i+2)+' deve estar em formato Texto para preservar zeros. Corrija na planilha.');return {matricula:m?.value??'',nome:n?.value??''}});
}
