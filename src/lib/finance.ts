import { useCallback, useEffect, useMemo, useState } from 'react'
import { TX_CHANGED, notifyTxChanged } from './data'
import { todayISO } from './format'
import { supabase } from './supabase'
import type { Bill, CardPayment, CreditCard, Transaction } from './types'

/* ---------------------------------------------------------------
   Utilidades
   --------------------------------------------------------------- */
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dayIn = (y: number, m: number, day: number) => new Date(y, m, Math.min(day, new Date(y, m + 1, 0).getDate()))

/** Soma n meses a uma data ISO, mantendo o dia (ou o último dia do mês) */
export function addMonths(isoDate: string, n: number) {
  const [y, m, d] = isoDate.split('-').map(Number)
  return iso(dayIn(y, m - 1 + n, d))
}

/** UUID v4 (crypto.randomUUID só existe em HTTPS/localhost) */
export function uuid() {
  const c = globalThis.crypto as Crypto & { randomUUID?: () => string }
  if (typeof c.randomUUID === 'function') return c.randomUUID()
  const b = c.getRandomValues(new Uint8Array(16))
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** Divide um total em n parcelas em centavos; a sobra vai na primeira */
export function splitCents(total: number, n: number) {
  const cents = Math.round(total * 100)
  const base = Math.floor(cents / n)
  return Array.from({ length: n }, (_, i) => (base + (i === 0 ? cents - base * n : 0)) / 100)
}

/* ---------------------------------------------------------------
   Banco desatualizado (migração 002 ainda não rodada)
   --------------------------------------------------------------- */
export const MIGRATION_FILE = 'supabase/migrations/002_parcelas_emprestimos.sql'
export const MIGRATION_MSG = 'Falta atualizar o banco de dados para usar este recurso. No Supabase, abra o SQL Editor e rode o arquivo 002_parcelas_emprestimos.sql.'

export function isSchemaMissing(err: { code?: string; message?: string } | null | undefined) {
  if (!err) return false
  return ['42P01', '42703', 'PGRST204', 'PGRST205', 'PGRST200'].includes(err.code ?? '') ||
    /does not exist|schema cache|Could not find/i.test(err.message ?? '')
}
export const friendlyError = (err: { code?: string; message?: string } | null | undefined) =>
  !err ? null : isSchemaMissing(err) ? MIGRATION_MSG : err.message ?? 'Erro ao salvar.'

/* ---------------------------------------------------------------
   Cartões e faturas
   --------------------------------------------------------------- */

/** Datas de fechamento e vencimento das faturas aberta e anterior */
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

export interface CardSummary {
  card: CreditCard
  w: ReturnType<typeof invoiceWindows>
  open: number; closed: number; future: number
  closedPaid: boolean
  limit: number; used: number; available: number
  openItems: Transaction[]; closedItems: Transaction[]; futureItems: Transaction[]
}

const net = (ts: Transaction[]) => ts.reduce((s, t) => s + (t.type === 'despesa' ? t.amount : -t.amount), 0)

/** Cartões com faturas calculadas, pagamentos e parcelas futuras */
export function useCards() {
  const [cards, setCards] = useState<CreditCard[]>([])
  const [txs, setTxs] = useState<Transaction[]>([])
  const [payments, setPayments] = useState<CardPayment[]>([])
  const [paymentsOk, setPaymentsOk] = useState(true)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    const { data: cs } = await supabase.from('credit_cards').select('*').order('name')
    setCards((cs ?? []) as CreditCard[])
    if (cs?.length) {
      const since = new Date(); since.setMonth(since.getMonth() - 4)
      const [{ data: t }, p] = await Promise.all([
        supabase.from('transactions').select('*').not('card_id', 'is', null).gte('date', iso(since)).order('date'),
        supabase.from('card_payments').select('*'),
      ])
      setTxs((t ?? []).map((x) => ({ ...x, amount: Number(x.amount) })))
      setPaymentsOk(!isSchemaMissing(p.error))
      setPayments(((p.data ?? []) as CardPayment[]).map((x) => ({ ...x, amount: Number(x.amount) })))
    }
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])
  useEffect(() => {
    const on = () => { load() }
    window.addEventListener(TX_CHANGED, on)
    return () => window.removeEventListener(TX_CHANGED, on)
  }, [load])

  const summaries = useMemo<CardSummary[]>(() => cards.map((card) => {
    const w = invoiceWindows(card)
    const mine = txs.filter((t) => t.card_id === card.id)
    const openItems = mine.filter((t) => t.date >= w.open.from && t.date <= w.open.to)
    const closedItems = mine.filter((t) => t.date >= w.closed.from && t.date <= w.closed.to)
    const futureItems = mine.filter((t) => t.date > w.open.to)
    const open = net(openItems), closed = net(closedItems), future = net(futureItems)
    const closedPaid = payments.some((p) => p.card_id === card.id && p.invoice_close === w.closed.to)
    const limit = Number(card.credit_limit) || 0
    const used = open + (closedPaid ? 0 : Math.max(0, closed)) + future
    return { card, w, open, closed, future, closedPaid, limit, used, available: Math.max(0, limit - used), openItems, closedItems, futureItems }
  }), [cards, txs, payments])

  return { cards, summaries, loading, paymentsOk, reload: load }
}

/** Registra o pagamento da fatura fechada */
export async function payCardInvoice(s: CardSummary) {
  const { error } = await supabase.from('card_payments').insert({ card_id: s.card.id, invoice_close: s.w.closed.to, amount: s.closed, paid_at: todayISO() })
  if (!error) notifyTxChanged()
  return friendlyError(error)
}

/* ---------------------------------------------------------------
   Contas a pagar
   --------------------------------------------------------------- */
export const addPeriod = (isoDate: string, rec: Bill['recurrence']) => addMonths(isoDate, rec === 'anual' ? 12 : 1)

/** Marca a conta como paga, lança a despesa e cria a próxima (ou avança o empréstimo) */
export async function payBill(b: Bill, accountId: string | null) {
  const paid = todayISO()
  await supabase.from('bills').update({ paid_at: paid }).eq('id', b.id)
  await supabase.from('transactions').insert({ date: paid, description: b.description, amount: b.amount, type: 'despesa', category_id: b.category_id, account_id: accountId })
  if (b.loan_id) {
    const { data } = await supabase.from('loans').select('installments_paid, installments_total').eq('id', b.loan_id).single()
    if (data) await supabase.from('loans').update({ installments_paid: Math.min(data.installments_total, data.installments_paid + 1) }).eq('id', b.loan_id)
  } else if (b.recurrence !== 'nenhuma') {
    await supabase.from('bills').insert({ description: b.description, amount: b.amount, due_date: addPeriod(b.due_date, b.recurrence), recurrence: b.recurrence, category_id: b.category_id })
  }
  notifyTxChanged()
}
