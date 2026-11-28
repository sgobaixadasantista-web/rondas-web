# CCS360 Rondas — Central Web V1.1

Next.js App Router, React, interface responsiva. API server-side encaminha chamadas exclusivamente para rondas-auth, rondas-central e rondas-dashboard no projeto clapheuojapbqqrblnfj. Sem service_role na VPS ou no navegador. Token em memória; recarregar encerra a sessão local (não revoga remotamente). Botão Sair chama Auth logout local. Sem refresh automático.

## Local
Node 22+, copiar `.env.example` para `.env.local`, configurar a chave anon/publicável real e APP_ORIGIN=http://localhost:8787. `npm install`, `npm run build`, `npm start`. `npm test` executa testes do proxy com upstream simulado. O ambiente de criação não resolveu registry.npmjs.org; build e lockfile ainda precisam ser gerados e verificados em ambiente com rede. Verificar `npm audit` e corrigir eventuais alertas antes de publicar. Não versionar `.env`.

## VPS
Enviar a pasta para `/opt/docker/rondas/` sem sobrescrever projetos existentes. Copiar `.env.example` para `.env`, preencher a chave pública e domínio, `chmod 600 .env`. Verificar porta 8787 disponível (`ss -ltn`), então `docker compose build` e `docker compose up -d`. Testar `curl http://127.0.0.1:8787/api/health`. Nginx Proxy Manager: encaminhar HTTPS do domínio rondas.sisbaixada.tech ao serviço. Se NPM estiver em outro container, usar rede Docker compartilhada autorizada e destino ccs360-rondas-web:8787 (localhost do NPM não é o host). Não expor 8787 externamente. Configurar DNS/SSL e validar origem. Não foi feita publicação na VPS.

## Escopo
Dashboard real, seis cadastros (criar, editar, pesquisar, paginar, inativar), consulta de usuários até 100 e provisionamento pela API auth. Demais módulos são placeholders sem operações. Não há exclusão física. Opções de vínculos limitadas a 1000 registros ativos por entidade; cadastro de vínculos efetivo-posto e edição de perfis pendentes. Validar HTTP real da nova Edge Function e permissões de Central/Campo, criação/edição e auditoria antes de produção. O backend foi publicado separadamente, mas não homologado nesta sessão.

## Atualização V1.1 (Windows)
Pare o servidor anterior com Ctrl+C. Preserve `.env.local` e `.env`, se existirem. Extraia este pacote em uma pasta temporária e copie os arquivos sobre a pasta atual (não copie `.env.example` por cima de `.env.local`). Execute `npm.cmd install`, `npm.cmd test`, `npm.cmd run dev`. Acesse http://localhost:8787. Após homologação, execute `npm.cmd run build`.

## Dashboard V1.1
Filtros reais (hoje, 7 e 30 dias; trecho e unidade), consultados na nova Edge Function `rondas-dashboard` (publicada no Supabase, sem substituir funções existentes). Atualização automática de 60 s enquanto a aba está visível, preservando os últimos dados em falhas de atualização e indicando o horário da última leitura bem-sucedida. Os cartões de situação atual não variam com o período, apenas com o escopo geográfico. Colaboradores filtrados são contados pelos vínculos ativos aos postos; sem filtro, são todos os colaboradores ativos. Módulos reservados continuam sem operações. Testes do proxy usam respostas simuladas; build e teste HTTP real da nova API pendentes.

## V1.2 — Pontos de controle

Nova API `rondas-pontos`, já publicada no projeto Supabase. Menu Cadastros > Pontos de controle: criar ponto em rascunho, código sequencial por trecho, QR exclusivo (`CCS360-RONDAS:<uuid>`), edição de ponto não ativo, mapa Leaflet/OSM, foto JPEG comprimida (até 300 KB), consulta de histórico NFC e criação/consulta de checklists. Imprimir abre uma janela separada. Foto utiliza URL assinada de 120 segundos; reabra o detalhe para renovar. Não há leitura física NFC, ativação de ponto ou edição de checklist existente nesta versão. Fotos substituídas permanecem no bucket para preservar histórico; eventual falha após upload pode deixar objeto órfão, a tratar em rotina futura. O mapa utiliza tiles externos; coordenadas podem ser preenchidas manualmente.

Atualização: preserve `.env.local`, copie o pacote sobre a versão anterior, rode `npm.cmd install`, `npm.cmd run dev` e `npm.cmd run build`. Teste com conta administrativa real: criar checklist, criar ponto em rascunho, verificar QR, imprimir, enviar foto, reabrir e verificar histórico. Não use dados fictícios em produção sem autorização. Testes de proxy: `npm.cmd test`. A API e o build completo precisam ser homologados no ambiente real; não há credenciais administrativas neste pacote.

## V1.3 — Roteiros e programação
API `/api/roteiros` encaminha para `rondas-roteiros`. Crie um roteiro, salve uma versão ordenada, vincule postos e configure horários ou intervalos. Rascunhos podem usar pontos ainda pendentes; publicação exige todos ativos com NFC, QR e coordenadas. Geração manual e cron diário (00:10 Brasília, assumindo UTC) criam apenas ocorrências futuras nos próximos sete dias de calendário e preservam versões e snapshots. O fim de intervalos é exclusivo; janelas que cruzam meia-noite pertencem ao dia inicial. Inativação não cancela rondas já geradas. A ativação física de pontos continua dependente do APP administrativo. A linha do mapa representa ordem, não navegação. Testar com contas reais antes de produção.

## V1.4.0 — Central operacional (integração V2.0.6 do app)
- Menus Irregularidades, Validações e Indicadores habilitados; dashboard ampliado.
- Proxy autenticado para rondas-irregularidades (listar, detalhar, tratar) e rondas-validacoes (listar, detalhar, decidir).
- Evidências por URLs assinadas; renovação no detalhe. Localização por link OSM. Filtros locais sobre até 100 registros retornados; validações mostra somente pendentes.
- Preservar .env existente. Antes de publicar, fazer backup integral do código anterior, conferir diretório e executar npm ci, npm test e npm run build em ambiente conectado. Na VPS, docker compose build && docker compose up -d; verificar docker compose ps e curl -fsS http://127.0.0.1:8787/api/health. Não remover volumes nem executar down -v.
- 21 testes de proxy com upstream simulado passaram. Build Next.js e testes autenticados na VPS ainda necessários. Não foi realizado deploy.

## V1.4.1 — Hotfix
Corrige Referrer-Policy e atribuição OSM, informa erro de tiles, formata precisão GPS, mantém detalhe aberto após tratativa e recarrega histórico. Rede externa proxy persistente. Sem alteração de banco/API. OSM público não oferece SLA; se 403 persistir, avaliar provedor autorizado ou infraestrutura própria. Preserve .env. Homologar mapas e tratativa após deploy.

## V1.4.2 — Sessão segura e confirmação de tratativas
Substitui o token mantido apenas na memória da página por dois cookies de sessão `__Host-`, Secure, HttpOnly e SameSite=Strict, sem tokens em localStorage ou respostas JSON de login. Requer HTTPS no domínio e APP_ORIGIN=https://rondas.sisbaixada.tech no ambiente. Ao recarregar, valida a identidade no backend e restaura a seção selecionada via sessionStorage (apenas identificador do menu). Renova o token antes de expirar; usa Web Locks quando disponíveis para coordenar renovação entre abas. Logout apaga cookies e solicita revogação da sessão local no Supabase. Em falha de rede que impeça a chamada ao proxy, pede que o operador tente sair novamente. Não reenvia automaticamente mutações rejeitadas. Os cookies são de sessão do navegador, não uma promessa de login indefinido após fechar o navegador. A política de expiração do Supabase continua válida.

Tratativa Análise: o backend existente permite `analise` para irregularidades registradas e altera o status para `em_analise`. A interface verifica a resposta de detalhe após registrar, mostra confirmação de histórico quando encontra a ação/descrição e a situação esperada, sem inserir dados de teste no banco. Homologar com irregularidade autorizada, pois Análise altera o status. As correções de mapas, GPS e rede proxy da V1.4.1 permanecem. Sem alterações de schema ou Edge Functions neste pacote. O build completo e testes reais de autenticação/renovação precisam ser feitos na VPS. V1.4.2 exige novo login uma única vez após a atualização, pois a versão anterior não criou os cookies.

## V1.5.0 — Gestão de rondas
- Menu Rondas de leitura, com período, trecho, unidade, posto e situação; 20 itens por página, atualização de 30 segundos.
- Usa a Edge Function `rondas-gestao` V3 já existente (listar/detalhar), sem redeploy do backend. A compatibilidade com contratos anteriores à V3 ainda precisa de verificação antes de considerar a versão consolidada.
- Exportação CSV UTF-8 com BOM e separador ponto e vírgula, compatível com Excel. Não é XLSX nativo.
- Até 1.000 rondas por período; se truncado, sinaliza os dados parciais e bloqueia exportação. Filtros geográficos dependem dos cadastros.
- Atrasada: programada com prazo de início vencido; não altera o status no banco. Não realizada: status gravado pelo backend. Cumprimento considera programadas elegíveis concluídas / elegíveis, inclusive futuras no período. Indicadores respeitam todos os filtros.
- Detalhe apresenta a última passagem por ponto; histórico de múltiplas tentativas, evidências e GPS detalhado ficam para etapa posterior.
- Lista de irregularidades atualiza a situação imediatamente após confirmação da API.
- 38 testes Node aprovados (mock do upstream); build e homologação autenticada pendentes na VPS. Preserve `.env` e rede `proxy`.

## V1.5.1
Janela de início −5/+15 minutos no backend rondas-execucao V3; histórico preservado. A interface identifica desvios históricos sem reclassificar conclusões; rondas programadas vencidas são exibidas como atrasadas ou não realizadas após prazo de conclusão. Progresso inclui futuras, cumprimento considera horários já alcançados, pontualidade usa inícios registrados. Exportação XLSX com datas locais nativas e filtros no nome. Testes com dados sintéticos locais não inserem registros no banco.

## V1.5.2
- Nome XLSX usa data civil de Brasília (America/Sao_Paulo), inclusive entre 21h e 23h59.
- HTML dinâmico e API de saúde não armazenáveis em cache; arquivos estáticos versionados mantêm política do Next.js.
- Verificação da versão a cada 60 s com página visível e ao voltar para a janela. Atualização manual com URL única; cookies e menu permanecem. A V1.5.1 não possui esse aviso, então a primeira atualização pode exigir recarga forçada. Manter Cache Assets desabilitado no Nginx Proxy Manager.
- Nenhuma alteração no banco, app Android ou funções Supabase. A publicação e a homologação no navegador continuam necessárias.

## V1.6.0 Monitoramento

Nova API `rondas-monitoramento` (snapshot, somente leitura, admin/central). Atualização 15 s quando a aba está visível, mapa de posições recebidas, filtros locais, tela cheia, contagem de alertas existentes e telemetria. Sem GPS não se inventam coordenadas. Limite de 500 postos e última ronda ativa por posto. Não modifica o aplicativo nem gera alertas no banco. Requer homologação autenticada e teste de transmissão real. Preserve .env e rede proxy.

## V1.6.1 Tracker
Monitoramento por turno, estado Tracker, origem GPS, velocidade, bateria e último contato. Mantém fallback da ronda para respostas antigas. Tela expandida quando fullscreen não disponível. Histórico de trajetos ainda não incluído. Requer Edge monitoramento V2.

## V1.7.0 — Google Maps
- Monitoramento, Pontos de controle e Roteiros passam a usar Google Maps (Maps JavaScript API, `AdvancedMarkerElement` com `gmp-click`, `LatLngBounds` da biblioteca `core`) por meio do adaptador `lib/maps.mjs`.
- Configuração em tempo de execução pelo `.env`: `GOOGLE_MAPS_API_KEY` (chave de NAVEGADOR, restrita por domínio — `https://rondas.sisbaixada.tech/*` e `http://localhost:8787/*` — e à Maps JavaScript API) e `GOOGLE_MAPS_MAP_ID` (vazio usa `DEMO_MAP_ID`, apenas para testes). A rota `GET /api/maps-config` entrega esses valores ao navegador; não exige rebuild para trocar a chave.
- Sem chave, ou em falha de carregamento, os mapas voltam ao Leaflet/OpenStreetMap e informam o motivo. Chave recusada pelo Google (domínio/API/faturamento) é informada abaixo do mapa.
- Clique no mapa de Pontos preenche latitude/longitude; Roteiros mantém pontos numerados e linha tracejada (ordem, não rota navegável); Monitoramento mostra situação no clique do marcador.
- O Google Maps pode gerar cobrança conforme uso; configure limites e alertas no Google Cloud. Na VPS, acrescente as variáveis ao `.env` e recrie o contêiner (`docker compose up -d --build`).
- Revisão pré-publicação: mensagens em português para falta de rede, tempo esgotado e resposta 5xx/não JSON; falha de carregamento não fica como "Carregando…" nem como lista vazia; confirmação antes de publicar versão, inativar programação, gerar rondas dos próximos 7 dias e inativar cadastro; mensagens de sucesso/erro anunciadas a leitores de tela; menu lateral móvel fecha com Esc e, fechado, sai da ordem de foco; tela de contingência (`app/error.jsx`) em falhas de renderização.

## V1.8.0 — Estados operacionais do Tracker
- Monitoramento consome `tracker_status_v2` (online, sincronizando, pausado, GPS degradado/desatualizado/indisponível, aguardando GPS/Tracker, sem comunicação, fora de turno). Valor desconhecido ou ausente recai no `tracker_status` legado e, sem ambos, na regra antiga por idade do último recebimento.
- Situação operacional (crítico, atraso, andamento) continua priorizada e é exibida separada da coluna Tracker; turno encerrado sempre aparece como Fora de turno.
- Novas colunas: Tracker (com "Pausa informada" quando `pausado_operador`) e Versão / Build do app; idades da posição e do último contato (`tracker_posicao_idade_s`, `tracker_contato_idade_s`) calculadas pelo servidor, não em tempo real.
- Indicadores: Online, GPS pausado, Sincronizando, GPS degradado (inclui desatualizado) e Sem comunicação — este conta o estado do Tracker e, para aparelhos sem status v2, a regra legada, coerente com a tabela.
- Requer a Edge Function `rondas-monitoramento` com os campos v2; sem eles a tela exibe "—" e mantém o comportamento anterior. Sem alteração de banco nesta versão do frontend.

## V1.9.0 — Histórico GPS e auditoria do turno
- Botão "Histórico GPS" no Monitoramento abre consulta por posto e período (24 h, 3 ou 7 dias), lista de turnos com posições e trajeto do turno no mapa (Google Maps com fallback OSM) com tabela paginada de 20 posições (captura, recebimento, atraso, precisão, velocidade, coordenadas, Localizar).
- O trajeto liga apenas amostras consecutivas com até 5 minutos de intervalo; não representa navegação nem percurso confirmado. Verde: primeira posição; vermelho: última.
- "Consultar auditoria" exibe a linha do tempo do turno (início/encerramento, pausas e retomadas da telemetria e do aparelho), distinguindo horário informado pelo aparelho do registro no servidor.
- Nova rota `/api/historico` encaminha somente as ações de leitura `postos`, `turnos`, `trajeto` e `auditoria` para a Edge Function `rondas-historico`, com a sessão da Central; demais ações retornam 400. Requer a função publicada no Supabase; retenção GPS de sete dias definida no backend.

## V1.9.1 — Perfil confirmado no proxy
- Toda rota de dados (`central`, `dashboard`, `pontos`, `roteiros`, `irregularidades`, `validacoes`, `gestao`, `monitoramento`, `historico` e ações genéricas de `auth`) confirma o perfil em `rondas-auth` (`me`) antes de encaminhar; perfis diferentes de admin/central recebem 403 "Acesso exclusivo da Central" sem que a Edge Function de dados seja chamada. Sessão inválida na confirmação retorna o status do Supabase (401).
- Cache em memória de 60 s por hash SHA-256 do token (nunca além do `exp` do token; até 1.000 entradas): a atualização automática do Monitoramento (15 s) não gera uma consulta de perfil a cada ciclo. Mudança de perfil de um usuário logado passa a valer em até 60 s ou no próximo token.
- Defesa em profundidade: as Edge Functions continuam responsáveis pela autorização. Sem alteração de banco ou de Edge Functions.

## V1.9.2 — Filtros hierárquicos no Monitoramento
- Trecho → Unidade → Posto em cascata (`cascadeOptions` em `lib/monitor.mjs`): Unidade lista apenas as do trecho escolhido; Posto, apenas os do trecho/unidade. Trocar o Trecho limpa Unidade e Posto; trocar a Unidade limpa o Posto. Ordenação numérica em pt-BR (P-2 antes de P-10).
- Visão geral e Rondas já usavam filtros em cascata; Histórico GPS mantém seleção direta por posto.
