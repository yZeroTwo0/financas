import { CreditCard as CardIcon, Inbox, Landmark, Plus, RefreshCw, Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useTxSheet } from '../components/TransactionSheet'
import { totals, useLookups, useMonthTransactions } from '../lib/data'
import { dayLabel, money } from '../lib/format'
import { CategoryChip } from '../lib/icons'
import type { CreditCard, Transaction } from '../lib/types'
import { EmptyState, InstBadge, MonthPicker, Notice, PageHead, Segmented, SkeletonRows, useTable } from '../lib/ui'

type Filter = 'todos' | 'despesa' | 'receita'

export default function Transactions() {
  const [ref, setRef] = useState(() => new Date())
  const { items, loading, error } = useMonthTransactions(ref)
  const { categories, accounts } = useLookups()
  const { rows: cards } = useTable<CreditCard>('credit_cards', 'name')
  const openTx = useTxSheet()
  const [filter, setFilter] = useState<Filter>('todos')
  const [q, setQ] = useState('')
  const t = totals(items)
  const catOf = (id: string | null) => categories.find((c) => c.id === id)

  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const list = items.filter((i) => (filter === 'todos' || i.type === filter) &&
      (!needle || i.description.toLowerCase().includes(needle) || (catOf(i.category_id)?.name.toLowerCase().includes(needle) ?? false)))
    const m = new Map<string, Transaction[]>()
    list.forEach((i) => m.set(i.date, [...(m.get(i.date) ?? []), i]))
    return [...m.entries()]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items, filter, q, categories])

  return (
    <div className="page narrow-page">
      <PageHead title="Lançamentos"><MonthPicker value={ref} onChange={setRef} /></PageHead>

      <div className="summary-strip">
        <div><small>Receitas</small><strong className="pos money">{money(t.receitas)}</strong></div>
        <div><small>Despesas</small><strong className="money">{money(t.despesas)}</strong></div>
        <div><small>Saldo</small><strong className={`money ${t.saldo >= 0 ? 'pos' : 'neg'}`}>{money(t.saldo)}</strong></div>
      </div>

      <div style={{ display: 'flex', gap: 10, marginBottom: 6, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 220px' }}>
          <Segmented<Filter> value={filter} onChange={setFilter} options={[
            { value: 'todos', label: 'Todos' }, { value: 'despesa', label: 'Despesas' }, { value: 'receita', label: 'Receitas' },
          ]} />
        </div>
        <div className="input-icon" style={{ flex: '1 1 200px', position: 'relative' }}>
          <Search size={17} />
          <input className="input" style={{ height: 42 }} placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar lançamentos" />
          {q && <button className="icon-btn" style={{ position: 'absolute', right: 4, top: 3 }} onClick={() => setQ('')} aria-label="Limpar busca"><X size={16} /></button>}
        </div>
      </div>

      {error && <Notice kind="error">{error}</Notice>}
      {loading ? (
        <div className="card flush" style={{ marginTop: 12 }}><SkeletonRows n={6} /></div>
      ) : groups.length === 0 ? (
        <div className="card" style={{ marginTop: 12 }}>
          {items.length === 0
            ? <EmptyState icon={Inbox} title="Nenhum lançamento neste mês" text="Registre receitas e despesas para ver para onde vai seu dinheiro."
                action={<button className="btn primary" onClick={() => openTx()}><Plus size={18} /> Novo lançamento</button>} />
            : <EmptyState icon={Search} title="Nada encontrado" text="Tente outro termo ou filtro." />}
        </div>
      ) : groups.map(([date, list]) => {
        const net = list.reduce((s, i) => s + (i.type === 'receita' ? i.amount : -i.amount), 0)
        return (
          <section key={date} className="day-group">
            <div className="day-head"><span>{dayLabel(date)}</span><span className={`money ${net >= 0 ? 'pos' : ''}`}>{net >= 0 ? '+' : '−'}{money(Math.abs(net))}</span></div>
            <div className="card flush">
              {list.map((i) => {
                const c = catOf(i.category_id)
                const card = i.card_id ? cards.find((x) => x.id === i.card_id) : null
                return (
                  <button key={i.id} className="row" onClick={() => openTx(i)}>
                    <CategoryChip category={c} />
                    <div className="row-main">
                      <span className="row-title">{i.description}</span>
                      <span className="row-sub">
                        <InstBadge t={i} /><span className="ellipsis">{c?.name ?? 'Sem categoria'}</span>
                        {i.card_id && <><span className="dot-sep" /><CardIcon size={13} /> <span className="ellipsis">{card?.name ?? 'Cartão'}</span></>}
                        {!i.card_id && i.source === 'banco' && i.account_id && <><span className="dot-sep" /><Landmark size={13} /> <span className="ellipsis">{accounts.find((a) => a.id === i.account_id)?.name ?? 'Conta'}</span></>}
                        {i.source === 'banco' && <><span className="dot-sep" /><RefreshCw size={12} /> banco</>}
                      </span>
                    </div>
                    <span className={`row-amount money ${i.type === 'receita' ? 'pos' : ''}`}>{i.type === 'receita' ? '+' : '−'}{money(i.amount)}</span>
                  </button>
                )
              })}
            </div>
          </section>
        )
      })}
    </div>
  )
}
