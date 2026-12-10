import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase'
import type { Account, Category, Transaction } from './types'
import { monthEnd, monthStart } from './format'

/** Disparado quando um lançamento é criado/alterado em qualquer tela */
export const TX_CHANGED = 'financas:tx-changed'
export const notifyTxChanged = () => window.dispatchEvent(new Event(TX_CHANGED))

export function useLookups() {
  const [categories, setCategories] = useState<Category[]>([])
  const [accounts, setAccounts] = useState<Account[]>([])
  useEffect(() => {
    supabase.from('categories').select('*').order('name').then(({ data }) => setCategories(data ?? []))
    supabase.from('accounts').select('*').order('name').then(({ data }) => setAccounts(data ?? []))
  }, [])
  return { categories, accounts }
}

export function useMonthTransactions(ref: Date) {
  const [items, setItems] = useState<Transaction[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const key = monthStart(ref)

  const reload = useCallback(async () => {
    setLoading(true)
    const { data, error } = await supabase
      .from('transactions')
      .select('*')
      .gte('date', key)
      .lte('date', monthEnd(new Date(key + 'T12:00:00')))
      .order('date', { ascending: false })
      .order('created_at', { ascending: false })
    setItems((data ?? []).map((t) => ({ ...t, amount: Number(t.amount) })))
    setError(error?.message ?? null)
    setLoading(false)
  }, [key])

  useEffect(() => { reload() }, [reload])
  useEffect(() => {
    const on = () => { reload() }
    window.addEventListener(TX_CHANGED, on)
    return () => window.removeEventListener(TX_CHANGED, on)
  }, [reload])
  return { items, loading, error, reload }
}

export function totals(items: Transaction[]) {
  const receitas = items.filter((t) => t.type === 'receita').reduce((s, t) => s + t.amount, 0)
  const despesas = items.filter((t) => t.type === 'despesa').reduce((s, t) => s + t.amount, 0)
  return { receitas, despesas, saldo: receitas - despesas }
}
