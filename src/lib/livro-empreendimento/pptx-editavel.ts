import type { Page } from 'puppeteer'
import PptxGenJS from 'pptxgenjs'

const LARGURA = 1334 / 96
const ALTURA = 750 / 96

type Cor = { hex: string; transparencia: number }

type Trecho = {
  texto: string
  fonte: string
  tamanho: number
  negrito: boolean
  italico: boolean
  cor: string
  espaco: number
  quebra: boolean
}

type Item =
  | {
      tipo: 'forma'
      x: number
      y: number
      w: number
      h: number
      preenchimento: string | null
      transparencia: number
      linha: string | null
      espessura: number
      raio: number
    }
  | {
      tipo: 'imagem'
      x: number
      y: number
      w: number
      h: number
      src: string | null
      svg: string | null
      ajuste: 'cover' | 'contain' | 'fill'
    }
  | {
      tipo: 'texto'
      x: number
      y: number
      w: number
      h: number
      alinhar: 'left' | 'center' | 'right'
      quebra: boolean
      entrelinha: number
      nome: string
      trechos: Trecho[]
    }
  | {
      tipo: 'tabela'
      x: number
      y: number
      w: number
      h: number
      colunas: number[]
      alturas: number[]
      celulas: {
        texto: string
        preenchimento: string | null
        cor: string
        negrito: boolean
        italico: boolean
        alinhar: 'left' | 'center' | 'right'
        fonte: string
        tamanho: number
        borda: { pt: number; cor: string } | null
      }[][]
    }

type Cena = { fundo: string; itens: Item[] }

/**
 * Lê o HTML já desenhado no Chrome e devolve caixas de texto, formas,
 * tabelas e imagens. A função não pode usar nada de fora: o Puppeteer
 * executa o fonte dela dentro da página.
 */
function extrairSlidesDoDom(): Cena[] {
  const polegada = 96

  function polegadas(px: number): number {
    return Math.round((px / polegada) * 1000) / 1000
  }

  function corCss(valor: string): Cor | null {
    const texto = valor.trim()
    const partes = texto.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+%?))?/)
    if (!partes) return null
    const alfaBruto = partes[4]
    let alfa = 1
    if (alfaBruto) {
      alfa = alfaBruto.endsWith('%') ? Number(alfaBruto.replace('%', '')) / 100 : Number(alfaBruto)
    }
    if (!Number.isFinite(alfa) || alfa <= 0.01) return null
    const hex = [partes[1], partes[2], partes[3]]
      .map((canal) => Math.max(0, Math.min(255, Math.round(Number(canal)))).toString(16).padStart(2, '0'))
      .join('')
      .toUpperCase()
    return { hex, transparencia: Math.round((1 - alfa) * 100) }
  }

  function corGradiente(imagem: string): Cor | null {
    if (!imagem || !imagem.includes('gradient')) return null
    const cores = [...imagem.matchAll(/rgba?\([^)]+\)/g)]
      .map((achado) => corCss(achado[0]))
      .filter((cor): cor is Cor => cor != null)
    if (cores.length === 0) return null
    const transparencia = Math.round(cores.reduce((soma, cor) => soma + cor.transparencia, 0) / cores.length)
    return { hex: cores[0].hex, transparencia }
  }

  function fonte(familia: string): string {
    const nome = familia.toLowerCase()
    if (nome.includes('playfair')) return 'Playfair Display'
    if (nome.includes('georgia')) return 'Georgia'
    if (nome.includes('inter')) return 'Inter'
    if (nome.includes('arial') || nome.includes('helvetica')) return 'Arial'
    return 'Calibri'
  }

  function alinhamento(valor: string): 'left' | 'center' | 'right' {
    if (valor === 'center') return 'center'
    if (valor === 'right' || valor === 'end') return 'right'
    return 'left'
  }

  function caixaDe(el: Element, origem: DOMRect) {
    const rect = el.getBoundingClientRect()
    return {
      x: polegadas(rect.left - origem.left),
      y: polegadas(rect.top - origem.top),
      w: polegadas(rect.width),
      h: polegadas(rect.height),
      larguraPx: rect.width,
      alturaPx: rect.height,
    }
  }

  function visivel(el: Element): boolean {
    const estilo = getComputedStyle(el)
    if (estilo.display === 'none' || estilo.visibility === 'hidden' || Number(estilo.opacity) === 0) return false
    const rect = el.getBoundingClientRect()
    return rect.width > 0.5 || rect.height > 0.5
  }

  function ehFrase(el: Element): boolean {
    const tag = el.tagName
    if (tag === 'SVG' || tag === 'IMG' || tag === 'TABLE') return false
    if (tag === 'BR' || ['SPAN', 'EM', 'STRONG', 'B', 'I', 'A', 'SMALL', 'SUB', 'SUP', 'ABBR', 'MARK', 'U', 'S', 'CITE'].includes(tag)) {
      return true
    }
    const display = getComputedStyle(el).display
    return display === 'inline' || display === 'contents'
  }

  function donoDeTexto(el: Element): boolean {
    const tag = el.tagName
    if (['TABLE', 'THEAD', 'TBODY', 'TFOOT', 'TR', 'TD', 'TH', 'SVG', 'IMG', 'BR', 'SCRIPT', 'STYLE'].includes(tag)) {
      return false
    }
    const filhos = [...el.children]
    if (filhos.some((filho) => !ehFrase(filho))) return false
    return (el.textContent || '').replace(/\s+/g, '').length > 0
  }

  function trechoDe(texto: string, estilo: CSSStyleDeclaration, el: Element): Trecho {
    const peso = Number(estilo.fontWeight)
    const espaco = estilo.letterSpacing.endsWith('px') ? Number.parseFloat(estilo.letterSpacing) * 0.75 : 0
    return {
      texto,
      fonte: fonte(estilo.fontFamily),
      tamanho: Math.max(1, Math.round(Number.parseFloat(estilo.fontSize) * 0.75 * 10) / 10),
      negrito: estilo.fontWeight === 'bold' || (Number.isFinite(peso) && peso >= 600),
      italico: estilo.fontStyle === 'italic' || el.tagName === 'EM' || el.tagName === 'I',
      cor: corCss(estilo.color)?.hex || '1A1612',
      espaco: Number.isFinite(espaco) ? Math.round(espaco * 10) / 10 : 0,
      quebra: false,
    }
  }

  function coletarTrechos(el: Element, saida: Trecho[]) {
    const estilo = getComputedStyle(el)
    for (const no of el.childNodes) {
      if (no.nodeType === Node.TEXT_NODE) {
        const limpo = (no.textContent || '').replace(/\u00a0/g, ' ').replace(/\s+/g, ' ')
        if (!limpo || limpo === ' ') {
          if (saida.length > 0 && limpo === ' ') saida[saida.length - 1].texto += ' '
          continue
        }
        saida.push(trechoDe(limpo, estilo, el))
      } else if (no.nodeType === Node.ELEMENT_NODE) {
        const filho = no as Element
        if (filho.tagName === 'BR') {
          saida.push({ ...trechoDe('', estilo, el), quebra: true, texto: '' })
        } else {
          coletarTrechos(filho, saida)
        }
      }
    }
  }

  let svgSeq = 0

  function visitar(el: Element, origem: DOMRect, itens: Item[]) {
    if (!visivel(el)) return
    const tag = el.tagName
    if (tag === 'SCRIPT' || tag === 'STYLE') return
    const estilo = getComputedStyle(el)
    const caixa = caixaDe(el, origem)

    if (tag === 'SVG') {
      svgSeq += 1
      const id = `pptx-svg-${svgSeq}`
      el.setAttribute('data-pptx-svg', id)
      itens.push({
        tipo: 'imagem',
        x: caixa.x,
        y: caixa.y,
        w: Math.max(caixa.w, 0.05),
        h: Math.max(caixa.h, 0.05),
        src: null,
        svg: id,
        ajuste: 'contain',
      })
      return
    }

    if (tag === 'IMG') {
      const img = el as HTMLImageElement
      if (!(img.currentSrc || img.src)) return
      svgSeq += 1
      const id = `pptx-img-${svgSeq}`
      el.setAttribute('data-pptx-img', id)
      itens.push({ tipo: 'imagem', x: caixa.x, y: caixa.y, w: caixa.w, h: caixa.h, src: null, svg: id, ajuste: 'fill' })
      return
    }

    if (tag === 'TABLE') {
      const tabela = tabelaDe(el as HTMLTableElement, origem)
      if (tabela) itens.push(tabela)
      return
    }

    emitirFundo(el, estilo, caixa, itens)
    emitirPseudo(el, '::before', origem, itens)
    emitirPseudo(el, '::after', origem, itens)

    if (donoDeTexto(el)) {
      const trechos: Trecho[] = []
      coletarTrechos(el, trechos)
      const uteis = trechos.filter((trecho) => trecho.texto.trim() || trecho.quebra)
      if (uteis.length === 0) return
      let pendente = false
      const finais: Trecho[] = []
      for (const trecho of uteis) {
        if (trecho.quebra) {
          pendente = true
          continue
        }
        finais.push({ ...trecho, quebra: pendente })
        pendente = false
      }
      if (finais.length === 0) return
      const nome = finais.map((trecho) => trecho.texto).join('').replace(/\s+/g, ' ').trim().slice(0, 80)
      const entrelinhaPx = Number.parseFloat(estilo.lineHeight)
      itens.push({
        tipo: 'texto',
        x: caixa.x,
        y: caixa.y,
        w: caixa.w,
        h: caixa.h,
        alinhar: alinhamento(estilo.textAlign),
        quebra: estilo.whiteSpace !== 'nowrap' && estilo.whiteSpace !== 'pre',
        entrelinha: Number.isFinite(entrelinhaPx) ? Math.round(entrelinhaPx * 0.75 * 10) / 10 : 0,
        nome,
        trechos: finais,
      })
      return
    }

    for (const filho of el.children) visitar(filho, origem, itens)
  }

  function emitirFundo(el: Element, estilo: CSSStyleDeclaration, caixa: ReturnType<typeof caixaDe>, itens: Item[]) {
    const urls = [...estilo.backgroundImage.matchAll(/url\((['"]?)(.*?)\1\)/g)].map((achado) => achado[2]).filter(Boolean)
    const gradiente = corGradiente(estilo.backgroundImage)
    const solida = corCss(estilo.backgroundColor)
    const preenchimento = gradiente || solida
    const lados = [
      ['top', estilo.borderTopWidth, estilo.borderTopColor],
      ['right', estilo.borderRightWidth, estilo.borderRightColor],
      ['bottom', estilo.borderBottomWidth, estilo.borderBottomColor],
      ['left', estilo.borderLeftWidth, estilo.borderLeftColor],
    ] as const
    const ativos = lados
      .map(([lado, largura, cor]) => ({ lado, px: Number.parseFloat(largura), cor: corCss(cor) }))
      .filter((lado) => lado.px >= 0.4 && lado.cor)
    const raio = Number.parseFloat(estilo.borderTopLeftRadius) || 0
    const contorno = ativos.length >= 3 ? ativos[0] : null

    if (preenchimento || contorno) {
      const quasePagina = caixa.larguraPx > 1300 && caixa.alturaPx > 720 && el.tagName === 'SECTION'
      if (!quasePagina) {
        itens.push({
          tipo: 'forma',
          x: caixa.x,
          y: caixa.y,
          w: caixa.w,
          h: Math.max(caixa.h, 0.01),
          preenchimento: preenchimento?.hex ?? null,
          transparencia: preenchimento?.transparencia ?? 0,
          linha: contorno?.cor?.hex ?? null,
          espessura: contorno ? Math.max(0.5, contorno.px * 0.75) : 0,
          raio: raio > 0 ? polegadas(raio) : 0,
        })
      }
    }

    if (ativos.length > 0 && ativos.length < 3) {
      for (const lado of ativos) {
        const espessura = Math.max(polegadas(lado.px), 0.01)
        const linha = {
          tipo: 'forma' as const,
          x: caixa.x,
          y: caixa.y,
          w: caixa.w,
          h: espessura,
          preenchimento: lado.cor?.hex ?? 'D4AD68',
          transparencia: lado.cor?.transparencia ?? 0,
          linha: null,
          espessura: 0,
          raio: 0,
        }
        if (lado.lado === 'bottom') linha.y = caixa.y + Math.max(caixa.h - espessura, 0)
        if (lado.lado === 'right') {
          linha.x = caixa.x + Math.max(caixa.w - espessura, 0)
          linha.w = espessura
          linha.h = caixa.h
        }
        if (lado.lado === 'left') {
          linha.w = espessura
          linha.h = caixa.h
        }
        itens.push(linha)
      }
    }

    for (const url of urls) {
      itens.push({
        tipo: 'imagem',
        x: caixa.x,
        y: caixa.y,
        w: caixa.w,
        h: caixa.h,
        src: url,
        svg: null,
        ajuste: 'cover',
      })
    }
  }

  function emitirPseudo(el: Element, qual: '::before' | '::after', origem: DOMRect, itens: Item[]) {
    const estilo = getComputedStyle(el, qual)
    if (!estilo.content || estilo.content === 'none' || estilo.content === 'normal') return
    const largura = Number.parseFloat(estilo.width)
    const altura = Number.parseFloat(estilo.height)
    if (!(largura > 0) || !(altura > 0)) return
    const base = el.getBoundingClientRect()
    const esquerda = Number.parseFloat(estilo.left)
    const topo = Number.parseFloat(estilo.top)
    const cor = corCss(estilo.backgroundColor)
    if (!cor) return
    itens.push({
      tipo: 'forma',
      x: polegadas(base.left - origem.left + (Number.isFinite(esquerda) ? esquerda : 0)),
      y: polegadas(base.top - origem.top + (Number.isFinite(topo) ? topo : 0)),
      w: polegadas(largura),
      h: Math.max(polegadas(altura), 0.01),
      preenchimento: cor.hex,
      transparencia: cor.transparencia,
      linha: null,
      espessura: 0,
      raio: 0,
    })
  }

  function tabelaDe(tabela: HTMLTableElement, origem: DOMRect): Item | null {
    const linhas = [...tabela.rows]
    if (linhas.length === 0) return null
    const caixa = caixaDe(tabela, origem)
    const corpo = linhas.map((linha) => {
      const altura = polegadas(linha.getBoundingClientRect().height)
      const celulas = [...linha.cells].map((celula) => {
        const estilo = getComputedStyle(celula)
        const preenchimento = corCss(estilo.backgroundColor)
        const bordaPx = Number.parseFloat(estilo.borderBottomWidth)
        const bordaCor = corCss(estilo.borderBottomColor) || corCss(estilo.borderTopColor)
        return {
          texto: (celula.innerText || '').replace(/\s+/g, ' ').trim(),
          preenchimento: preenchimento?.hex ?? null,
          cor: corCss(estilo.color)?.hex || '1A1612',
          negrito: Number(estilo.fontWeight) >= 600 || estilo.fontWeight === 'bold',
          italico: estilo.fontStyle === 'italic',
          alinhar: alinhamento(estilo.textAlign),
          fonte: fonte(estilo.fontFamily),
          tamanho: Math.max(1, Math.round(Number.parseFloat(estilo.fontSize) * 0.75 * 10) / 10),
          borda: bordaPx >= 0.4 && bordaCor ? { pt: Math.max(0.5, bordaPx * 0.75), cor: bordaCor.hex } : null,
          altura,
        }
      })
      return celulas
    })
    const primeira = linhas[0]
    const colunas = [...primeira.cells].map((celula) => polegadas(celula.getBoundingClientRect().width))
    return {
      tipo: 'tabela',
      x: caixa.x,
      y: caixa.y,
      w: caixa.w,
      h: caixa.h,
      colunas,
      alturas: corpo.map((linha) => linha[0]?.altura || 0.3),
      celulas: corpo.map((linha) => linha.map(({ altura: _altura, ...celula }) => celula)),
    }
  }

  return [...document.querySelectorAll('.page')].map((pagina) => {
    const estilo = getComputedStyle(pagina)
    const fundo = corCss(estilo.backgroundColor)?.hex || 'F5F0E8'
    const origem = pagina.getBoundingClientRect()
    const itens: Item[] = []
    for (const filho of pagina.children) visitar(filho, origem, itens)
    return { fundo, itens }
  })
}

function dentroDoSlide<T extends { x: number; y: number; w: number; h: number }>(item: T): T | null {
  let { x, y, w, h } = item
  if (x < 0) {
    w += x
    x = 0
  }
  if (y < 0) {
    h += y
    y = 0
  }
  if (x >= LARGURA || y >= ALTURA) return null
  w = Math.min(w, LARGURA - x)
  h = Math.min(h, ALTURA - y)
  if (w < 0.008 || h < 0.008) return null
  if (w < 0.04 && h < 0.04) return null
  return { ...item, x, y, w, h }
}

async function dadosDaImagem(src: string): Promise<string | null> {
  const data = src.match(/^data:(image\/[a-zA-Z0-9.+-]+);base64,([a-z0-9+/=\s]+)$/i)
  if (data) return `${data[1]};base64,${data[2].replace(/\s/g, '')}`
  if (!/^https?:/i.test(src)) return null
  try {
    const resposta = await fetch(src, { signal: AbortSignal.timeout(12000) })
    if (!resposta.ok) return null
    const tipo = (resposta.headers.get('content-type') || 'image/jpeg').split(';')[0]
    if (!tipo.startsWith('image/')) return null
    const bytes = Buffer.from(await resposta.arrayBuffer())
    if (bytes.length < 32 || bytes.length > 12_000_000) return null
    return `${tipo};base64,${bytes.toString('base64')}`
  } catch {
    return null
  }
}

async function capturarMarcados(
  page: Page,
  ids: string[],
  atributo: 'data-pptx-svg' | 'data-pptx-img',
): Promise<Map<string, string>> {
  const saida = new Map<string, string>()
  const png = atributo === 'data-pptx-svg'
  for (const id of ids) {
    const elemento = await page.$(`[${atributo}="${id}"]`)
    if (!elemento) continue
    try {
      const foto = png
        ? await elemento.screenshot({ type: 'png', omitBackground: true })
        : await elemento.screenshot({ type: 'jpeg', quality: 82 })
      const mime = png ? 'image/png' : 'image/jpeg'
      saida.set(id, `${mime};base64,${Buffer.from(foto).toString('base64')}`)
    } catch {
      saida.delete(id)
    }
  }
  return saida
}

function bufferDoPptx(saida: unknown): Buffer {
  if (saida instanceof Uint8Array) return Buffer.from(saida)
  if (saida instanceof ArrayBuffer) return Buffer.from(saida)
  throw new Error('Falha ao montar o PowerPoint')
}

export async function montarPptxEditavel(page: Page): Promise<Buffer> {
  const codigo = `(${extrairSlidesDoDom.toString()})()`
  const cenas = await page.evaluate((fonte) => {
    const executar = new Function(`
      function __name(alvo) { return alvo }
      return ${fonte}
    `)
    return executar()
  }, codigo) as Cena[]
  if (!Array.isArray(cenas) || cenas.length === 0) {
    throw new Error('O book não tem páginas para o PowerPoint')
  }

  const capturas = cenas.flatMap((cena) => cena.itens.flatMap((item) => (
    item.tipo === 'imagem' && item.svg ? [item.svg] : []
  )))
  const svgs = await capturarMarcados(page, capturas.filter((id) => id.startsWith('pptx-svg-')), 'data-pptx-svg')
  const fotos = await capturarMarcados(page, capturas.filter((id) => id.startsWith('pptx-img-')), 'data-pptx-img')
  const imagens = new Map([...svgs, ...fotos])
  const apresentacao = new PptxGenJS()
  apresentacao.defineLayout({ name: 'BOOK', width: LARGURA, height: ALTURA })
  apresentacao.layout = 'BOOK'
  apresentacao.author = 'Casa Moní'
  apresentacao.title = 'Book do Empreendimento'

  for (const cena of cenas) {
    const slide = apresentacao.addSlide()
    slide.background = { color: cena.fundo || 'F5F0E8' }

    for (const item of cena.itens) {
      const posicao = dentroDoSlide(item)
      if (!posicao) continue

      if (item.tipo === 'forma' && posicao.tipo === 'forma') {
        const raio = posicao.raio > 0
        slide.addShape(raio ? apresentacao.ShapeType.roundRect : apresentacao.ShapeType.rect, {
          x: posicao.x,
          y: posicao.y,
          w: posicao.w,
          h: posicao.h,
          fill: posicao.preenchimento
            ? { color: posicao.preenchimento, transparency: posicao.transparencia }
            : { type: 'none' },
          line: posicao.linha
            ? { color: posicao.linha, width: posicao.espessura || 0.5 }
            : { type: 'none' },
          ...(raio ? { rectRadius: posicao.raio } : {}),
        })
        continue
      }

      if (item.tipo === 'imagem' && posicao.tipo === 'imagem') {
        const dados = posicao.svg
          ? imagens.get(posicao.svg) ?? null
          : posicao.src ? await dadosDaImagem(posicao.src) : null
        if (!dados) continue
        try {
          slide.addImage({
            data: dados,
            x: posicao.x,
            y: posicao.y,
            w: posicao.w,
            h: posicao.h,
          })
        } catch {
          continue
        }
        continue
      }

      if (item.tipo === 'texto' && posicao.tipo === 'texto') {
        const folga = posicao.alinhar === 'center' ? 0.04 : 0
        const x = Math.max(0, posicao.x - folga)
        const w = Math.min(LARGURA - x, posicao.w + (posicao.alinhar === 'center' ? 0.08 : 0.06))
        const h = Math.min(ALTURA - posicao.y, posicao.h + 0.04)
        slide.addText(
          posicao.trechos.map((trecho) => ({
            text: trecho.texto,
            options: {
              fontFace: trecho.fonte,
              fontSize: trecho.tamanho,
              bold: trecho.negrito,
              italic: trecho.italico,
              color: trecho.cor,
              charSpacing: trecho.espaco || undefined,
              softBreakBefore: trecho.quebra || undefined,
            },
          })),
          {
            x,
            y: posicao.y,
            w,
            h,
            margin: 0,
            valign: 'top',
            align: posicao.alinhar,
            wrap: posicao.quebra,
            isTextBox: true,
            objectName: posicao.nome || undefined,
            ...(posicao.trechos.some((trecho) => trecho.quebra) && posicao.entrelinha > 0
              ? { lineSpacing: posicao.entrelinha }
              : {}),
          },
        )
        continue
      }

      if (item.tipo === 'tabela' && posicao.tipo === 'tabela' && posicao.celulas.length > 0) {
        const soma = posicao.colunas.reduce((total, coluna) => total + coluna, 0)
        const escala = soma > 0 ? posicao.w / soma : 1
        slide.addTable(
          posicao.celulas.map((linha) => linha.map((celula) => ({
            text: celula.texto,
            options: {
              fill: celula.preenchimento ? { color: celula.preenchimento } : { type: 'none' as const },
              color: celula.cor,
              bold: celula.negrito,
              italic: celula.italico,
              align: celula.alinhar,
              valign: 'middle' as const,
              fontFace: celula.fonte,
              fontSize: celula.tamanho,
              margin: 0.06,
              border: celula.borda
                ? { type: 'solid' as const, pt: celula.borda.pt, color: celula.borda.cor }
                : { type: 'none' as const },
            },
          }))),
          {
            x: posicao.x,
            y: posicao.y,
            w: posicao.w,
            h: posicao.h,
            colW: posicao.colunas.map((coluna) => coluna * escala),
            rowH: posicao.alturas,
            border: { type: 'none' },
            fontFace: 'Inter',
            valign: 'middle',
          },
        )
      }
    }
  }

  return bufferDoPptx(await apresentacao.write({ outputType: 'nodebuffer' }))
}
