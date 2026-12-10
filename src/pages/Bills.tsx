import { AlertTriangle, CalendarCheck, CalendarClock, Check, CircleCheck, Info, Plus, Repeat } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { notifyTxChanged, useLookups } from '../lib/data'
import { dateBR, daysUntil, money, shortDate, todayISO } from '../lib/format'
import { CategoryChip, IconChip } from '../lib/icons'
import { supabase } from '../lib/supabase'
import type { Bill } from '../lib/types'
import { AmountField, CategoryPicker, EmptyState, Modal, PageHead, Segmented, SkeletonRows, deleteRow, moneyText, parseMoney, saveRow, useTable } from '../lib/ui'

type Draft = { id?: string; description: string; amount: string; due_date: string; recurrence: Bill['recurrence']; category_id: string }

const addPeriod = (isoDate: string, rec: Bill['recurrence']) => {
  const [y, m, d] = isoDate.split('-').map(Number)
  const ny = rec === 'anual' ? y + 1 : y
  const nm = rec === 'mensal' ? m : m - 1 // m é 1..12; Date usa 0..11
  const last = new Date(ny, nm + 1, 0).getDate()
  const dt = new Date(ny, nm, Math.min(d, last))
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
}

const REC_LABEL: Record<Bill['recurrence'], string> = { nenhuma: 'Não repete', mensal: 'Mensal', anual: 'Anual' }

export default function Bills() {
  const { rows, loading, reload } = useTable<Bill>('bills', 'due_date')
  const { categories, accounts } = useLookups()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [showPaid, setShowPaid] = useState(false)
  const [paying, setPaying] = useState<string | null>(null)
  const today = todayISO()

  const pending = rows.filter((b) => !b.paid_at)
  const overdue = pending.filter((b) => b.due_date < today)
  const next7 = pending.filter((b) => b.due_date >= today && b.due_date <= addDays(today, 7))
  const list = showPaid ? rows.filter((b) => b.paid_at).reverse() : pending
  const catOf = (id: string | null) => categories.find((c) => c.id === id)

  async function pay(b: Bill) {
    setPaying(b.id)
    const paid = todayISO()
    await supabase.from('bills').update({ paid_at: paid }).eq('id', b.id)
    await supabase.from('transactions').insert({ date: paid, description: b.description, amount: b.amount, type: 'despesa', category_id: b.category_id, account_id: accounts[0]?.id ?? null })
    if (b.recurrence !== 'nenhuma') {
      await supabase.from('bills').insert({ description: b.description, amount: b.amount, due_date: addPeriod(b.due_date, b.recurrence), recurrence: b.recurrence, category_id: b.category_id })
    }
    notifyTxChanged()
    await reload()
    setPaying(null)
  }

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!draft) return
    const amount = parseMoney(draft.amount)
    if (!(amount > 0)) return setError('Informe um valor maior que zero.')
    const err = await saveRow('bills', draft.id, { description: draft.description.trim(), amount, due_date: draft.due_date, recurrence: draft.recurrence, category_id: draft.category_id || null })
    if (err) return setError(err)
    setDraft(null); reload()
  }

  const newBill = () => { setError(null); setDraft({ description: '', amount: '', due_date: today, recurrence: 'mensal', category_id: '' }) }

  return (
    <div className="page narrow-page">
      <PageHead title="Contas a pagar">
        <Segmented<'pend' | 'paid'> value={showPaid ? 'paid' : 'pend'} onChange={(v) => setShowPaid(v === 'paid')}
          options={[{ value: 'pend', label: 'A pagar' }, { value: 'paid', label: 'Pagas' }]} />
      </PageHead>

      {!showPaid && pending.length > 0 && (
        <div className="stats" style={{ marginBottom: 18 }}>
          <div className="stat">
            <span className="stat-label"><IconChip icon={AlertTriangle} color={overdue.length ? 'var(--neg)' : '#98a2b3'} size="sm" /> Atrasadas</span>
            <span className={`stat-value money ${overdue.length ? 'neg' : ''}`}>{money(sum(overdue))}</span>
          </div>
          <div className="stat">
            <span className="stat-label"><IconChip icon={CalendarClock} color="var(--warn)" size="sm" /> Próximos 7 dias</span>
            <span className="stat-value money">{money(sum(next7))}</span>
          </div>
        </div>
      )}

      <section className="card flush">
        {loading ? <SkeletonRows n={4} /> : list.length === 0 ? (
          showPaid
            ? <EmptyState icon={CircleCheck} title="Nenhuma conta paga ainda" text="As contas marcadas como pagas aparecem aqui." />
            : <EmptyState icon={CalendarCheck} title="Nenhuma conta pendente" text="Cadastre aluguel, luz, internet e receba lembretes do vencimento."
                action={<button className="btn primary" onClick={newBill}><Plus size={18} /> Nova conta</button>} />
        ) : list.map((b) => {
          const d = daysUntil(b.due_date)
          const late = !b.paid_at && d < 0
          return (
            <div key={b.id} className="row" style={{ cursor: 'default' }}>
              <button className="row" style={{ padding: 0, minHeight: 0, flex: 1, minWidth: 0 }} onClick={() => { setError(null); setDraft({ id: b.id, description: b.description, amount: moneyText(Number(b.amount)), due_date: b.due_date, recurrence: b.recurrence, category_id: b.category_id ?? '' }) }}>
                <CategoryChip category={catOf(b.category_id)} />
                <div className="row-main">
                  <span className="row-title">{b.description}</span>
                  <span className="row-sub">
                    {b.paid_at ? <>Paga em {dateBR(b.paid_at)}</>
                      : late ? <span className="badge neg">Venceu {shortDate(b.due_date)}</span>
                      : d === 0 ? <span className="badge warn">Vence hoje</span>
                      : d <= 7 ? <span className="badge warn">Vence {shortDate(b.due_date)}</span>
                      : <>Vence {shortDate(b.due_date)}</>}
                    {b.recurrence !== 'nenhuma' && <span title={REC_LABEL[b.recurrence]} style={{ display: 'inline-flex' }}><Repeat size={13} aria-label={REC_LABEL[b.recurrence]} /></span>}
                  </span>
                </div>
                <span className="row-amount money">{money(b.amount)}</span>
              </button>
              {!b.paid_at && (
                <button className="btn soft sm pay-btn" onClick={() => pay(b)} disabled={paying === b.id} aria-label={`Marcar ${b.description} como paga`} title="Marcar como paga">
                  <Check size={16} strokeWidth={2.5} /> <span>Pagar</span>
                </button>
              )}
            </div>
          )
        })}
      </section>
      <p className="hint"><Info size={14} /> Ao marcar como paga, a despesa entra nos lançamentos e, se for recorrente, a próxima já é criada.</p>

      <button className="fab" onClick={newBill} aria-label="Nova conta"><Plus size={26} strokeWidth={2.25} /></button>

      {draft && (
        <Modal title={draft.id ? 'Editar conta' : 'Nova conta a pagar'} onClose={() => setDraft(null)} onSubmit={save} error={error}
          onDelete={draft.id ? async () => { await deleteRow('bills', draft.id!); setDraft(null); reload() } : undefined}>
          <AmountField value={draft.amount} onChange={(v) => setDraft({ ...draft, amount: v })} tone="despesa" autoFocus={!draft.id} />
          <label className="field"><span>Descrição</span><input required placeholder="Ex.: Aluguel" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} /></label>
          <label className="field"><span>Vencimento</span><input type="date" required value={draft.due_date} onChange={(e) => setDraft({ ...draft, due_date: e.target.value })} /></label>
          <span className="field-label">Repetir</span>
          <div style={{ marginBottom: 14 }}>
            <Segmented<Bill['recurrence']> value={draft.recurrence} onChange={(v) => setDraft({ ...draft, recurrence: v })}
              options={[{ value: 'nenhuma', label: 'Não repete' }, { value: 'mensal', label: 'Todo mês' }, { value: 'anual', label: 'Todo ano' }]} />
          </div>
          <CategoryPicker categories={categories.filter((c) => c.type === 'despesa')} value={draft.category_id || null} onChange={(id) => setDraft({ ...draft, category_id: id ?? '' })} />
        </Modal>
      )}
    </div>
  )
}

const sum = (bs: Bill[]) => bs.reduce((s, b) => s + Number(b.amount), 0)
function addDays(isoDate: string, n: number) {
  const d = new Date(isoDate + 'T12:00:00'); d.setDate(d.getDate() + n)
  return d.toISOString().slice(0, 10)
}
