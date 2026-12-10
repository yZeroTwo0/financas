-- =====================================================================
-- 003 - Sincronização automática com o banco (Meu Pluggy)
-- Rode DEPOIS da 002. Pode rodar mais de uma vez (idempotente).
-- Supabase > SQL Editor > New query > colar tudo > Run
--
-- ANTES de rodar, crie os 2 segredos do Vault (uma vez só), num SQL separado,
-- trocando os valores. O CRON_SECRET é o mesmo texto cadastrado nos secrets
-- da Edge Function (invente uma senha longa, ex.: 40 letras/números):
--
--   select vault.create_secret('https://yuvylfptdrdjuovvxzvh.supabase.co/functions/v1/pluggy-sync', 'pluggy_sync_url');
--   select vault.create_secret('COLE_AQUI_O_CRON_SECRET', 'cron_secret');
--
-- Para trocar um valor depois:
--   select vault.update_secret((select id from vault.secrets where name = 'cron_secret'), 'NOVO_VALOR');
-- =====================================================================

-- Origem e id externo (id da Pluggy) nas tabelas que recebem dados do banco
alter table transactions add column if not exists external_id text;
alter table transactions add column if not exists source text not null default 'manual';
alter table accounts     add column if not exists external_id text;
alter table accounts     add column if not exists source text not null default 'manual';
alter table credit_cards add column if not exists external_id text;
alter table credit_cards add column if not exists source text not null default 'manual';
alter table loans        add column if not exists external_id text;
alter table loans        add column if not exists source text not null default 'manual';
alter table investments  add column if not exists external_id text;
alter table investments  add column if not exists source text not null default 'manual';

do $$
declare t text;
begin
  foreach t in array array['accounts','credit_cards','loans','investments'] loop
    if not exists (select 1 from pg_constraint where conname = t || '_source_check') then
      execute format('alter table %I add constraint %I check (source in (''manual'',''banco''))', t, t || '_source_check');
    end if;
  end loop;
end $$;

-- Um mesmo item do banco nunca entra duas vezes (base do upsert)
create unique index if not exists transactions_user_external_uidx on transactions (user_id, external_id);
create unique index if not exists accounts_user_external_uidx     on accounts (user_id, external_id);
create unique index if not exists credit_cards_user_external_uidx on credit_cards (user_id, external_id);
create unique index if not exists loans_user_external_uidx        on loans (user_id, external_id);
create unique index if not exists investments_user_external_uidx  on investments (user_id, external_id);

-- Log das sincronizações
create table if not exists sync_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users on delete cascade,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  status text not null default 'running' check (status in ('running','ok','erro')),
  trigger text not null default 'cron' check (trigger in ('cron','app')),
  counts jsonb not null default '{}'::jsonb,
  error text
);
create index if not exists sync_runs_user_started on sync_runs (user_id, started_at desc);

-- O usuário só lê o próprio histórico; quem grava é a Edge Function (service role)
alter table sync_runs enable row level security;
drop policy if exists "dono le" on sync_runs;
create policy "dono le" on sync_runs for select using (user_id = auth.uid());
grant select on sync_runs to authenticated;
revoke all on sync_runs from anon;

-- A Edge Function usa o papel service_role: precisa de acesso às tabelas que ela grava
grant select, insert, update, delete on
  sync_runs, accounts, credit_cards, transactions, loans, investments, categories
  to service_role;

-- Agendamento diário: 09:00 UTC = 06:00 em Brasília
create extension if not exists pg_cron;
create extension if not exists pg_net;

do $$
begin
  if exists (select 1 from cron.job where jobname = 'pluggy-sync-diario') then
    perform cron.unschedule('pluggy-sync-diario');
  end if;
end $$;

select cron.schedule(
  'pluggy-sync-diario',
  '0 9 * * *',
  $job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'pluggy_sync_url'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')
    ),
    body := '{"trigger":"cron"}'::jsonb,
    timeout_milliseconds := 120000
  );
  $job$
);

notify pgrst, 'reload schema';
