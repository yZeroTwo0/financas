// Edge Function: importa contas, cartões, lançamentos, empréstimos e investimentos do Meu Pluggy.
// Chamada pelo pg_cron (header x-cron-secret) ou pelo app (JWT do usuário dono dos dados).
// Secrets: PLUGGY_CLIENT_ID, PLUGGY_CLIENT_SECRET, PLUGGY_ITEM_IDS, CRON_SECRET, SYNC_USER_ID (opcional).
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

const PLUGGY = 'https://api.pluggy.ai'
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

// tira espaços e aspas que às vezes vêm junto ao colar o valor no painel
const env = (k: string) => (Deno.env.get(k) ?? '').trim().replace(/^["']|["']$/g, '').trim()

// ---------------------------------------------------------------- Pluggy
type Dict = Record<string, unknown>
interface PAccount { id: string; type: 'BANK' | 'CREDIT'; subtype?: string; name: string; marketingName?: string | null; number?: string; balance: number; creditData?: { creditLimit?: number | null; balanceCloseDate?: string | null; balanceDueDate?: string | null } | null }
interface PTx { id: string; description: string; amount: number; date: string; type: 'CREDIT' | 'DEBIT'; status?: string; category?: string | null; operationType?: string | null; creditCardMetadata?: { installmentNumber?: number; totalInstallments?: number } | null }
interface PLoan { id: string; productName?: string; type?: string; contractNumber?: string; contractDate?: string; contractAmount?: number; firstInstallmentDueDate?: string | null; interestRates?: { taxPeriodicity?: string; preFixedRate?: number | null }[]; installments?: { totalNumberOfInstallments?: number; paidInstallments?: number; dueInstallments?: number } | null; payments?: { contractOutstandingBalance?: number } | null }
interface PInvestment { id: string; name: string; type?: string; subtype?: string; balance?: number; amount?: number; amountOriginal?: number; date?: string; status?: string }

async function pluggyAuth() {
  const r = await fetch(`${PLUGGY}/auth`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clientId: env('PLUGGY_CLIENT_ID'), clientSecret: env('PLUGGY_CLIENT_SECRET') }),
  })
  if (!r.ok) throw new Error(`Pluggy /auth ${r.status}: ${(await r.text()).slice(0, 200)}`)
  return (await r.json()).apiKey as string
}

function pluggyGet(apiKey: string) {
  return async <T = Dict>(path: string): Promise<T> => {
    for (let attempt = 0; ; attempt++) {
      const r = await fetch(`${PLUGGY}${path}`, { headers: { 'X-API-KEY': apiKey, Accept: 'application/json' } })
      if (r.status === 429 && attempt < 2) { await new Promise((ok) => setTimeout(ok, 5000)); continue }
      if (!r.ok) throw new Error(`Pluggy ${path.split('?')[0]} ${r.status}: ${(await r.text()).slice(0, 200)}`)
      return await r.json() as T
    }
  }
}

/** Listas paginadas por página (accounts, loans, investments) */
async function listPaged<T>(get: ReturnType<typeof pluggyGet>, path: string): Promise<T[]> {
  const out: T[] = []
  for (let page = 1; ; page++) {
    const sep = path.includes('?') ? '&' : '?'
    const r = await get<{ results: T[]; totalPages?: number }>(`${path}${sep}pageSize=500&page=${page}`)
    out.push(...(r.results ?? []))
    if (!r.totalPages || page >= r.totalPages) return out
  }
}

/** /v2/transactions usa cursor: "next" já vem pronto como query string */
async function listTransactions(get: ReturnType<typeof pluggyGet>, accountId: string, dateFrom: string): Promise<PTx[]> {
  const out: PTx[] = []
  let q: string | null = `?accountId=${encodeURIComponent(accountId)}&dateFrom=${dateFrom}`
  while (q) {
    const r: { results: PTx[]; next?: string | null } = await get(`/v2/transactions${q}`)
    out.push(...(r.results ?? []))
    q = r.next ? (r.next.startsWith('?') ? r.next : `?${r.next}`) : null
  }
  return out
}

// ---------------------------------------------------------------- Mapeamentos
const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
const day = (iso?: string | null) => (iso ? new Date(iso).getUTCDate() : null)
const isoDate = (iso?: string | null) => (iso ? iso.slice(0, 10) : null)
const round2 = (n: number) => Math.round(n * 100) / 100

/** Categoria da Pluggy (inglês ou português) e descrição -> nomes de categoria do app (sem acento, minúsculo) */
const CATEGORY_RULES: [RegExp, RegExp][] = [
  [/salary|wage|payroll|salario|proventos|holerite/, /salario/],
  [/groceries|supermarket|supermercado|mercado|atacad|assai|carrefour|hortifruti|padaria|bakery/, /mercado/],
  [/eating out|restaurant|food|delivery|\bbar\b|alimentacao|restaurante|lanchonete|ifood|rappi|burger|pizza|cafe/, /alimentacao|restaurante|comida/],
  [/transport|taxi|ride|gas station|fuel|parking|toll|vehicle|automotive|uber|\b99\b|posto|combustivel|estacionamento|pedagio|shell|ipiranga|metro|onibus/, /transporte|combustivel|carro/],
  [/health|pharmac|drugstore|hospital|clinic|dentist|wellness|saude|farmacia|drogaria|drogasil|raia|pague menos|medic|laborat/, /saude|farmacia/],
  [/education|school|course|book|university|educacao|escola|curso|faculdade|livraria|udemy|alura/, /educacao|curso/],
  [/streaming|digital services|subscription|software|music|video|assinatura|netflix|spotify|disney|hbo|max\b|prime video|youtube|apple\.com|google|icloud|chatgpt|openai/, /assinatura|streaming/],
  [/housing|rent|utilities|electricity|water|condo|real estate|aluguel|condominio|energia|enel|cemig|sabesp|copel|light\b|moradia/, /moradia|casa|aluguel/],
  [/telecom|internet|mobile|phone|telefone|celular|vivo|claro|\btim\b|\boi\b/, /internet|telefone|celular|moradia/],
  [/leisure|entertainment|travel|airline|accommodation|tickets|gaming|sports|lazer|viagem|cinema|ingresso|steam|playstation|xbox|hotel|airbnb|latam|\bgol\b|\bazul\b/, /lazer|viagem/],
  [/tax|fee|iof|tarifa|imposto|anuidade/, /imposto|taxa|tarifa/],
  [/insurance|seguro/, /seguro/],
  [/shopping|clothing|electronics|department|compras|roupa|amazon|mercadolivre|mercado livre|shopee|aliexpress|shein|magalu|kabum/, /compras|roupa/],
]

interface Cat { id: string; name: string; type: 'receita' | 'despesa' }
function pickCategory(cats: Cat[], pluggyCat: string | null | undefined, description: string, type: 'receita' | 'despesa') {
  const mine = cats.filter((c) => c.type === type)
  // primeiro pela categoria da Pluggy, depois pela descrição
  for (const text of [norm(pluggyCat ?? ''), norm(description ?? '')]) {
    if (!text) continue
    for (const [re, target] of CATEGORY_RULES) {
      if (!re.test(text)) continue
      const hit = mine.find((c) => target.test(norm(c.name)))
      if (hit) return hit.id
    }
  }
  const fallback = type === 'receita' ? /outras receitas|outros/ : /^outros$/
  return mine.find((c) => fallback.test(norm(c.name)))?.id ?? null
}

/** Pagamento de fatura: no app a fatura é paga em Cartões (as compras já contam como despesa) */
const isCardBillPayment = (t: PTx) =>
  /credit card payment/i.test(t.category ?? '') || /pagamento (de |da )?fatura|pagamento recebido/i.test(t.description ?? '')

const cap = (s: string) => s.replace(/(^|\s)(\p{Ll})/gu, (_, sp, ch) => sp + ch.toUpperCase())

/** Banco de origem do item. No Meu Pluggy o conector é sempre "MeuPluggy", então:
 *  1) secret opcional PLUGGY_ITEM_NAMES="itemId=Nubank,itemId=Mercado Pago"
 *  2) nome de banco conhecido nas contas ou no próprio item
 *  3) nome do conector, se não for o MeuPluggy */
const KNOWN_BANKS = ['Nubank', 'Mercado Pago', 'Banco Inter', 'Itaú', 'Bradesco', 'Santander', 'Caixa Econômica', 'C6 Bank', 'Banco do Brasil', 'PicPay', 'PagBank', 'Sicoob', 'Sicredi', 'Will Bank', 'BTG Pactual']
function institutionName(itemId: string, item: Dict & { connector?: { name?: string } }, accounts: PAccount[]) {
  for (const pair of env('PLUGGY_ITEM_NAMES').split(',')) {
    const [id, name] = pair.split('=').map((x) => x?.trim())
    if (id === itemId && name) return name
  }
  const haystack = norm([...accounts.flatMap((a) => [a.name, a.marketingName ?? '', JSON.stringify(a)]), JSON.stringify(item)].join(' '))
  const hit = KNOWN_BANKS.find((b) => new RegExp(`\\b${norm(b)}\\b`).test(haystack))
  if (hit) return hit
  const c = item.connector?.name ?? ''
  return c && !/meu ?pluggy/i.test(c) ? c : ''
}

function investmentKind(i: PInvestment) {
  const st = (i.subtype ?? '').toUpperCase()
  if (/TREASURY|TESOURO/.test(st)) return 'Tesouro Direto'
  if (/RETIREMENT|PENSION/.test(st)) return 'Previdência'
  if (/REAL_ESTATE/.test(st)) return 'Fundos imobiliários'
  switch ((i.type ?? '').toUpperCase()) {
    case 'FIXED_INCOME': return 'Renda fixa'
    case 'EQUITY': case 'ETF': return 'Ações'
    case 'MUTUAL_FUND': return 'Fundos'
    default: return 'Outros'
  }
}

// ---------------------------------------------------------------- Banco local
async function chunkedIn<T>(db: SupabaseClient, table: string, cols: string, userId: string, ids: string[]) {
  const out: T[] = []
  for (let i = 0; i < ids.length; i += 150) {
    const { data, error } = await db.from(table).select(cols).eq('user_id', userId).in('external_id', ids.slice(i, i + 150))
    if (error) throw new Error(`${table}: ${error.message}`)
    out.push(...((data ?? []) as T[]))
  }
  return out
}

/** Insere os novos e atualiza só os campos "do banco" dos já existentes (nunca toca em linhas manuais) */
async function upsertByExternal(db: SupabaseClient, table: string, userId: string, rows: { external_id: string; insert: Dict; update: Dict }[]) {
  if (!rows.length) return { inserted: 0, updated: 0, map: new Map<string, string>() }
  const existing = await chunkedIn<{ id: string; external_id: string; source: string }>(db, table, 'id, external_id, source', userId, rows.map((r) => r.external_id))
  const byExt = new Map(existing.map((e) => [e.external_id, e]))
  const toInsert = rows.filter((r) => !byExt.has(r.external_id)).map((r) => ({ ...r.insert, user_id: userId, external_id: r.external_id, source: 'banco' }))
  const toUpdate = rows
    .filter((r) => Object.keys(r.update).length && byExt.get(r.external_id)?.source === 'banco')
    .map((r) => ({ id: byExt.get(r.external_id)!.id, values: r.update }))

  for (let i = 0; i < toInsert.length; i += 200) {
    const { error } = await db.from(table).insert(toInsert.slice(i, i + 200))
    if (error) throw new Error(`${table} (inserir): ${error.message}`)
  }
  for (let i = 0; i < toUpdate.length; i += 10) {
    const res = await Promise.all(toUpdate.slice(i, i + 10).map((u) =>
      db.from(table).update(u.values).eq('id', u.id).eq('source', 'banco')))
    const err = res.find((r) => r.error)?.error
    if (err) throw new Error(`${table} (atualizar): ${err.message}`)
  }
  const all = await chunkedIn<{ id: string; external_id: string }>(db, table, 'id, external_id', userId, rows.map((r) => r.external_id))
  return { inserted: toInsert.length, updated: toUpdate.length, map: new Map(all.map((a) => [a.external_id, a.id])) }
}

// ---------------------------------------------------------------- Sincronização
async function syncUser(db: SupabaseClient, userId: string, counts: Record<string, number>) {
  const itemIds = env('PLUGGY_ITEM_IDS').split(',').map((s) => s.trim()).filter(Boolean)
  if (!itemIds.length) throw new Error('Secret PLUGGY_ITEM_IDS vazio.')

  const { data: prevOk } = await db.from('sync_runs').select('id').eq('user_id', userId).eq('status', 'ok').limit(1)
  const windowDays = prevOk?.length ? 15 : 90
  const dateFrom = new Date(Date.now() - windowDays * 864e5).toISOString().slice(0, 10)
  counts.dias = windowDays

  const { data: catData, error: catErr } = await db.from('categories').select('id, name, type').eq('user_id', userId)
  if (catErr) throw new Error(`categories: ${catErr.message}`)
  const cats = (catData ?? []) as Cat[]
  const generic = new Set(cats.filter((c) => /^(outros|outras receitas)$/.test(norm(c.name))).map((c) => c.id))

  const get = pluggyGet(await pluggyAuth())
  const add = (k: string, n: number) => { counts[k] = (counts[k] ?? 0) + n }

  for (const itemId of itemIds) {
    const item = await get<Dict & { connector?: { name?: string } }>(`/items/${itemId}`)
    const accounts = await listPaged<PAccount>(get, `/accounts?itemId=${itemId}`)
    const bank = institutionName(itemId, item, accounts)

    // Contas e cartões
    // No Meu Pluggy o "conector" é sempre MeuPluggy: o nome do banco vem na própria conta
    // Ex.: "Nubank Platinum", "Mercado Pago"
    const label = (a: PAccount) => {
      const base = cap(a.marketingName || a.name || '')
      if (!bank) return base || 'Conta'
      return norm(base).includes(norm(bank)) ? base : `${bank} ${base}`.trim()
    }
    const bankAcc = accounts.filter((a) => a.type === 'BANK')
    const credit = accounts.filter((a) => a.type === 'CREDIT')

    const acc = await upsertByExternal(db, 'accounts', userId, bankAcc.map((a) => ({
      external_id: a.id,
      insert: { name: label(a), kind: /SAVINGS/i.test(a.subtype ?? '') ? 'poupanca' : 'corrente', initial_balance: 0 },
      update: {},
    })))
    add('contas', acc.inserted)

    const cardRows = credit.map((a) => {
      const vals = {
        credit_limit: round2(a.creditData?.creditLimit ?? 0),
        closing_day: day(a.creditData?.balanceCloseDate) ?? 1,
        due_day: day(a.creditData?.balanceDueDate) ?? 10,
      }
      return { external_id: a.id, insert: { name: label(a), ...vals }, update: vals }
    })
    const crd = await upsertByExternal(db, 'credit_cards', userId, cardRows)
    add('cartoes', crd.inserted)

    // Corrige nomes criados pela 1ª versão ("MeuPluggy · ..."); nomes que você trocou ficam
    for (const [list, table, map] of [[bankAcc, 'accounts', acc.map], [credit, 'credit_cards', crd.map]] as const) {
      for (const a of list) {
        const id = map.get(a.id)
        if (!id) continue
        // só renomeia se o nome ainda é um dos automáticos das versões anteriores
        const raw = [a.name, a.marketingName, `MeuPluggy · ${a.marketingName || a.name}`].filter(Boolean) as string[]
        const autos = [...new Set([...raw, ...raw.map(cap)])]
        await db.from(table).update({ name: label(a) }).eq('id', id).eq('source', 'banco').in('name', autos)
      }
    }

    // Lançamentos
    for (const a of accounts) {
      const isCard = a.type === 'CREDIT'
      const localId = (isCard ? crd.map : acc.map).get(a.id) ?? null
      const txs = await listTransactions(get, a.id, dateFrom)
      const rows: { external_id: string; insert: Dict; update: Dict }[] = []
      for (const t of txs) {
        if (isCardBillPayment(t)) { add('ignorados', 1); continue }
        // Conta: negativo = saída. Cartão: positivo = compra, negativo = estorno/crédito.
        const despesa = isCard ? t.amount > 0 : t.amount < 0
        const type = despesa ? 'despesa' : 'receita'
        const amount = round2(Math.abs(t.amount))
        if (!amount) continue
        const meta = t.creditCardMetadata
        const base: Dict = {
          date: isoDate(t.date), description: (t.description || 'Sem descrição').slice(0, 200), amount, type,
          account_id: isCard ? null : localId, card_id: isCard ? localId : null,
          installment_no: meta?.totalInstallments && meta.totalInstallments > 1 ? meta.installmentNumber ?? null : null,
          installment_total: meta?.totalInstallments && meta.totalInstallments > 1 ? meta.totalInstallments : null,
        }
        // Categoria só na criação: se você trocar a categoria no app, ela fica.
        rows.push({ external_id: t.id, insert: { ...base, category_id: pickCategory(cats, t.category, t.description, type) }, update: base })
      }
      const r = await upsertByExternal(db, 'transactions', userId, rows)
      add('lancamentos_novos', r.inserted)
      add('lancamentos_atualizados', r.updated)

      // Recategoriza só os importados que ainda estão sem categoria ou na genérica (Outros / Outras receitas)
      const wanted = new Map(rows.map((x) => [x.external_id, x.insert.category_id as string | null]))
      const cur = await chunkedIn<{ id: string; external_id: string; category_id: string | null; source: string }>(
        db, 'transactions', 'id, external_id, category_id, source', userId, [...wanted.keys()])
      for (const c of cur) {
        const want = wanted.get(c.external_id)
        if (c.source !== 'banco' || !want || want === c.category_id) continue
        if (c.category_id && !generic.has(c.category_id)) continue
        await db.from('transactions').update({ category_id: want }).eq('id', c.id).eq('source', 'banco')
        add('recategorizados', 1)
      }

      // Saldo da conta = saldo do banco: initial_balance compensa os lançamentos que estão no app
      if (!isCard && localId) {
        const { data: sums } = await db.from('transactions').select('amount, type').eq('user_id', userId).eq('account_id', localId)
        const net = (sums ?? []).reduce((s, x) => s + (x.type === 'receita' ? Number(x.amount) : -Number(x.amount)), 0)
        await db.from('accounts').update({ initial_balance: round2(a.balance - net) }).eq('id', localId).eq('source', 'banco')
      }
    }

    // Empréstimos
    const loans = await listPaged<PLoan>(get, `/loans?itemId=${itemId}`).catch(() => [] as PLoan[])
    const loanRows = loans.map((l) => {
      const total = Math.max(1, l.installments?.totalNumberOfInstallments ?? 1)
      const paid = Math.min(total, Math.max(0, l.installments?.paidInstallments ?? (total - (l.installments?.dueInstallments ?? total))))
      const outstanding = l.payments?.contractOutstandingBalance
      const installment = outstanding && total > paid ? outstanding / (total - paid) : (l.contractAmount ?? 0) / total
      const rate = l.interestRates?.find((x) => x.preFixedRate != null)
      const monthly = rate?.preFixedRate == null ? null
        : (() => {
          const r = rate.preFixedRate < 1 ? rate.preFixedRate : rate.preFixedRate / 100 // fração
          const m = /AA|ANUAL|YEAR/i.test(rate.taxPeriodicity ?? '') ? Math.pow(1 + r, 1 / 12) - 1 : r
          return Math.round(m * 100 * 1000) / 1000 // % a.m.
        })()
      const vals = { installment_amount: round2(installment), installments_total: total, installments_paid: paid, principal: l.contractAmount ?? null, interest_rate_monthly: monthly }
      return {
        external_id: l.id,
        insert: { ...vals, name: l.productName || l.type || 'Empréstimo', lender: bank || null, first_due_date: isoDate(l.firstInstallmentDueDate) ?? isoDate(l.contractDate) ?? new Date().toISOString().slice(0, 10) },
        update: vals,
      }
    })
    add('emprestimos_novos', (await upsertByExternal(db, 'loans', userId, loanRows)).inserted)
    if (bank) await db.from('loans').update({ lender: bank }).eq('user_id', userId).eq('source', 'banco').eq('lender', 'MeuPluggy')
      .in('external_id', loans.map((l) => l.id))

    // Investimentos
    const invs = (await listPaged<PInvestment>(get, `/investments?itemId=${itemId}`).catch(() => [] as PInvestment[]))
      .filter((i) => (i.status ?? 'ACTIVE') === 'ACTIVE')
    const invRows = invs.map((i) => {
      const vals = {
        invested: round2(i.amountOriginal ?? i.amount ?? i.balance ?? 0),
        current_value: round2(i.balance ?? i.amount ?? 0),
        updated_at: isoDate(i.date) ?? new Date().toISOString().slice(0, 10),
      }
      return { external_id: i.id, insert: { ...vals, name: i.name, kind: investmentKind(i) }, update: vals }
    })
    add('investimentos_novos', (await upsertByExternal(db, 'investments', userId, invRows)).inserted)
  }
}

async function targetUser(db: SupabaseClient) {
  const fixed = env('SYNC_USER_ID')
  if (fixed) return fixed
  const { data, error } = await db.auth.admin.listUsers({ page: 1, perPage: 2 })
  if (error) throw new Error(error.message)
  if (data.users.length !== 1) throw new Error('Há mais de um usuário: defina o secret SYNC_USER_ID.')
  return data.users[0].id
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return json({ error: 'Use POST.' }, 405)

  const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } })

  let userId: string
  let trigger: 'cron' | 'app'
  try {
    userId = await targetUser(db)
    const cronSecret = env('CRON_SECRET')
    const given = req.headers.get('x-cron-secret')
    if (cronSecret && given && given === cronSecret) {
      trigger = 'cron'
    } else {
      const jwt = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '')
      const { data, error } = jwt ? await db.auth.getUser(jwt) : { data: { user: null }, error: null }
      if (error || !data.user) return json({ error: 'Não autorizado.' }, 401)
      if (data.user.id !== userId) return json({ error: 'Este usuário não pode sincronizar estes dados.' }, 403)
      trigger = 'app'
    }
  } catch (e) {
    return json({ error: (e as Error).message }, 500)
  }

  // Evita duas sincronizações ao mesmo tempo
  const { data: running } = await db.from('sync_runs').select('id').eq('user_id', userId).eq('status', 'running')
    .gte('started_at', new Date(Date.now() - 5 * 60e3).toISOString()).limit(1)
  if (running?.length) return json({ error: 'Já existe uma sincronização em andamento.' }, 409)

  const { data: run, error: runErr } = await db.from('sync_runs').insert({ user_id: userId, trigger }).select('id').single()
  if (runErr) return json({ error: `sync_runs: ${runErr.message}` }, 500)

  const counts: Record<string, number> = {}
  try {
    await syncUser(db, userId, counts)
    await db.from('sync_runs').update({ status: 'ok', finished_at: new Date().toISOString(), counts }).eq('id', run.id)
    return json({ ok: true, counts })
  } catch (e) {
    const msg = (e as Error).message.slice(0, 500)
    await db.from('sync_runs').update({ status: 'erro', finished_at: new Date().toISOString(), counts, error: msg }).eq('id', run.id)
    return json({ ok: false, error: msg, counts }, 500)
  }
})
