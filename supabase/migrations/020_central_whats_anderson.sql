-- Central do WhatsApp do Anderson (número da campanha em coexistência via Telnyx)
alter table public.conversas drop constraint conversas_canal_check;
alter table public.conversas add constraint conversas_canal_check check (canal = any (array['site','whatsapp','whatsapp-anderson']));

create table if not exists public.wa_contatos (
  telefone text primary key,
  nome text,
  status text not null default 'pendente' check (status in ('lead','conhecido','pendente','bloqueado')),
  lu_pode boolean not null default false,
  motivo text,
  origem jsonb not null default '{}'::jsonb,
  lead_id uuid references public.leads(id) on delete set null,
  conversa_id uuid references public.conversas(id) on delete set null,
  ultima_entrada timestamptz,
  ultima_resposta_anderson timestamptz,
  nao_lidas int not null default 0,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.wa_contatos enable row level security;
create policy "admin le wa_contatos" on public.wa_contatos for select using (public.eh_admin());
create policy "admin atualiza wa_contatos" on public.wa_contatos for update using (public.eh_admin()) with check (public.eh_admin());

create table if not exists public.wa_eventos (
  id bigint generated always as identity primary key,
  recebido_em timestamptz not null default now(),
  tipo text,
  payload jsonb
);
alter table public.wa_eventos enable row level security;
create policy "admin le wa_eventos" on public.wa_eventos for select using (public.eh_admin());
create index if not exists wa_eventos_recebido on public.wa_eventos (recebido_em desc);

create table if not exists public.wa_config (
  id int primary key default 1 check (id = 1),
  modo text not null default 'observar' check (modo in ('desligado','observar','atender')),
  espera_min int not null default 5,
  horario_inicio int not null default 8,
  horario_fim int not null default 20,
  numero text,
  atualizado_em timestamptz not null default now()
);
insert into public.wa_config (id) values (1) on conflict do nothing;
alter table public.wa_config enable row level security;
create policy "admin le wa_config" on public.wa_config for select using (public.eh_admin());
create policy "admin atualiza wa_config" on public.wa_config for update using (public.eh_admin()) with check (public.eh_admin());
