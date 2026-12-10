import { ArrowDownLeft, ArrowUpRight, CreditCard as CardIcon, Landmark } from 'lucide-react'
import { createContext, useCallback, useContext, useState, type FormEvent, type ReactNode } from 'react'
import { notifyTxChanged, useLookups } from '../lib/data'
import { todayISO } from '../lib/format'
import { supabase } from '../lib/supabase'
import type { CreditCard, Transaction, TxType } from '../lib/types'
import { AmountField, CategoryPicker, Modal, Segmented, parseMoney, useTable } from '../lib/ui'

type Draft = Omit<Transaction, 'id' | 'source'> & { id?: string; amountText: string }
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

  async function save(e: FormEvent) {
    e.preventDefault()
    const amount = parseMoney(draft.amountText)
    if (!(amount > 0)) return setError('Informe um valor maior que zero.')
    setSaving(true)
    const row = {
      date: draft.date, description: draft.description.trim(), amount, type: draft.type,
      category_id: draft.category_id || null,
      card_id: draft.card_id || null,
      account_id: draft.card_id ? null : draft.account_id || accounts[0]?.id || null,
    }
    const { error } = draft.id
      ? await supabase.from('transactions').update(row).eq('id', draft.id)
      : await supabase.from('transactions').insert(row)
    setSaving(false)
    if (error) return setError(error.message)
    notifyTxChanged()
    onClose()
  }

  async function remove() {
    if (!draft.id) return
    await supabase.from('transactions').delete().eq('id', draft.id)
    notifyTxChanged()
    onClose()
  }

  const cats = categories.filter((c) => c.type === draft.type)
  const payKey = draft.card_id ? 'card:' + draft.card_id : draft.account_id ?? accounts[0]?.id ?? ''

  return (
    <Modal title={draft.id ? 'Editar lançamento' : 'Novo lançamento'} onClose={onClose} onSubmit={save}
      onDelete={draft.id ? remove : undefined} saving={saving} error={error}>
      <Segmented<TxType> size="lg" value={draft.type} onChange={(tp) => setDraft({ ...draft, type: tp, category_id: null, card_id: tp === 'receita' ? null : draft.card_id })}
        options={[
          { value: 'despesa', label: <><ArrowUpRight size={17} /> Despesa</>, className: 't-despesa' },
          { value: 'receita', label: <><ArrowDownLeft size={17} /> Receita</>, className: 't-receita' },
        ]} />

      <AmountField value={draft.amountText} onChange={(v) => setDraft({ ...draft, amountText: v })} tone={draft.type} autoFocus={!draft.id} />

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
    </Modal>
  )
}
