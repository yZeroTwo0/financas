import {
  ArrowLeftRight, CalendarClock, ChartPie, CreditCard, Ellipsis, HandCoins, LayoutDashboard, LogOut, Plus, RefreshCw, Settings2,
  Target, TrendingUp, Wallet, type LucideIcon,
} from 'lucide-react'
import { HashRouter, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { TxSheetProvider, useTxSheet } from './components/TransactionSheet'
import { useAuth } from './lib/auth'
import { supabase, supabaseConfigured } from './lib/supabase'
import Bills from './pages/Bills'
import Budget from './pages/Budget'
import Cards from './pages/Cards'
import Dashboard from './pages/Dashboard'
import Goals from './pages/Goals'
import Investments from './pages/Investments'
import Loans from './pages/Loans'
import Login from './pages/Login'
import More from './pages/More'
import Transactions from './pages/Transactions'

export interface NavItem { to: string; label: string; short?: string; icon: LucideIcon; mobile: boolean; color: string }

const NAV: NavItem[] = [
  { to: '/', label: 'Início', icon: LayoutDashboard, mobile: true, color: '#0e9f6e' },
  { to: '/lancamentos', label: 'Lançamentos', icon: ArrowLeftRight, mobile: true, color: '#2563eb' },
  { to: '/orcamento', label: 'Orçamento', icon: ChartPie, mobile: true, color: '#8b5cf6' },
  { to: '/contas', label: 'Contas a pagar', short: 'Contas', icon: CalendarClock, mobile: true, color: '#f59e0b' },
  { to: '/cartoes', label: 'Cartões', icon: CreditCard, mobile: false, color: '#0ea5e9' },
  { to: '/emprestimos', label: 'Empréstimos', icon: HandCoins, mobile: false, color: '#f97316' },
  { to: '/metas', label: 'Metas', icon: Target, mobile: false, color: '#ec4899' },
  { to: '/investimentos', label: 'Investimentos', icon: TrendingUp, mobile: false, color: '#14b8a6' },
]

export default function App() {
  const { session, loading } = useAuth()

  if (!supabaseConfigured) {
    return (
      <div className="center-screen auth-bg">
        <div className="auth">
          <div className="auth-head">
            <div className="logo"><Settings2 size={30} strokeWidth={1.75} /></div>
            <h1>Quase lá</h1>
            <p>Falta configurar o Supabase. Crie o arquivo <code>.env</code> a partir do <code>.env.example</code>.</p>
          </div>
        </div>
      </div>
    )
  }
  if (loading) {
    return (
      <div className="center-screen splash" aria-busy="true">
        <div className="logo"><Wallet size={30} strokeWidth={1.75} /></div>
      </div>
    )
  }
  if (!session) return <Login />

  return (
    <HashRouter>
      <TxSheetProvider>
        <Shell email={session.user.email ?? ''} />
      </TxSheetProvider>
    </HashRouter>
  )
}

function Shell({ email }: { email: string }) {
  const openTx = useTxSheet()
  const { pathname } = useLocation()
  const showFab = pathname === '/' || pathname === '/lancamentos'

  return (
    <div className="shell">
      <div className="status-scrim" />
      <aside className="sidebar">
        <div className="brand"><span className="logo sm"><Wallet size={18} strokeWidth={2} /></span> Minhas Finanças</div>
        <button className="btn primary side-cta" onClick={() => openTx()}><Plus size={18} strokeWidth={2.25} /> Novo lançamento</button>
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end className="side-link">
            <n.icon size={19} strokeWidth={1.75} /> {n.label}
          </NavLink>
        ))}
        <div className="side-foot">
          <NavLink to="/mais" className="side-link">
            <RefreshCw size={19} strokeWidth={1.75} /> Bancos
          </NavLink>
          <div className="side-user" title={email}>{email}</div>
          <button className="side-link" style={{ width: '100%' }} onClick={() => supabase.auth.signOut()}>
            <LogOut size={19} strokeWidth={1.75} /> Sair
          </button>
        </div>
      </aside>

      <main className="content">
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/lancamentos" element={<Transactions />} />
          <Route path="/orcamento" element={<Budget />} />
          <Route path="/contas" element={<Bills />} />
          <Route path="/cartoes" element={<Cards />} />
          <Route path="/emprestimos" element={<Loans />} />
          <Route path="/metas" element={<Goals />} />
          <Route path="/investimentos" element={<Investments />} />
          <Route path="/mais" element={<More items={NAV.filter((n) => !n.mobile)} email={email} />} />
          <Route path="*" element={<Navigate to="/" />} />
        </Routes>
      </main>

      {showFab && (
        <button className="fab global" onClick={() => openTx()} aria-label="Novo lançamento"><Plus size={26} strokeWidth={2.25} /></button>
      )}

      <nav className="tabbar" aria-label="Navegação principal">
        {NAV.filter((n) => n.mobile).map((n) => (
          <NavLink key={n.to} to={n.to} end className="tab">
            <n.icon size={23} strokeWidth={1.75} />
            <span>{n.short ?? n.label}</span>
          </NavLink>
        ))}
        <NavLink to="/mais" className={({ isActive }) => `tab ${isActive || NAV.some((n) => !n.mobile && n.to === pathname) ? 'active' : ''}`}>
          <Ellipsis size={23} strokeWidth={1.75} />
          <span>Mais</span>
        </NavLink>
      </nav>
    </div>
  )
}
