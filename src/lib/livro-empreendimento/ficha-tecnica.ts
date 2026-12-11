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

function numeroAutomatico(valor: number | null | undefined): number | null {
  return valor != null && valor > 0 ? valor : null
}

/** Suítes, banheiros e vagas vêm do comitê, ou do valor digitado quando o checkbox está marcado.
 *  A área de vendas vem do M² Casa, ou da área construída digitada quando o checkbox está marcado.
 */
export function completarFichaCasa(
  principal: FichaCasaLivro | null | undefined,
  reserva: { suites?: unknown; banheiros?: unknown; vagas?: unknown; areaM2?: unknown; areaVenda?: unknown },
  manual: { suites: boolean; banheiros: boolean; vagas: boolean; area: boolean },
): FichaCasaLivro | null {
  const suites = manual.suites ? contagemInformada(reserva.suites) : numeroAutomatico(principal?.suites)
  const banheiros = manual.banheiros ? contagemInformada(reserva.banheiros) : numeroAutomatico(principal?.banheiros)
  const vagas = manual.vagas ? contagemInformada(reserva.vagas) : numeroAutomatico(principal?.vagas)
  const areaM2 = manual.area ? medidaInformada(reserva.areaM2) : medidaInformada(reserva.areaVenda)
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
  manual: { alta: boolean; media: boolean; baixa: boolean; precoMedio: boolean; valorM2: boolean },
): MercadoLivro | null {
  const leituraOk = principal != null && principal.alta + principal.media + principal.baixa > 0
  const alta = manual.alta ? (contagemInformada(reserva.alta) ?? 0) : leituraOk ? principal.alta : 0
  const media = manual.media ? (contagemInformada(reserva.media) ?? 0) : leituraOk ? principal.media : 0
  const baixa = manual.baixa ? (contagemInformada(reserva.baixa) ?? 0) : leituraOk ? principal.baixa : 0
  const precoMedio = manual.precoMedio
    ? moedaInformada(reserva.precoMedio)
    : principal?.precoMedio != null && principal.precoMedio > 0
      ? principal.precoMedio
      : null
  const valorM2 = manual.valorM2
    ? moedaInformada(reserva.valorM2)
    : principal?.valorM2 != null && principal.valorM2 > 0
      ? principal.valorM2
      : null
  const algumManual = manual.alta || manual.media || manual.baixa || manual.precoMedio || manual.valorM2
  if (!leituraOk && !algumManual) return null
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
  manual: { melhores: boolean; similares: boolean; superiores: boolean },
): PosicionamentoLivro | null {
  const leituraOk = principal != null && principal.melhores + principal.similares + principal.superiores > 0
  const algumManual = manual.melhores || manual.similares || manual.superiores
  if (!leituraOk && !algumManual) return null
  const melhores = manual.melhores ? (contagemInformada(reserva.melhores) ?? 0) : leituraOk ? principal.melhores : 0
  const similares = manual.similares ? (contagemInformada(reserva.similares) ?? 0) : leituraOk ? principal.similares : 0
  const superiores = manual.superiores ? (contagemInformada(reserva.superiores) ?? 0) : leituraOk ? principal.superiores : 0
  if (!algumManual && melhores + similares + superiores === 0) return null
  return { melhores, similares, superiores }
}
