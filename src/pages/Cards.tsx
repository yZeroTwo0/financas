import { CreditCard as CardIcon, Plus, Wifi } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { dateBR, money } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { CreditCard, Transaction } from '../lib/types'
import { EmptyState, Modal, PageHead, Progress, deleteRow, moneyText, parseMoney, saveRow, useTable } from '../lib/ui'

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dayIn = (y: number, m: number, day: number) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()))

/** Datas de fechamento e vencimento das faturas aberta e anterior */
// eslint-disable-next-line react-refresh/only-export-components
export function invoiceWindows(card: CreditCard, today = new Date()) {
  let close = dayIn(today.getFullYear(), today.getMonth(), card.closing_day)
  if (today > close) close = dayIn(today.getFullYear(), today.getMonth() + 1, card.closing_day)
  const prevClose = dayIn(close.getFullYear(), close.getMonth() - 1, card.closing_day)
  const prevPrevClose = dayIn(close.getFullYear(), close.getMonth() - 2, card.closing_day)
  const due = (c: Date) => dayIn(c.getFullYear(), c.getMonth() + (card.due_day > card.closing_day ? 0 : 1), card.due_day)
  return {
    open: { from: iso(new Date(prevClose.getTime() + 864e5)), to: iso(close), due: iso(due(close)) },
    closed: { from: iso(new Date(prevPrevClose.getTime() + 864e5)), to: iso(prevClose), due: iso(due(prevClose)) },
  }
}

// gradientes discretos para diferenciar os cartões
const SKINS = [
  'linear-gradient(135deg, #1f2937, #0b1220)',
  'linear-gradient(135deg, #5b21b6, #2e1065)',
  'linear-gradient(135deg, #0f766e, #064e3b)',
  'linear-gradient(135deg, #1d4ed8, #172554)',
  'linear-gradient(135deg, #9f1239, #4c0519)',
]

type Draft = { id?: string; name: string; limit: string; closing_day: string; due_day: string }

export default function Cards() {
  const { rows: cards, loading, reload } = useTable<CreditCard>('credit_cards', 'name')
  const [txs, setTxs] = useState<Transaction[]>([])
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!cards.length) return
    const since = new Date(); since.setMonth(since.getMonth() - 3)
    supabase.from('transactions').select('*').not('card_id', 'is', null).gte('date', iso(since))
      .then(({ data }) => setTxs((data ?? []).map((t) => ({ ...t, amount: Number(t.amount) }))))
  }, [cards])

  const sum = (cardId: string, from: string, to: string) =>
    txs.filter((t) => t.card_id === cardId && t.date >= from && t.date <= to)
      .reduce((s, t) => s + (t.type === 'despesa' ? t.amount : -t.amount), 0)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!draft) return
    const err = await saveRow('credit_cards', draft.id, {
      name: draft.name.trim(), credit_limit: parseMoney(draft.limit || '0'),
      closing_day: Number(draft.closing_day), due_day: Number(draft.due_day),
    })
    if (err) return setError(err)
    setDraft(null); reload()
  }

  const newCard = () => { setError(null); setDraft({ name: '', limit: '', closing_day: '', due_day: '' }) }

  return (
    <div className="page">
      <PageHead title="Cartões" />
      {loading ? (
        <div className="cc-grid"><div className="sk" style={{ height: 150, borderRadius: 20 }} /></div>
      ) : cards.length === 0 ? (
        <div className="card">
          <EmptyState icon={CardIcon} title="Nenhum cartão cadastrado" text="Cadastre seus cartões para acompanhar faturas e limite. Depois, ao lançar uma despesa, escolha o cartão como forma de pagamento."
            action={<button className="btn primary" onClick={newCard}><Plus size={18} /> Adicionar cartão</button>} />
        </div>
      ) : (
        <div className="cc-grid">
          {cards.map((c, idx) => {
            const w = invoiceWindows(c)
            const open = sum(c.id, w.open.from, w.open.to)
            const closed = sum(c.id, w.closed.from, w.closed.to)
            const used = open + closed
            const limit = Number(c.credit_limit)
            return (
              <div key={c.id} className="cc-block">
                <button className="credit-card" style={{ backgroundImage: `radial-gradient(100% 120% at 100% 0%, rgba(255,255,255,.14), transparent 50%), ${SKINS[idx % SKINS.length]}` }}
                  onClick={() => { setError(null); setDraft({ id: c.id, name: c.name, limit: moneyText(limit), closing_day: String(c.closing_day), due_day: String(c.due_day) }) }}
                  aria-label={`Editar cartão ${c.name}`}>
                  <div className="cc-top"><span className="cc-name">{c.name}</span><Wifi size={20} style={{ transform: 'rotate(90deg)', opacity: 0.7 }} /></div>
                  <div className="cc-amount"><small>Fatura aberta</small><strong className="money">{money(open)}</strong></div>
                  <div className="cc-foot"><span>Fecha dia {c.closing_day}</span><span>Vence {dateBR(w.open.due).slice(0, 5)}</span></div>
                </button>
                <div className="card">
                  <div className="kv">
                    <div><small>Fatura fechada</small><strong className="money">{money(closed)}</strong><small>vence {dateBR(w.closed.due)}</small></div>
                    <div><small>Disponível</small><strong className="money">{limit > 0 ? money(Math.max(0, limit - used)) : '—'}</strong><small>{limit > 0 ? `de ${money(limit)}` : 'sem limite informado'}</small></div>
                  </div>
                  {limit > 0 && <>
                    <div className="between small muted" style={{ marginBottom: 6 }}><span>Limite usado (aprox.)</span><span className="money">{Math.round((used / limit) * 100)}%</span></div>
                    <Progress value={used} max={limit} />
                  </>}
                </div>
              </div>
            )
          })}
        </div>
      )}
      <button className="fab" onClick={newCard} aria-label="Novo cartão"><Plus size={26} strokeWidth={2.25} /></button>

      {draft && (
        <Modal title={draft.id ? 'Editar cartão' : 'Novo cartão'} onClose={() => setDraft(null)} onSubmit={save} error={error}
          onDelete={draft.id ? async () => { await deleteRow('credit_cards', draft.id!); setDraft(null); reload() } : undefined}>
          <label className="field"><span>Nome do cartão</span><input required placeholder="Ex.: Nubank" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <label className="field"><span>Limite (R$)</span><input inputMode="decimal" placeholder="0,00" value={draft.limit} onChange={(e) => setDraft({ ...draft, limit: e.target.value })} /></label>
          <div className="row2">
            <label className="field"><span>Dia do fechamento</span><input type="number" inputMode="numeric" min={1} max={31} required value={draft.closing_day} onChange={(e) => setDraft({ ...draft, closing_day: e.target.value })} /></label>
            <label className="field"><span>Dia do vencimento</span><input type="number" inputMode="numeric" min={1} max={31} required value={draft.due_day} onChange={(e) => setDraft({ ...draft, due_day: e.target.value })} /></label>
          </div>
        </Modal>
      )}
    </div>
  )
}
