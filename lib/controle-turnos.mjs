export const previsto=r=>r.configuracao==='configurada'&&!!r.inicio_previsto;
export function situacao(r,agora){
 if(r.turno_id&&!r.fim){
  if(r.inicio_previsto&&r.turno_inicio_previsto&&Date.parse(r.inicio_previsto)!==Date.parse(r.turno_inicio_previsto))return 'Turno anterior em andamento';
  if(Number(r.efetivo)===0)return 'Efetivo pendente';
  if(r.efetivo_previsto!=null&&Number(r.efetivo)<Number(r.efetivo_previsto))return 'Efetivo reduzido';
  if(r.veiculo_config==='obrigatorio'&&Number(r.veiculos)===0)return 'Veículo pendente';
  return 'Em operação';
 }
 if(r.turno_id&&r.fim)return 'Encerrado';
 if(!previsto(r))return 'Sem previsão válida';
 const limite=Date.parse(r.inicio_previsto)+Number(r.tolerancia_min??0)*60000;
 return Number.isFinite(agora)&&agora>limite?'Sem confirmação':'Aguardando confirmação';
}
export function resumo(rows,agora){
 return {previstos:rows.filter(previsto).length,ativos:rows.filter(r=>r.turno_id&&!r.fim).length,semConfirmacao:rows.filter(r=>situacao(r,agora)==='Sem confirmação').length,efetivo:rows.filter(r=>r.turno_id&&!r.fim).reduce((n,r)=>n+Number(r.efetivo||0),0),efetivoPrevisto:rows.filter(previsto).reduce((n,r)=>n+Number(r.efetivo_previsto??0),0),postosSemMeta:rows.filter(r=>previsto(r)&&r.efetivo_previsto==null).length,efetivoReduzido:rows.filter(r=>situacao(r,agora)==='Efetivo reduzido').length,veiculosPendentes:rows.filter(r=>r.turno_id&&!r.fim&&r.veiculo_config==='obrigatorio'&&Number(r.veiculos)===0).length};
}
export function movimentacoes(colaboradores,veiculos){
 const eventos=[];
 for(const c of colaboradores){if(c.entrada)eventos.push({key:c.id+'-entrada',hora:c.entrada,tipo:'Entrada de colaborador',descricao:c.nome_snapshot+' · '+c.matricula_snapshot});if(c.saida)eventos.push({key:c.id+'-saida',hora:c.saida,tipo:'Saída de colaborador',descricao:c.nome_snapshot+' · '+c.matricula_snapshot});}
 for(const v of veiculos){if(v.entrada)eventos.push({key:v.id+'-entrada',hora:v.entrada,tipo:'Entrada de veículo',descricao:v.placa_snapshot+' · '+(v.odometro_inicial??'—')+' km'});if(v.saida)eventos.push({key:v.id+'-saida',hora:v.saida,tipo:'Saída de veículo',descricao:v.placa_snapshot+' · '+(v.odometro_final??'—')+' km'+(v.motivo_saida?' · '+v.motivo_saida:'')});}
 return eventos.sort((a,b)=>Date.parse(a.hora)-Date.parse(b.hora)||a.key.localeCompare(b.key));
}
