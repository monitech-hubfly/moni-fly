import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/lib/supabase/server'
import { renderBookHtml, type BookContext, type CondominioLivro } from '@/lib/livro-empreendimento/render-html'
import { generateBook } from '@/lib/livro-empreendimento/generate-pdf'
import { cenariosDaPlanilhaBca } from '@/lib/livro-empreendimento/cenarios-bca'
import { cenariosLivroFromUnknown, cenariosParaApresentacao } from '@/lib/livro-empreendimento/cenarios-livro'
import { leituraDaApresentacaoComite } from '@/lib/livro-empreendimento/comite-pptx'
import { mercadoDaPlanilha } from '@/lib/livro-empreendimento/mapa-competidores'
import { recuosComFonte, recuosDeMedidas, topografiaValida } from '@/lib/livro-empreendimento/recuos-lote'
import { completarFichaCasa, completarMercado, completarPosicionamento } from '@/lib/livro-empreendimento/ficha-tecnica'
import { campoManualMarcado } from '@/lib/livro-empreendimento/campo-manual'
import { faixasLoteFromUnknown, faixasLoteParaLivro } from '@/lib/condominios-faixas-lote'

function colunaLivroAusente(error: { code?: string; message?: string }): boolean {
  return error.code === '42703'
    || error.code === 'PGRST204'
    || /does not exist|schema cache/i.test(error.message ?? '')
}

function textoCurto(value: unknown, max = 600): string | undefined {
  if (typeof value !== 'string') return undefined
  const texto = value.replace(/\s+/g, ' ').trim()
  return texto ? texto.slice(0, max) : undefined
}

function urlHttp(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  try {
    const url = new URL(value.trim())
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined
    return url.href
  } catch {
    return undefined
  }
}

function urlFoto(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const texto = value.trim().replace(/\s+/g, '')
  if (/^data:image\/(jpeg|jpg|png|webp);base64,[a-z0-9+/=]+$/i.test(texto)) {
    return texto.length > 2_500_000 ? undefined : texto
  }
  return urlHttp(value)
}

function numeroLivro(value: unknown): number | null {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value !== 'string') return null
  let numero = value.trim().replace(/r\$/gi, '').replace(/m²|m2/gi, '').replace(/\s/g, '')
  if (!numero || !/\d/.test(numero)) return null
  const temVirgula = numero.includes(',')
  const temPonto = numero.includes('.')
  if (temVirgula && temPonto) numero = numero.replace(/\./g, '').replace(',', '.')
  else if (/^\d{1,3}(,\d{3})+$/.test(numero)) numero = numero.replace(/,/g, '')
  else if (temVirgula) numero = numero.replace(',', '.')
  else if (temPonto && /^\d{1,3}(\.\d{3})+$/.test(numero)) numero = numero.replace(/\./g, '')
  numero = numero.replace(/[^\d.-]/g, '')
  const n = Number(numero)
  return Number.isFinite(n) ? n : null
}

function moedaLivro(value: unknown): string | null {
  const n = numeroLivro(value)
  if (n == null) return null
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(n).replace(/\u00a0/g, ' ')
}

function somaMoedaLivro(a: unknown, b: unknown): string {
  const soma = (numeroLivro(a) ?? 0) + (numeroLivro(b) ?? 0)
  return moedaLivro(soma) ?? 'R$ 0,00'
}

function metroLivro(value: unknown): string | null {
  const n = numeroLivro(value)
  if (n == null) return null
  const texto = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(n)
  return `${texto} m²`
}

async function m2CasaDoCard(
  supabase: Awaited<ReturnType<typeof createClient>>,
  cardId: string | undefined,
): Promise<string | undefined> {
  const id = String(cardId ?? '').trim()
  if (!id) return undefined
  const { data: card, error } = await supabase
    .from('kanban_cards')
    .select('processo_step_one_id')
    .eq('id', id)
    .maybeSingle()
  if (error || !card) return undefined
  const processoId = String((card as { processo_step_one_id?: string | null }).processo_step_one_id ?? '').trim()
  if (!processoId) return undefined
  const { data: proc, error: procErr } = await supabase
    .from('processo_step_one')
    .select('m2_casa')
    .eq('id', processoId)
    .maybeSingle()
  if (procErr || !proc) return undefined
  const valor = (proc as { m2_casa?: number | string | null }).m2_casa
  if (valor == null || valor === '') return undefined
  return String(valor)
}

function imagensLote(value: unknown): string[] {
  if (!Array.isArray(value)) return []
  return value.slice(0, 3).map((item) => {
    if (typeof item !== 'string') return ''
    const texto = item.trim().replace(/\s+/g, '')
    if (!/^data:image\/(jpeg|png|webp);base64,[a-z0-9+/=]+$/i.test(texto)) return ''
    if (texto.length > 2_500_000) return ''
    return texto
  })
}

function conteudoSite(value: unknown): CondominioLivro | null {
  if (!value || typeof value !== 'object') return null
  const raw = value as Record<string, unknown>
  const vantagens = Array.isArray(raw.vantagens)
    ? raw.vantagens.flatMap((item) => {
        if (!item || typeof item !== 'object') return []
        const icone = textoCurto((item as { icone?: unknown }).icone, 20)
        const texto = textoCurto((item as { texto?: unknown }).texto, 180)
        if (!icone || !texto) return []
        return [{ icone, texto }]
      }).slice(0, 3)
    : []
  const fotos = Array.isArray(raw.fotos)
    ? raw.fotos.flatMap((item) => {
        const url = urlFoto(item)
        return url ? [url] : []
      }).slice(0, 12)
    : []
  return {
    nome: '',
    fotoPrincipal: urlFoto(raw.fotoPrincipal) ?? fotos[0],
    fotoSecundaria: urlFoto(raw.fotoSecundaria) ?? fotos[1],
    fotos,
    frasePrincipal: textoCurto(raw.frasePrincipal),
    fraseSecundaria: textoCurto(raw.fraseSecundaria, 160),
    subtitulo: textoCurto(raw.subtitulo),
    vantagensLocalizacao: vantagens,
  }
}

function topicosDoSite(value: unknown): BookContext['topicosCondominio'] {
  if (!value || typeof value !== 'object') return null
  const lista = (value as { topicos?: unknown }).topicos
  if (!Array.isArray(lista)) return null
  const topicos = lista.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const titulo = textoCurto((item as { titulo?: unknown }).titulo, 72)
    const resumo = textoCurto((item as { resumo?: unknown }).resumo, 180)
    if (!titulo || !resumo) return []
    return [{ titulo, resumo }]
  }).slice(0, 3)
  return topicos.length > 0 ? topicos : null
}

export const runtime = 'nodejs' // Puppeteer requer Node.js runtime — NÃO Edge
export const maxDuration = 120

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient()

    // Verificar autenticação
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
      return NextResponse.json({ error: 'Não autorizado' }, { status: 401 })
    }

    // Receber parâmetros. O gerador atual envia `codigo`; o contrato novo é `casa_codigo`.
    const body = await request.json()
    const { condominio_id, kanban_card_id, conteudo_site, imagens_lote, link_bca, valor_terreno, m2_terreno, m2_casa, lote, quadra, tipo_aquisicao_terreno, valor_compra_parcial, custo_obra, vgv_pretendido, formato, link_apresentacao_comite, link_mapa_competidores, recuo_frontal, recuo_fundos, recuo_lateral_direita, recuo_lateral_esquerda, topografia: topografiaNegocio, recuo_frontal_negocio, recuo_fundos_negocio, recuo_lateral_negocio, casa_suites, casa_banheiros, casa_vagas, casa_area, mercado_alta, mercado_media, mercado_baixa, mercado_preco_medio, mercado_valor_m2, pos_melhores, pos_similares, pos_superiores, manual_topografia, manual_recuo_frontal, manual_recuo_fundo, manual_recuo_lateral, manual_casa_suites, manual_casa_banheiros, manual_casa_vagas, manual_casa_area, manual_mercado_alta, manual_mercado_media, manual_mercado_baixa, manual_mercado_preco_medio, manual_mercado_valor_m2, manual_pos_melhores, manual_pos_similares, manual_pos_superiores, faixas_lote, faixas_lote_manual, cenarios_manual, cenarios_venda, cenarios_metro, cenarios_mes } = body as {
      casa_codigo?: string
      codigo?: string
      condominio_id?: string
      kanban_card_id?: string
      conteudo_site?: unknown
      imagens_lote?: unknown
      link_bca?: string
      valor_terreno?: string
      m2_terreno?: string
      m2_casa?: string
      lote?: string
      quadra?: string
      tipo_aquisicao_terreno?: string
      valor_compra_parcial?: string
      custo_obra?: string
      vgv_pretendido?: string
      formato?: string
      link_apresentacao_comite?: string
      link_mapa_competidores?: string
      recuo_frontal?: string
      recuo_fundos?: string
      recuo_lateral_direita?: string
      recuo_lateral_esquerda?: string
      topografia?: string
      recuo_frontal_negocio?: string
      recuo_fundos_negocio?: string
      recuo_lateral_negocio?: string
      casa_suites?: string
      casa_banheiros?: string
      casa_vagas?: string
      casa_area?: string
      mercado_alta?: string
      mercado_media?: string
      mercado_baixa?: string
      mercado_preco_medio?: string
      mercado_valor_m2?: string
      pos_melhores?: string
      pos_similares?: string
      pos_superiores?: string
      manual_topografia?: boolean
      manual_recuo_frontal?: boolean
      manual_recuo_fundo?: boolean
      manual_recuo_lateral?: boolean
      manual_casa_suites?: boolean
      manual_casa_banheiros?: boolean
      manual_casa_vagas?: boolean
      manual_casa_area?: boolean
      manual_mercado_alta?: boolean
      manual_mercado_media?: boolean
      manual_mercado_baixa?: boolean
      manual_mercado_preco_medio?: boolean
      manual_mercado_valor_m2?: boolean
      manual_pos_melhores?: boolean
      manual_pos_similares?: boolean
      manual_pos_superiores?: boolean
      faixas_lote?: unknown
      faixas_lote_manual?: boolean
      cenarios_manual?: unknown
      cenarios_venda?: unknown
      cenarios_metro?: unknown
      cenarios_mes?: unknown
    }
    const fontes = {
      topografia: campoManualMarcado(manual_topografia),
      recuoFrontal: campoManualMarcado(manual_recuo_frontal),
      recuoFundo: campoManualMarcado(manual_recuo_fundo),
      recuoLateral: campoManualMarcado(manual_recuo_lateral),
      suites: campoManualMarcado(manual_casa_suites),
      banheiros: campoManualMarcado(manual_casa_banheiros),
      vagas: campoManualMarcado(manual_casa_vagas),
      area: campoManualMarcado(manual_casa_area),
      alta: campoManualMarcado(manual_mercado_alta),
      media: campoManualMarcado(manual_mercado_media),
      baixa: campoManualMarcado(manual_mercado_baixa),
      precoMedio: campoManualMarcado(manual_mercado_preco_medio),
      valorM2: campoManualMarcado(manual_mercado_valor_m2),
      melhores: campoManualMarcado(manual_pos_melhores),
      similares: campoManualMarcado(manual_pos_similares),
      superiores: campoManualMarcado(manual_pos_superiores),
    }
    const formatoBook = formato === 'pptx' ? 'pptx' : 'pdf'
    const site = conteudoSite(conteudo_site)
    const casa_codigo = (body.casa_codigo ?? body.codigo)?.trim()

    if (!casa_codigo) {
      return NextResponse.json({ error: 'casa_codigo é obrigatório' }, { status: 400 })
    }

    // 1. Buscar dados do modelo de casa.
    // O seed guarda codigo curto (al) e nome (ALE). O frontend manda ALE.
    const { data: porCodigo, error: codigoError } = await supabase
      .from('casas_modelos')
      .select('*')
      .eq('codigo', casa_codigo)
      .eq('ativo', true)
      .maybeSingle()

    if (codigoError) {
      return NextResponse.json({ error: codigoError.message }, { status: 500 })
    }

    let casa = porCodigo
    if (!casa) {
      const { data: porNome, error: nomeError } = await supabase
        .from('casas_modelos')
        .select('*')
        .ilike('nome', casa_codigo)
        .eq('ativo', true)
        .maybeSingle()

      if (nomeError) {
        return NextResponse.json({ error: nomeError.message }, { status: 500 })
      }
      casa = porNome
    }

    if (!casa) {
      return NextResponse.json(
        { error: `Modelo de casa '${casa_codigo}' não encontrado` },
        { status: 404 }
      )
    }

    // 2. Buscar dados do condomínio (se fornecido)
    let condominioLivro: BookContext['condominio'] = null
    if (condominio_id) {
      const { data: cond, error: condError } = await supabase
        .from('condominios')
        .select('nome, cidade, estado, descricao_breve')
        .eq('id', condominio_id)
        .maybeSingle()

      if (condError) {
        return NextResponse.json({ error: condError.message }, { status: 500 })
      }
      if (!cond) {
        return NextResponse.json({ error: 'Condomínio não encontrado' }, { status: 404 })
      }

      const livroRes = await supabase
        .from('condominios')
        .select('livro_foto_principal, livro_foto_secundaria, livro_frase_principal, livro_frase_secundaria, livro_subtitulo, livro_vantagens_localizacao')
        .eq('id', condominio_id)
        .maybeSingle()

      if (livroRes.error && !colunaLivroAusente(livroRes.error)) {
        return NextResponse.json({ error: livroRes.error.message }, { status: 500 })
      }

      const livro = livroRes.error ? null : livroRes.data
      const descricao = typeof cond.descricao_breve === 'string' ? cond.descricao_breve.trim() : ''
      const vantagensDb = Array.isArray(livro?.livro_vantagens_localizacao)
        ? livro.livro_vantagens_localizacao as { icone: string; texto: string }[]
        : []
      condominioLivro = {
        nome: cond.nome,
        cidade: cond.cidade ?? undefined,
        estado: cond.estado ?? undefined,
        fotoPrincipal: site?.fotoPrincipal ?? livro?.livro_foto_principal ?? undefined,
        fotoSecundaria: site?.fotoSecundaria ?? livro?.livro_foto_secundaria ?? undefined,
        fotos: site?.fotos?.length ? site.fotos : undefined,
        frasePrincipal: site?.frasePrincipal ?? livro?.livro_frase_principal ?? undefined,
        fraseSecundaria: site?.fraseSecundaria ?? livro?.livro_frase_secundaria ?? undefined,
        subtitulo: site?.subtitulo ?? livro?.livro_subtitulo ?? (descricao || undefined),
        vantagensLocalizacao: site?.vantagensLocalizacao?.length
          ? site.vantagensLocalizacao
          : vantagensDb,
      }
    }

    const linkBca = typeof link_bca === 'string' ? link_bca.trim().slice(0, 2000) : ''
    const linkComite = typeof link_apresentacao_comite === 'string' ? link_apresentacao_comite.trim().slice(0, 2000) : ''
    const linkMapa = typeof link_mapa_competidores === 'string' ? link_mapa_competidores.trim().slice(0, 2000) : ''
    let cenarios: BookContext['cenarios'] = null
    let posicionamento: BookContext['posicionamento'] = null
    let fichaCasa: BookContext['fichaCasa'] = null
    let topografia: BookContext['topografia'] = null
    let ocupacao: BookContext['ocupacao'] = null
    let topicosCondominio: BookContext['topicosCondominio'] = topicosDoSite(conteudo_site)
    let faixasLote: BookContext['faixasLote'] = null
    let mercado: BookContext['mercado'] = null
    let avisoBca: string | undefined
    let avisoComite: string | undefined
    let avisoMapa: string | undefined
    if (linkBca) {
      try {
        cenarios = await cenariosDaPlanilhaBca(linkBca, user.email ?? undefined)
        if (!cenarios) {
          avisoBca = 'A pasta do BCA está fechada e os cenários de venda ficaram zerados.'
        }
      } catch (falha) {
        console.error('[livro-empreendimento] BCA', falha)
        avisoBca = 'Não foi possível ler a planilha do BCA. Os cenários de venda ficaram zerados.'
      }
    }
    if (campoManualMarcado(cenarios_manual)) {
      cenarios = cenariosParaApresentacao(cenariosLivroFromUnknown(
        cenarios_venda,
        cenarios_metro,
        cenarios_mes,
        true,
      ))
      avisoBca = undefined
    }

    if (linkMapa) {
      try {
        mercado = await mercadoDaPlanilha(linkMapa, user.email ?? undefined)
        if (!mercado) {
          avisoMapa = 'A planilha do mapa de competidores está fechada e a análise de mercado ficou zerada.'
        }
      } catch (falha) {
        console.error('[livro-empreendimento] Mapa', falha)
        avisoMapa = 'Não foi possível ler o mapa de competidores. A análise de mercado ficou zerada.'
      }
    }

    if (linkComite) {
      try {
        const leitura = await leituraDaApresentacaoComite(linkComite, user.email ?? undefined)
        posicionamento = leitura?.posicionamento ?? null
        fichaCasa = leitura?.ficha ?? null
        topografia = leitura?.topografia ?? null
        ocupacao = leitura?.ocupacao ?? null
        if (!topicosCondominio?.length) {
          topicosCondominio = leitura?.topicos?.length ? leitura.topicos : null
        }
        faixasLote = leitura?.faixas?.length ? leitura.faixas : null
        if (!completarPosicionamento(posicionamento, { melhores: pos_melhores, similares: pos_similares, superiores: pos_superiores }, fontes)) {
          avisoComite = 'A apresentação do comitê está fechada e o posicionamento ficou zerado.'
        }
      } catch (falha) {
        console.error('[livro-empreendimento] Comitê', falha)
        if (!completarPosicionamento(null, { melhores: pos_melhores, similares: pos_similares, superiores: pos_superiores }, fontes)) {
          avisoComite = 'Não foi possível ler a apresentação do comitê. O posicionamento ficou zerado.'
        }
      }
    }

    // 3. Montar contexto do book
    const ctx: BookContext = {
      casa: {
        codigo: casa.codigo,
        nome: casa.nome,
        area_m2: Number(casa.area_m2),
        num_suites: casa.num_suites,
        num_banheiros: casa.num_banheiros,
        num_vagas: casa.num_vagas,
        dimensoes: casa.dimensoes ?? '',
        preco_base: Number(casa.preco_base),
        descricao: casa.descricao ?? undefined,
        imagens: Array.isArray(casa.imagens) ? casa.imagens : [],
        especificacoes: casa.especificacoes ?? {},
      },
      condominio: condominioLivro,
      imagensLote: imagensLote(imagens_lote),
      cenarios,
      valorTerreno: moedaLivro(valor_terreno),
      valorEmAberto: String(tipo_aquisicao_terreno ?? '').trim() === 'Permuta Parcial'
        ? (moedaLivro(valor_compra_parcial) ?? 'R$ 0,00')
        : null,
      valorTotalCredito: String(tipo_aquisicao_terreno ?? '').trim() === 'Permuta Parcial'
        ? somaMoedaLivro(valor_compra_parcial, custo_obra)
        : null,
      areaTerreno: metroLivro(m2_terreno),
      lote: textoCurto(lote, 40) ?? null,
      quadra: textoCurto(quadra, 40) ?? null,
      topografia: fontes.topografia ? topografiaValida(topografiaNegocio) : topografia,
      fichaCasa: completarFichaCasa(fichaCasa, {
        suites: casa_suites,
        banheiros: casa_banheiros,
        vagas: casa_vagas,
        areaM2: casa_area,
        areaVenda: (await m2CasaDoCard(supabase, kanban_card_id)) || m2_casa,
      }, fontes),
      mercado: completarMercado(mercado, {
        alta: mercado_alta,
        media: mercado_media,
        baixa: mercado_baixa,
        precoMedio: mercado_preco_medio,
        valorM2: mercado_valor_m2,
      }, fontes),
      recuos: recuosComFonte(
        {
          frontal: textoCurto(recuo_frontal, 80) ?? null,
          fundos: textoCurto(recuo_fundos, 80) ?? null,
          direita: textoCurto(recuo_lateral_direita, 80) ?? null,
          esquerda: textoCurto(recuo_lateral_esquerda, 80) ?? null,
        },
        recuosDeMedidas(recuo_frontal_negocio, recuo_fundos_negocio, recuo_lateral_negocio),
        { frontal: fontes.recuoFrontal, fundos: fontes.recuoFundo, lateral: fontes.recuoLateral },
      ),
      ocupacao,
      topicosCondominio,
      faixasLote: campoManualMarcado(faixas_lote_manual)
        ? faixasLoteParaLivro(faixasLoteFromUnknown(faixas_lote))
        : faixasLote,
      faixasDigitadas: campoManualMarcado(faixas_lote_manual),
      valorObra: moedaLivro(custo_obra),
      vgvTarget: moedaLivro(vgv_pretendido),
      posicionamento: completarPosicionamento(posicionamento, {
        melhores: pos_melhores,
        similares: pos_similares,
        superiores: pos_superiores,
      }, fontes),
    }

    // 4. Renderizar HTML das 27 páginas
    const html = renderBookHtml(ctx)

    // 5. Só o formato pedido
    const arquivo = await generateBook(html, formatoBook)
    const extensao = formatoBook === 'pptx' ? 'pptx' : 'pdf'
    const contentType = formatoBook === 'pptx'
      ? 'application/vnd.openxmlformats-officedocument.presentationml.presentation'
      : 'application/pdf'

    // 6. Upload para Supabase Storage
    const timestamp = Date.now()
    const nomeBase = `book-empreendimento-${casa.codigo}`
    const storagePath = `livros/${casa.codigo}/${timestamp}.${extensao}`
    const bucket = supabase.storage.from('livros-empreendimento')

    const { error: uploadError } = await bucket.upload(storagePath, arquivo, {
      contentType,
      upsert: false,
    })

    if (uploadError) {
      console.error('[livro-empreendimento] Upload error:', uploadError)
      return NextResponse.json({ error: 'Falha ao salvar o book' }, { status: 500 })
    }

    // 6. Registrar no banco
    await supabase.from('livros_empreendimento').insert({
      casa_modelo_id: casa.id,
      condominio_id: condominio_id ?? null,
      kanban_card_id: kanban_card_id ?? null,
      gerado_por: user.id,
      storage_path: storagePath,
      versao: 1,
      contexto_json: {
        casa: ctx.casa,
        condominio: ctx.condominio,
        formato: formatoBook,
      },
    })

    // 7. URL assinada (válida por 1 hora)
    const { data: signedData, error: signError } = await bucket.createSignedUrl(storagePath, 3600, {
      download: `${nomeBase}.${extensao}`,
    })

    if (signError || !signedData?.signedUrl) {
      return NextResponse.json({ error: 'Falha ao gerar URL de download' }, { status: 500 })
    }

    return NextResponse.json({
      url: signedData.signedUrl,
      formato: formatoBook,
      storage_path: storagePath,
      aviso_bca: avisoBca,
      aviso_comite: avisoComite,
      aviso_mapa: avisoMapa,
    })

  } catch (error) {
    console.error('[livro-empreendimento] Erro inesperado:', error)
    const message = error instanceof Error ? error.message : 'Erro interno do servidor'
    return NextResponse.json({ error: message }, { status: 500 })
  }
}
