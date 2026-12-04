-- Simulador de compra (Crédito Expresso Online no site): simulações, consentimentos e controle de tentativas.
-- Separado das APIs públicas: só a função "simulador" (service role) escreve; só o administrador lê.
-- Nada aqui é lido pelo navegador do visitante. Sem CPF, documento ou data de nascimento.
--
-- REVERSÃO (apaga só o que esta migration criou):
--   drop table if exists public.simulador_tentativas;
--   drop table if exists public.simulacoes_consentimentos;
--   drop table if exists public.simulacoes_compra;

create table if not exists public.simulacoes_compra (
  id uuid primary key default gen_random_uuid(),
  -- Segredo entregue só ao navegador que criou a simulação (guardado como hash): exigido para consentimento, interesse e atendimento
  chave_hash text not null,
  -- Chave de idempotência enviada pela página: repetir o envio não duplica a simulação nem o lead
  idem text not null unique,
  lead_id uuid references public.leads(id) on delete set null,
  contato_id uuid references public.contatos(id) on delete set null,
  lead_existia boolean not null default false,
  primeiro_nome text not null,
  telefone_e164 text not null,
  email text,
  renda numeric not null check (renda > 0 and renda < 100000000),
  -- null = não informada; 0 = declarou que não tem
  entrada numeric check (entrada is null or (entrada >= 0 and entrada < 1000000000)),
  municipio_ibge integer,
  municipio_nome text,
  uf text,
  imovel_origem text,
  resultado jsonb not null,
  imoveis_sugeridos text[] not null default '{}',
  interesses text[] not null default '{}',
  origem jsonb not null default '{}'::jsonb,
  motor_versao text not null,
  config_versao text,
  atendimento_solicitado_em timestamptz,
  wa_codigo text,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
create index if not exists simulacoes_compra_lead on public.simulacoes_compra (lead_id, criado_em desc);
create index if not exists simulacoes_compra_fone on public.simulacoes_compra (telefone_e164);

-- Trilha de consentimentos: só acrescenta, nunca sobrescreve
create table if not exists public.simulacoes_consentimentos (
  id bigserial primary key,
  simulacao_id uuid not null references public.simulacoes_compra(id) on delete cascade,
  lead_id uuid references public.leads(id) on delete set null,
  finalidade text not null check (finalidade in ('atendimento', 'publicidade')),
  status text not null check (status in ('concedido', 'recusado', 'revogado')),
  texto_versao text not null,
  fonte text not null default 'simulador',
  criado_em timestamptz not null default now()
);
create index if not exists simulacoes_consentimentos_sim on public.simulacoes_consentimentos (simulacao_id, criado_em desc);

-- Limite de tentativas por IP (hash com sal), limpo pela própria função
create table if not exists public.simulador_tentativas (
  id bigserial primary key,
  ip_hash text not null,
  acao text not null,
  criado_em timestamptz not null default now()
);
create index if not exists simulador_tentativas_ip on public.simulador_tentativas (ip_hash, criado_em desc);

alter table public.simulacoes_compra enable row level security;
alter table public.simulacoes_consentimentos enable row level security;
alter table public.simulador_tentativas enable row level security;
-- Sem política para anon: o visitante não lê nem escreve direto. Administrador lê pelo painel.
create policy "admin le simulacoes" on public.simulacoes_compra for select to authenticated using (public.eh_admin());
create policy "admin le consentimentos" on public.simulacoes_consentimentos for select to authenticated using (public.eh_admin());
revoke all on public.simulacoes_compra, public.simulacoes_consentimentos, public.simulador_tentativas from anon;
