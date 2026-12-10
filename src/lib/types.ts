export type TxType = 'receita' | 'despesa'

export interface Category { id: string; name: string; type: TxType; color: string }
export interface Account { id: string; name: string; kind: string; initial_balance: number }
export interface CreditCard { id: string; name: string; credit_limit: number; closing_day: number; due_day: number }
export interface Transaction {
  id: string
  date: string
  description: string
  amount: number
  type: TxType
  category_id: string | null
  account_id: string | null
  card_id: string | null
  source: 'manual' | 'banco' | 'importacao'
}
export interface Budget { id: string; category_id: string; month: string; amount: number }
export interface Bill { id: string; description: string; amount: number; due_date: string; recurrence: 'nenhuma' | 'mensal' | 'anual'; category_id: string | null; paid_at: string | null }
export interface Goal { id: string; name: string; target: number; saved: number; deadline: string | null }
export interface Investment { id: string; name: string; kind: string; invested: number; current_value: number; updated_at: string }
