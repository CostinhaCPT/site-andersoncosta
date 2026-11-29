-- Blog: artigos escritos e aprovados no painel. O site lê só os publicados (RLS) no build.
create table if not exists public.artigos (
  id uuid primary key default gen_random_uuid(),
  slug text unique not null,
  titulo text not null,
  resumo text,
  resposta text,
  corpo text not null default '',
  categoria text,
  bairro text,
  cidade text default 'Jaraguá do Sul',
  palavra_chave text,
  capa text,
  faq jsonb not null default '[]'::jsonb,
  fontes jsonb not null default '[]'::jsonb,
  relacionados text[] not null default '{}',
  whatsapp_msg text,
  status text not null default 'rascunho' check (status in ('rascunho','revisao','publicado','arquivado')),
  publicado_em timestamptz,
  revisado_em timestamptz,
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now()
);
alter table public.artigos enable row level security;
drop policy if exists "publico le artigos publicados" on public.artigos;
create policy "publico le artigos publicados" on public.artigos for select to anon, authenticated using (status = 'publicado');
drop policy if exists "admin artigos" on public.artigos;
create policy "admin artigos" on public.artigos for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
