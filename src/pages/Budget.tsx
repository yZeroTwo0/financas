import { ChartPie, Copy, Info } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLookups, useMonthTransactions } from '../lib/data'
import { money, monthStart } from '../lib/format'
import { CategoryChip } from '../lib/icons'
import { supabase } from '../lib/supabase'
import type { Budget as B } from '../lib/types'
import { EmptyState, MonthPicker, PageHead, Progress, SkeletonRows, moneyText, parseMoney } from '../lib/ui'

export default function Budget() {
  const [ref, setRef] = useState(() => new Date())
  const month = monthStart(ref)
  const { categories } = useLookups()
  const { items } = useMonthTransactions(ref)
  const [budgets, setBudgets] = useState<Record<string, number>>({})
  const [editing, setEditing] = useState<Record<string, string>>({})
  const [copyMsg, setCopyMsg] = useState<string | null>(null)

  useEffect(() => {
    setCopyMsg(null)
    supabase.from('budgets').select('*').eq('month', month).then(({ data }) => {
      const m: Record<string, number> = {}
      ;(data as B[] | null)?.forEach((b) => (m[b.category_id] = Number(b.amount)))
      setBudgets(m)
      setEditing({})
    })
  }, [month])

  async function copyPrevious() {
    const prev = monthStart(new Date(ref.getFullYear(), ref.getMonth() - 1, 1))
    const { data } = await supabase.from('budgets').select('category_id, amount').eq('month', prev)
    if (!data?.length) return setCopyMsg('O mês anterior também não tem orçamento.')
    await supabase.from('budgets').upsert(data.map((b) => ({ ...b, month })), { onConflict: 'user_id,category_id,month' })
    const m: Record<string, number> = {}
    data.forEach((b) => (m[b.category_id] = Number(b.amount)))
    setBudgets(m)
  }

  async function commit(catId: string) {
    const text = editing[catId]
    if (text === undefined) return
    const amount = parseMoney(text || '0')
    if (!(amount >= 0)) return
    if (amount === 0) await supabase.from('budgets').delete().eq('month', month).eq('category_id', catId)
    else await supabase.from('budgets').upsert({ category_id: catId, month, amount }, { onConflict: 'user_id,category_id,month' })
    setBudgets((b) => ({ ...b, [catId]: amount }))
    setEditing(({ [catId]: _, ...rest }) => rest)
  }

  const spent = (catId: string) => items.filter((t) => t.type === 'despesa' && t.category_id === catId).reduce((s, t) => s + t.amount, 0)
  const expenseCats = categories.filter((c) => c.type === 'despesa')
  const totalBudget = Object.values(budgets).reduce((s, v) => s + v, 0)
  const totalSpent = expenseCats.filter((c) => budgets[c.id]).reduce((s, c) => s + spent(c.id), 0)
  const left = totalBudget - totalSpent

  return (
    <div className="page narrow-page">
      <PageHead title="Orçamento"><MonthPicker value={ref} onChange={setRef} /></PageHead>

      <section className="card">
        {totalBudget > 0 ? (
          <>
            <div className="budget-summary">
              <div>
                <small className="muted">{left >= 0 ? 'Disponível para gastar' : 'Acima do planejado'}</small><br />
                <strong className={`money ${left >= 0 ? '' : 'neg'}`} style={{ fontSize: '1.75rem' }}>{money(Math.abs(left))}</strong>
              </div>
              <div className="right small muted"><span className="money">{money(totalSpent)}</span><br />de <span className="money">{money(totalBudget)}</span></div>
            </div>
            <Progress value={totalSpent} max={totalBudget} />
          </>
        ) : (
          <EmptyState compact icon={ChartPie} title="Nenhum orçamento neste mês"
            text={copyMsg ?? 'Defina quanto pode gastar por categoria abaixo, ou reaproveite o mês anterior.'}
            action={<button className="btn soft sm" onClick={copyPrevious}><Copy size={15} /> Copiar do mês anterior</button>} />
        )}
      </section>

      <div className="section-label">Por categoria</div>
      <section className="card flush">
        {expenseCats.length === 0 && <SkeletonRows n={5} />}
        {expenseCats.map((c) => {
          const s = spent(c.id)
          const b = budgets[c.id] ?? 0
          const over = b > 0 && s > b
          return (
            <div key={c.id} className="budget-row">
              <div className="budget-line" style={{ marginBottom: b > 0 ? 10 : 0 }}>
                <CategoryChip category={c} />
                <div className="row-main">
                  <span className="row-title">{c.name}</span>
                  <span className="row-sub"><span className="money">{money(s)}</span> gastos</span>
                </div>
                <label className="budget-input">
                  <span className="sr-only">Limite para {c.name}</span>
                  <span aria-hidden="true">R$</span>
                  <input inputMode="decimal" placeholder="Limite" value={editing[c.id] ?? moneyText(b)}
                    onChange={(e) => setEditing({ ...editing, [c.id]: e.target.value })}
                    onBlur={() => commit(c.id)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
                </label>
              </div>
              {b > 0 && <>
                <Progress value={s} max={b} thin />
                <div className="between small" style={{ marginTop: 6 }}>
                  <span className="muted num">{Math.round((s / b) * 100)}% usado</span>
                  <span className={over ? 'neg' : 'muted'}>{over ? 'Passou ' : 'Resta '}<span className="money">{money(Math.abs(b - s))}</span></span>
                </div>
              </>}
            </div>
          )
        })}
      </section>
      <p className="hint"><Info size={14} /> Toque no valor à direita para definir o limite de cada categoria neste mês.</p>
    </div>
  )
}
