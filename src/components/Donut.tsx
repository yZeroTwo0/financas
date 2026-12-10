import { useEffect, useState, type ReactNode } from 'react'

export interface Slice { key: string; value: number; color: string }

/** Rosca em SVG puro, com animação de entrada */
export default function Donut({ data, children, size = 152, stroke = 18 }: { data: Slice[]; children?: ReactNode; size?: number; stroke?: number }) {
  const [ready, setReady] = useState(false)
  useEffect(() => { const id = requestAnimationFrame(() => setReady(true)); return () => cancelAnimationFrame(id) }, [])
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const total = data.reduce((s, d) => s + d.value, 0) || 1
  const gap = data.length > 1 ? 2.5 : 0
  const starts = data.map((_, i) => data.slice(0, i).reduce((s, d) => s + (d.value / total) * c, 0))
  return (
    <div className="donut">
      <svg viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--sunken)" strokeWidth={stroke} />
        {data.map((d, i) => {
          const len = Math.max(0, (d.value / total) * c - gap)
          const off = -starts[i]
          return (
            <circle key={d.key} className="seg" cx={size / 2} cy={size / 2} r={r} fill="none" stroke={d.color}
              strokeWidth={stroke} strokeLinecap="butt"
              strokeDasharray={ready ? `${len} ${c - len}` : `0 ${c}`} strokeDashoffset={ready ? off : 0} />
          )
        })}
      </svg>
      <div className="donut-center">{children}</div>
    </div>
  )
}
