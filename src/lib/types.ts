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
  installment_group?: string | null
  installment_no?: number | null
  installment_total?: number | null
}
export interface Budget { id: string; category_id: string; month: string; amount: number }
export interface Bill { id: string; description: string; amount: number; due_date: string; recurrence: 'nenhuma' | 'mensal' | 'anual'; category_id: string | null; paid_at: string | null; loan_id?: string | null }
export interface Goal { id: string; name: string; target: number; saved: number; deadline: string | null }
export interface Investment { id: string; name: string; kind: string; invested: number; current_value: number; updated_at: string }
export interface CardPayment { id: string; card_id: string; invoice_close: string; amount: number; paid_at: string }
export interface Loan {
  id: string; name: string; lender: string | null; principal: number | null; installment_amount: number
  installments_total: number; installments_paid: number; first_due_date: string; interest_rate_monthly: number | null; created_at: string
}
