/**
 * Lê a coluna Score Moni do slide "5. Análise de mercado" no PPTX do Comitê.
 * Nota positiva: avaliações melhores. Zero: similares. Negativa: concorrentes superiores.
 */

import JSZip from 'jszip'
import { baixar, classificarLinkBca, listarPasta, tokensDrive } from '@/lib/livro-empreendimento/cenarios-bca'

export interface PosicionamentoComite {
  melhores: number
  similares: number
  superiores: number
}

export interface FichaCasaComite {
  suites: number
  banheiros: number
  vagas: number
  areaM2: number
}

export type TopografiaLote = 'Aclive' | 'Declive' | 'Plano'

export type ValorOcupacao = number | string | null

export interface OcupacaoComite {
  casasConstruidas: ValorOcupacao
  casasEmConstrucao: ValorOcupacao
  casasAVenda: ValorOcupacao
  anosCondominio: ValorOcupacao
  lotesDisponiveis: ValorOcupacao
  totalLotes: ValorOcupacao
}

export interface TopicoCondominio {
  titulo: string
  resumo: string
}

export interface FaixaLote {
  nome: string
  area: string
  preco: string
}

export interface LeituraComite {
  posicionamento: PosicionamentoComite | null
  ficha: FichaCasaComite | null
  topografia: TopografiaLote | null
  ocupacao: OcupacaoComite | null
  topicos: TopicoCondominio[]
  faixas: FaixaLote[]
}

const MIME_PPTX = 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
const MIME_SLIDES = 'application/vnd.google-apps.presentation'

export function contagemDasNotas(notas: number[]): PosicionamentoComite {
  const contagem: PosicionamentoComite = { melhores: 0, similares: 0, superiores: 0 }
  for (const nota of notas) {
    if (nota > 0) contagem.melhores += 1
    else if (nota < 0) contagem.superiores += 1
    else contagem.similares += 1
  }
  return contagem
}

async function lerSlides(buffer: Buffer): Promise<{ notas: number[]; ficha: FichaCasaComite | null; topografia: TopografiaLote | null; ocupacao: OcupacaoComite | null; topicos: TopicoCondominio[]; faixas: FaixaLote[] }> {
  const zip = await JSZip.loadAsync(buffer)
  const nomes = Object.keys(zip.files)
    .filter((nome) => /^ppt\/slides\/slide\d+\.xml$/i.test(nome))
    .sort((a, b) => numeroSlide(a) - numeroSlide(b))
  const notas: number[] = []
  let ficha: FichaCasaComite | null = null
  let corpus = ''
  let topicos: TopicoCondominio[] = []
  let faixas: FaixaLote[] = []
  for (const nome of nomes) {
    const xml = await zip.files[nome].async('string')
    notas.push(...notasDoSlide(xml))
    corpus += ` ${textoDoSlide(xml)}`
    const lidos = topicosDoSlide(xml)
    if (lidos.length > topicos.length) topicos = lidos
    const faixasLidas = faixasDoSlide(xml)
    if (faixasLidas.length > faixas.length) faixas = faixasLidas
    const lida = fichaDoSlide(xml)
    if (!lida) continue
    if (!ficha || (ficha.vagas === 0 && lida.vagas > 0)) ficha = lida
  }
  return { notas, ficha, topografia: topografiaDoTexto(corpus), ocupacao: ocupacaoDoTexto(corpus), topicos, faixas }
}

export async function notasDoPptx(buffer: Buffer): Promise<number[]> {
  const { notas } = await lerSlides(buffer)
  return notas
}

export async function leituraDaApresentacaoComite(
  link: string,
  email?: string,
): Promise<LeituraComite | null> {
  const buffer = await baixarPptxComite(link, email)
  if (!buffer) return null
  const { notas, ficha, topografia, ocupacao, topicos, faixas } = await lerSlides(buffer)
  return {
    posicionamento: notas.length > 0 ? contagemDasNotas(notas) : null,
    ficha,
    topografia,
    ocupacao,
    topicos,
    faixas,
  }
}

export async function posicionamentoDaApresentacaoComite(
  link: string,
  email?: string,
): Promise<PosicionamentoComite | null> {
  const leitura = await leituraDaApresentacaoComite(link, email)
  return leitura?.posicionamento ?? null
}

function textoDoSlide(xml: string): string {
  return [...xml.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)]
    .map((achado) => decodeXml(achado[1]))
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function topografiaDoTexto(texto: string): TopografiaLote | null {
  const plano = semAcento(texto)
  const perto = (palavra: string) => {
    const regra = new RegExp(`\\b(?:terreno|topografia|lote|relevo)\\b.{0,80}\\b${palavra}\\b|\\b${palavra}\\b.{0,40}\\b(?:terreno|topografia|lote|relevo)\\b`, 'g')
    return (plano.match(regra) ?? []).length
  }
  const aclive = perto('aclive') || (plano.match(/\baclive\b/g) ?? []).length
  const declive = perto('declive') || (plano.match(/\bdeclive\b/g) ?? []).length
  const planoTerreno = perto('plan[oa]')
  const maior = Math.max(aclive, declive, planoTerreno)
  if (maior === 0) return null
  if (aclive === maior) return 'Aclive'
  if (declive === maior) return 'Declive'
  return 'Plano'
}

function paragrafosDoXml(xml: string): string[] {
  return [...xml.matchAll(/<a:p(?:\s[^>]*)?>[\s\S]*?<\/a:p>/g)].map((paragrafo) =>
    [...paragrafo[0].matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)]
      .map((achado) => decodeXml(achado[1]))
      .join('')
      .replace(/\s+/g, ' ')
      .trim(),
  ).filter(Boolean)
}

export function faixasDosParagrafos(paragrafos: string[]): FaixaLote[] {
  const plano = paragrafos.map((item) => semAcento(item))
  const inicio = plano.findIndex((item) => /area do terreno|preco pedido/.test(item))
  if (inicio < 0) return []
  const fimRelativo = plano.slice(inicio + 1).findIndex((item) => /localizacao\s*-?\s*condo/.test(item))
  const fim = fimRelativo >= 0 ? inicio + 1 + fimRelativo : paragrafos.length
  const itens = paragrafos.slice(inicio + 1, fim).filter((item) => {
    const texto = semAcento(item)
    return texto.length > 0 && !/area do terreno|preco pedido/.test(texto)
  })
  const faixas: FaixaLote[] = []
  for (let i = 0; i + 2 < itens.length && faixas.length < 3; i += 1) {
    const nome = itens[i].trim()
    const area = itens[i + 1].trim().replace(/m2/gi, 'm²')
    const preco = itens[i + 2].trim()
    if (/≈|r\$|m²/i.test(nome)) continue
    if (!/m²/i.test(area) || !/r\$/i.test(preco)) continue
    faixas.push({ nome, area, preco })
    i += 2
  }
  return faixas.length >= 2 ? faixas : []
}

function faixasDoSlide(xml: string): FaixaLote[] {
  return faixasDosParagrafos(paragrafosDoXml(xml))
}

function resumirTopico(texto: string): string {
  const limpo = texto.replace(/\s+/g, ' ').trim()
  const frases = limpo.split(/(?<=[.!?])\s+/).filter(Boolean)
  const duas = frases.slice(0, 2).join(' ')
  const base = duas.length <= 170 ? duas : (frases[0] || limpo)
  if (base.length <= 155) return base.replace(/[.]+$/, '')
  const corte = base.slice(0, 155)
  const virgula = corte.lastIndexOf(', ')
  const espaco = corte.lastIndexOf(' ')
  const fim = virgula >= 90 ? virgula : espaco
  return base.slice(0, fim > 40 ? fim : 155).replace(/[,.\s]+$/, '')
}

function ehTituloTopico(texto: string): boolean {
  const limpo = texto.replace(/\s+/g, ' ').trim()
  if (limpo.length < 12 || limpo.length > 72) return false
  if (/[.!?:]/.test(limpo)) return false
  if (/range|obrigatorio|arquivo exemplo|breve descri/.test(semAcento(limpo))) return false
  const palavras = limpo.split(' ').filter(Boolean)
  return palavras.length >= 3 && palavras.length <= 10
}

export function topicosDosParagrafos(paragrafos: string[]): TopicoCondominio[] {
  const topicos: TopicoCondominio[] = []
  for (let i = 0; i < paragrafos.length - 1 && topicos.length < 3; i += 1) {
    const titulo = paragrafos[i].replace(/\s+/g, ' ').trim()
    const corpo = paragrafos[i + 1].replace(/\s+/g, ' ').trim()
    if (!ehTituloTopico(titulo) || corpo.length < 40 || ehTituloTopico(corpo)) continue
    topicos.push({ titulo, resumo: resumirTopico(corpo) })
    i += 1
  }
  return topicos.length >= 2 ? topicos : []
}

function topicosDoSlide(xml: string): TopicoCondominio[] {
  const paragrafos = [...xml.matchAll(/<a:p(?:\s[^>]*)?>[\s\S]*?<\/a:p>/g)].map((paragrafo) =>
    [...paragrafo[0].matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)]
      .map((achado) => decodeXml(achado[1]))
      .join('')
      .replace(/\s+/g, ' ')
      .trim(),
  ).filter(Boolean)
  return topicosDosParagrafos(paragrafos)
}

const NUM = '(\\d{1,3}(?:\\.\\d{3})+|\\d{1,5})'
const ATE = '(?:ate|a|e|\u2013|\u2014|-)'
const FAIXA = `${NUM}\\s*${ATE}\\s*${NUM}`
const APROX = '(?:aproximadamente\\s+|aprox\\.?\\s+|cerca de\\s+|em torno de\\s+|por volta de\\s+)?'
const CASA = '(?:casas?|unidades?)'
const TERRENO = '(?:lotes?|terrenos?)'
const CONSTRUIDA = '(?:construid|concluid|pront|edificad|entreg)'

function inteiroOcupacao(bruto: string | undefined): number | null {
  if (!bruto) return null
  const digitos = bruto.replace(/\./g, '')
  if (!/^\d+$/.test(digitos)) return null
  const n = Number(digitos)
  if (!Number.isFinite(n) || n > 20000) return null
  return n
}

function valorCapturado(achado: RegExpMatchArray | null): ValorOcupacao {
  if (!achado) return null
  const a = inteiroOcupacao(achado[1])
  const b = inteiroOcupacao(achado[2])
  if (a == null) return null
  if (b == null || a === b) return a
  const menor = Math.min(a, b)
  const maior = Math.max(a, b)
  return `${menor}\u2013${maior}`
}

function primeiroValor(texto: string, regras: RegExp[]): ValorOcupacao {
  for (const regra of regras) {
    const valor = valorCapturado(texto.match(regra))
    if (valor != null) return valor
  }
  return null
}

function regra(fonte: string): RegExp {
  return new RegExp(fonte, 'i')
}

function trechoProspeccao(plano: string): string | null {
  const inicio = plano.search(/prospeccao\s+condominio|tamanho lote padrao|tempo de condominio/)
  if (inicio < 0) return null
  const resto = plano.slice(inicio)
  const corte = resto.search(/\b(?:ticket medio|giro)\b/)
  const fim = corte > 40 ? corte : Math.min(resto.length, 1800)
  return resto.slice(0, fim)
}

function idadeDoTrecho(trecho: string, anoAtual: number): number | null {
  const anos = trecho.match(/(\d{1,3})\s*anos?\b/)
  if (anos) {
    const n = Number(anos[1])
    if (n <= 150) return n
  }
  const ano = trecho.match(/\b(19\d{2}|20\d{2})\b/)
  if (!ano) return null
  const fundacao = Number(ano[1])
  if (fundacao < 1950 || fundacao > anoAtual) return null
  return anoAtual - fundacao
}

function anosCondominioDe(plano: string, anoAtual: number): ValorOcupacao {
  const explicito = primeiroValor(plano, [
    regra(`${FAIXA}\\s*anos?\\s+de\\s+condominio`),
    regra(`tempo de condominio\\s*:?.{0,80}?${FAIXA}\\s*anos`),
    regra(`(?:idade(?:\\s+do\\s+condominio)?|condominio com)\\s*:?.{0,40}?${FAIXA}\\s*anos`),
    regra(`tempo de condominio\\s*:?.{0,80}?${NUM}\\s*anos`),
    regra(`idade(?:\\s+do\\s+condominio)?\\s*:?.{0,80}?${NUM}\\s*anos`),
    regra(`condominio com\\s*${NUM}\\s*anos`),
    regra(`${NUM}\\s*anos?\\s+de\\s+condominio`),
    regra(`${NUM}\\s*anos?\\s+de\\s+(?:existencia|fundacao|inauguracao)`),
  ])
  if (typeof explicito === 'number' && explicito <= 150) return explicito
  if (typeof explicito === 'string') return explicito

  const janelas = [
    /tempo de condominio\s*:?\s*([^.]{0,160})/,
    /idade(?:\s+do\s+condominio)?\s*:?\s*([^.]{0,80})/,
    /(?:inaugurad|fundad|lancad)\w*\s+em\s+((?:19|20)\d{2})/,
    /ano de (?:inauguracao|fundacao|lancamento)\s*:?\s*((?:19|20)\d{2})/,
    /(?:condominio|empreendimento).{0,30}desde\s+((?:19|20)\d{2})/,
  ]
  for (const janela of janelas) {
    const achado = plano.match(janela)
    if (!achado?.[1]) continue
    const idade = idadeDoTrecho(achado[1], anoAtual)
    if (idade != null) return idade
  }
  return null
}

function lerOcupacao(plano: string, anoAtual: number): OcupacaoComite {
  return {
    casasConstruidas: primeiroValor(plano, [
      regra(`${APROX}${FAIXA}\\s*${CASA}\\s*${CONSTRUIDA}`),
      regra(`${CASA}\\s*${CONSTRUIDA}\\w*\\s*:?\\s*${APROX}${FAIXA}`),
      regra(`${APROX}${NUM}\\s*${CASA}\\s*${CONSTRUIDA}`),
      regra(`${CASA}\\s*${CONSTRUIDA}\\w*\\s*:?\\s*${APROX}${NUM}`),
    ]),
    casasEmConstrucao: primeiroValor(plano, [
      regra(`entre\\s+${FAIXA}\\s*${CASA}?\\s*em\\s+(?:constru|obra|acabament)`),
      regra(`${FAIXA}\\s*${CASA}\\s*em\\s+(?:constru|obra|acabament)`),
      regra(`${NUM}\\s*${CASA}?\\s*em\\s+constru`),
      regra(`${NUM}\\s+${CASA}\\s+em\\s+(?:obra|acabament)`),
      regra(`em\\s+constru\\w*\\s*:?\\s*${APROX}${FAIXA}`),
      regra(`em\\s+constru\\w*\\s*:?\\s*${APROX}${NUM}`),
    ]),
    casasAVenda: primeiroValor(plano, [
      regra(`quantas casas estao a venda\\s*:?\\s*${APROX}${NUM}`),
      regra(`${APROX}${FAIXA}\\s*${CASA}\\s*(?:anunciad|a\\s*venda)`),
      regra(`${APROX}${NUM}\\s*${CASA}\\s*(?:estao\\s*)?(?:anunciad|a\\s*venda)`),
      regra(`${CASA}\\s*(?:anunciad\\w*|a\\s*venda)\\s*:?\\s*${APROX}${FAIXA}`),
      regra(`${CASA}\\s*(?:anunciad\\w*|a\\s*venda)\\s*:?\\s*${APROX}${NUM}`),
    ]),
    anosCondominio: anosCondominioDe(plano, anoAtual),
    lotesDisponiveis: primeiroValor(plano, [
      regra(`(?:restam|sobram)\\s*${FAIXA}\\s*${TERRENO}\\s*(?:ainda\\s*)?(?:a\\s*venda|disponiv)`),
      regra(`(?:restam|sobram)\\s*${NUM}\\s*${TERRENO}\\s*(?:ainda\\s*)?(?:a\\s*venda|disponiv)`),
      regra(`${FAIXA}\\s*${TERRENO}\\s*(?:ainda\\s*)?(?:a\\s*venda|disponiv|vagos?|livres?)`),
      regra(`${NUM}\\s*${TERRENO}\\s*(?:ainda\\s*)?(?:a\\s*venda|disponiv|vagos?|livres?)`),
      regra(`${TERRENO}\\s*(?:ainda\\s*)?(?:disponiv\\w*|a\\s*venda|vagos?|livres?)\\s*:?\\s*${APROX}${FAIXA}`),
      regra(`${TERRENO}\\s*(?:ainda\\s*)?(?:disponiv\\w*|a\\s*venda|vagos?|livres?)\\s*:?\\s*${APROX}${NUM}`),
    ]),
    totalLotes: primeiroValor(plano, [
      regra(`total de lotes\\s*:?\\s*${APROX}${FAIXA}`),
      regra(`total de lotes\\s*:?\\s*${APROX}${NUM}`),
      regra(`${FAIXA}\\s*lotes?\\s*(?:no total|totais|ao todo)`),
      regra(`${NUM}\\s*lotes?\\s*(?:no total|totais|ao todo)`),
      regra(`configuracao\\s*:?\\s*.{0,40}?${NUM}\\s*lotes?\\b`),
      regra(`\\b(?:totalizando|totalizam|composto por|existem|possui|sao|ha)\\s+${NUM}\\s*lotes?\\b`),
    ]),
  }
}

function semOcupacao(ocupacao: OcupacaoComite): boolean {
  return Object.values(ocupacao).every((valor) => valor == null)
}

function completarOcupacao(principal: OcupacaoComite, complemento: OcupacaoComite): OcupacaoComite {
  return {
    casasConstruidas: principal.casasConstruidas ?? complemento.casasConstruidas,
    casasEmConstrucao: principal.casasEmConstrucao ?? complemento.casasEmConstrucao,
    casasAVenda: principal.casasAVenda ?? complemento.casasAVenda,
    anosCondominio: principal.anosCondominio ?? complemento.anosCondominio,
    lotesDisponiveis: principal.lotesDisponiveis ?? complemento.lotesDisponiveis,
    totalLotes: principal.totalLotes ?? complemento.totalLotes,
  }
}

export function ocupacaoDoTexto(texto: string, anoAtual = new Date().getFullYear()): OcupacaoComite | null {
  const plano = semAcento(texto)
  const focado = trechoProspeccao(plano)
  const ocupacao = focado
    ? completarOcupacao(lerOcupacao(focado, anoAtual), lerOcupacao(plano, anoAtual))
    : lerOcupacao(plano, anoAtual)
  return semOcupacao(ocupacao) ? null : ocupacao
}

function fichaDoSlide(xml: string): FichaCasaComite | null {
  const texto = textoDoSlide(xml)
  const plano = semAcento(texto)
  if (!/\bcasa\s*:/.test(plano)) return null
  const linha = plano.match(/(\d+)\s*quartos?\s*[-–—]\s*(\d+)\s*banhos?\s*[-–—]\s*(\d+(?:[.,]\d+)?)\s*m/)
  if (!linha) return null
  const vagas = plano.match(/vagas\s*cobertas\s*\??\s*(\d+)/)
  const area = Number(linha[3].replace(',', '.'))
  if (!Number.isFinite(area)) return null
  return {
    suites: Number(linha[1]),
    banheiros: Number(linha[2]),
    vagas: vagas ? Number(vagas[1]) : 0,
    areaM2: area,
  }
}

function numeroSlide(nome: string): number {
  return Number(nome.match(/slide(\d+)/i)?.[1] ?? 0)
}

interface Caixa {
  x: number
  y: number
  cx: number
  cy: number
}

function notasDoSlide(xml: string): number[] {
  const plano = semAcento(xml)
  if (!/analise de mercado|batalha de casas|score\s*moni/.test(plano)) return []
  const rotulosScore = caixasComTexto(xml, /^score\s*moni$/)
  const rotulosPreco = caixasComTexto(xml, /^preco$/)
  const notas: number[] = []
  for (const frame of xml.match(/<p:graphicFrame[\s\S]*?<\/p:graphicFrame>/g) ?? []) {
    if (!frame.includes('<a:tbl')) continue
    const linhas = (frame.match(/<a:tr[\s\S]*?<\/a:tr>/g) ?? []).map(celulasDaLinha)
    const cabecalho = linhas.findIndex((linha) => linha.some((celula) => /^score\s*moni$/.test(semAcento(celula).trim())))
    const coluna = cabecalho >= 0
      ? linhas[cabecalho].findIndex((celula) => /^score\s*moni$/.test(semAcento(celula).trim()))
      : colunaScoreMoni(frame, rotulosScore, rotulosPreco)
    if (coluna == null || coluna < 0) continue
    for (const linha of linhas.slice(cabecalho >= 0 ? cabecalho + 1 : 0)) {
      const nota = notaCelula(linha[coluna] ?? '')
      if (nota != null) notas.push(nota)
    }
  }
  return notas
}

function colunaScoreMoni(frame: string, rotulosScore: Caixa[], rotulosPreco: Caixa[]): number | null {
  const faixas = faixasDaTabela(frame)
  if (faixas.length === 0) return null
  const topo = caixaDe(frame.match(/<p:xfrm[\s\S]*?<\/p:xfrm>/)?.[0] ?? '')?.y ?? 0
  const acima = (caixa: Caixa) => caixa.y < topo + 200000
  const alinhada = rotulosScore.filter(acima).map((caixa) => indiceDaFaixa(faixas, caixa)).find((indice) => indice != null)
  if (alinhada != null) return alinhada
  const preco = rotulosPreco.filter(acima).map((caixa) => indiceDaFaixa(faixas, caixa)).find((indice) => indice != null)
  if (preco != null && preco + 1 < faixas.length) return preco + 1
  return null
}

function faixasDaTabela(frame: string): Array<{ x0: number; x1: number }> {
  const origem = caixaDe(frame.match(/<p:xfrm[\s\S]*?<\/p:xfrm>/)?.[0] ?? '')
  if (!origem) return []
  const larguras = [...frame.matchAll(/<a:gridCol[^>]*\bw="(\d+)"/g)].map((achado) => Number(achado[1]))
  let x = origem.x
  return larguras.map((largura) => {
    const faixa = { x0: x, x1: x + largura }
    x += largura
    return faixa
  })
}

function indiceDaFaixa(faixas: Array<{ x0: number; x1: number }>, caixa: Caixa): number | null {
  const centro = caixa.x + caixa.cx / 2
  const indice = faixas.findIndex((faixa, posicao) => centro >= faixa.x0 && (posicao === faixas.length - 1 ? centro <= faixa.x1 : centro < faixa.x1))
  return indice >= 0 ? indice : null
}

function caixasComTexto(xml: string, texto: RegExp): Caixa[] {
  const caixas: Caixa[] = []
  for (const shape of xml.match(/<p:sp(?:\s[^>]*)?>[\s\S]*?<\/p:sp>/g) ?? []) {
    const lido = [...shape.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)].map((achado) => decodeXml(achado[1])).join(' ').replace(/\s+/g, ' ').trim()
    if (!texto.test(semAcento(lido))) continue
    const caixa = caixaDe(shape.match(/<a:xfrm[\s\S]*?<\/a:xfrm>/)?.[0] ?? '')
    if (!caixa || caixa.cx <= 0) continue
    caixas.push(caixa)
  }
  return caixas
}

function caixaDe(bloco: string): Caixa | null {
  const off = bloco.match(/<a:off[^>]*\bx="(-?\d+)"[^>]*\by="(-?\d+)"/)
  const ext = bloco.match(/<a:ext[^>]*\bcx="(\d+)"[^>]*\bcy="(\d+)"/)
  if (!off) return null
  return {
    x: Number(off[1]),
    y: Number(off[2]),
    cx: ext ? Number(ext[1]) : 0,
    cy: ext ? Number(ext[2]) : 0,
  }
}

function celulasDaLinha(linha: string): string[] {
  const celulas = linha.match(/<a:tc[\s\S]*?<\/a:tc>/g) ?? []
  return celulas.map((celula) => {
    const textos = [...celula.matchAll(/<a:t[^>]*>([^<]*)<\/a:t>/g)].map((achado) => decodeXml(achado[1]))
    return textos.join(' ').replace(/\s+/g, ' ').trim()
  })
}

function notaCelula(texto: string): number | null {
  const limpo = texto.replace(/\s/g, '').replace(/−/g, '-')
  const achado = limpo.match(/^([+-]?\d+)$/)
  if (!achado) return null
  const nota = Number(achado[1])
  return Number.isFinite(nota) ? nota : null
}

function semAcento(value: string): string {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
}

function decodeXml(value: string): string {
  return value
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#43;/g, '+')
    .replace(/&apos;/g, "'")
}

function ehZip(buffer: Buffer): boolean {
  return buffer.length > 4 && buffer[0] === 0x50 && buffer[1] === 0x4b
}

function classificarLinkComite(link: string): { tipo: 'pasta' | 'arquivo'; id: string } | null {
  let url: URL
  try {
    url = new URL(link.trim())
  } catch {
    return null
  }
  const apresentacao = url.pathname.match(/\/presentation\/d\/([a-zA-Z0-9_-]+)/)
  if (apresentacao) return { tipo: 'arquivo', id: apresentacao[1] }
  const base = classificarLinkBca(link)
  if (!base) return null
  if (base.tipo === 'pasta') return { tipo: 'pasta', id: base.id }
  return { tipo: 'arquivo', id: base.id }
}

async function baixarPptxComite(link: string, email?: string): Promise<Buffer | null> {
  const ref = classificarLinkComite(link)
  if (!ref) return null
  if (ref.tipo === 'arquivo') return baixarPptx(ref.id, undefined, email)
  for (const token of await tokensDrive(email)) {
    const arquivo = await acharComite(ref.id, token, 0)
    if (arquivo) return baixarPptx(arquivo.id, arquivo.mime, email)
  }
  return null
}

async function acharComite(
  folderId: string,
  token: string,
  profundidade: number,
): Promise<{ id: string; mime: string } | null> {
  const arquivos = await listarPasta(folderId, token)
  const comite = arquivos.find((arquivo) => ehApresentacao(arquivo) && /comit/i.test(semAcento(arquivo.nome)))
  if (comite) return { id: comite.id, mime: comite.mime }
  if (profundidade >= 2) return null
  for (const pasta of arquivos.filter((arquivo) => arquivo.mime === 'application/vnd.google-apps.folder')) {
    const achado = await acharComite(pasta.id, token, profundidade + 1)
    if (achado) return achado
  }
  return null
}

function ehApresentacao(arquivo: { nome: string; mime: string }): boolean {
  return arquivo.mime === MIME_SLIDES
    || arquivo.mime === MIME_PPTX
    || /presentation/i.test(arquivo.mime)
    || /\.pptx?$/i.test(arquivo.nome)
}

async function baixarPptx(id: string, mime: string | undefined, email?: string): Promise<Buffer | null> {
  const modos = mime === MIME_SLIDES ? ['export'] : ['media', 'export']
  const publico = await baixar(`https://drive.google.com/uc?export=download&id=${id}`)
  if (publico && ehZip(publico)) return publico
  for (const token of await tokensDrive(email)) {
    for (const modo of modos) {
      const url = modo === 'export'
        ? `https://www.googleapis.com/drive/v3/files/${id}/export?mimeType=${encodeURIComponent(MIME_PPTX)}&supportsAllDrives=true`
        : `https://www.googleapis.com/drive/v3/files/${id}?alt=media&supportsAllDrives=true`
      const arquivo = await baixar(url, token)
      if (arquivo && ehZip(arquivo)) return arquivo
    }
  }
  return null
}
