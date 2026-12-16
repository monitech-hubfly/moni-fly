import { parseNumeroPtBr } from '@/lib/dashboard-novos-negocios/parseMoney'

export type PrecoFaixaDiagramado = {
  linhas: string[]
  compacto: boolean
}

function valorDaParte(parte: string): { valor: number; mais: boolean } | null {
  const bruto = parte.trim()
  if (!bruto || !/\d/.test(bruto)) return null
  const mais = /\+\s*$/.test(bruto)
  const semMais = bruto.replace(/\+\s*$/, '').trim()
  const lower = semMais.toLowerCase()
  let mult = 1
  if (/\bmilh|\bmi\b|\bmm\b/.test(lower)) mult = 1e6
  else if (/\bmil\b|\bk\b/.test(lower)) mult = 1e3
  const numero = parseNumeroPtBr(semMais.replace(/r\$/gi, ''))
  if (numero == null) return null
  return { valor: numero * mult, mais }
}

function textoCompacto(valor: number, mais: boolean): string {
  const abs = Math.abs(valor)
  const sinal = valor < 0 ? '-' : ''
  const sufixo = mais ? '+' : ''
  if (abs >= 1_000_000) {
    const mi = Math.round((abs / 1_000_000) * 100) / 100
    const [inteiro, frac] = mi.toFixed(2).split('.')
    const dec = frac[1] === '0' ? frac[0] : frac
    return `${sinal}${inteiro},${dec} mi${sufixo}`
  }
  if (abs >= 1_000) {
    const mil = Math.round((abs / 1_000) * 10) / 10
    const texto = Number.isInteger(mil) ? String(mil) : mil.toFixed(1).replace('.', ',')
    return `${sinal}${texto} mil${sufixo}`
  }
  return `${sinal}${Math.round(abs).toLocaleString('pt-BR')}${sufixo}`
}

function partesDoPreco(preco: string): string[] {
  const texto = preco.trim()
  if (!texto) return []
  const pedacos = texto
    .split(/\s*(?:[–—]|\s-\s|-(?=\d)|\ba\b|\bat[eé](?=\s|$))\s*/i)
    .map((parte) => parte.trim())
    .filter(Boolean)
  if (pedacos.length <= 2) return pedacos
  return [pedacos[0], pedacos[pedacos.length - 1]]
}

/** Duas linhas: "R$ 890 mil" e "– 1,1 mi". Números cheios do cadastro entram no mesmo formato. */
export function diagramarPrecoFaixa(preco: string): PrecoFaixaDiagramado {
  const partes = partesDoPreco(preco)
  const lidos = partes.map(valorDaParte)
  if (partes.length >= 2 && lidos[0] && lidos[1]) {
    return {
      compacto: true,
      linhas: [
        `R$ ${textoCompacto(lidos[0].valor, false)}`,
        `– ${textoCompacto(lidos[1].valor, lidos[1].mais)}`,
      ],
    }
  }
  if (partes.length === 1 && lidos[0]) {
    return {
      compacto: true,
      linhas: [`R$ ${textoCompacto(lidos[0].valor, lidos[0].mais)}`],
    }
  }
  const cru = preco.trim().split(/\s*[–—-]\s*/)
  if (cru.length < 2) return { compacto: false, linhas: [preco.trim()] }
  const segunda = cru.slice(1).join(' – ').replace(/^r\$\s*/i, '')
  return { compacto: false, linhas: [cru[0], `– ${segunda}`] }
}
