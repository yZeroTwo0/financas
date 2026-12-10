import { Check, CircleCheck, CreditCard as CardIcon, Layers, Pencil, Plus, ReceiptText, Wifi } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTxSheet } from '../components/TransactionSheet'
import { notifyTxChanged, useLookups } from '../lib/data'
import { dateBR, money, shortDate, todayISO } from '../lib/format'
import { friendlyError, payCardInvoice, useCards, type CardSummary } from '../lib/finance'
import { CategoryChip } from '../lib/icons'
import { supabase } from '../lib/supabase'
import type { Transaction } from '../lib/types'
import {
  AmountField, EmptyState, InstBadge, Modal, Notice, PageHead, Progress, Segmented, Sheet,
  deleteRow, moneyText, parseMoney, saveRow,
} from '../lib/ui'

// gradientes discretos para diferenciar os cartões
const SKINS = [
  'linear-gradient(135deg, #1f2937, #0b1220)',
  'linear-gradient(135deg, #5b21b6, #2e1065)',
  'linear-gradient(135deg, #0f766e, #064e3b)',
  'linear-gradient(135deg, #1d4ed8, #172554)',
  'linear-gradient(135deg, #9f1239, #4c0519)',
]
const skin = (i: number) => `radial-gradient(100% 120% at 100% 0%, rgba(255,255,255,.14), transparent 50%), ${SKINS[i % SKINS.length]}`

type Draft = { id?: string; name: string; limit: string; closing_day: string; due_day: string }

export default function Cards() {
  const { summaries, loading, paymentsOk, reload } = useCards()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [detail, setDetail] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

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
  const editCard = (s: CardSummary) => { setError(null); setDetail(null); setDraft({ id: s.card.id, name: s.card.name, limit: moneyText(s.limit), closing_day: String(s.card.closing_day), due_day: String(s.card.due_day) }) }
  const current = summaries.find((s) => s.card.id === detail)

  return (
    <div className="page">
      <PageHead title="Cartões" />
      {loading ? (
        <div className="cc-grid"><div className="sk" style={{ height: 150, borderRadius: 20 }} /></div>
      ) : summaries.length === 0 ? (
        <div className="card">
          <EmptyState icon={CardIcon} title="Nenhum cartão cadastrado" text="Cadastre seus cartões para acompanhar faturas, parcelas e limite. Depois, ao lançar uma despesa, escolha o cartão em “Pago com”."
            action={<button className="btn primary" onClick={newCard}><Plus size={18} /> Adicionar cartão</button>} />
        </div>
      ) : (
        <div className="cc-grid">
          {summaries.map((s, idx) => (
            <div key={s.card.id} className="cc-block">
              <button className="credit-card" style={{ backgroundImage: skin(idx) }} onClick={() => setDetail(s.card.id)} aria-label={`Ver faturas do cartão ${s.card.name}`}>
                <div className="cc-top"><span className="cc-name">{s.card.name}</span><Wifi size={20} style={{ transform: 'rotate(90deg)', opacity: 0.7 }} /></div>
                <div className="cc-amount"><small>Fatura aberta</small><strong className="money">{money(s.open)}</strong></div>
                <div className="cc-foot"><span>Fecha dia {s.card.closing_day}</span><span>Vence {dateBR(s.w.open.due).slice(0, 5)}</span></div>
              </button>
              <div className="card">
                <div className="kv">
                  <div>
                    <small>Fatura fechada</small>
                    <strong className="money">{money(s.closed)}</strong>
                    <small>{s.closedPaid ? <span className="badge pos"><Check size={11} /> Paga</span> : s.closed > 0 ? `vence ${dateBR(s.w.closed.due)}` : 'nada a pagar'}</small>
                  </div>
                  <div>
                    <small>Disponível</small>
                    <strong className="money">{s.limit > 0 ? money(s.available) : '—'}</strong>
                    <small>{s.limit > 0 ? `de ${money(s.limit)}` : 'sem limite informado'}</small>
                  </div>
                </div>
                {s.future > 0 && (
                  <div className="between small" style={{ marginBottom: 12 }}>
                    <span className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Layers size={14} /> Parcelas futuras</span>
                    <strong className="money">{money(s.future)}</strong>
                  </div>
                )}
                {s.limit > 0 && <>
                  <div className="between small muted" style={{ marginBottom: 6 }}><span>Limite usado</span><span className="money">{Math.round((s.used / s.limit) * 100)}%</span></div>
                  <Progress value={s.used} max={s.limit} />
                </>}
                <div className="cc-actions">
                  <button className="btn sm" onClick={() => setDetail(s.card.id)}><ReceiptText size={15} /> Ver faturas</button>
                  {!s.closedPaid && s.closed > 0 && <PayButton s={s} disabled={!paymentsOk} />}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
      {!paymentsOk && summaries.length > 0 && <div style={{ marginTop: 14 }}><Notice>Para marcar faturas como pagas, falta atualizar o banco de dados: rode o arquivo 002_parcelas_emprestimos.sql no SQL Editor do Supabase.</Notice></div>}

      <button className="fab" onClick={newCard} aria-label="Novo cartão"><Plus size={26} strokeWidth={2.25} /></button>

      {current && <InvoiceSheet s={current} onClose={() => setDetail(null)} onEdit={() => editCard(current)} paymentsOk={paymentsOk} />}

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

function PayButton({ s, disabled, block }: { s: CardSummary; disabled?: boolean; block?: boolean }) {
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  return (
    <>
      <button className={`btn ${block ? 'primary' : 'soft sm'}`} style={block ? { width: '100%' } : undefined} disabled={busy || disabled}
        onClick={async () => { setBusy(true); setErr(await payCardInvoice(s)); setBusy(false) }}>
        <Check size={16} strokeWidth={2.5} /> {busy ? 'Salvando…' : `Pagar fatura de ${money(s.closed)}`}
      </button>
      {err && <Notice kind="error">{err}</Notice>}
    </>
  )
}

type Which = 'fechada' | 'aberta' | 'futuras'

/** Detalhe das faturas: itens da fechada, da aberta e parcelas futuras */
function InvoiceSheet({ s, onClose, onEdit, paymentsOk }: { s: CardSummary; onClose: () => void; onEdit: () => void; paymentsOk: boolean }) {
  const [which, setWhich] = useState<Which>('aberta')
  const [seed, setSeed] = useState(false)
  const { categories } = useLookups()
  const openTx = useTxSheet()
  const catOf = (id: string | null) => categories.find((c) => c.id === id)

  const items = which === 'aberta' ? s.openItems : which === 'fechada' ? s.closedItems : s.futureItems
  const total = which === 'aberta' ? s.open : which === 'fechada' ? s.closed : s.future
  const sub = which === 'aberta' ? `Fecha ${dateBR(s.w.open.to)} · vence ${dateBR(s.w.open.due)}`
    : which === 'fechada' ? `Fechou ${dateBR(s.w.closed.to)} · vence ${dateBR(s.w.closed.due)}`
    : 'Parcelas que vão cair nas próximas faturas'

  return (
    <>
      <Sheet title={s.card.name} onClose={onClose}>
        <Segmented<Which> value={which} onChange={setWhich} options={[
          { value: 'fechada', label: 'Fechada' }, { value: 'aberta', label: 'Aberta' }, { value: 'futuras', label: 'Futuras' },
        ]} />
        <div className="inv-head">
          <div>
            <small className="muted">{which === 'futuras' ? 'Total parcelado' : `Fatura ${which}`}</small><br />
            <strong className="money">{money(total)}</strong>
          </div>
          {which === 'fechada' && s.closedPaid && <span className="badge pos"><CircleCheck size={12} /> Paga</span>}
        </div>
        <p className="small muted" style={{ marginTop: -8, marginBottom: 14 }}>{sub}</p>
        {which === 'fechada' && !s.closedPaid && s.closed > 0 && <div style={{ marginBottom: 14 }}><PayButton s={s} block disabled={!paymentsOk} /></div>}

        <div className="card flush">
          {items.length === 0 ? (
            <EmptyState compact icon={ReceiptText} title="Nenhum item" text={which === 'futuras' ? 'Compras parceladas aparecem aqui.' : 'Nada lançado nesta fatura.'} />
          ) : [...items].sort((a, b) => b.date.localeCompare(a.date)).map((t: Transaction) => {
            const c = catOf(t.category_id)
            return (
              <button key={t.id} className="row" onClick={() => openTx(t)}>
                <CategoryChip category={c} size="sm" />
                <div className="row-main">
                  <span className="row-title">{t.description}</span>
                  <span className="row-sub"><InstBadge t={t} />{c?.name ?? 'Sem categoria'}<span className="dot-sep" />{shortDate(t.date)}</span>
                </div>
                <span className={`row-amount money ${t.type === 'receita' ? 'pos' : ''}`}>{t.type === 'receita' ? '−' : ''}{money(t.amount)}</span>
              </button>
            )
          })}
        </div>

        <div className="cc-actions" style={{ marginBottom: 8 }}>
          <button className="btn sm" onClick={() => setSeed(true)}><Plus size={15} /> Lançar saldo de fatura</button>
          <button className="btn sm" onClick={onEdit}><Pencil size={15} /> Editar cartão</button>
        </div>
      </Sheet>
      {seed && <SeedSheet s={s} onClose={() => setSeed(false)} />}
    </>
  )
}

/** Lança de uma vez o valor de uma fatura que já existia antes do app */
function SeedSheet({ s, onClose }: { s: CardSummary; onClose: () => void }) {
  const { categories } = useLookups()
  const [amount, setAmount] = useState('')
  const [which, setWhich] = useState<'aberta' | 'fechada'>(s.closed > 0 || s.closedPaid ? 'aberta' : 'fechada')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)

  async function save(e: FormEvent) {
    e.preventDefault()
    const v = parseMoney(amount)
    if (!(v > 0)) return setError('Informe um valor maior que zero.')
    const today = todayISO()
    const date = which === 'fechada' ? s.w.closed.to : today < s.w.open.from ? s.w.open.from : today > s.w.open.to ? s.w.open.to : today
    const outros = categories.find((c) => c.type === 'despesa' && c.name.toLowerCase() === 'outros')
    setSaving(true)
    const { error } = await supabase.from('transactions').insert({
      date, description: which === 'fechada' ? 'Fatura anterior' : 'Saldo da fatura atual', amount: v, type: 'despesa',
      category_id: outros?.id ?? null, card_id: s.card.id, account_id: null,
    })
    setSaving(false)
    if (error) return setError(friendlyError(error))
    notifyTxChanged()
    onClose()
  }

  return (
    <Modal title="Lançar saldo de fatura" onClose={onClose} onSubmit={save} error={error} saving={saving} submitLabel="Lançar">
      <p className="small muted" style={{ marginBottom: 14 }}>Use para registrar de uma vez o que você já devia no cartão antes de usar o app, sem precisar lançar compra por compra.</p>
      <Segmented<'aberta' | 'fechada'> value={which} onChange={setWhich} options={[
        { value: 'aberta', label: `Aberta · ${shortDate(s.w.open.due)}` }, { value: 'fechada', label: `Fechada · ${shortDate(s.w.closed.due)}` },
      ]} />
      <AmountField value={amount} onChange={setAmount} tone="despesa" autoFocus />
    </Modal>
  )
}
