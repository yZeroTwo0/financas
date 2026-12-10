-- Esquema do app de finanças. Rode no Supabase: SQL Editor > New query > colar > Run.
-- Cada tabela só deixa o próprio usuário ver e alterar os seus dados (RLS).

create table if not exists accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  kind text not null default 'corrente' check (kind in ('corrente','poupanca','carteira','investimento')),
  initial_balance numeric(14,2) not null default 0,
  external_id text,
  created_at timestamptz not null default now()
);

create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  type text not null check (type in ('receita','despesa')),
  color text not null default '#6b7280',
  created_at timestamptz not null default now()
);

create table if not exists credit_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  credit_limit numeric(14,2) not null default 0,
  closing_day int not null check (closing_day between 1 and 31),
  due_day int not null check (due_day between 1 and 31),
  external_id text,
  created_at timestamptz not null default now()
);

create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  date date not null default current_date,
  description text not null,
  amount numeric(14,2) not null check (amount >= 0),
  type text not null check (type in ('receita','despesa')),
  category_id uuid references categories on delete set null,
  account_id uuid references accounts on delete set null,
  card_id uuid references credit_cards on delete set null,
  source text not null default 'manual' check (source in ('manual','banco','importacao')),
  external_id text,
  created_at timestamptz not null default now(),
  unique (user_id, external_id)
);
create index if not exists transactions_user_date on transactions (user_id, date desc);

create table if not exists budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  category_id uuid not null references categories on delete cascade,
  month date not null, -- sempre o dia 1 do mês
  amount numeric(14,2) not null check (amount >= 0),
  unique (user_id, category_id, month)
);

create table if not exists bills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  description text not null,
  amount numeric(14,2) not null check (amount >= 0),
  due_date date not null,
  recurrence text not null default 'nenhuma' check (recurrence in ('nenhuma','mensal','anual')),
  category_id uuid references categories on delete set null,
  paid_at date,
  created_at timestamptz not null default now()
);

create table if not exists goals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  target numeric(14,2) not null check (target > 0),
  saved numeric(14,2) not null default 0,
  deadline date,
  created_at timestamptz not null default now()
);

create table if not exists investments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  name text not null,
  kind text not null default 'renda fixa',
  invested numeric(14,2) not null default 0,
  current_value numeric(14,2) not null default 0,
  updated_at date not null default current_date,
  created_at timestamptz not null default now()
);

-- Segurança: cada usuário só acessa as próprias linhas
do $$
declare t text;
begin
  foreach t in array array['accounts','categories','credit_cards','transactions','budgets','bills','goals','investments'] loop
    execute format('alter table %I enable row level security', t);
    execute format('drop policy if exists "dono" on %I', t);
    execute format('create policy "dono" on %I for all using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    -- libera a tabela para usuários logados pela API (as regras acima continuam valendo)
    execute format('grant select, insert, update, delete on %I to authenticated', t);
    execute format('revoke all on %I from anon', t);
  end loop;
end $$;

-- Categorias padrão para cada novo usuário
create or replace function public.seed_user_defaults() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into categories (user_id, name, type, color) values
    (new.id, 'Salário', 'receita', '#16a34a'),
    (new.id, 'Outras receitas', 'receita', '#22c55e'),
    (new.id, 'Moradia', 'despesa', '#2563eb'),
    (new.id, 'Mercado', 'despesa', '#f59e0b'),
    (new.id, 'Alimentação fora', 'despesa', '#ef4444'),
    (new.id, 'Transporte', 'despesa', '#8b5cf6'),
    (new.id, 'Saúde', 'despesa', '#ec4899'),
    (new.id, 'Lazer', 'despesa', '#14b8a6'),
    (new.id, 'Educação', 'despesa', '#0ea5e9'),
    (new.id, 'Assinaturas', 'despesa', '#a855f7'),
    (new.id, 'Outros', 'despesa', '#6b7280');
  insert into accounts (user_id, name, kind) values (new.id, 'Conta principal', 'corrente');
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.seed_user_defaults();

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
