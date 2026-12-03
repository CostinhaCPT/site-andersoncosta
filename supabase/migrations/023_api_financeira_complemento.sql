-- API financeira do Crédito Expresso PRO: complementação
-- Aplicada no Supabase como "023b_api_financeira_complemento_conteudo" (a entrada "023_api_financeira_complemento" do histórico remoto ficou vazia por engano de publicação).
-- 1) Tabela oficial FGTS de municípios (Caixa) com versões, histórico e publicação só após validação
-- 2) Condições bancárias em 4 camadas (média BCB, Open Finance, comercial anunciada, negociada manualmente)
-- 3) Regras validadas no MCID, IN MCID 17 compilada, Manual de Fomento Habitação v035 e Res. CMN 4.676 v17
-- 4) Monitoramento de fontes complementares e expiração de condições
-- Nenhum dado pessoal de cliente é armazenado nestas tabelas.

-- ---------- fontes complementares ----------
insert into public.fin_fontes (id, nome, orgao, url, tipo, periodicidade, automatizada, observacao) values
('mcid_classe_media', 'MCMV Classe Média (página oficial)', 'Ministério das Cidades', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1', 'pagina', 'diária (monitoramento)', true, 'Página atualizada em 28/10/2026. Monitorada por hash do texto principal.'),
('in_mcid_17', 'Instrução Normativa MCID nº 17/2026 (compilada)', 'Ministério das Cidades', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/institucional/base-juridica/instrucoes-normativas/2026/20260409_InstruoNormativan.17_Compilada.pdf', 'pagina', 'diária (monitoramento do arquivo)', true, 'Versão compilada até a IN nº 4 de 08/04/2026. Monitorada por hash do PDF.'),
('manual_fomento_v035', 'Manual de Fomento Habitação FGTS, versão 035', 'Caixa (Agente Operador do FGTS)', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'manual', 'a cada nova versão', false, 'Vigência 12/11/2026 (Circular CAIXA 1.131/2026). Bloqueia acesso automatizado (HTTP 403); conferência manual no navegador.'),
('cmn_4676', 'Resolução CMN nº 4.676/2018 (versão consolidada v17)', 'Banco Central do Brasil', 'https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50628/Res_4676_v17_L.pdf', 'pagina', 'mensal (conferência manual)', false, 'Redação dada pelas Res. CMN 5.197 e 5.255. Versões v18/v19 inexistentes em 03/12/2026.'),
('fgts_financiamentos', 'FGTS: página de financiamentos', 'Agente Operador do FGTS', 'https://www.fgts.gov.br/Paginas/subpaginas/financiamentos.aspx', 'pagina', 'manual', false, 'Bloqueia acesso automatizado (HTTP 403). Conteúdo parcialmente desatualizado em relação ao Manual v035; o Manual prevalece.'),
('bb_pro_cotista', 'Banco do Brasil: Pró-Cotista', 'Banco do Brasil', 'https://www.bb.com.br/site/pra-voce/financiamentos/financiamento-imobiliario/pro-cotista/', 'pagina', 'semanal (monitoramento)', true, 'Condição comercial anunciada pelo banco, não é limite normativo.'),
('sicoob_pro_cotista', 'Sicoob: Pró-Cotista', 'Sicoob', 'https://www.sicoob.com.br/web/sicoob/credito-voce/-/asset_publisher/WNFz1XbapGwh/content/id/255338760', 'pagina', 'semanal (monitoramento)', true, 'Condição comercial anunciada pelo banco, não é limite normativo.'),
('agenciagov_rural_2026', 'Agência Gov: Portaria MCID 333/2026 (MCMV Rural)', 'Agência Gov (EBC)', 'https://agenciagov.ebc.com.br/noticias/202604/portaria-atualiza-limites-renda-minha-casa-minha-vida', 'pagina', 'manual', false, 'Texto oficial do governo sobre a Portaria MCID 333/2026; o DOU não abriu nem no navegador.'),
('negociacao_manual', 'Condição negociada e registrada pelo administrador', 'Anderson Costa Imóveis', 'https://andersoncostaimoveis.com.br/admin/', 'manual', 'quando houver', false, 'Condições negociadas com gerentes. Sem dados pessoais de clientes.')
on conflict (id) do nothing;

update public.fin_fontes set observacao = 'Arquivo oficial mais recente na pasta da Caixa em 03/12/2026. Bloqueia acesso automatizado (HTTP 403). Importação pelo admin (CSV/XLSX).', periodicidade = 'a cada nova tabela' where id = 'caixa_tabela_municipios';

-- ---------- municípios ----------
create table if not exists public.fin_municipios_versoes (
  versao text primary key,
  arquivo text not null,
  fonte_url text not null check (fonte_url like 'https://%'),
  vigencia_inicio date not null,
  total integer not null default 0,
  situacao text not null default 'staging' check (situacao in ('staging', 'vigente', 'substituida', 'rejeitada')),
  validacao jsonb not null default '{}'::jsonb,
  importado_por text,
  importado_em timestamptz not null default now(),
  publicado_por text,
  publicado_em timestamptz,
  observacao text
);
create unique index if not exists fin_municipios_versoes_uma_vigente on public.fin_municipios_versoes ((true)) where situacao = 'vigente';

create table if not exists public.fin_municipios (
  versao text not null references public.fin_municipios_versoes(versao) on delete cascade,
  ibge integer not null check (ibge between 1100000 and 5399999),
  municipio text not null,
  uf char(2) not null,
  regiao text not null,
  sg_regiao text not null check (sg_regiao in ('N', 'NE', 'CO', 'SE', 'S')),
  recorte text,
  grupo_regional integer,
  tipo_territorio text,
  populacao integer,
  capital boolean,
  regiao_metropolitana boolean,
  regic text,
  -- Limite municipal de Habitação Popular vigente na tabela (renda até R$ 4.700 na data da tabela; hoje Faixas 1 e 2)
  limite_faixas_1_2 numeric not null check (limite_faixas_1_2 between 100000 and 400000),
  -- Colunas da tabela guardadas como registro, mas superadas por decisão posterior (não usar como limite)
  limite_faixa_seguinte_tabela numeric,
  limite_classe_media_tabela numeric,
  limite_anterior numeric,
  bruto jsonb not null default '{}'::jsonb,
  primary key (versao, ibge)
);
create index if not exists fin_municipios_ibge on public.fin_municipios (ibge);
create index if not exists fin_municipios_uf on public.fin_municipios (uf, versao);

-- ---------- condições bancárias em camadas ----------
create table if not exists public.fin_condicoes (
  id bigint generated always as identity primary key,
  camada text not null check (camada in ('media_bcb', 'open_finance', 'comercial_anunciada', 'negociada_manual')),
  banco text not null,
  banco_nome text not null,
  programa text,                    -- pro_cotista, mcmv_classe_media, sfh, sfi... (null = genérico)
  modalidade text not null,
  tipo_imovel text,                 -- residencial, comercial, terreno...
  condicao_imovel text not null default 'qualquer' check (condicao_imovel in ('novo', 'usado', 'em_construcao', 'na_planta', 'qualquer')),
  sistema text not null default 'qualquer' check (sistema in ('SAC', 'PRICE', 'qualquer')),
  indexador text,
  taxa numeric check (taxa is null or (taxa >= 0 and taxa <= 40)),
  taxa_max numeric check (taxa_max is null or (taxa_max >= 0 and taxa_max <= 40)),
  tipo_taxa text check (tipo_taxa in ('nominal', 'efetiva', 'nao_informado')),
  taxa_a_partir_de boolean not null default false,  -- "a partir de": piso anunciado, nunca oferta garantida
  periodicidade_taxa text not null default 'a.a.' check (periodicidade_taxa in ('a.a.', 'a.m.')),
  cota_max_pct numeric check (cota_max_pct is null or (cota_max_pct > 0 and cota_max_pct <= 100)),
  base_cota text check (base_cota in ('valor_avaliacao', 'valor_venda', 'menor_entre_venda_e_avaliacao', 'nao_informado')),
  prazo_max_meses integer check (prazo_max_meses is null or (prazo_max_meses between 1 and 600)),
  renda_min numeric,
  renda_max numeric,
  valor_imovel_max numeric,
  valor_avaliacao_max numeric,
  regioes text[],                   -- null = todas; valores N, NE, CO, SE, S
  restricoes text[],
  fonte_id text not null references public.fin_fontes(id),
  url_fonte text not null check (url_fonte like 'https://%'),
  data_referencia date,
  data_consulta date not null default current_date,
  validade date,
  status text not null default 'pendente_validacao' check (status in ('pendente_validacao', 'validada', 'expirada', 'rejeitada')),
  validado_por text,
  validado_em timestamptz,
  criado_por text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  observacao text,
  check (taxa_max is null or taxa is null or taxa_max >= taxa),
  check (renda_max is null or renda_min is null or renda_max >= renda_min),
  check (camada <> 'negociada_manual' or validade is not null)
);
create index if not exists fin_condicoes_banco on public.fin_condicoes (banco, camada, status);

-- Histórico de toda alteração em condições (auditoria)
create table if not exists public.fin_condicoes_historico (
  id bigint generated always as identity primary key,
  condicao_id bigint not null,
  acao text not null,
  antes jsonb,
  depois jsonb,
  por text,
  em timestamptz not null default now()
);

alter table public.fin_alteracoes_pendentes drop constraint if exists fin_alteracoes_pendentes_tipo_check;
alter table public.fin_alteracoes_pendentes add constraint fin_alteracoes_pendentes_tipo_check
  check (tipo in ('normativa', 'indicador_suspeito', 'regra', 'comercial', 'municipios', 'expiracao', 'divergencia'));

-- Segurança: mesmas regras das demais tabelas fin_*
do $$
declare t text;
begin
  foreach t in array array['fin_municipios_versoes','fin_municipios','fin_condicoes','fin_condicoes_historico'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;

-- Expira condições vencidas (executada pelo cron diário e a cada leitura administrativa)
create or replace function public.fin_expirar_condicoes()
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer := 0; r record;
begin
  for r in select * from fin_condicoes where status in ('validada', 'pendente_validacao') and validade is not null and validade < (now() at time zone 'America/Sao_Paulo')::date loop
    update fin_condicoes set status = 'expirada', atualizado_em = now() where id = r.id;
    insert into fin_condicoes_historico (condicao_id, acao, antes, depois, por) values (r.id, 'expirar', to_jsonb(r), jsonb_build_object('status', 'expirada'), 'sistema');
    insert into fin_alteracoes_pendentes (fonte_id, tipo, referencia, resumo, antes)
      values (r.fonte_id, 'expiracao', 'condicao:' || r.id, format('Condição %s (%s, %s) expirou em %s e saiu do cálculo.', r.id, r.banco_nome, r.camada, r.validade), to_jsonb(r));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke all on function public.fin_expirar_condicoes() from public, anon, authenticated;
grant execute on function public.fin_expirar_condicoes() to service_role;

-- ---------- regras: substituições e novas versões validadas ----------
-- Fecha as versões anteriores que mudam de conteúdo (pendentes com valores não confirmados ou vigentes incompletas)
update public.fin_regras set situacao = 'rejeitada', validado_por = 'migracao_023', validado_em = now(),
  observacao = coalesce(observacao || ' ', '') || 'Substituída por versão conferida no Manual de Fomento v035 / MCID (migração 023).'
where situacao = 'pendente_validacao' and (programa, chave) in (('pro_cotista','cotas_financiamento'), ('mcmv','cotas_financiamento'), ('mcmv_classe_media','cotas_financiamento'), ('mcmv','renda_rural'));

update public.fin_regras set situacao = 'substituida', vigencia_fim = date '2026-11-12'
where situacao = 'vigente' and (programa, chave) in (('pro_cotista','elegibilidade'), ('pro_cotista','renda'), ('pro_cotista','teto_imovel'), ('mcmv','subsidio_maximo'), ('mcmv','teto_imovel_faixas_1_2'), ('mcmv_classe_media','renda_faixa_4'), ('mcmv_classe_media','teto_imovel'), ('mcmv_classe_media','taxa_nominal'));

-- Pró-Cotista: tempo de FGTS, regra pendente anterior confirmada pelo Manual 6.4.1
update public.fin_regras set situacao = 'rejeitada', validado_por = 'migracao_023', validado_em = now(),
  observacao = 'Substituída pela regra de elegibilidade completa (Manual v035 6.4.1).'
where situacao = 'pendente_validacao' and programa = 'pro_cotista' and chave = 'tempo_fgts';

insert into public.fin_regras (programa, chave, descricao, valor, unidade, modalidade, versao, vigencia_inicio, publicado_em, ato_normativo, fonte_id, url_oficial, situacao, ultima_consulta, validado_por, validado_em, observacao) values
-- MCMV Classe Média
('mcmv_classe_media', 'renda_faixa_4', 'Renda familiar mensal bruta do MCMV Classe Média', '{"min": 9600.01, "max": 13000}', 'R$/mês', null, 2, '2026-03-24', '2026-10-28', 'IN MCID 17/2026 art. 3º (compilada); página MCID atualizada em 28/10/2026', 'mcid_classe_media', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1', 'vigente', now(), 'migracao_023', now(), 'Mínimo de R$ 9.600,01 é o limite da Faixa 3; a página fala em renda até R$ 13 mil.'),
('mcmv_classe_media', 'teto_imovel', 'Valor máximo do imóvel no MCMV Classe Média (todo o Brasil)', '{"valor": 600000, "nacional": true}', 'R$', null, 2, '2026-03-24', '2026-10-28', 'Res. CCFGTS 1.148/2026; Manual de Fomento v035 item 2.3.1.3; página MCID', 'mcid_classe_media', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1', 'vigente', now(), 'migracao_023', now(), 'A coluna de Classe Média da tabela de municípios de 01/01/2026 (R$ 500 mil) foi superada.'),
('mcmv_classe_media', 'taxa_nominal', 'Taxa de juros nominal do MCMV Classe Média', '{"taxa": 10.00, "composicao": {"remuneracao_fgts": 6.5, "diferencial_max": 3.5, "teto": 10.0}}', '% a.a. nominal', null, 2, '2026-03-24', '2026-10-28', 'IN MCID 17/2026 arts. 15 e 16; Manual v035 itens 8.2.1.4 e 9.5.1.2.2', 'mcid_classe_media', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1', 'vigente', now(), 'migracao_023', now(), 'Fonte oficial não informa taxa efetiva nem CET.'),
('mcmv_classe_media', 'prazo_maximo', 'Prazo máximo do financiamento', '{"meses": 420, "anos": 35}', 'meses', null, 1, '2026-03-24', '2026-10-28', 'Página MCID; IN MCID 17/2026 (prazo conforme Lei 8.036 art. 9º IV)', 'mcid_classe_media', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1', 'vigente', now(), 'migracao_023', now(), null),
('mcmv_classe_media', 'cotas_financiamento', 'Cota máxima de financiamento por condição do imóvel, sistema e região', '{"novo": {"SAC": 90, "PRICE": 80, "base": "valor_avaliacao", "origem": "Res. CMN 4.676 art. 6º"}, "em_construcao": {"SAC": 90, "PRICE": 80, "base": "valor_avaliacao", "origem": "Res. CMN 4.676 art. 6º"}, "usado": {"S": {"SAC": 60, "PRICE": 60, "base": "valor_venda"}, "SE": {"SAC": 60, "PRICE": 60, "base": "valor_venda"}, "N": {"SAC": 90, "PRICE": 80, "base": "valor_avaliacao"}, "NE": {"SAC": 90, "PRICE": 80, "base": "valor_avaliacao"}, "CO": {"SAC": 90, "PRICE": 80, "base": "valor_avaliacao"}}}', '% do valor', null, 1, '2026-03-24', '2026-10-28', 'Página MCID (28/10/2026); IN MCID 30 art. 5-A (compilada na IN 17); Manual v035 9.1.3.1; Res. CMN 4.676 art. 6º I e §1º', 'mcid_classe_media', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1', 'vigente', now(), 'migracao_023', now(), 'Usado em S/SE: 60% do valor de venda (Manual 9.1.3.1). A página não diferencia SAC e PRICE para o usado em S/SE.'),
('mcmv_classe_media', 'elegibilidade', 'Requisitos do proponente', '{"itens": ["Renda familiar mensal bruta até R$ 13.000", "Não possuir outro imóvel", "Não possuir financiamento habitacional ativo", "Aprovação na análise de crédito da instituição financeira habilitada"], "inscricao": false, "imoveis": ["novo", "em_construcao", "usado"], "prioridade_orcamentaria": ["cotista do FGTS", "imóvel novo", "recursos próprios"]}', null, null, 1, '2026-03-24', '2026-10-28', 'Página MCID; IN MCID 17/2026', 'mcid_classe_media', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/minha-casa-minha-vida-classe-media/minha-casa-minha-vida-classe-media-1', 'vigente', now(), 'migracao_023', now(), null),
('mcmv_classe_media', 'sistema_amortizacao', 'Sistemas de amortização', '{"permitidos": ["SAC", "PRICE"], "sac_obrigatorio_entre_opcoes": true}', null, null, 1, '2026-04-08', '2026-04-08', 'IN MCID 17/2026 art. 18 (compilada)', 'in_mcid_17', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/institucional/base-juridica/instrucoes-normativas/2026/20260409_InstruoNormativan.17_Compilada.pdf', 'vigente', now(), 'migracao_023', now(), null),
('mcmv_classe_media', 'orcamento', 'Orçamento do FGTS destinado ao MCMV Classe Média', '{"valor": 15000000000, "restrito": true}', 'R$', null, 1, '2026-04-08', '2026-04-08', 'IN MCID 17/2026 Anexo I', 'in_mcid_17', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/institucional/base-juridica/instrucoes-normativas/2026/20260409_InstruoNormativan.17_Compilada.pdf', 'vigente', now(), 'migracao_023', now(), 'Disponibilidade depende do saldo orçamentário do agente financeiro; não há dado público em tempo real.'),
-- Pró-Cotista
('pro_cotista', 'cotas_financiamento', 'Cota máxima de financiamento do Pró-Cotista', '{"novo": {"SAC": 90, "PRICE": 80, "base": "valor_avaliacao"}, "em_construcao": {"SAC": 90, "PRICE": 80, "base": "valor_avaliacao"}, "usado": {"SAC": 50, "PRICE": 50, "base": "menor_entre_venda_e_avaliacao"}}', '% do valor', null, 1, '2026-11-12', '2026-11-12', 'Manual de Fomento Habitação v035 itens 9.1.2.1 e 9.1.2.1.3', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), 'Limite normativo. Bancos podem praticar cota menor (ex.: BB anuncia 80% para novo também no SAC).'),
('pro_cotista', 'elegibilidade', 'Requisitos do proponente', '{"tempo_fgts_anos": 3, "consecutivos": false, "conta": {"ativa": "contrato de trabalho ativo, mesmo sem saldo", "inativa": "saldo em conta inativa de pelo menos 10% do valor de avaliação"}, "sem_financiamento_sfh_ativo": true, "abrangencia_financiamento": "todo o Brasil", "sem_imovel_residencial": {"onde": "município de residência ou de ocupação principal", "inclui": ["proprietário", "promitente comprador", "arrendatário"]}, "participantes": {"tempo_fgts": "ao menos um participante", "demais_requisitos": "todos os participantes"}, "operacoes_ativas_por_proponente": 1, "area": ["urbana", "rural"]}', null, null, 1, '2026-11-12', '2026-11-12', 'Manual v035 itens 6.4.1 a 6.4.5, 5.3.1 e 3.3.1', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), 'Área rural é permitida pela norma; o BB, por política comercial, atende só imóveis urbanos.'),
('pro_cotista', 'renda', 'Limite de renda do Pró-Cotista', '{"novo": {"max": null, "sem_limite": true}, "em_construcao": {"max": null, "sem_limite": true}, "usado": {"max": 12000}}', 'R$/mês', null, 2, '2026-11-12', '2026-11-12', 'Manual v035 item 6.4.6', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), 'Renda até R$ 12.000 exigida apenas para imóvel usado.'),
('pro_cotista', 'teto_imovel', 'Limite do valor de avaliação no Pró-Cotista', '{"valor": 2250000, "base": "valor_avaliacao"}', 'R$', null, 2, '2026-11-12', '2026-11-12', 'Manual v035 item 9.1.2.1.1 (limite do SFH); Res. CMN 4.676 art. 13 I', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), null),
('pro_cotista', 'contrapartida_minima', 'Contrapartida mínima do proponente', '{"PRICE": 20, "SAC": 10, "base": "valor_avaliacao"}', '% do valor', null, 1, '2026-11-12', '2026-11-12', 'Manual v035 itens 9.3.1 e 9.3.1.1', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), null),
('pro_cotista', 'composicao_taxa', 'Composição da taxa do Pró-Cotista', '{"remuneracao_fgts": 6.5, "diferencial_max": 2.16, "taxa_max": 8.66}', '% a.a. nominal', null, 1, '2026-11-12', '2026-11-12', 'Manual v035 itens 8.2.2 e 9.5.1.2', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), 'Teto normativo nominal. O BB anuncia 9% a.a. efetiva, compatível com 8,66% nominal.'),
('pro_cotista', 'orcamento', 'Restrição orçamentária', '{"distribuicao": "por região", "restrito": true}', null, null, 1, '2026-11-12', '2026-11-12', 'Manual v035 item 2.2.2.2', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), 'Disponibilidade depende do saldo orçamentário do agente financeiro; não há dado público em tempo real.'),
-- MCMV urbano (Faixas 1 a 3)
('mcmv', 'cotas_financiamento', 'Cota máxima de financiamento nas Faixas 1 a 3', '{"PRICE": 80, "SAC": 90, "base": "valor_venda", "origem": "contrapartida mínima de 20%, reduzida a 10% com SAC", "tambem_limitado_por": ["capacidade_de_pagamento", "limite_municipal_ou_nacional", "Res. CMN 4.676"]}', '% do valor', null, 1, '2026-11-12', '2026-11-12', 'Manual v035 itens 9.1.1.1, 9.1.1.4 e 9.3.1', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), 'O subsídio entra na composição e reduz a parte financiada; a cota é teto, não valor garantido.'),
('mcmv', 'teto_imovel_faixas_1_2', 'Valor máximo do imóvel nas Faixas 1 e 2 (renda até R$ 5.000)', '{"min": 210000, "max": 275000, "depende_municipio": true, "tabela": "fin_municipios (Caixa, vigência 01/01/2026)", "regra": "maior valor entre as Tabelas A e B do Anexo I"}', 'R$', null, 2, '2026-01-01', '2026-11-12', 'Manual v035 itens 2.3.1.1, 2.3.1.1.2 e 2.3.1.5; Tabela de municípios Caixa 01/01/2026', 'caixa_tabela_municipios', 'https://www.caixa.gov.br/Downloads/fgts-tabela-municipios/TABELA_MUNICIPIOS_VIGENCIA_01JAN2026.xlsx', 'vigente', now(), 'migracao_023', now(), 'Consultar o limite por código IBGE em /v1/municipios. Enquadramento por população, REGIC e arranjo (2.3.1.5).'),
('mcmv', 'teto_opcional_renda_ate_5000', 'Opção do proponente com renda até R$ 5.000 pelo limite de R$ 400 mil', '{"valor": 400000, "condicao": "taxa do item 8.2.1.3, sem descontos"}', 'R$', null, 1, '2026-11-12', '2026-11-12', 'Manual v035 item 2.3.1.2', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), null),
('mcmv', 'subsidio_maximo', 'Desconto (subsídio) do FGTS', '{"renda_max": 5000, "norte": 65000, "demais_regioes": 55000, "area": "Habitação Popular", "redutores_pct": {"imovel_usado": 50, "lote_proprio": 20, "unipessoal": 70, "imovel_retomado": 30}, "observacao": "Valor depende da fórmula do agente operador; não é calculado por esta API"}', 'R$', null, 2, '2026-11-12', '2026-11-12', 'Manual v035 Capítulo V (itens 3.1.1.7, 3.1.1.8 e 3.1.2)', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), 'Tetos de desconto, não valor garantido. Item 3.1.1.8 traz regra específica para renda até R$ 4.000.'),
('mcmv', 'reducao_taxa_cotista', 'Redução de taxa para cotista com 3 anos de FGTS', '{"reducao_pp": 0.5, "requisito": "3 anos de trabalho sob regime do FGTS"}', 'p.p. a.a.', null, 1, '2026-11-12', '2026-11-12', 'Manual v035 item 8.2.5', 'manual_fomento_v035', 'https://www.caixa.gov.br/Downloads/fgts-manual-fomento-agente-operador/MFOM_HABITACAO_VERSAO_035_PUBLICADO_12112026.pdf', 'vigente', now(), 'migracao_023', now(), 'A tabela de taxas por faixa já separa cotista e não cotista.'),
-- MCMV Rural (renda ANUAL, não misturar com a renda mensal urbana)
('mcmv_rural', 'renda_anual_faixas', 'Faixas de renda bruta familiar ANUAL do MCMV Rural', '{"faixa_1": {"max": 50000}, "faixa_2": {"min": 50000.01, "max": 70900}, "faixa_3": {"min": 70900.01, "max": 134000}, "periodicidade": "anual"}', 'R$/ano', null, 1, '2026-03-30', '2026-04-01', 'Portaria MCID nº 333, de 30/03/2026', 'agenciagov_rural_2026', 'https://agenciagov.ebc.com.br/noticias/202604/portaria-atualiza-limites-renda-minha-casa-minha-vida', 'vigente', now(), 'migracao_023', now(), 'Texto oficial da Agência Gov; o DOU não pôde ser aberto. A mesma notícia cita renda anual até R$ 162,5 mil sem detalhar a faixa: não cadastrado até confirmação.'),
-- SFH (Res. CMN 4.676)
('sfh', 'cota_maxima', 'Cota máxima de financiamento no SFH', '{"PRICE": 80, "SAC": 90, "SACRE": 90, "base": "valor_avaliacao"}', '% do valor', null, 1, '2025-07-01', null, 'Res. CMN 4.676 art. 6º I e §1º (redação Res. CMN 5.197)', 'cmn_4676', 'https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50628/Res_4676_v17_L.pdf', 'vigente', now(), 'migracao_023', now(), null),
('sfh', 'teto_avaliacao', 'Valor máximo de avaliação do imóvel no SFH', '{"valor": 2250000}', 'R$', null, 1, null, null, 'Res. CMN 4.676 art. 13 I (versão consolidada v17)', 'cmn_4676', 'https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50628/Res_4676_v17_L.pdf', 'vigente', now(), 'migracao_023', now(), null),
('sfh', 'cet_maximo', 'Custo efetivo total máximo no SFH', '{"valor": 12}', '% a.a.', null, 1, null, null, 'Res. CMN 4.676 art. 13 II (versão consolidada v17)', 'cmn_4676', 'https://normativos.bcb.gov.br/Lists/Normativos/Attachments/50628/Res_4676_v17_L.pdf', 'vigente', now(), 'migracao_023', now(), null);

-- Divergências registradas para acompanhamento
insert into public.fin_alteracoes_pendentes (fonte_id, tipo, referencia, resumo, depois) values
('fgts_financiamentos', 'divergencia', 'fgts_pagina_desatualizada', 'A página de financiamentos do FGTS ainda mostra renda de R$ 8.000, limites de R$ 135 mil a R$ 264 mil e taxas de 4,20% a 6%. O Manual de Fomento v035 (12/11/2026) prevalece.', '{"prevalece": "manual_fomento_v035"}'),
('sicoob_pro_cotista', 'divergencia', 'sicoob_teto_extenso', 'A página do Sicoob escreve "R$ 2.250.000,00 (um milhão e quinhentos mil reais)": número e extenso não batem. Considerado o limite normativo de R$ 2.250.000.', '{"numeral": 2250000, "extenso": 1500000}'),
('agenciagov_rural_2026', 'divergencia', 'rural_162_5_mil', 'A notícia oficial da Portaria MCID 333/2026 cita renda bruta familiar anual de até R$ 162,5 mil sem identificar a faixa. Não cadastrado até confirmação no DOU.', null),
('caixa_tabela_municipios', 'divergencia', 'tabela_municipios_colunas_superadas', 'A tabela de municípios de 01/01/2026 traz R$ 350 mil (renda acima de R$ 4.700) e R$ 500 mil (Classe Média). Esses valores foram superados pela Res. CCFGTS 1.148/2026 (R$ 400 mil e R$ 600 mil). Só a coluna das Faixas 1 e 2 é usada como limite municipal.', null);

-- Condições comerciais anunciadas (camada 3), conferidas nas páginas oficiais em 02/12/2026
insert into public.fin_condicoes (camada, banco, banco_nome, programa, modalidade, tipo_imovel, condicao_imovel, sistema, indexador, taxa, tipo_taxa, taxa_a_partir_de, cota_max_pct, base_cota, prazo_max_meses, renda_max, valor_avaliacao_max, restricoes, fonte_id, url_fonte, data_referencia, data_consulta, validade, status, validado_por, validado_em, criado_por, observacao) values
('comercial_anunciada', 'bb', 'Banco do Brasil', 'pro_cotista', 'Pró-Cotista FGTS', 'residencial', 'novo', 'qualquer', null, 9.00, 'efetiva', false, 80, 'valor_avaliacao', 420, null, 2250000, array['Somente imóvel urbano', 'Na planta só se o empreendimento for financiado pelo BB'], 'bb_pro_cotista', 'https://www.bb.com.br/site/pra-voce/financiamentos/financiamento-imobiliario/pro-cotista/', '2026-09-02', '2026-12-02', '2027-01-31', 'validada', 'migracao_023', now(), 'migracao_023', 'Página com data de 02/09/2026. Condição comercial do banco; sujeita a análise de crédito.'),
('comercial_anunciada', 'bb', 'Banco do Brasil', 'pro_cotista', 'Pró-Cotista FGTS', 'residencial', 'usado', 'qualquer', null, 9.00, 'efetiva', false, 50, 'valor_avaliacao', 420, 12000, 2250000, array['Somente imóvel urbano'], 'bb_pro_cotista', 'https://www.bb.com.br/site/pra-voce/financiamentos/financiamento-imobiliario/pro-cotista/', '2026-09-02', '2026-12-02', '2027-01-31', 'validada', 'migracao_023', now(), 'migracao_023', 'Página com data de 02/09/2026. Condição comercial do banco; sujeita a análise de crédito.'),
('comercial_anunciada', 'sicoob', 'Sicoob', 'pro_cotista', 'Pró-Cotista FGTS', 'residencial', 'novo', 'SAC', null, null, 'nao_informado', false, 90, 'nao_informado', 420, null, 2250000, array['Conta FGTS ativa ou inativa', 'Mínimo de 3 anos de FGTS'], 'sicoob_pro_cotista', 'https://www.sicoob.com.br/web/sicoob/credito-voce/-/asset_publisher/WNFz1XbapGwh/content/id/255338760', null, '2026-12-02', '2027-01-31', 'validada', 'migracao_023', now(), 'migracao_023', 'Taxa não divulgada na página. Teto escrito com extenso divergente (ver divergência).'),
('comercial_anunciada', 'sicoob', 'Sicoob', 'pro_cotista', 'Pró-Cotista FGTS', 'residencial', 'novo', 'PRICE', null, null, 'nao_informado', false, 80, 'nao_informado', 420, null, 2250000, array['Conta FGTS ativa ou inativa', 'Mínimo de 3 anos de FGTS'], 'sicoob_pro_cotista', 'https://www.sicoob.com.br/web/sicoob/credito-voce/-/asset_publisher/WNFz1XbapGwh/content/id/255338760', null, '2026-12-02', '2027-01-31', 'validada', 'migracao_023', now(), 'migracao_023', 'Taxa não divulgada na página.'),
('comercial_anunciada', 'sicoob', 'Sicoob', 'pro_cotista', 'Pró-Cotista FGTS', 'residencial', 'usado', 'qualquer', null, null, 'nao_informado', false, 50, 'nao_informado', 420, null, 2250000, array['Conta FGTS ativa ou inativa', 'Mínimo de 3 anos de FGTS'], 'sicoob_pro_cotista', 'https://www.sicoob.com.br/web/sicoob/credito-voce/-/asset_publisher/WNFz1XbapGwh/content/id/255338760', null, '2026-12-02', '2027-01-31', 'validada', 'migracao_023', now(), 'migracao_023', 'Taxa não divulgada na página.');

-- Monitor diário também expira condições vencidas
select cron.schedule('fin_expirar_condicoes', '5 10 * * *', $$select public.fin_expirar_condicoes()$$);
