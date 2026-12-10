import { ChevronLeft, ChevronRight, CircleAlert, Trash2, X, type LucideIcon } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type FormEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react'
import { monthLabel } from './format'
import { CategoryChip } from './icons'
import { supabase } from './supabase'
import type { Category } from './types'

/* ---------------------------------------------------------------
   Bottom sheet (celular) / diálogo central (computador)
   --------------------------------------------------------------- */
export function Sheet({ title, onClose, children, footer, as = 'div', onSubmit }: {
  title: string; onClose: () => void; children: ReactNode; footer?: (close: () => void) => ReactNode
  as?: 'div' | 'form'; onSubmit?: (e: FormEvent) => void
}) {
  const [closing, setClosing] = useState(false)
  const sheetRef = useRef<HTMLElement | null>(null)
  const drag = useRef<{ y: number; dy: number } | null>(null)

  const close = useCallback(() => {
    if (closing) return
    setClosing(true)
    window.setTimeout(onClose, 190)
  }, [closing, onClose])

  useEffect(() => {
    const html = document.documentElement
    const prev = document.body.style.overflow
    const prevHtml = html.style.overflow
    document.body.style.overflow = 'hidden'
    html.style.overflow = 'hidden' // iOS só trava o fundo com overflow no <html> também
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', onKey)
    return () => { document.body.style.overflow = prev; html.style.overflow = prevHtml; window.removeEventListener('keydown', onKey) }
  }, [close])

  // iPhone: o teclado não encolhe o layout; acompanha a área visível para o sheet ficar acima dele
  const bgRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    const vv = window.visualViewport
    const bg = bgRef.current
    if (!vv || !bg) return
    const sync = () => {
      const kb = window.innerHeight - vv.height - vv.offsetTop > 80 // teclado aberto
      bg.style.top = `${vv.offsetTop}px`
      bg.style.height = `${vv.height}px`
      bg.style.bottom = 'auto'
      bg.style.setProperty('--vvh', `${vv.height}px`)
      bg.style.setProperty('--sheet-safe-bottom', kb ? '0px' : 'var(--safe-bottom)')
    }
    sync()
    vv.addEventListener('resize', sync)
    vv.addEventListener('scroll', sync)
    // mantém o campo focado visível dentro do sheet
    const onFocus = (e: FocusEvent) => {
      const el = e.target as HTMLElement
      if (el.matches('input, select, textarea')) window.setTimeout(() => el.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 300)
    }
    bg.addEventListener('focusin', onFocus)
    return () => { vv.removeEventListener('resize', sync); vv.removeEventListener('scroll', sync); bg.removeEventListener('focusin', onFocus) }
  }, [])

  // arrastar para baixo para fechar
  const onPointerDown = (e: PointerEvent) => {
    if ((e.target as HTMLElement).closest('button')) return
    drag.current = { y: e.clientY, dy: 0 }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  }
  const onPointerMove = (e: PointerEvent) => {
    if (!drag.current || !sheetRef.current) return
    drag.current.dy = Math.max(0, e.clientY - drag.current.y)
    sheetRef.current.style.transition = 'none'
    sheetRef.current.style.transform = `translateY(${drag.current.dy}px)`
  }
  const onPointerUp = () => {
    if (!drag.current || !sheetRef.current) return
    const { dy } = drag.current
    drag.current = null
    const el = sheetRef.current
    if (dy > 110) {
      el.style.transition = 'transform .2s ease-in'
      el.style.transform = 'translateY(100%)'
      window.setTimeout(onClose, 190)
    } else {
      el.style.transition = 'transform .25s cubic-bezier(.2,.8,.2,1)'
      el.style.transform = ''
    }
  }
  const dragProps = { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp }

  const inner = (
    <>
      <div className="sheet-grab" {...dragProps}><span /></div>
      <div className="sheet-head" {...dragProps}>
        <h2>{title}</h2>
        <button type="button" className="icon-btn" onClick={close} aria-label="Fechar"><X size={20} /></button>
      </div>
      <div className="sheet-body">{children}</div>
      {footer && <div className="sheet-foot">{footer(close)}</div>}
    </>
  )
  const common = {
    className: 'sheet', role: 'dialog', 'aria-modal': true, 'aria-label': title,
    onClick: (e: MouseEvent) => e.stopPropagation(),
  } as const
  return (
    <div ref={bgRef} className={`sheet-bg ${closing ? 'closing' : ''}`} onClick={close}>
      {as === 'form'
        ? <form {...common} ref={(el) => { sheetRef.current = el }} onSubmit={onSubmit}>{inner}</form>
        : <div {...common} ref={(el) => { sheetRef.current = el }}>{inner}</div>}
    </div>
  )
}

/** Formulário em sheet com Salvar / Excluir (com confirmação) */
export function Modal({ title, onClose, onSubmit, onDelete, deleteOptions, saving, error, children, submitLabel = 'Salvar' }: {
  title: string; onClose: () => void; onSubmit: (e: FormEvent) => void; onDelete?: () => void | Promise<void>
  /** Se informado, ao excluir pergunta qual opção (ex.: "Só esta" / "Esta e as próximas") */
  deleteOptions?: { label: string; onClick: () => void | Promise<void> }[]
  saving?: boolean; error?: string | null; children: ReactNode; submitLabel?: string
}) {
  const [confirmDel, setConfirmDel] = useState(false)
  return (
    <Sheet title={title} onClose={onClose} as="form" onSubmit={onSubmit}
      footer={() => confirmDel && deleteOptions ? (
        <div className="del-choice">
          <span className="small muted">Excluir quais?</span>
          <div className="del-choice-btns">
            {deleteOptions.map((o) => <button key={o.label} type="button" className="btn danger" onClick={() => o.onClick()}>{o.label}</button>)}
            <button type="button" className="btn ghost" onClick={() => setConfirmDel(false)}>Cancelar</button>
          </div>
        </div>
      ) : (
        <>
          {(onDelete || deleteOptions) && (
            <button type="button" className="btn danger" onClick={() => (deleteOptions ? setConfirmDel(true) : confirmDel ? onDelete?.() : setConfirmDel(true))}
              onBlur={() => !deleteOptions && setConfirmDel(false)} aria-label="Excluir">
              <Trash2 size={18} />{confirmDel && <span>Confirmar</span>}
            </button>
          )}
          <button className="btn primary" disabled={saving}>{saving ? 'Salvando…' : submitLabel}</button>
        </>
      )}>
      {children}
      {error && <Notice kind="error">{error}</Notice>}
    </Sheet>
  )
}

/* ---------------------------------------------------------------
   Peças de interface
   --------------------------------------------------------------- */
export function PageHead({ title, eyebrow, children }: { title: string; eyebrow?: ReactNode; children?: ReactNode }) {
  return (
    <header className="page-head">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
      </div>
      {children}
    </header>
  )
}

export function MonthPicker({ value, onChange }: { value: Date; onChange: (d: Date) => void }) {
  const shift = (n: number) => onChange(new Date(value.getFullYear(), value.getMonth() + n, 1))
  return (
    <div className="month-picker">
      <button className="icon-btn" onClick={() => shift(-1)} aria-label="Mês anterior"><ChevronLeft size={18} /></button>
      <span>{monthLabel(value)}</span>
      <button className="icon-btn" onClick={() => shift(1)} aria-label="Próximo mês"><ChevronRight size={18} /></button>
    </div>
  )
}

export function Segmented<T extends string>({ value, options, onChange, size }: {
  value: T; options: { value: T; label: ReactNode; className?: string }[]; onChange: (v: T) => void; size?: 'lg'
}) {
  return (
    <div className={`segmented ${size ?? ''}`} role="tablist">
      {options.map((o) => (
        <button type="button" role="tab" aria-selected={value === o.value} key={o.value}
          className={`${value === o.value ? 'on' : ''} ${o.className ?? ''}`} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function EmptyState({ icon: Icon, title, text, action, compact }: {
  icon: LucideIcon; title: string; text?: ReactNode; action?: ReactNode; compact?: boolean
}) {
  return (
    <div className={`empty ${compact ? 'compact' : ''}`}>
      <div className="empty-icon"><Icon size={compact ? 20 : 26} strokeWidth={1.75} /></div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {action}
    </div>
  )
}

export function SkeletonRows({ n = 4 }: { n?: number }) {
  return (
    <div aria-busy="true" aria-label="Carregando">
      {Array.from({ length: n }, (_, i) => (
        <div key={i} className="sk-row">
          <div className="sk" style={{ width: 40, height: 40, borderRadius: 12 }} />
          <div className="grow" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="sk" style={{ width: `${55 + ((i * 17) % 30)}%`, height: 12 }} />
            <div className="sk" style={{ width: '35%', height: 10 }} />
          </div>
          <div className="sk" style={{ width: 64, height: 14 }} />
        </div>
      ))}
    </div>
  )
}

export function Notice({ children, kind = 'warn' }: { children: ReactNode; kind?: 'warn' | 'error' | 'ok' }) {
  return <div className={`notice ${kind === 'warn' ? '' : kind}`} role={kind === 'error' ? 'alert' : undefined}><CircleAlert size={18} /><div>{children}</div></div>
}

export function Progress({ value, max, color, thin }: { value: number; max: number; color?: string; thin?: boolean }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0
  const c = color ?? (value > max ? 'var(--neg)' : pct > 85 ? 'var(--warn)' : 'var(--pos)')
  const [w, setW] = useState(0)
  useEffect(() => { const id = requestAnimationFrame(() => setW(pct)); return () => cancelAnimationFrame(id) }, [pct])
  return <div className={`progress ${thin ? 'thin' : ''}`} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><div style={{ width: `${w}%`, background: c }} /></div>
}

/** Campo de valor grande e centralizado, estilo visor de calculadora */
export function AmountField({ value, onChange, label = 'Valor', tone, autoFocus, required = true }: {
  value: string; onChange: (v: string) => void; label?: string; tone?: 'despesa' | 'receita'; autoFocus?: boolean; required?: boolean
}) {
  return (
    <div className={`amount-field ${tone ? 't-' + tone : ''}`}>
      <label htmlFor="amount">{label}</label>
      <div className="amount-input">
        <span className="cur">R$</span>
        <input id="amount" inputMode="decimal" autoComplete="off" required={required} autoFocus={autoFocus} placeholder="0,00"
          value={value} onChange={(e) => onChange(e.target.value.replace(/[^\d.,-]/g, ''))} style={{ width: `${Math.max(4, value.length) + 0.6}ch` }} />
      </div>
    </div>
  )
}

/** Grade de categorias com ícones, no lugar de um <select> */
export function CategoryPicker({ categories, value, onChange }: { categories: Category[]; value: string | null; onChange: (id: string | null) => void }) {
  return (
    <div>
      <span className="field-label">Categoria</span>
      <div className="cat-grid">
        {categories.map((c) => (
          <button type="button" key={c.id} className={`cat-opt ${value === c.id ? 'on' : ''}`} onClick={() => onChange(value === c.id ? null : c.id)} aria-pressed={value === c.id}>
            <CategoryChip category={c} />
            <span>{c.name}</span>
          </button>
        ))}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------
   Dados
   --------------------------------------------------------------- */

/** Converte "1.234,56" ou "1234.56" em número */
export const parseMoney = (s: string) => {
  const t = s.trim()
  return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
}
export const moneyText = (n: number | null | undefined) => (n ? String(n).replace('.', ',') : '')

/** Lê uma tabela inteira do usuário e permite recarregar */
export function useTable<T>(table: string, order: string, ascending = true) {
  const [rows, setRows] = useState<T[]>([])
  const [loading, setLoading] = useState(true)
  const reload = useCallback(async () => {
    const { data } = await supabase.from(table).select('*').order(order, { ascending })
    setRows((data ?? []) as T[])
    setLoading(false)
  }, [table, order, ascending])
  useEffect(() => { reload() }, [reload])
  return { rows, loading, reload }
}

/** Salva (insere ou atualiza) e devolve mensagem de erro, se houver */
export async function saveRow(table: string, id: string | undefined, row: Record<string, unknown>) {
  const { error } = id ? await supabase.from(table).update(row).eq('id', id) : await supabase.from(table).insert(row)
  return error?.message ?? null
}

export async function deleteRow(table: string, id: string) {
  await supabase.from(table).delete().eq('id', id)
}

/** Selo "3/10" para lançamentos parcelados */
export function InstBadge({ t }: { t: { installment_no?: number | null; installment_total?: number | null } }) {
  return t.installment_total && t.installment_total > 1 ? <span className="badge inst">{t.installment_no}/{t.installment_total}</span> : null
}
