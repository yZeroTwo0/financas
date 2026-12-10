import { ChevronRight, LogOut } from 'lucide-react'
import { Link } from 'react-router-dom'
import type { NavItem } from '../App'
import { IconChip } from '../lib/icons'
import { supabase } from '../lib/supabase'
import { PageHead } from '../lib/ui'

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
