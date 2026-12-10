import { ChevronRight, LogOut, RefreshCw } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import type { NavItem } from '../App'
import { notifyTxChanged } from '../lib/data'
import { isSchemaMissing } from '../lib/finance'
import { IconChip } from '../lib/icons'
import { supabase } from '../lib/supabase'
import { PageHead } from '../lib/ui'

interface SyncRun { started_at: string; finished_at: string | null; status: 'running' | 'ok' | 'erro'; error: string | null }

const when = (iso: string) => new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })

function BankSync() {
  const [last, setLast] = useState<SyncRun | null>(null)
  const [missing, setMissing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [msg, setMsg] = useState<string | null>(null)

  const load = useCallback(async () => {
    const { data, error } = await supabase.from('sync_runs').select('started_at, finished_at, status, error').order('started_at', { ascending: false }).limit(1)
    setMissing(isSchemaMissing(error))
    setLast((data?.[0] as SyncRun | undefined) ?? null)
  }, [])
  useEffect(() => { load() }, [load])

  async function run() {
    setBusy(true); setMsg(null)
    const { data, error } = await supabase.functions.invoke('pluggy-sync', { body: { trigger: 'app' } })
    let err: string | null = data?.error ?? null
    if (error) {
      const ctx = (error as { context?: Response }).context
      err = (ctx && (await ctx.json().catch(() => null))?.error) || error.message
    }
    setBusy(false)
    setMsg(err ? `Erro: ${err}` : 'Sincronizado.')
    if (!err) notifyTxChanged()
    load()
  }

  const sub = missing ? 'Falta rodar a migração 003 no Supabase'
    : !last ? 'Ainda não sincronizado'
    : last.status === 'running' ? `Sincronizando desde ${when(last.started_at)}`
    : `${last.status === 'ok' ? 'Última' : 'Falhou'} em ${when(last.finished_at ?? last.started_at)}`

  return (
    <>
      <div className="section-label">Bancos</div>
      <section className="card flush">
        <div className="row">
          <IconChip icon={RefreshCw} color="var(--primary)" />
          <div className="row-main">
            <span className="row-title">Sincronizar bancos</span>
            <span className={`row-sub ${last?.status === 'erro' && !msg ? 'neg' : ''}`}><span className="ellipsis">{msg ?? sub}</span></span>
          </div>
          <button className="btn soft sm" onClick={run} disabled={busy || missing}>
            <RefreshCw size={15} className={busy ? 'spin' : undefined} /> {busy ? 'Sincronizando' : 'Sincronizar agora'}
          </button>
        </div>
      </section>
    </>
  )
}

export default function More({ items, email }: { items: NavItem[]; email: string }) {
  return (
    <div className="page narrow-page">
      <PageHead title="Mais" />
      <section className="card profile">
        <div className="avatar">{(email[0] ?? '?').toUpperCase()}</div>
        <div className="grow">
          <div className="row-title">Minha conta</div>
          <div className="small muted ellipsis">{email}</div>
        </div>
      </section>

      <BankSync />

      <div className="section-label">Ferramentas</div>
      <section className="card flush">
        {items.map((i) => (
          <Link key={i.to} to={i.to} className="row">
            <IconChip icon={i.icon} color={i.color} />
            <span className="row-main row-title">{i.label}</span>
            <ChevronRight size={18} className="muted" />
          </Link>
        ))}
      </section>

      <section className="card flush" style={{ marginTop: 18 }}>
        <button className="row" onClick={() => supabase.auth.signOut()}>
          <IconChip icon={LogOut} color="var(--neg)" />
          <span className="row-main row-title neg">Sair da conta</span>
        </button>
      </section>
    </div>
  )
}
