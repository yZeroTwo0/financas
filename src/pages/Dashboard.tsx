import { ArrowDownLeft, ArrowUpRight, CalendarCheck, ChartPie, ChevronRight, CreditCard as CardIcon, HandCoins, Inbox, Plus, Receipt, RefreshCw, Wallet } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import Donut from '../components/Donut'
import { useTxSheet } from '../components/TransactionSheet'
import { totals, useLookups, useMonthTransactions } from '../lib/data'
import { daysUntil, greeting, money, monthStart, shortDate } from '../lib/format'
import { CategoryChip, IconChip, NEUTRAL } from '../lib/icons'
import { supabase } from '../lib/supabase'
import type { Bill, Budget } from '../lib/types'
import { EmptyState, InstBadge, MonthPicker, Progress, SkeletonRows } from '../lib/ui'
import { useCards } from '../lib/finance'
import { loanRemaining, useLoans } from './Loans'

export default function Dashboard() {
  const [ref, setRef] = useState(() => new Date())
  const month = monthStart(ref)
  const { items, loading } = useMonthTransactions(ref)
  const { categories } = useLookups()
  const openTx = useTxSheet()
  const t = totals(items)
  const [bills, setBills] = useState<Bill[] | null>(null)
  const [budgets, setBudgets] = useState<Budget[]>([])

  useEffect(() => {
    supabase.from('bills').select('*').is('paid_at', null).order('due_date').limit(5).then(({ data }) => setBills((data ?? []) as Bill[]))
  }, [])
  useEffect(() => {
    supabase.from('budgets').select('*').eq('month', month).then(({ data }) => setBudgets(((data ?? []) as Budget[]).map((b) => ({ ...b, amount: Number(b.amount) }))))
  }, [month])

  const catOf = (id: string | null) => categories.find((c) => c.id === id)
  const { summaries: cardSums } = useCards()
  const { loans, missing: loansMissing } = useLoans()
  const cardDebt = cardSums.reduce((s, c) => s + c.open + (c.closedPaid ? 0 : Math.max(0, c.closed)) + c.future, 0)
  const loanDebt = loansMissing ? 0 : loans.reduce((s, l) => s + loanRemaining(l), 0)
  const showDebt = cardSums.length > 0 || loans.length > 0
  const unpaidInvoices = cardSums.filter((c) => c.closed > 0 && !c.closedPaid)

  // gastos por categoria (top 5 + "Outros")
  const byCat = new Map<string, number>()
  items.filter((i) => i.type === 'despesa').forEach((i) => byCat.set(i.category_id ?? '', (byCat.get(i.category_id ?? '') ?? 0) + i.amount))
  const sorted = [...byCat.entries()].sort((a, b) => b[1] - a[1])
  const top = sorted.slice(0, 5)
  const rest = sorted.slice(5).reduce((s, [, v]) => s + v, 0)
  const slices = [
    ...top.map(([id, v]) => ({ key: id || 'none', value: v, color: catOf(id)?.color ?? NEUTRAL, cat: catOf(id), label: catOf(id)?.name ?? 'Sem categoria' })),
    ...(rest > 0 ? [{ key: 'rest', value: rest, color: '#c2c8d2', cat: undefined, label: 'Demais categorias' }] : []),
  ]

  const budgetTotal = budgets.reduce((s, b) => s + b.amount, 0)
  const budgetCats = new Set(budgets.map((b) => b.category_id))
  const budgetSpent = items.filter((i) => i.type === 'despesa' && i.category_id && budgetCats.has(i.category_id)).reduce((s, i) => s + i.amount, 0)
  const overBudget = budgets.filter((b) => items.filter((i) => i.type === 'despesa' && i.category_id === b.category_id).reduce((s, i) => s + i.amount, 0) > b.amount).length

  return (
    <div className="page">
      <header className="page-head">
        <div>
          <div className="eyebrow">{new Date().toLocaleDateString('pt-BR', { weekday: 'long', day: 'numeric', month: 'long' })}</div>
          <h1 className="greeting">{greeting()}</h1>
        </div>
        <MonthPicker value={ref} onChange={setRef} />
      </header>

      <div className="dash">
        {/* Saldo do mês */}
        <section className={`hero ${showDebt ? 'span-8' : 'span-12'}`}>
          <div className="hero-label"><Wallet size={16} /> Saldo do mês</div>
          <div className="hero-value money">{loading ? '—' : money(t.saldo)}</div>
          <div className="hero-pills">
            <div className="hero-pill">
              <span className="pill-icon"><ArrowDownLeft size={17} /></span>
              <div style={{ minWidth: 0 }}><small>Receitas</small><strong className="money">{money(t.receitas)}</strong></div>
            </div>
            <div className="hero-pill">
              <span className="pill-icon"><ArrowUpRight size={17} /></span>
              <div style={{ minWidth: 0 }}><small>Despesas</small><strong className="money">{money(t.despesas)}</strong></div>
            </div>
          </div>
        </section>

        {/* Dívidas */}
        {showDebt && (
          <section className="card span-4">
            <div className="card-title"><h2>Dívidas</h2>{loans.length > 0 ? <Link className="link" to="/emprestimos">Ver <ChevronRight size={16} /></Link> : <Link className="link" to="/cartoes">Ver <ChevronRight size={16} /></Link>}</div>
            <small className="muted">Total a pagar</small>
            <div className="debt-total money">{money(cardDebt + loanDebt)}</div>
            {cardSums.length > 0 && (
              <Link to="/cartoes" className="debt-line" style={{ color: 'var(--text)' }}>
                <IconChip icon={CardIcon} color="#0ea5e9" size="sm" /><span className="grow">Cartões <span className="muted small">(faturas e parcelas)</span></span><strong className="money">{money(cardDebt)}</strong>
              </Link>
            )}
            {loans.length > 0 && (
              <Link to="/emprestimos" className="debt-line" style={{ color: 'var(--text)' }}>
                <IconChip icon={HandCoins} color="#f97316" size="sm" /><span className="grow">Empréstimos</span><strong className="money">{money(loanDebt)}</strong>
              </Link>
            )}
          </section>
        )}

        {/* Gastos por categoria */}
        <section className="card span-7">
          <div className="card-title"><h2>Gastos por categoria</h2><Link className="link" to="/orcamento">Orçamento <ChevronRight size={16} /></Link></div>
          {loading ? (
            <div className="donut-wrap"><div className="sk" style={{ width: 152, height: 152, borderRadius: '50%' }} /><div className="legend">{[0, 1, 2, 3].map((i) => <div key={i} className="sk" style={{ height: 14, width: `${80 - i * 12}%` }} />)}</div></div>
          ) : slices.length === 0 ? (
            <EmptyState compact icon={ChartPie} title="Nenhuma despesa neste mês" text="Quando você lançar gastos, eles aparecem aqui por categoria." />
          ) : (
            <div className="donut-wrap">
              <Donut data={slices}>
                <small>Despesas</small>
                <strong className="money">{money(t.despesas)}</strong>
              </Donut>
              <div className="legend">
                {slices.map((s) => (
                  <div key={s.key} className="legend-item">
                    {s.cat ? <CategoryChip category={s.cat} size="sm" /> : <IconChip icon={Receipt} color={s.color} size="sm" />}
                    <span className="name">{s.label}</span>
                    <strong className="money">{money(s.value)}</strong>
                    <span className="pct num">{Math.round((s.value / (t.despesas || 1)) * 100)}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Orçamento */}
        <section className="card span-5">
          <div className="card-title"><h2>Orçamento do mês</h2><Link className="link" to="/orcamento">Ajustar <ChevronRight size={16} /></Link></div>
          {budgetTotal > 0 ? (
            <>
              <div className="budget-summary">
                <div><small className="muted">Gasto</small><br /><strong className="money">{money(budgetSpent)}</strong></div>
                <div className="right"><small className="muted">de</small><br /><span className="money muted">{money(budgetTotal)}</span></div>
              </div>
              <Progress value={budgetSpent} max={budgetTotal} />
              <p className="small muted" style={{ marginTop: 10 }}>
                {budgetSpent <= budgetTotal
                  ? <>Ainda pode gastar <strong className="pos money">{money(budgetTotal - budgetSpent)}</strong></>
                  : <>Passou <strong className="neg money">{money(budgetSpent - budgetTotal)}</strong> do planejado</>}
                {overBudget > 0 && <> · <span className="neg">{overBudget} {overBudget === 1 ? 'categoria estourada' : 'categorias estouradas'}</span></>}
              </p>
            </>
          ) : (
            <EmptyState compact icon={ChartPie} title="Sem orçamento definido" text="Defina limites por categoria e acompanhe aqui."
              action={<Link to="/orcamento" className="btn soft sm">Definir orçamento</Link>} />
          )}
        </section>

        {/* Próximas contas */}
        <section className="card flush span-5">
          <div className="card-title"><h2>Próximas contas</h2><Link className="link" to="/contas">Ver todas <ChevronRight size={16} /></Link></div>
          {unpaidInvoices.map((c) => {
            const d = daysUntil(c.w.closed.due)
            return (
              <Link to="/cartoes" key={'inv' + c.card.id} className="row">
                <IconChip icon={CardIcon} color="#0ea5e9" />
                <div className="row-main"><span className="row-title">Fatura {c.card.name}</span><span className="row-sub">{shortDate(c.w.closed.due)}</span></div>
                <div className="row-amount">
                  <span className="money">{money(c.closed)}</span>
                  <small>{d < 0 ? <span className="badge neg">Atrasada</span> : d === 0 ? <span className="badge warn">Vence hoje</span> : d <= 7 ? <span className="badge warn">em {d} {d === 1 ? 'dia' : 'dias'}</span> : <span className="muted">em {d} dias</span>}</small>
                </div>
              </Link>
            )
          })}
          {bills === null ? <SkeletonRows n={3} /> : bills.length === 0 && unpaidInvoices.length === 0 ? (
            <EmptyState compact icon={CalendarCheck} title="Tudo em dia" text="Nenhuma conta pendente." />
          ) : bills.map((b) => {
            const d = daysUntil(b.due_date)
            return (
              <Link to="/contas" key={b.id} className="row">
                {b.loan_id ? <IconChip icon={HandCoins} color="#f97316" /> : <CategoryChip category={catOf(b.category_id)} />}
                <div className="row-main">
                  <span className="row-title">{b.description}</span>
                  <span className="row-sub">{shortDate(b.due_date)}</span>
                </div>
                <div className="row-amount">
                  <span className="money">{money(b.amount)}</span>
                  <small>{d < 0 ? <span className="badge neg">Atrasada</span> : d === 0 ? <span className="badge warn">Vence hoje</span> : d <= 7 ? <span className="badge warn">em {d} {d === 1 ? 'dia' : 'dias'}</span> : <span className="muted">em {d} dias</span>}</small>
                </div>
              </Link>
            )
          })}
        </section>

        {/* Últimos lançamentos */}
        <section className="card flush span-7">
          <div className="card-title"><h2>Últimos lançamentos</h2><Link className="link" to="/lancamentos">Ver todos <ChevronRight size={16} /></Link></div>
          {loading ? <SkeletonRows n={4} /> : items.length === 0 ? (
            <EmptyState compact icon={Inbox} title="Nada lançado ainda" text="Registre sua primeira receita ou despesa do mês."
              action={<button className="btn primary sm" onClick={() => openTx()}><Plus size={16} /> Novo lançamento</button>} />
          ) : items.slice(0, 6).map((i) => {
            const c = catOf(i.category_id)
            return (
              <button key={i.id} className="row" onClick={() => openTx(i)}>
                <CategoryChip category={c} />
                <div className="row-main">
                  <span className="row-title">{i.description}</span>
                  <span className="row-sub"><InstBadge t={i} />{c?.name ?? 'Sem categoria'}<span className="dot-sep" />{shortDate(i.date)}{i.source === 'banco' && <><span className="dot-sep" /><RefreshCw size={12} aria-label="Importado do banco" /></>}</span>
                </div>
                <span className={`row-amount money ${i.type === 'receita' ? 'pos' : ''}`}>{i.type === 'receita' ? '+' : '−'}{money(i.amount)}</span>
              </button>
            )
          })}
        </section>
      </div>
    </div>
  )
}
