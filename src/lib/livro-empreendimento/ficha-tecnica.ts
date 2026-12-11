import { parseMoneyText, parseNumeroPtBr } from '@/lib/dashboard-novos-negocios/parseMoney'

export type FichaCasaLivro = {
  suites: number
  banheiros: number
  vagas: number
  areaM2: number
}

export type MercadoLivro = {
  alta: number
  media: number
  baixa: number
  precoMedio: number | null
  valorM2: number | null
}

export type ReservaFichaTecnica = {
  suites: string
  banheiros: string
  vagas: string
  area: string
  alta: string
  media: string
  baixa: string
  precoMedio: string
  valorM2: string
}

export const RESERVA_FICHA_VAZIA: ReservaFichaTecnica = {
  suites: '',
  banheiros: '',
  vagas: '',
  area: '',
  alta: '',
  media: '',
  baixa: '',
  precoMedio: '',
  valorM2: '',
}

export function contagemInformada(valor: unknown): number | null {
  const n = parseNumeroPtBr(valor as string | number | null | undefined)
  if (n == null || n < 0) return null
  return Math.round(n)
}

export function medidaInformada(valor: unknown): number | null {
  const n = parseNumeroPtBr(valor as string | number | null | undefined)
  if (n == null || n < 0) return null
  return n
}

export function moedaInformada(valor: unknown): number | null {
  const n = parseMoneyText(valor == null ? null : String(valor))
  if (n == null || n < 0) return null
  return n
}

function numeroPositivo(valor: unknown): number | null {
  const n = parseNumeroPtBr(valor as string | number | null | undefined)
  if (n == null || n <= 0) return null
  return n
}

function inteiroPositivo(valor: unknown): number | null {
  const n = numeroPositivo(valor)
  return n == null ? null : Math.round(n)
}

/** A leitura da apresentação vale quando o número é maior que zero. */
export function completarFichaCasa(
  principal: FichaCasaLivro | null | undefined,
  reserva: { suites?: unknown; banheiros?: unknown; vagas?: unknown; areaM2?: unknown },
): FichaCasaLivro | null {
  const suites = (principal && principal.suites > 0 ? principal.suites : null) ?? inteiroPositivo(reserva.suites)
  const banheiros = (principal && principal.banheiros > 0 ? principal.banheiros : null) ?? inteiroPositivo(reserva.banheiros)
  const vagas = (principal && principal.vagas > 0 ? principal.vagas : null) ?? inteiroPositivo(reserva.vagas)
  const areaM2 = (principal && principal.areaM2 > 0 ? principal.areaM2 : null) ?? numeroPositivo(reserva.areaM2)
  if (suites == null && banheiros == null && vagas == null && areaM2 == null) return null
  return {
    suites: suites ?? 0,
    banheiros: banheiros ?? 0,
    vagas: vagas ?? 0,
    areaM2: areaM2 ?? 0,
  }
}

/**
 * Contagem da planilha vale por inteiro quando alguma faixa foi lida.
 * Preço e m² caem no campo de negócio só quando a planilha não trouxe o valor.
 */
export function completarMercado(
  principal: MercadoLivro | null | undefined,
  reserva: { alta?: unknown; media?: unknown; baixa?: unknown; precoMedio?: unknown; valorM2?: unknown },
): MercadoLivro | null {
  const leituraOk = principal != null && principal.alta + principal.media + principal.baixa > 0
  const alta = leituraOk ? principal.alta : (inteiroPositivo(reserva.alta) ?? 0)
  const media = leituraOk ? principal.media : (inteiroPositivo(reserva.media) ?? 0)
  const baixa = leituraOk ? principal.baixa : (inteiroPositivo(reserva.baixa) ?? 0)
  const precoMedio = principal?.precoMedio != null && principal.precoMedio > 0
    ? principal.precoMedio
    : numeroPositivo(reserva.precoMedio)
  const valorM2 = principal?.valorM2 != null && principal.valorM2 > 0
    ? principal.valorM2
    : numeroPositivo(reserva.valorM2)
  if (!leituraOk && alta + media + baixa === 0 && precoMedio == null && valorM2 == null) return null
  return { alta, media, baixa, precoMedio, valorM2 }
}

export type PosicionamentoLivro = {
  melhores: number
  similares: number
  superiores: number
}

/** A contagem do comitê vale quando alguma avaliação foi lida. */
export function completarPosicionamento(
  principal: PosicionamentoLivro | null | undefined,
  reserva: { melhores?: unknown; similares?: unknown; superiores?: unknown },
): PosicionamentoLivro | null {
  const leituraOk = principal != null && principal.melhores + principal.similares + principal.superiores > 0
  if (leituraOk) return principal
  const melhores = inteiroPositivo(reserva.melhores) ?? 0
  const similares = inteiroPositivo(reserva.similares) ?? 0
  const superiores = inteiroPositivo(reserva.superiores) ?? 0
  if (melhores + similares + superiores === 0) return null
  return { melhores, similares, superiores }
}
