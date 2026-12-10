import { ArrowDownRight, ArrowUpRight, Plus, TrendingUp, Wallet } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import Donut from '../components/Donut'
import { dateBR, money, todayISO } from '../lib/format'
import { INVESTMENT_KINDS, IconChip, investmentKind } from '../lib/icons'
import type { Investment } from '../lib/types'
import { EmptyState, Modal, PageHead, SkeletonRows, deleteRow, moneyText, parseMoney, saveRow, useTable } from '../lib/ui'

type Draft = { id?: string; name: string; kind: string; invested: string; current_value: string }

export default function Investments() {
  const { rows, loading, reload } = useTable<Investment>('investments', 'name')
  const [draft, setDraft] = useState<Draft | null>(null)
  const [error, setError] = useState<string | null>(null)

  const invested = rows.reduce((s, r) => s + Number(r.invested), 0)
  const current = rows.reduce((s, r) => s + Number(r.current_value), 0)
  const gain = current - invested

  const byKind = new Map<string, number>()
  rows.forEach((r) => byKind.set(r.kind, (byKind.get(r.kind) ?? 0) + Number(r.current_value)))
  const dist = [...byKind.entries()].sort((a, b) => b[1] - a[1])

  async function save(e: FormEvent) {
    e.preventDefault()
    if (!draft) return
    const err = await saveRow('investments', draft.id, {
      name: draft.name.trim(), kind: draft.kind, invested: parseMoney(draft.invested || '0') || 0,
      current_value: parseMoney(draft.current_value || draft.invested || '0') || 0, updated_at: todayISO(),
    })
    if (err) return setError(err)
    setDraft(null); reload()
  }

  const newInv = () => { setError(null); setDraft({ name: '', kind: INVESTMENT_KINDS[0].name, invested: '', current_value: '' }) }

  return (
    <div className="page">
      <PageHead title="Investimentos" />
      <div className="stats three">
        <div className="stat">
          <span className="stat-label"><IconChip icon={TrendingUp} color="var(--primary)" size="sm" /> Valor atual</span>
          <span className="stat-value money">{money(current)}</span>
        </div>
        <div className="stat">
          <span className="stat-label"><IconChip icon={Wallet} color="#2563eb" size="sm" /> Investido</span>
          <span className="stat-value money">{money(invested)}</span>
        </div>
        <div className="stat">
          <span className="stat-label"><IconChip icon={gain >= 0 ? ArrowUpRight : ArrowDownRight} color={gain >= 0 ? 'var(--pos)' : 'var(--neg)'} size="sm" /> Rendimento</span>
          <span className={`stat-value money ${gain >= 0 ? 'pos' : 'neg'}`}>{money(gain)}{invested > 0 && <small>{gain >= 0 ? '+' : ''}{((gain / invested) * 100).toFixed(1)}%</small>}</span>
        </div>
      </div>

      <div className="dash" style={{ marginTop: 14 }}>
        {current > 0 && (
          <section className="card span-5">
            <div className="card-title"><h2>Distribuição</h2></div>
            <div className="donut-wrap" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
              <div style={{ alignSelf: 'center' }}>
                <Donut data={dist.map(([k, v]) => ({ key: k, value: v, color: investmentKind(k).color }))}>
                  <small>Total</small><strong className="money">{money(current)}</strong>
                </Donut>
              </div>
              <div className="legend">
                {dist.map(([k, v]) => {
                  const kind = investmentKind(k)
                  return (
                    <div key={k} className="legend-item">
                      <IconChip icon={kind.icon} color={kind.color} size="sm" />
                      <span className="name">{k}</span>
                      <strong className="money">{money(v)}</strong>
                      <span className="pct num">{((v / current) * 100).toFixed(0)}%</span>
                    </div>
                  )
                })}
              </div>
            </div>
          </section>
        )}

        <section className={`card flush ${current > 0 ? 'span-7' : 'span-12'}`} style={{ alignSelf: 'start' }}>
          {current > 0 && <div className="card-title"><h2>Seus investimentos</h2></div>}
          {loading ? <SkeletonRows n={3} /> : rows.length === 0 ? (
            <EmptyState icon={TrendingUp} title="Nenhum investimento cadastrado" text="Cadastre seus investimentos e atualize o valor atual de vez em quando para ver o rendimento."
              action={<button className="btn primary" onClick={newInv}><Plus size={18} /> Adicionar investimento</button>} />
          ) : rows.map((r) => {
            const g = Number(r.current_value) - Number(r.invested)
            const kind = investmentKind(r.kind)
            return (
              <button key={r.id} className="row" onClick={() => { setError(null); setDraft({ id: r.id, name: r.name, kind: r.kind, invested: moneyText(Number(r.invested)), current_value: moneyText(Number(r.current_value)) }) }}>
                <IconChip icon={kind.icon} color={kind.color} />
                <div className="row-main">
                  <span className="row-title">{r.name}</span>
                  <span className="row-sub">{r.kind}<span className="dot-sep" />atualizado {dateBR(r.updated_at)}</span>
                </div>
                <div className="row-amount">
                  <span className="money">{money(r.current_value)}</span>
                  <small className={`money ${g >= 0 ? 'pos' : 'neg'}`}>{g >= 0 ? '+' : '−'}{money(Math.abs(g))}</small>
                </div>
              </button>
            )
          })}
        </section>
      </div>
      <button className="fab" onClick={newInv} aria-label="Novo investimento"><Plus size={26} strokeWidth={2.25} /></button>

      {draft && (
        <Modal title={draft.id ? 'Atualizar investimento' : 'Novo investimento'} onClose={() => setDraft(null)} onSubmit={save} error={error}
          onDelete={draft.id ? async () => { await deleteRow('investments', draft.id!); setDraft(null); reload() } : undefined}>
          <label className="field"><span>Nome</span><input required placeholder="Ex.: CDB Banco X" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></label>
          <span className="field-label">Tipo</span>
          <div className="pills">
            {INVESTMENT_KINDS.map((k) => (
              <button type="button" key={k.name} className={`pill ${draft.kind === k.name ? 'on' : ''}`} onClick={() => setDraft({ ...draft, kind: k.name })}>
                <k.icon size={16} /> {k.name}
              </button>
            ))}
          </div>
          <div className="row2">
            <label className="field"><span>Total investido (R$)</span><input inputMode="decimal" placeholder="0,00" value={draft.invested} onChange={(e) => setDraft({ ...draft, invested: e.target.value })} /></label>
            <label className="field"><span>Valor atual (R$)</span><input inputMode="decimal" placeholder="0,00" value={draft.current_value} onChange={(e) => setDraft({ ...draft, current_value: e.target.value })} /></label>
          </div>
        </Modal>
      )}
    </div>
  )
}
