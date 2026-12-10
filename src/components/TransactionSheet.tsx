import { ArrowDownLeft, ArrowUpRight, CreditCard as CardIcon, Landmark, Minus, Plus, RefreshCw } from 'lucide-react'
import { createContext, useCallback, useContext, useState, type FormEvent, type ReactNode } from 'react'
import { notifyTxChanged, useLookups } from '../lib/data'
import { money, todayISO } from '../lib/format'
import { addMonths, friendlyError, splitCents, uuid } from '../lib/finance'
import { supabase } from '../lib/supabase'
import type { CreditCard, Transaction, TxType } from '../lib/types'
import { AmountField, CategoryPicker, Modal, Segmented, parseMoney, useTable } from '../lib/ui'

type Draft = Omit<Transaction, 'id' | 'source'> & { id?: string; source?: Transaction['source']; amountText: string }
const empty = (): Draft => ({ date: todayISO(), description: '', amount: 0, amountText: '', type: 'despesa', category_id: null, account_id: null, card_id: null })

const Ctx = createContext<(tx?: Transaction) => void>(() => {})
/** Abre o formulário de lançamento (novo ou edição) de qualquer tela */
// eslint-disable-next-line react-refresh/only-export-components
export const useTxSheet = () => useContext(Ctx)

export function TxSheetProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<Draft | null>(null)
  const open = useCallback((tx?: Transaction) => {
    setDraft(tx ? { ...tx, amountText: String(tx.amount).replace('.', ',') } : empty())
  }, [])
  return (
    <Ctx.Provider value={open}>
      {children}
      {draft && <TransactionSheet key={draft.id ?? 'new'} initial={draft} onClose={() => setDraft(null)} />}
    </Ctx.Provider>
  )
}

function TransactionSheet({ initial, onClose }: { initial: Draft; onClose: () => void }) {
  const [draft, setDraft] = useState(initial)
  const { categories, accounts } = useLookups()
  const { rows: cards } = useTable<CreditCard>('credit_cards', 'name')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [installments, setInstallments] = useState(1)
  const [mode, setMode] = useState<'total' | 'parcela'>('total')
  const [applyNext, setApplyNext] = useState(true)
  const isCard = draft.type === 'despesa' && !!draft.card_id
  const canSplit = isCard && !draft.id
  const isInstallment = !!draft.installment_group && (draft.installment_total ?? 1) > 1
  // Importado do banco: só a categoria pode mudar (o resto vem da sincronização)
  const fromBank = !!draft.id && draft.source === 'banco'

  async function save(e: FormEvent) {
    e.preventDefault()
    if (fromBank) {
      setSaving(true)
      const { error: err } = await supabase.from('transactions').update({ category_id: draft.category_id || null }).eq('id', draft.id!)
      setSaving(false)
      if (err) return setError(friendlyError(err))
      notifyTxChanged()
      return onClose()
    }
    const amount = parseMoney(draft.amountText)
    if (!(amount > 0)) return setError('Informe um valor maior que zero.')
    setSaving(true)
    const row = {
      date: draft.date, description: draft.description.trim(), amount, type: draft.type,
      category_id: draft.category_id || null,
      card_id: draft.card_id || null,
      account_id: draft.card_id ? null : draft.account_id || accounts[0]?.id || null,
    }
    let err
    if (draft.id) {
      ({ error: err } = await supabase.from('transactions').update(row).eq('id', draft.id))
      if (!err && isInstallment && applyNext) {
        ({ error: err } = await supabase.from('transactions')
          .update({ description: row.description, category_id: row.category_id, card_id: row.card_id, account_id: row.account_id })
          .eq('installment_group', draft.installment_group!).gt('installment_no', draft.installment_no ?? 0))
      }
    } else if (canSplit && installments > 1) {
      const parts = mode === 'total' ? splitCents(amount, installments) : Array(installments).fill(amount)
      const group = uuid()
      ;({ error: err } = await supabase.from('transactions').insert(parts.map((v, k) => ({
        ...row, amount: v, date: addMonths(draft.date, k), installment_group: group, installment_no: k + 1, installment_total: installments,
      }))))
    } else {
      ({ error: err } = await supabase.from('transactions').insert(row))
    }
    setSaving(false)
    if (err) return setError(friendlyError(err))
    notifyTxChanged()
    onClose()
  }

  async function removeFrom(fromNo: number | null) {
    if (!draft.id) return
    if (fromNo !== null && draft.installment_group) await supabase.from('transactions').delete().eq('installment_group', draft.installment_group).gte('installment_no', fromNo)
    else await supabase.from('transactions').delete().eq('id', draft.id)
    notifyTxChanged()
    onClose()
  }

  const cats = categories.filter((c) => c.type === draft.type)
  const payKey = draft.card_id ? 'card:' + draft.card_id : draft.account_id ?? accounts[0]?.id ?? ''

  return (
    <Modal title={draft.id ? 'Editar lançamento' : 'Novo lançamento'} onClose={onClose} onSubmit={save}
      onDelete={draft.id && !isInstallment && !fromBank ? () => removeFrom(null) : undefined}
      deleteOptions={isInstallment && !fromBank ? [{ label: 'Só esta', onClick: () => removeFrom(null) }, { label: 'Esta e as próximas', onClick: () => removeFrom(draft.installment_no ?? 1) }] : undefined}
      saving={saving} error={error}>
      {fromBank ? <>
        <div className="small muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <RefreshCw size={14} /> Importado do banco: valor, data e descrição vêm da sincronização. Você pode trocar a categoria.
        </div>
        <label className="field"><span>{draft.type === 'despesa' ? 'Despesa' : 'Receita'}{draft.installment_total ? ` · parcela ${draft.installment_no}/${draft.installment_total}` : ''}</span>
          <input disabled value={money(draft.amount)} />
        </label>
        <label className="field"><span>Descrição</span><input disabled value={draft.description} /></label>
        <label className="field"><span>Data</span><input type="date" disabled value={draft.date} /></label>
        <label className="field"><span>{draft.card_id ? 'Cartão' : 'Conta'}</span>
          <input disabled value={(draft.card_id ? cards.find((c) => c.id === draft.card_id)?.name : accounts.find((a) => a.id === draft.account_id)?.name) ?? ''} />
        </label>
        <CategoryPicker categories={cats} value={draft.category_id} onChange={(id) => setDraft({ ...draft, category_id: id })} />
      </> : <>
      <Segmented<TxType> size="lg" value={draft.type} onChange={(tp) => setDraft({ ...draft, type: tp, category_id: null, card_id: tp === 'receita' ? null : draft.card_id })}
        options={[
          { value: 'despesa', label: <><ArrowUpRight size={17} /> Despesa</>, className: 't-despesa' },
          { value: 'receita', label: <><ArrowDownLeft size={17} /> Receita</>, className: 't-receita' },
        ]} />

      <AmountField value={draft.amountText} onChange={(v) => setDraft({ ...draft, amountText: v })} tone={draft.type} autoFocus={!draft.id}
        label={isInstallment ? `Valor da parcela ${draft.installment_no}/${draft.installment_total}` : canSplit && installments > 1 ? (mode === 'total' ? 'Valor total da compra' : 'Valor de cada parcela') : 'Valor'} />

      <label className="field"><span>Descrição</span>
        <input required placeholder={draft.type === 'despesa' ? 'Ex.: Almoço, Uber, Conta de luz' : 'Ex.: Salário, Pix recebido'} value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
      </label>

      <CategoryPicker categories={cats} value={draft.category_id} onChange={(id) => setDraft({ ...draft, category_id: id })} />

      <label className="field"><span>Data</span>
        <input type="date" required value={draft.date} onChange={(e) => setDraft({ ...draft, date: e.target.value })} />
      </label>

      {(accounts.length > 1 || (draft.type === 'despesa' && cards.length > 0)) && (
        <div>
          <span className="field-label">{draft.type === 'despesa' ? 'Pago com' : 'Recebido em'}</span>
          <div className="pills">
            {accounts.map((a) => (
              <button type="button" key={a.id} className={`pill ${payKey === a.id ? 'on' : ''}`} onClick={() => setDraft({ ...draft, card_id: null, account_id: a.id })}>
                <Landmark size={16} /> {a.name}
              </button>
            ))}
            {draft.type === 'despesa' && cards.map((c) => (
              <button type="button" key={c.id} className={`pill ${payKey === 'card:' + c.id ? 'on' : ''}`} onClick={() => setDraft({ ...draft, card_id: c.id, account_id: null })}>
                <CardIcon size={16} /> {c.name}
              </button>
            ))}
          </div>
        </div>
      )}

      {canSplit && (
        <div className="inst-box">
          <div className="inst-row">
            <span className="field-label" style={{ margin: 0 }}>Parcelas</span>
            <div className="stepper">
              <button type="button" aria-label="Menos parcelas" onClick={() => setInstallments(Math.max(1, installments - 1))}><Minus size={16} /></button>
              <span>{installments === 1 ? 'À vista' : `${installments}x`}</span>
              <button type="button" aria-label="Mais parcelas" onClick={() => setInstallments(Math.min(24, installments + 1))}><Plus size={16} /></button>
            </div>
          </div>
          {installments > 1 && <>
            <Segmented<'total' | 'parcela'> value={mode} onChange={setMode}
              options={[{ value: 'total', label: 'Digitei o total' }, { value: 'parcela', label: 'Digitei a parcela' }]} />
            <span className="small muted">
              {(() => {
                const v = parseMoney(draft.amountText) || 0
                const per = mode === 'total' ? v / installments : v
                return <>{installments}x de <strong className="money" style={{ color: 'var(--text)' }}>{money(per)}</strong> · total <span className="money">{money(mode === 'total' ? v : v * installments)}</span>. Cada parcela cai na fatura do mês certo.</>
              })()}
            </span>
          </>}
        </div>
      )}

      {isInstallment && (
        <label className="check">
          <input type="checkbox" checked={applyNext} onChange={(e) => setApplyNext(e.target.checked)} />
          Aplicar descrição, categoria e cartão às próximas parcelas
        </label>
      )}
      </>}
    </Modal>
  )
}
