-- =====================================================================
-- 002 - Parcelamento no cartão, pagamento de faturas e empréstimos
-- Pode rodar mais de uma vez sem problema (idempotente).
-- Supabase > SQL Editor > New query > colar tudo > Run
-- =====================================================================

-- Parcelas: cada parcela é um lançamento, ligadas pelo mesmo grupo
alter table transactions add column if not exists installment_group uuid;
alter table transactions add column if not exists installment_no int;
alter table transactions add column if not exists installment_total int;
create index if not exists transactions_installment_group_idx on transactions (installment_group);

-- Pagamentos de fatura do cartão
create table if not exists card_payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  card_id uuid not null references credit_cards on delete cascade,
  invoice_close date not null,
  amount numeric(12,2) not null,
  paid_at date not null default current_date,
  created_at timestamptz not null default now()
);

-- Empréstimos
create table if not exists loans (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  lender text,
  principal numeric(12,2),
  installment_amount numeric(12,2) not null,
  installments_total int not null,
  installments_paid int not null default 0,
  first_due_date date not null,
  interest_rate_monthly numeric(6,3),
  created_at timestamptz not null default now()
);

-- Parcelas do empréstimo viram contas a pagar
alter table bills add column if not exists loan_id uuid references loans on delete cascade;

-- Segurança: cada usuário só acessa as próprias linhas
do $$
declare t text;
begin
  foreach t in array array['card_payments','loans'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "dono" on %I', t);
    execute format('create policy "dono" on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

-- recarrega o cache da API para ver as colunas novas na hora
notify pgrst, 'reload schema';
