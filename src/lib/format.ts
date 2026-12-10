const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' })
export const money = (v: number | string) => brl.format(Number(v) || 0)

export const dateBR = (iso: string) => {
  const [y, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${y}`
}

export const todayISO = () => {
  const d = new Date()
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 10)
}

export const monthStart = (ref = new Date()) =>
  `${ref.getFullYear()}-${String(ref.getMonth() + 1).padStart(2, '0')}-01`

export const monthEnd = (ref = new Date()) => {
  const last = new Date(ref.getFullYear(), ref.getMonth() + 1, 0)
  return `${last.getFullYear()}-${String(last.getMonth() + 1).padStart(2, '0')}-${String(last.getDate()).padStart(2, '0')}`
}

export const monthLabel = (ref = new Date()) =>
  ref.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })

/** "Hoje", "Ontem" ou "Ter, 09 de dez" */
export const dayLabel = (iso: string) => {
  const today = todayISO()
  const y = new Date(today + 'T12:00:00'); y.setDate(y.getDate() - 1)
  if (iso === today) return 'Hoje'
  if (iso === y.toISOString().slice(0, 10)) return 'Ontem'
  const d = new Date(iso + 'T12:00:00')
  const wd = d.toLocaleDateString('pt-BR', { weekday: 'short' }).replace('.', '')
  const dm = d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '')
  return `${wd.charAt(0).toUpperCase()}${wd.slice(1)}, ${dm}`
}

/** "09 dez" */
export const shortDate = (iso: string) =>
  new Date(iso.slice(0, 10) + 'T12:00:00').toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' }).replace('.', '').replace(' de ', ' ')

export const greeting = (d = new Date()) => {
  const h = d.getHours()
  return h < 5 ? 'Boa noite' : h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'
}

/** Dias até a data (negativo = já passou) */
export const daysUntil = (iso: string) =>
  Math.round((new Date(iso + 'T12:00:00').getTime() - new Date(todayISO() + 'T12:00:00').getTime()) / 864e5)
