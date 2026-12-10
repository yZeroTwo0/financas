// Gera os ícones do app (PWA/iOS) a partir de um SVG. Uso: node scripts/gen-icons.mjs
import { writeFileSync } from 'node:fs'
import sharp from 'sharp'

const glyph = (size, scale) => {
  // ícone "wallet" do Lucide (24x24), centralizado
  const s = (size * scale) / 24
  const off = (size - 24 * s) / 2
  return `<g transform="translate(${off} ${off}) scale(${s})" fill="none" stroke="#fff" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">
    <path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/>
    <path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>
  </g>`
}

const svg = (size, radius, scale) => `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#19C58A"/><stop offset="1" stop-color="#0A7F5A"/>
    </linearGradient>
    <radialGradient id="h" cx="0.25" cy="0.15" r="0.9">
      <stop offset="0" stop-color="#fff" stop-opacity=".22"/><stop offset="1" stop-color="#fff" stop-opacity="0"/>
    </radialGradient>
  </defs>
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#g)"/>
  <rect width="${size}" height="${size}" rx="${radius}" fill="url(#h)"/>
  ${glyph(size, scale)}
</svg>`

writeFileSync('public/favicon.svg', svg(512, 116, 0.58))
writeFileSync('public/icon.svg', svg(512, 0, 0.5))
const full = Buffer.from(svg(512, 0, 0.5)) // sem cantos: iOS/Android arredondam sozinhos
await sharp(full).resize(512, 512).png().toFile('public/icon-512.png')
await sharp(full).resize(192, 192).png().toFile('public/icon-192.png')
await sharp(full).resize(180, 180).png().toFile('public/apple-touch-icon.png')
console.log('ícones gerados')
