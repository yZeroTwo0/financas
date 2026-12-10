import {
  Banknote, Bitcoin, Briefcase, Building2, Car, ChartCandlestick, Coins, Dog, Dumbbell, Gamepad2, Gift,
  GraduationCap, HeartPulse, House, Landmark, Plane, Receipt, Repeat, Shield, Shirt, ShoppingBag,
  ShoppingCart, Smartphone, Sparkles, Tag, Umbrella, UtensilsCrossed, Wifi, Zap, type LucideIcon,
} from 'lucide-react'
import type { Category } from './types'

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()

/** Nome da categoria -> ícone. Procura por palavra-chave, então funciona para categorias criadas pelo usuário. */
const RULES: [RegExp, LucideIcon][] = [
  [/salario|pagamento|holerite/, Banknote],
  [/outras receitas|receita|renda|freela|bonus/, Coins],
  [/moradia|casa|aluguel|condominio/, House],
  [/mercado|supermercado|feira/, ShoppingCart],
  [/alimentacao|restaurante|comida|ifood|lanche/, UtensilsCrossed],
  [/transporte|uber|combustivel|gasolina|carro|onibus/, Car],
  [/saude|farmacia|medico|plano/, HeartPulse],
  [/lazer|diversao|jogos|cinema/, Gamepad2],
  [/educacao|curso|escola|faculdade|livro/, GraduationCap],
  [/assinatura|streaming|netflix|spotify/, Repeat],
  [/viagem|ferias/, Plane],
  [/roupa|vestuario/, Shirt],
  [/compras|shopping/, ShoppingBag],
  [/academia|esporte/, Dumbbell],
  [/pet|cachorro|gato/, Dog],
  [/presente|doacao/, Gift],
  [/internet|telefone|celular/, Wifi],
  [/luz|energia|agua|gas/, Zap],
  [/beleza|cuidado/, Sparkles],
  [/eletronico|tecnologia/, Smartphone],
  [/imposto|taxa|tarifa/, Receipt],
  [/seguro/, Shield],
]

export function categoryIcon(name?: string | null): LucideIcon {
  if (!name) return Tag
  const n = norm(name)
  return RULES.find(([re]) => re.test(n))?.[1] ?? Tag
}

export const NEUTRAL = '#8b95a5'

/** Quadrado arredondado com o ícone na cor da categoria e o fundo levemente tingido */
export function IconChip({ icon: Icon, color = NEUTRAL, size = 'md' }: { icon: LucideIcon; color?: string; size?: 'sm' | 'md' | 'lg' }) {
  const px = size === 'sm' ? 16 : size === 'lg' ? 22 : 19
  return (
    <span className={`chip-icon ${size === 'md' ? '' : size}`} style={{ background: `color-mix(in srgb, ${color} 15%, transparent)`, color }}>
      <Icon size={px} strokeWidth={1.9} />
    </span>
  )
}

export function CategoryChip({ category, size }: { category?: Category | null; size?: 'sm' | 'md' | 'lg' }) {
  return <IconChip icon={categoryIcon(category?.name)} color={category?.color ?? NEUTRAL} size={size} />
}

export const INVESTMENT_KINDS: { name: string; icon: LucideIcon; color: string }[] = [
  { name: 'Renda fixa', icon: Landmark, color: '#0ea5e9' },
  { name: 'Tesouro Direto', icon: Shield, color: '#2563eb' },
  { name: 'Ações', icon: ChartCandlestick, color: '#8b5cf6' },
  { name: 'Fundos imobiliários', icon: Building2, color: '#f59e0b' },
  { name: 'Fundos', icon: Briefcase, color: '#14b8a6' },
  { name: 'Cripto', icon: Bitcoin, color: '#f97316' },
  { name: 'Previdência', icon: Umbrella, color: '#ec4899' },
  { name: 'Outros', icon: Coins, color: '#64748b' },
]
export const investmentKind = (k: string) => INVESTMENT_KINDS.find((x) => x.name === k) ?? INVESTMENT_KINDS[INVESTMENT_KINDS.length - 1]
