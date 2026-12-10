import { CalendarDays, Pencil, PiggyBank, Plus, Target } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { dateBR, money } from '../lib/format'
import { IconChip } from '../lib/icons'
import { supabase } from '../lib/supabase'
import type { Goal } from '../lib/types'
import { AmountField, EmptyState, Modal, PageHead, Progress, deleteRow, moneyText, parseMoney, saveRow, useTable } from '../lib/ui'

type Draft = { id?: string; name: string; target: string; saved: string; deadline: string }
const COLORS = ['#0e9f6e', '#2563eb', '#8b5cf6', '#ec4899', '#f59e0b', '#0ea5e9']

export default function Goals() {
  const { rows, loading, reload } = useTable<Goal>('goals', 'created_at')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [deposit, setDeposit] = useState<{ goal: Goal; value: string } | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!draft) return
    const target = parseMoney(draft.target)
    if (!(target > 0)) return setError('Informe o valor da meta.')
    const err = await saveRow('goals', draft.id, { name: draft.name.trim(), target, saved: parseMoney(draft.saved || '0') || 0, deadline: draft.deadline || null })
    if (err) return setError(err)
    setDraft(null); reload()
  }

  async function addDeposit(e: FormEvent) {
    e.preventDefault()
    if (!deposit) return
    const v = parseMoney(deposit.value)
    if (!v) return setError('Informe um valor.')
    await supabase.from('goals').update({ saved: Number(deposit.goal.saved) + v }).eq('id', deposit.goal.id)
    setDeposit(null); reload()
  }

  const newGoal = () => { setError(null); setDraft({ name: '', target: '', saved: '', deadline: '' }) }

  return (
    <div className="page">
      <PageHead title="Metas" />
      {loading ? (
        <div className="goal-grid"><div className="sk" style={{ height: 170, borderRadius: 20 }} /><div className="sk" style={{ height: 170, borderRadius: 20 }} /></div>
      ) : rows.length === 0 ? (
        <div className="card">
          <EmptyState icon={Target} title="Nenhuma meta ainda" text="Crie uma meta, como reserva de emergência ou viagem, e acompanhe quanto já guardou."
            action={<button className="btn primary" onClick={newGoal}><Plus size={18} /> Criar meta</button>} />
        </div>
      ) : (
        <div className="goal-grid">
          {rows.map((g, idx) => {
            const saved = Number(g.saved), target = Number(g.target)
            const months = g.deadline ? monthsUntil(g.deadline) : 0
            const perMonth = months > 0 ? Math.max(0, target - saved) / months : 0
            const pct = Math.floor((saved / target) * 100)
            const color = COLORS[idx % COLORS.length]
            const done = saved >= target
            return (
              <section key={g.id} className="card">
                <div className="goal-head">
                  <IconChip icon={done ? Target : PiggyBank} color={color} size="lg" />
                  <div className="grow">
                    <h2 className="ellipsis">{g.name}</h2>
                    <span className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      <CalendarDays size={13} /> {g.deadline ? `Até ${dateBR(g.deadline)}` : 'Sem prazo'}
                    </span>
                  </div>
                  <button className="icon-btn" aria-label={`Editar meta ${g.name}`} onClick={() => { setError(null); setDraft({ id: g.id, name: g.name, target: moneyText(target), saved: moneyText(saved), deadline: g.deadline ?? '' }) }}><Pencil size={17} /></button>
                </div>
                <div className="goal-amounts">
                  <div><strong className="money">{money(saved)}</strong> <span className="small muted">de <span className="money">{money(target)}</span></span></div>
                  <span className={`badge ${done ? 'pos' : ''}`}>{pct}%</span>
                </div>
                <Progress value={saved} max={target} color={color} />
                <div className="between" style={{ marginTop: 14 }}>
                  <small className="muted">{done ? 'Meta alcançada' : perMonth ? <>Guardar <strong className="money" style={{ color: 'var(--text)' }}>{money(perMonth)}</strong>/mês</> : `Faltam ${money(Math.max(0, target - saved))}`}</small>
                  <button className="btn soft sm" onClick={() => { setError(null); setDeposit({ goal: g, value: '' }) }}><Plus size={15} strokeWidth={2.5} /> Guardar</button>
                </div>
              </section>
            )
          })}
        </div>
      )}
      <button className="fab" onClick={newGoal} aria-label="Nova meta"><Plus size={26} strokeWidth={2.25} /></button>

      {draft && (
        <Modal title={draft.id ? 'Editar meta' : 'Nova meta'} onClose={() => setDraft(null)} onSubmit={save} error={error}
          onDelete={draft.id ? async () => { await deleteRow('goals', draft.id!); setDraft(null); reload() } : undefined}>
          <AmountField label="Valor da meta" value={draft.target} onChange={(v) => setDraft({ ...draft, target: v })} autoFocus={!draft.id} />
          <label className="field"><span>Nome</span><input required placeholder="Ex.: Reserva de emergência" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <div className="row2">
            <label className="field"><span>Já guardado (R$)</span><input inputMode="decimal" placeholder="0,00" value={draft.saved} onChange={(e) => setDraft({ ...draft, saved: e.target.value })} /></label>
            <label className="field"><span>Prazo (opcional)</span><input type="date" value={draft.deadline} onChange={(e) => setDraft({ ...draft, deadline: e.target.value })} /></label>
          </div>
        </Modal>
      )}
      {deposit && (
        <Modal title={`Guardar em "${deposit.goal.name}"`} onClose={() => setDeposit(null)} onSubmit={addDeposit} error={error} submitLabel="Guardar">
          <AmountField label="Quanto guardar? Use negativo para retirar." value={deposit.value} onChange={(v) => setDeposit({ ...deposit, value: v })} autoFocus />
        </Modal>
      )}
    </div>
  )
}

function monthsUntil(isoDate: string) {
  const d = new Date(isoDate + 'T12:00:00'), n = new Date()
  return Math.max(0, (d.getFullYear() - n.getFullYear()) * 12 + d.getMonth() - n.getMonth())
}
