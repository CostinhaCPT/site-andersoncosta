-- 022: API financeira do Crédito Expresso PRO (independente da API de imóveis)
-- Estruturas próprias com prefixo fin_. Nenhuma tabela, função ou rotina existente é alterada.
-- Toda escrita acontece só pela Edge Function api-financeira com a chave de serviço; o público não lê nem grava nada direto.

-- Fontes oficiais monitoradas
create table if not exists public.fin_fontes (
  id text primary key,
  nome text not null,
  orgao text not null,
  url text not null,
  tipo text not null check (tipo in ('api', 'pagina', 'planilha', 'manual')),
  periodicidade text not null,
  automatizada boolean not null default true,
  observacao text,
  ultima_consulta timestamptz,
  ultimo_status text,
  ultimo_erro text
);

-- Valor vigente de cada indicador (último dado válido)
create table if not exists public.fin_indicadores (
  codigo text primary key,
  nome text not null,
  serie_sgs integer,
  valor numeric,
  unidade text not null,
  periodicidade text not null,
  data_referencia date,
  data_fim date,
  fonte_id text not null references public.fin_fontes(id),
  url_oficial text not null,
  faixa_min numeric,
  faixa_max numeric,
  variacao_max numeric,
  situacao text not null default 'aguardando' check (situacao in ('aguardando', 'validado', 'desatualizado')),
  ultima_consulta timestamptz,
  atualizado_em timestamptz
);

create table if not exists public.fin_indicadores_historico (
  codigo text not null references public.fin_indicadores(codigo),
  data_referencia date not null,
  valor numeric not null,
  data_fim date,
  coletado_em timestamptz not null default now(),
  primary key (codigo, data_referencia)
);

-- Taxas por instituição: médias do Banco Central e faixas publicadas pelos bancos no Open Finance
create table if not exists public.fin_taxas_bancos (
  id bigint generated always as identity primary key,
  instituicao text not null,
  instituicao_nome text not null,
  cnpj8 text,
  fonte_id text not null references public.fin_fontes(id),
  natureza text not null check (natureza in ('media_bcb', 'faixa_open_finance')),
  modalidade text not null,
  tipo_taxa text,
  indexador text,
  periodo_referencia text not null,
  taxa_aa numeric,
  taxa_am numeric,
  taxa_min numeric,
  taxa_max numeric,
  unidade text not null,
  posicao_ranking integer,
  detalhes jsonb not null default '{}'::jsonb,
  url_oficial text not null,
  situacao text not null default 'validado' check (situacao in ('validado', 'informativo')),
  ultima_consulta timestamptz not null default now(),
  unique (instituicao, fonte_id, modalidade, indexador, periodo_referencia)
);
create index if not exists fin_taxas_bancos_periodo on public.fin_taxas_bancos (fonte_id, periodo_referencia desc);

-- Regras habitacionais versionadas
create table if not exists public.fin_regras (
  id bigint generated always as identity primary key,
  programa text not null,
  chave text not null,
  descricao text not null,
  valor jsonb not null,
  unidade text,
  modalidade text,
  versao integer not null default 1,
  vigencia_inicio date,
  vigencia_fim date,
  publicado_em date,
  ato_normativo text,
  fonte_id text not null references public.fin_fontes(id),
  url_oficial text not null,
  situacao text not null check (situacao in ('vigente', 'pendente_validacao', 'substituida', 'rejeitada')),
  ultima_consulta timestamptz,
  validado_por text,
  validado_em timestamptz,
  observacao text,
  criado_em timestamptz not null default now()
);
create unique index if not exists fin_regras_uma_vigente on public.fin_regras (programa, chave) where situacao = 'vigente';

-- Alterações detectadas que dependem de validação humana
create table if not exists public.fin_alteracoes_pendentes (
  id bigint generated always as identity primary key,
  fonte_id text not null references public.fin_fontes(id),
  tipo text not null check (tipo in ('normativa', 'indicador_suspeito', 'regra')),
  referencia text,
  resumo text not null,
  antes jsonb,
  depois jsonb,
  detectado_em timestamptz not null default now(),
  situacao text not null default 'pendente' check (situacao in ('pendente', 'aprovada', 'rejeitada')),
  decidido_por text,
  decidido_em timestamptz,
  observacao text
);

-- Estado do monitoramento de páginas normativas
create table if not exists public.fin_monitor (
  fonte_id text primary key references public.fin_fontes(id),
  hash text,
  conteudo text,
  verificado_em timestamptz,
  alterado_em timestamptz
);

-- Log de sincronização
create table if not exists public.fin_sync_log (
  id bigint generated always as identity primary key,
  rotina text not null,
  origem text not null,
  iniciado_em timestamptz not null default now(),
  concluido_em timestamptz,
  status text not null default 'executando' check (status in ('executando', 'ok', 'parcial', 'erro')),
  itens_ok integer not null default 0,
  itens_erro integer not null default 0,
  detalhes jsonb not null default '[]'::jsonb
);
create index if not exists fin_sync_log_recente on public.fin_sync_log (iniciado_em desc);

-- Limite de requisições da API financeira (separado do da API de imóveis)
create table if not exists public.fin_api_limites (
  chave text not null,
  janela timestamptz not null,
  n integer not null default 0,
  primary key (chave, janela)
);

create or replace function public.fin_api_contar(p_chave text, p_limite integer)
returns boolean language plpgsql security definer set search_path = public as $$
declare v_janela timestamptz := date_trunc('minute', now()); v_n integer;
begin
  insert into fin_api_limites (chave, janela, n) values (p_chave, v_janela, 1)
  on conflict (chave, janela) do update set n = fin_api_limites.n + 1 returning n into v_n;
  if random() < 0.02 then delete from fin_api_limites where janela < now() - interval '1 hour'; end if;
  return v_n <= p_limite;
end $$;

-- Segurança: RLS ligada e nenhum acesso para anon/authenticated. Só a service_role (Edge Function) lê e grava.
do $$
declare t text;
begin
  foreach t in array array['fin_fontes','fin_indicadores','fin_indicadores_historico','fin_taxas_bancos','fin_regras','fin_alteracoes_pendentes','fin_monitor','fin_sync_log','fin_api_limites'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end $$;
revoke all on function public.fin_api_contar(text, integer) from public, anon, authenticated;
grant execute on function public.fin_api_contar(text, integer) to service_role;

-- ---------- Carga inicial: fontes ----------
insert into public.fin_fontes (id, nome, orgao, url, tipo, periodicidade, automatizada, observacao) values
 ('bcb_sgs', 'Sistema Gerenciador de Séries Temporais (SGS)', 'Banco Central do Brasil', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.{codigo}/dados', 'api', 'diária e mensal, conforme a série', true, 'API pública sem autenticação. Metadados conferidos no serviço FachadaWSSGS.'),
 ('bcb_taxajuros', 'Taxas de juros por instituição (OData)', 'Banco Central do Brasil', 'https://olinda.bcb.gov.br/olinda/servico/taxaJuros/versao/v2/odata', 'api', 'mensal', true, 'Médias praticadas por instituição, modalidades 903101, 903201, 903203, 905101, 905201 e 905203. Não são ofertas comerciais.'),
 ('open_finance', 'Open Finance Brasil, dados abertos de financiamentos (personal-financings)', 'Instituições participantes do Open Finance Brasil', 'https://data.directory.openbankingbrasil.org.br/participants', 'api', 'mensal (dados publicados pelos bancos)', true, 'Faixas de taxas praticadas, publicadas pelo próprio banco. Não são propostas personalizadas.'),
 ('mcid_mcmv_fgts', 'Minha Casa, Minha Vida, linha financiada (MCMV-FGTS)', 'Ministério das Cidades', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'pagina', 'monitoramento diário', true, 'Página oficial com faixas, taxas, subsídios, tetos e Pró-Cotista. Mudanças viram alteração pendente.'),
 ('mcid_portaria_333_2026', 'Portaria MCID nº 333, de 30/03/2026', 'Ministério das Cidades / Diário Oficial da União', 'https://in.gov.br/web/dou/-/portaria-mcid-n-333-de-30-de-marco-de-2026-697065554', 'pagina', 'por publicação', false, 'Atualiza limites de renda. O portal do DOU bloqueia acesso automatizado a partir do servidor (HTTP 404).'),
 ('mcid_noticia_ccfgts_2026_03', 'Conselho Curador do FGTS aprova novos limites (24/03/2026)', 'Ministério das Cidades', 'https://www.gov.br/cidades/pt-br/assuntos/noticias-1/noticia-mcid-n-2037', 'pagina', 'por publicação', false, 'Confirma limites de renda e tetos das faixas 3 e 4.'),
 ('caixa_tabela_municipios', 'Tabela de enquadramento de municípios (FGTS)', 'Caixa Econômica Federal (Agente Operador do FGTS)', 'https://www.caixa.gov.br/Downloads/fgts-tabela-municipios/TABELA_MUNICIPIOS_VIGENCIA_01JAN2026.xlsx', 'planilha', 'por atualização do Agente Operador', false, 'Define o teto das faixas 1 e 2 por município. O servidor da Caixa recusa acesso automatizado (HTTP 403).'),
 ('dou', 'Diário Oficial da União (busca)', 'Imprensa Nacional', 'https://www.in.gov.br/consulta/-/buscar/dou', 'pagina', 'diária', false, 'Busca não acessível a partir do servidor (HTTP 404). Monitoramento manual.'),
 ('fonte_secundaria', 'Fontes secundárias (portais e blogs especializados)', 'Diversos', 'https://valorfinal.com.br/tabela-mcmv-2026', 'manual', 'eventual', false, 'Usadas só para registrar regras ainda sem confirmação oficial. Sempre ficam pendentes de validação.')
on conflict (id) do nothing;

-- ---------- Carga inicial: indicadores (valores vêm da primeira sincronização) ----------
insert into public.fin_indicadores (codigo, nome, serie_sgs, unidade, periodicidade, fonte_id, url_oficial, faixa_min, faixa_max, variacao_max) values
 ('selic_meta', 'Taxa de juros, Meta Selic definida pelo Copom', 432, '% a.a.', 'diária', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.432/dados', 0, 50, 3),
 ('selic_diaria', 'Taxa de juros, Selic', 11, '% a.d.', 'diária', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.11/dados', 0, 0.2, 0.02),
 ('selic_efetiva', 'Taxa de juros, Selic anualizada base 252', 1178, '% a.a.', 'diária', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.1178/dados', 0, 50, 3),
 ('selic_mes', 'Taxa de juros, Selic acumulada no mês anualizada base 252', 4189, '% a.a.', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.4189/dados', 0, 50, 3),
 ('tr_diaria', 'Taxa referencial (TR), período iniciado no dia', 226, '% a.m.', 'diária', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.226/dados', -1, 3, 0.5),
 ('tr_mensal', 'Taxa referencial (TR), primeiro dia do mês', 7811, '% a.m.', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.7811/dados', -1, 3, 0.5),
 ('ipca_mensal', 'IPCA, variação mensal', 433, 'var. % mensal', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.433/dados', -5, 10, 3),
 ('ipca_12m', 'IPCA, acumulado em 12 meses', 13522, '%', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.13522/dados', -10, 50, 3),
 ('incc_mensal', 'INCC (FGV), variação mensal', 192, 'var. % mensal', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.192/dados', -5, 10, 3),
 ('incc_m_mensal', 'INCC-M (FGV), variação mensal', 7456, 'var. % mensal', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.7456/dados', -5, 10, 3),
 ('juros_imob_mercado_aa', 'Taxa média de juros, PF, financiamento imobiliário com taxas de mercado', 20772, '% a.a.', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.20772/dados', 0, 60, 4),
 ('juros_imob_regulado_aa', 'Taxa média de juros, PF, financiamento imobiliário com taxas reguladas', 20773, '% a.a.', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.20773/dados', 0, 60, 4),
 ('juros_imob_total_aa', 'Taxa média de juros, PF, financiamento imobiliário total', 20774, '% a.a.', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.20774/dados', 0, 60, 4),
 ('juros_imob_mercado_am', 'Taxa média mensal de juros, PF, financiamento imobiliário com taxas de mercado', 25497, '% a.m.', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.25497/dados', 0, 5, 0.4),
 ('juros_imob_regulado_am', 'Taxa média mensal de juros, PF, financiamento imobiliário com taxas reguladas', 25498, '% a.m.', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.25498/dados', 0, 5, 0.4),
 ('juros_imob_total_am', 'Taxa média mensal de juros, PF, financiamento imobiliário total', 25499, '% a.m.', 'mensal', 'bcb_sgs', 'https://api.bcb.gov.br/dados/serie/bcdata.sgs.25499/dados', 0, 5, 0.4)
on conflict (codigo) do nothing;

-- ---------- Carga inicial: regras conferidas na página oficial do MCID em 03/12/2026 ----------
-- Situação "vigente" só para o que está no texto oficial; o resto entra como pendente de validação.
insert into public.fin_regras (programa, chave, descricao, valor, unidade, modalidade, vigencia_inicio, publicado_em, ato_normativo, fonte_id, url_oficial, situacao, ultima_consulta, validado_por, validado_em, observacao) values
 ('mcmv', 'renda_faixa_1', 'Faixa 1 urbana: renda bruta familiar mensal', '{"min":0,"max":3200}', 'R$/mês', 'urbano', null, '2026-04-01', 'Portaria MCID nº 333, de 30/03/2026', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), 'Vigência a partir da publicação no DOU (01/04/2026), segundo a Agência Gov.'),
 ('mcmv', 'renda_faixa_2', 'Faixa 2 urbana: renda bruta familiar mensal', '{"min":3200.01,"max":5000}', 'R$/mês', 'urbano', null, '2026-04-01', 'Portaria MCID nº 333, de 30/03/2026', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), null),
 ('mcmv', 'renda_faixa_3', 'Faixa 3 urbana: renda bruta familiar mensal', '{"min":5000.01,"max":9600}', 'R$/mês', 'urbano', null, '2026-04-01', 'Portaria MCID nº 333, de 30/03/2026', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), null),
 ('mcmv_classe_media', 'renda_faixa_4', 'Faixa 4 / Classe Média: renda bruta familiar mensal', '{"min":9600.01,"max":13000}', 'R$/mês', 'urbano', null, '2026-04-01', 'Portaria MCID nº 333, de 30/03/2026', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), 'O texto oficial diz "até R$ 13.000,00". O piso de R$ 9.600,01 decorre do teto da Faixa 3.'),
 ('mcmv', 'taxas_nominais', 'Taxas de juros nominais anuais por renda, cotista e região', '{"linhas":[
   {"faixa":1,"renda_min":0,"renda_max":2160,"cotista":{"n_ne":4.00,"s_se_co":4.25},"nao_cotista":{"n_ne":4.50,"s_se_co":4.75}},
   {"faixa":1,"renda_min":2160.01,"renda_max":2850,"cotista":{"n_ne":4.25,"s_se_co":4.50},"nao_cotista":{"n_ne":4.75,"s_se_co":5.00}},
   {"faixa":1,"renda_min":2850.01,"renda_max":3200,"cotista":{"n_ne":4.50,"s_se_co":4.75},"nao_cotista":{"n_ne":5.00,"s_se_co":5.25}},
   {"faixa":2,"renda_min":3200.01,"renda_max":3500,"cotista":{"n_ne":4.75,"s_se_co":5.00},"nao_cotista":{"n_ne":5.25,"s_se_co":5.50}},
   {"faixa":2,"renda_min":3500.01,"renda_max":4000,"cotista":{"n_ne":5.50,"s_se_co":5.50},"nao_cotista":{"n_ne":6.00,"s_se_co":6.00}},
   {"faixa":2,"renda_min":4000.01,"renda_max":5000,"cotista":{"n_ne":6.50,"s_se_co":6.50},"nao_cotista":{"n_ne":7.00,"s_se_co":7.00}},
   {"faixa":3,"renda_min":5000.01,"renda_max":9600,"cotista":{"n_ne":7.66,"s_se_co":7.66},"nao_cotista":{"n_ne":8.16,"s_se_co":8.16}}]}', '% a.a. nominal', 'urbano', null, null, 'Quadro de taxas do MCMV-FGTS (Ministério das Cidades)', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), 'Nas linhas de R$ 3.500,01 a R$ 9.600,00 o quadro oficial traz uma taxa única por condição, sem separar região. A página não informa a taxa efetiva.'),
 ('mcmv_classe_media', 'taxa_nominal', 'Classe Média (Faixa 4): taxa de juros nominal', '{"taxa":10.00}', '% a.a. nominal', 'urbano', null, null, 'Quadro de taxas do MCMV-FGTS (Ministério das Cidades)', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), null),
 ('mcmv', 'subsidio_maximo', 'Subsídio máximo para renda até R$ 5.000,00 (Faixas 1 e 2)', '{"norte":65000,"demais_regioes":55000,"renda_max":5000}', 'R$', 'urbano', null, null, 'Página MCMV-FGTS (Ministério das Cidades)', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), 'Valor máximo. O subsídio efetivo depende da renda e do município; menor renda recebe mais.'),
 ('mcmv', 'teto_imovel_faixas_1_2', 'Valor máximo do imóvel, Faixas 1 e 2', '{"min":210000,"max":275000,"depende_municipio":true}', 'R$', 'urbano', '2026-01-01', null, 'Página MCMV-FGTS; tabela de municípios do Agente Operador do FGTS', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), 'O teto exato depende do município, na tabela da Caixa (não acessível automaticamente). Entrou em vigor em janeiro de 2026, segundo o MCID.'),
 ('mcmv', 'teto_imovel_faixa_3', 'Valor máximo do imóvel, Faixa 3', '{"valor":400000}', 'R$', 'urbano', null, null, 'Aprovado pelo Conselho Curador do FGTS em 24/03/2026', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), 'Em qualquer parte do país.'),
 ('mcmv_classe_media', 'teto_imovel', 'Valor máximo do imóvel, Classe Média (Faixa 4)', '{"valor":600000}', 'R$', 'urbano', null, null, 'Aprovado pelo Conselho Curador do FGTS em 24/03/2026', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), 'Em todo o país.'),
 ('mcmv', 'prazo_maximo', 'Prazo máximo dos financiamentos MCMV-FGTS', '{"anos":35,"meses":420}', 'meses', 'urbano', null, null, 'Página MCMV-FGTS (Ministério das Cidades)', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), null),
 ('mcmv', 'elegibilidade', 'Critérios gerais de elegibilidade da linha financiada', '{"itens":["Renda dentro dos limites do programa","Não possuir outro imóvel","Não possuir financiamento habitacional ativo","Análise de crédito aprovada por instituição financeira habilitada","Saldo no FGTS não é obrigatório (exceto Pró-Cotista); saldo existente pode reduzir a entrada"],"imovel":["novo","em construção","usado","construção em terreno próprio","terreno + construção"]}', null, 'urbano', null, null, 'Página MCMV-FGTS (Ministério das Cidades)', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), null),
 ('pro_cotista', 'taxa_nominal', 'Pró-Cotista FGTS: taxa de juros nominal', '{"taxa":8.66}', '% a.a. nominal', null, null, null, 'Quadro de taxas do MCMV-FGTS (Ministério das Cidades)', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), 'Só para cotistas. Fontes secundárias citam a TR somada à taxa; a página oficial não informa o indexador nem a taxa efetiva.'),
 ('pro_cotista', 'renda', 'Pró-Cotista FGTS: limite de renda', '{"limite":null,"sem_limite":true}', 'R$/mês', null, null, null, 'Página MCMV-FGTS (Ministério das Cidades)', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), null),
 ('pro_cotista', 'teto_imovel', 'Pró-Cotista FGTS: valor máximo do imóvel', '{"valor":2250000}', 'R$', null, null, null, 'Página MCMV-FGTS (Ministério das Cidades)', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), 'O texto oficial diz "unidades habitacionais de até R$ 2,25 milhões". Fontes secundárias citam R$ 1 milhão; prevalece o texto oficial.'),
 ('pro_cotista', 'elegibilidade', 'Pró-Cotista FGTS: requisito de cotista', '{"itens":["Ser cotista do FGTS (saldo em conta vinculada)"]}', null, null, null, null, 'Página MCMV-FGTS (Ministério das Cidades)', 'mcid_mcmv_fgts', 'https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/habitacao/programa-minha-casa-minha-vida/mcmv-fgts', 'vigente', now(), 'carga inicial (texto oficial MCID)', now(), null),
 -- Pendentes: só em fontes secundárias ou com conflito entre fontes
 ('pro_cotista', 'cotas_financiamento', 'Pró-Cotista: cota máxima de financiamento por sistema e tipo de imóvel', '{"novo":{"SAC":80,"PRICE":60},"construcao":{"SAC":80,"PRICE":60},"usado":{"SAC":50,"PRICE":40}}', '% do valor do imóvel', null, null, null, null, 'fonte_secundaria', 'https://www.spimovel.com.br/blog/pro-cotista-caixa-2026-financiamento-de-imoveis-de-ate-r-1-milhao/4329/', 'pendente_validacao', now(), null, null, 'Fonte secundária sem ato oficial citado; outra fonte secundária contesta os percentuais. Validar no Manual de Fomento do FGTS ou na Caixa.'),
 ('pro_cotista', 'tempo_fgts', 'Pró-Cotista: tempo mínimo de trabalho sob o regime do FGTS', '{"anos":3,"consecutivos":false}', 'anos', null, null, null, null, 'fonte_secundaria', 'https://silvioximenes.com.br/artigo/11616/pro-cotista-caixa-em-2026-taxa-de-8-66-ao-ano-pode-facilitar-a-compra-do-imovel', 'pendente_validacao', now(), null, null, 'Informado por fonte secundária. Validar na regulamentação do FGTS.'),
 ('mcmv_classe_media', 'cotas_financiamento', 'Classe Média: cota máxima de financiamento', '{"SAC":90,"PRICE":80,"usado_s_se":60}', '% do valor do imóvel', 'urbano', null, null, null, 'fonte_secundaria', 'https://valorfinal.com.br/tabela-mcmv-2026', 'pendente_validacao', now(), null, null, 'Fonte secundária. Não há cota para usado no N, NE e CO na fonte. Validar na Caixa ou no normativo.'),
 ('mcmv', 'cotas_financiamento', 'Faixas 1 a 3: cota máxima de financiamento e sistemas de amortização', '{"informado":false}', '% do valor do imóvel', 'urbano', null, null, null, 'fonte_secundaria', 'https://valorfinal.com.br/tabela-mcmv-2026', 'pendente_validacao', now(), null, null, 'Nenhuma fonte consultada informa a cota nem o sistema de amortização por faixa. Cadastrar após consultar a Caixa.'),
 ('mcmv', 'renda_rural', 'Limites de renda da área rural (anual)', '{"faixa_1":{"max":50000},"faixa_2":{"min":50000.01,"max":70900},"faixa_3":{"min":70900.01,"max":134000},"limite_geral_citado":162500}', 'R$/ano', 'rural', null, '2026-04-01', 'Portaria MCID nº 333, de 30/03/2026', 'mcid_portaria_333_2026', 'https://agenciagov.ebc.com.br/noticias/202604/portaria-atualiza-limites-renda-minha-casa-minha-vida', 'pendente_validacao', now(), null, null, 'A notícia da Agência Gov cita R$ 134.000 para a faixa 3 e R$ 162,5 mil como limite geral, valores incoerentes entre si. Validar no texto do DOU.')
on conflict do nothing;

-- ---------- Rotinas agendadas (pg_cron + pg_net), mesmo padrão de token das demais funções ----------
-- Indicadores: 07:20 e 19:20 (Brasília). Taxas por instituição: terças e sextas, 08:35. Monitor normativo: diário, 07:50.
select cron.schedule('fin_indicadores', '20 10,22 * * *', $$ select net.http_post(url := 'https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-financeira/v1/admin/sync', headers := '{"Content-Type":"application/json"}'::jsonb, body := jsonb_build_object('rotina','indicadores','token',(select valor->>'token' from public.config where chave='cron')), timeout_milliseconds := 120000) $$);
select cron.schedule('fin_bancos', '35 11 * * 2,5', $$ select net.http_post(url := 'https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-financeira/v1/admin/sync', headers := '{"Content-Type":"application/json"}'::jsonb, body := jsonb_build_object('rotina','bancos','token',(select valor->>'token' from public.config where chave='cron')), timeout_milliseconds := 150000) $$);
select cron.schedule('fin_normas', '50 10 * * *', $$ select net.http_post(url := 'https://ngvnlaxtstjqmsoillne.supabase.co/functions/v1/api-financeira/v1/admin/sync', headers := '{"Content-Type":"application/json"}'::jsonb, body := jsonb_build_object('rotina','normas','token',(select valor->>'token' from public.config where chave='cron')), timeout_milliseconds := 60000) $$);

-- Reversão (manual):
-- select cron.unschedule('fin_indicadores'); select cron.unschedule('fin_bancos'); select cron.unschedule('fin_normas');
-- drop table if exists public.fin_api_limites, public.fin_sync_log, public.fin_monitor, public.fin_alteracoes_pendentes,
--   public.fin_regras, public.fin_taxas_bancos, public.fin_indicadores_historico, public.fin_indicadores, public.fin_fontes cascade;
-- drop function if exists public.fin_api_contar(text, integer);
