# Indicadores por modalidade

Duas views adicionais criadas no Supabase: vw_rondas_modalidades e vw_passagens_modalidades_diaria, security_invoker=true, SELECT service_role, sem grants anon/authenticated. Views legadas mantidas. Candidatos de gestão e dashboard adicionam campos, sem alterar chaves antigas. Métricas de conclusão usam término real; passagens usam data de registro e incluem todos os estados. Nenhum deploy de Edge Function de gestão/dashboard neste commit. Filtro de empresa é filtro analítico, não autorização por empresa; mantém escopo admin/central atual.
