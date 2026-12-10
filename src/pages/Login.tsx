import { Lock, Mail, ShieldCheck, Wallet } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { supabase } from '../lib/supabase'
import { Notice, Segmented } from '../lib/ui'

export default function Login() {
  const [mode, setMode] = useState<'entrar' | 'criar'>('entrar')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(null)
  const [busy, setBusy] = useState(false)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setMsg(null)
    const { error, data } =
      mode === 'entrar'
        ? await supabase.auth.signInWithPassword({ email, password })
        : await supabase.auth.signUp({ email, password })
    setBusy(false)
    if (error) return setMsg({ text: traduz(error.message) })
    if (mode === 'criar' && !data.session) setMsg({ text: 'Conta criada! Confira seu e-mail para confirmar e depois entre.', ok: true })
  }

  return (
    <div className="center-screen auth-bg">
      <div className="auth">
        <div className="auth-head">
          <div className="logo"><Wallet size={30} strokeWidth={1.75} /></div>
          <h1>Minhas Finanças</h1>
          <p>Seu dinheiro organizado, no celular e no computador.</p>
        </div>
        <form className="card" onSubmit={submit}>
          <Segmented<'entrar' | 'criar'> value={mode} onChange={(m) => { setMode(m); setMsg(null) }}
            options={[{ value: 'entrar', label: 'Entrar' }, { value: 'criar', label: 'Criar conta' }]} />
          <label className="field"><span>E-mail</span>
            <div className="input-icon"><Mail size={18} />
              <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="voce@email.com" />
            </div>
          </label>
          <label className="field"><span>Senha</span>
            <div className="input-icon"><Lock size={18} />
              <input type="password" required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === 'entrar' ? 'current-password' : 'new-password'} placeholder={mode === 'criar' ? 'Mínimo de 6 caracteres' : '••••••••'} />
            </div>
          </label>
          {msg && <Notice kind={msg.ok ? 'ok' : 'error'}>{msg.text}</Notice>}
          <button className="btn primary block" disabled={busy} style={{ marginTop: 4 }}>{busy ? 'Aguarde…' : mode === 'entrar' ? 'Entrar' : 'Criar conta'}</button>
        </form>
        <p className="auth-foot"><ShieldCheck size={14} /> Seus dados ficam protegidos na sua conta.</p>
      </div>
    </div>
  )
}

function traduz(m: string) {
  if (m.includes('Invalid login')) return 'E-mail ou senha incorretos.'
  if (m.includes('Email not confirmed')) return 'Confirme seu e-mail antes de entrar.'
  if (m.includes('already registered')) return 'Este e-mail já tem conta. Use "Entrar".'
  return m
}
