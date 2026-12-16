import { CalendarClock, Check, Database, HandCoins, Pencil, Plus } from 'lucide-react'
import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { TX_CHANGED, useLookups } from '../lib/data'
import { dateBR, money, todayISO } from '../lib/format'
import { addMonths, friendlyError, isSchemaMissing, payBill } from '../lib/finance'
import { IconChip } from '../lib/icons'
import { supabase } from '../lib/supabase'
import type { Bill, Loan } from '../lib/types'
import { AmountField, EmptyState, Modal, Notice, PageHead, Progress, moneyText, parseMoney } from '../lib/ui'

type Draft = {
  id?: string; name: string; lender: string; principal: string; installment: string
  total: string; paid: string; nextDue: string; rate: string
}

/** Empréstimos + parcelas pendentes (que ficam em Contas a pagar) */
// eslint-disable-next-line react-refresh/only-export-components
export function useLoans() {
  const [loans, setLoans] = useState<Loan[]>([])
  const [bills, setBills] = useState<Bill[]>([])
  const [missing, setMissing] = useState(false)
  const [loading, setLoading] = useState(true)
  const load = useCallback(async () => {
    const { data, error } = await supabase.from('loans').select('*').order('first_due_date', { ascending: false }).order('created_at', { ascending: false })
    if (isSchemaMissing(error)) { setMissing(true); setLoading(false); return }
    setLoans(((data ?? []) as Loan[]).map((l) => ({ ...l, installment_amount: Number(l.installment_amount), principal: l.principal == null ? null : Number(l.principal) })))
    const { data: b } = await supabase.from('bills').select('*').not('loan_id', 'is', null).is('paid_at', null).order('due_date')
    setBills((b ?? []) as Bill[])
    setLoading(false)
  }, [])
  useEffect(() => { load() }, [load])
  useEffect(() => {
    const on = () => { load() }
    window.addEventListener(TX_CHANGED, on)
    return () => window.removeEventListener(TX_CHANGED, on)
  }, [load])
  return { loans, bills, missing, loading, reload: load }
}

export const loanRemaining = (l: Loan) => Math.max(0, l.installments_total - l.installments_paid) * l.installment_amount

export default function Loans() {
  const { loans, bills, missing, loading, reload } = useLoans()
  const { accounts } = useLookups()
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [paying, setPaying] = useState<string | null>(null)

  const totalRemaining = loans.reduce((s, l) => s + loanRemaining(l), 0)
  const monthly = loans.filter((l) => l.installments_paid < l.installments_total).reduce((s, l) => s + l.installment_amount, 0)

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!draft) return
    const installment = parseMoney(draft.installment)
    const total = Number(draft.total), paid = Number(draft.paid || 0)
    if (!(installment > 0)) return setError('Informe o valor da parcela.')
    if (!(total > 0) || paid < 0 || paid > total) return setError('Confira o número de parcelas.')
    setSaving(true)
    const base = {
      name: draft.name.trim(), lender: draft.lender.trim() || null,
      principal: draft.principal ? parseMoney(draft.principal) : null,
      interest_rate_monthly: draft.rate ? parseMoney(draft.rate) : null,
      installment_amount: installment,
    }
    if (draft.id) {
      const { error } = await supabase.from('loans').update(base).eq('id', draft.id)
      if (!error) await supabase.from('bills').update({ amount: installment }).eq('loan_id', draft.id).is('paid_at', null)
      setSaving(false)
      if (error) return setError(friendlyError(error))
    } else {
      // primeira parcela = próxima parcela menos as que já foram pagas
      const first = addMonths(draft.nextDue, -paid)
      const { data, error } = await supabase.from('loans').insert({ ...base, installments_total: total, installments_paid: paid, first_due_date: first }).select().single()
      if (error || !data) { setSaving(false); return setError(friendlyError(error)) }
      const rows = []
      for (let k = paid + 1; k <= total; k++) {
        rows.push({ description: `${base.name} (${k}/${total})`, amount: installment, due_date: addMonths(first, k - 1), recurrence: 'nenhuma', category_id: null, loan_id: data.id })
      }
      const r = rows.length ? await supabase.from('bills').insert(rows) : { error: null }
      setSaving(false)
      if (r.error) return setError(friendlyError(r.error))
    }
    setDraft(null); reload()
  }

  async function remove(id: string) {
    await supabase.from('loans').delete().eq('id', id) // as parcelas pendentes saem junto
    setDraft(null); reload()
  }

  const newLoan = () => { setError(null); setDraft({ name: '', lender: '', principal: '', installment: '', total: '', paid: '0', nextDue: todayISO(), rate: '' }) }

  return (
    <div className="page">
      <PageHead title="Empréstimos" />

      {missing ? (
        <div className="card">
          <EmptyState icon={Database} title="Falta atualizar o banco de dados"
            text="Para usar empréstimos, abra o Supabase, vá em SQL Editor e rode o arquivo 002_parcelas_emprestimos.sql. Depois é só recarregar esta página." />
        </div>
      ) : loading ? (
        <div className="loan-grid"><div className="sk" style={{ height: 200, borderRadius: 20 }} /></div>
      ) : loans.length === 0 ? (
        <div className="card">
          <EmptyState icon={HandCoins} title="Nenhum empréstimo cadastrado"
            text="Cadastre empréstimos e financiamentos. As parcelas entram sozinhas em Contas a pagar, com aviso de vencimento."
            action={<button className="btn primary" onClick={newLoan}><Plus size={18} /> Adicionar empréstimo</button>} />
        </div>
      ) : (
        <>
          <div className="stats" style={{ marginBottom: 14 }}>
            <div className="stat">
              <span className="stat-label"><IconChip icon={HandCoins} color="#f97316" size="sm" /> Saldo devedor</span>
              <span className="stat-value money">{money(totalRemaining)}</span>
            </div>
            <div className="stat">
              <span className="stat-label"><IconChip icon={CalendarClock} color="var(--warn)" size="sm" /> Parcelas por mês</span>
              <span className="stat-value money">{money(monthly)}</span>
            </div>
          </div>
          <div className="loan-grid">
            {loans.map((l) => {
              const next = bills.find((b) => b.loan_id === l.id)
              const done = l.installments_paid >= l.installments_total
              return (
                <section key={l.id} className="card">
                  <div className="goal-head">
                    <IconChip icon={HandCoins} color="#f97316" size="lg" />
                    <div className="grow">
                      <h2 className="ellipsis">{l.name}</h2>
                      <span className="small muted">{l.lender || 'Empréstimo'}{l.interest_rate_monthly ? ` · ${String(l.interest_rate_monthly).replace('.', ',')}% a.m.` : ''}</span>
                    </div>
                    <button className="icon-btn" aria-label={`Editar ${l.name}`} onClick={() => {
                      setError(null)
                      setDraft({ id: l.id, name: l.name, lender: l.lender ?? '', principal: moneyText(l.principal), installment: moneyText(l.installment_amount), total: String(l.installments_total), paid: String(l.installments_paid), nextDue: next?.due_date ?? todayISO(), rate: moneyText(l.interest_rate_monthly) })
                    }}><Pencil size={17} /></button>
                  </div>
                  <div className="goal-amounts">
                    <div><small className="muted">Falta pagar</small><br /><strong className="money">{money(loanRemaining(l))}</strong></div>
                    <span className={`badge ${done ? 'pos' : ''}`}>{l.installments_paid}/{l.installments_total} pagas</span>
                  </div>
                  <Progress value={l.installments_paid} max={l.installments_total} color="#f97316" />
                  <div className="kv" style={{ marginTop: 14, marginBottom: 0 }}>
                    <div><small>Parcela</small><strong className="money">{money(l.installment_amount)}</strong></div>
                    <div><small>Já pago</small><strong className="money">{money(l.installments_paid * l.installment_amount)}</strong></div>
                  </div>
                  {next && (
                    <div className="between" style={{ marginTop: 14 }}>
                      <small className="muted">Próxima parcela: <strong style={{ color: 'var(--text)' }}>{dateBR(next.due_date)}</strong></small>
                      <button className="btn soft sm" disabled={paying === next.id} onClick={async () => { setPaying(next.id); await payBill(next, accounts[0]?.id ?? null); await reload(); setPaying(null) }}>
                        <Check size={15} strokeWidth={2.5} /> Pagar parcela
                      </button>
                    </div>
                  )}
                  {done && <p className="small pos" style={{ marginTop: 12 }}>Empréstimo quitado.</p>}
                </section>
              )
            })}
          </div>
        </>
      )}

      {!missing && <button className="fab" onClick={newLoan} aria-label="Novo empréstimo"><Plus size={26} strokeWidth={2.25} /></button>}

      {draft && (
        <Modal title={draft.id ? 'Editar empréstimo' : 'Novo empréstimo'} onClose={() => setDraft(null)} onSubmit={save} error={error} saving={saving}
          onDelete={draft.id ? () => remove(draft.id!) : undefined}>
          <AmountField label="Valor da parcela" value={draft.installment} onChange={(v) => setDraft({ ...draft, installment: v })} tone="despesa" autoFocus={!draft.id} />
          <label className="field"><span>Nome</span><input required placeholder="Ex.: Empréstimo pessoal" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <div className="row2">
            <label className="field"><span>Banco / credor</span><input placeholder="Ex.: Nubank" value={draft.lender} onChange={(e) => setDraft({ ...draft, lender: e.target.value })} /></label>
            <label className="field"><span>Valor pego (opcional)</span><input inputMode="decimal" placeholder="0,00" value={draft.principal} onChange={(e) => setDraft({ ...draft, principal: e.target.value })} /></label>
          </div>
          {!draft.id && <>
            <div className="row2">
              <label className="field"><span>Total de parcelas</span><input type="number" inputMode="numeric" min={1} max={480} required placeholder="Ex.: 24" value={draft.total} onChange={(e) => setDraft({ ...draft, total: e.target.value })} /></label>
              <label className="field"><span>Já pagas</span><input type="number" inputMode="numeric" min={0} value={draft.paid} onChange={(e) => setDraft({ ...draft, paid: e.target.value })} /></label>
            </div>
            <label className="field"><span>Vencimento da próxima parcela</span><input type="date" required value={draft.nextDue} onChange={(e) => setDraft({ ...draft, nextDue: e.target.value })} /></label>
          </>}
          <label className="field"><span>Juros ao mês (%, opcional)</span><input inputMode="decimal" placeholder="Ex.: 1,99" value={draft.rate} onChange={(e) => setDraft({ ...draft, rate: e.target.value })} /></label>
          {!draft.id && <Notice kind="ok">As parcelas que faltam entram em Contas a pagar. Ao pagar cada uma, ela vira despesa e o empréstimo avança.</Notice>}
          {draft.id && <p className="small muted">Mudar o valor da parcela atualiza as parcelas que ainda não foram pagas. Excluir o empréstimo remove também as parcelas pendentes.</p>}
        </Modal>
      )}
    </div>
  )
}
