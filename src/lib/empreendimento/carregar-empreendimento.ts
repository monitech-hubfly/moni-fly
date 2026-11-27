// src/lib/empreendimento/carregar-empreendimento.ts
import { createClient } from '@/lib/supabase/server';
import { tryCreateAdminClient } from '@/lib/supabase/admin';
import { parsePlanilhaLotesBuffer } from '@/lib/simulador/parse-planilha-lotes';
import { montarTemplateParaEngine } from '@/lib/simulador/montar-template-jornada';
import { calcularOferta } from '@/lib/simulador/calcular-oferta';
import { valorExibidoNaJornada } from '@/lib/simulador/valor-exibido-jornada';
import { resultadoPrecisaRevisao } from '@/lib/simulador/revisao-oferta';
import {
  mapSimulacaoRow,
  mapTemplateRow,
  prazoFase1DePrazoSalvo,
} from '@/lib/loteamento-simulador-template';
import {
  ERRO_CUSTOMIZACAO_INDISPONIVEL,
  LOG_JORNADA_CUSTOMIZACAO,
  parseItemCustomizacaoCasa,
} from '@/lib/empreendimento/customizacao-itens';
import type {
  EmpreendimentoPublico,
  LotePublicoEmp,
  ItemCustomizacao,
  ItemCustomizacaoCasa,
  OfertaEmpreendimento,
  TemplateConfigPublico,
} from '@/app/empreendimento/[slug]/types';

const BUCKET = 'processo-docs';

type ClientLike = NonNullable<ReturnType<typeof tryCreateAdminClient>>;

function numOrNull(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function asRecord(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  return {};
}

function primeiroPositivo(...vals: Array<number | null | undefined>): number | null {
  for (const v of vals) {
    if (v != null && Number.isFinite(v) && v > 0) return v;
  }
  return null;
}

function parseItem(raw: unknown): ItemCustomizacao | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = String(r.id ?? '').trim();
  const nome = String(r.nome ?? '').trim();
  const categoria = String(r.categoria ?? '');
  if (!id || !nome) return null;
  if (categoria !== 'kit_moni' && categoria !== 'gadget') return null;
  return {
    id,
    categoria: categoria as 'kit_moni' | 'gadget',
    nome,
    descricao: r.descricao != null ? String(r.descricao) : null,
    valor: Number(r.valor ?? 0),
    ordem: Number(r.ordem ?? 0),
  };
}

function n0(v: number | null | undefined): number {
  return v != null && Number.isFinite(v) ? v : 0;
}

/** Mesmo VTE à vista da tela da Helenna (`OfertaDetalheLeitura`). */
function vteAvistaEspelhoHelenna(
  sim: ReturnType<typeof mapSimulacaoRow>,
  templateRow: Record<string, unknown> | null,
): number | null {
  if (templateRow) {
    try {
      const tpl = montarTemplateParaEngine(mapTemplateRow(templateRow));
      const r = calcularOferta(tpl, {
        valor_lote: n0(sim.valor_lote),
        valor_casa: n0(sim.valor_casa),
        valor_customizacao: n0(sim.valor_customizacao),
        valor_acoplamento: n0(sim.valor_acoplamento),
        valor_ja_pago: n0(sim.valor_ja_pago),
        prazo_meses: prazoFase1DePrazoSalvo(sim.prazo_meses, tpl.prazo_obra_meses),
        parcela_mensal: n0(sim.parcela_mensal),
        renda_cliente: n0(sim.renda_cliente),
        prazo_financiamento_anos: Math.max(0, Math.round(n0(sim.prazo_financiamento_anos))),
        taxa_financiamento_anual: sim.taxa_financiamento_anual ?? undefined,
      });
      if (r.vte_avista > 0) return r.vte_avista;
    } catch (err) {
      console.error('[empreendimento] vte Helenna', sim.id, err);
    }
  }
  const salvo = sim.vte_avista;
  return salvo != null && Number.isFinite(salvo) && salvo > 0 ? salvo : null;
}

function parseTemplate(raw: unknown): TemplateConfigPublico | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = String(r.id ?? '').trim();
  if (!id) return null;
  return {
    id,
    link_token: String(r.link_token ?? ''),
    prazo_obra_meses: Number(r.prazo_obra_meses ?? 0),
    valor_lote_padrao: r.valor_lote_padrao != null ? Number(r.valor_lote_padrao) : null,
    taxa_juros_financiamento_anual:
      r.taxa_juros_financiamento_anual != null ? Number(r.taxa_juros_financiamento_anual) : null,
    taxa_juros_parcelado_mes:
      r.taxa_juros_parcelado_mes != null ? Number(r.taxa_juros_parcelado_mes) : null,
    perc_entrada_minima: r.perc_entrada_minima != null ? Number(r.perc_entrada_minima) : null,
    perc_entrada_sugerida: r.perc_entrada_sugerida != null ? Number(r.perc_entrada_sugerida) : null,
    perc_parcela_mensal: r.perc_parcela_mensal != null ? Number(r.perc_parcela_mensal) : null,
    perc_cp: r.perc_cp != null ? Number(r.perc_cp) : null,
    num_meses_cp: r.num_meses_cp != null ? Number(r.num_meses_cp) : null,
    itbi_percentual: r.itbi_percentual != null ? Number(r.itbi_percentual) : null,
    pct_taxa_plataforma: r.pct_taxa_plataforma != null ? Number(r.pct_taxa_plataforma) : null,
    pct_taxa_gestao: r.pct_taxa_gestao != null ? Number(r.pct_taxa_gestao) : null,
    tipo_taxa_gestao: r.tipo_taxa_gestao != null ? String(r.tipo_taxa_gestao) : null,
    taxa_gestao_valor: r.taxa_gestao_valor != null ? Number(r.taxa_gestao_valor) : null,
    tipo_juros_cp:
      r.tipo_juros_cp == null
        ? undefined
        : String(r.tipo_juros_cp).trim().toLowerCase() === 'total'
          ? 'total'
          : 'mes_a_mes',
    percentual_plataforma_entrada:
      r.percentual_plataforma_entrada != null ? Number(r.percentual_plataforma_entrada) : null,
    pct_plataforma_entrada: null,
    pct_impostos: r.pct_impostos != null ? Number(r.pct_impostos) : null,
    pct_impostos_recursos_proprios:
      r.pct_impostos_recursos_proprios != null ? Number(r.pct_impostos_recursos_proprios) : null,
    pct_comissao_corretor: r.pct_comissao_corretor != null ? Number(r.pct_comissao_corretor) : null,
    pct_lucro_loteadora: r.pct_lucro_loteadora != null ? Number(r.pct_lucro_loteadora) : null,
    pct_lucro_moni: r.pct_lucro_moni != null ? Number(r.pct_lucro_moni) : null,
    pct_lucro_franqueado: r.pct_lucro_franqueado != null ? Number(r.pct_lucro_franqueado) : null,
  };
}

const ERRO_LOTES_INDISPONIVEIS =
  'Não foi possível carregar a lista de lotes agora. Tente novamente em alguns minutos.';

async function carregarLotesDaPlanilha(
  planilhaPath: string,
  planilhaNome: string,
): Promise<LotePublicoEmp[]> {
  const supabase = await createClient();
  const admin = tryCreateAdminClient();

  const clients = [admin, supabase as unknown as typeof admin].filter(Boolean);

  for (const client of clients) {
    if (!client) continue;
    const { data, error } = await client.storage.from(BUCKET).download(planilhaPath);
    if (error || !data) {
      console.error('[empreendimento] download planilha de lotes:', error?.message ?? 'sem arquivo', {
        path: planilhaPath,
        nome: planilhaNome,
      });
      continue;
    }
    try {
      let buf: ArrayBuffer;
      if (data instanceof ArrayBuffer) {
        buf = data;
      } else if (typeof (data as Blob).arrayBuffer === 'function') {
        buf = await (data as Blob).arrayBuffer();
      } else {
        const view = new Uint8Array(await (data as Blob).arrayBuffer());
        buf = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
      }
      const linhas = parsePlanilhaLotesBuffer(buf, planilhaNome);
      return linhas.map((l, i) => ({
        id: `planilha:${i}:${l.codigo}`,
        codigo: l.codigo,
        rotulo: l.quadra && l.lote ? `${l.quadra}${l.lote}` : l.lote || l.codigo,
        valor: l.valor ?? 0,
        acoplamento: l.valorAcoplamento,
        disponivel: l.disponivel,
        frente_m: l.frente_m,
        fundo_m: l.fundo_m,
        lateral1_m: l.lateral1_m,
        lateral2_m: l.lateral2_m,
        area_m2: l.area_m2,
        topografia: null,
      }));
    } catch (err) {
      console.error('[empreendimento] parse planilha de lotes:', err, {
        path: planilhaPath,
        nome: planilhaNome,
      });
    }
  }
  console.error('[empreendimento] nenhum lote carregado da planilha', {
    path: planilhaPath,
    nome: planilhaNome,
  });
  return [];
}

function jsonValorNumerico(raw: unknown): number | null {
  if (raw == null || typeof raw !== 'object') return null;
  return numOrNull((raw as { valor?: unknown }).valor);
}

/**
 * A jornada pública recebe da RPC alguns nomes antigos já preenchidos com a coluna nova
 * (`itbi_percentual` = `pct_itbi`, `perc_cp` = `taxa_juros_credito_ponte`,
 * `perc_entrada_sugerida` = premissa parcial). Aqui a coluna nova fica por cima
 * e a premissa deixa de entrar na entrada. A RPC não é alterada.
 * `perc_parcela_mensal` não entra nesta função.
 */
function colunasNovasDoTemplate(
  base: TemplateConfigPublico,
  row: Record<string, unknown> | null,
): TemplateConfigPublico {
  const itbi = row ? numOrNull(row.pct_itbi) : numOrNull(base.pct_itbi ?? base.itbi_percentual);
  const juros = row
    ? numOrNull(row.taxa_juros_credito_ponte)
    : numOrNull(base.taxa_juros_credito_ponte ?? base.perc_cp);
  const plataforma = row
    ? numOrNull(row.percentual_plataforma_entrada)
    : numOrNull(base.percentual_plataforma_entrada);
  const prazo = row ? numOrNull(row.prazo_obra_meses) : numOrNull(base.prazo_obra_meses);
  return {
    ...base,
    perc_entrada_minima: row
      ? jsonValorNumerico(row.entrada_minima_loteadora)
      : base.perc_entrada_minima,
    perc_entrada_sugerida: null,
    pct_plataforma_entrada: null,
    percentual_plataforma_entrada: plataforma,
    pct_itbi: itbi ?? 0,
    itbi_percentual: itbi ?? 0,
    taxa_juros_credito_ponte: juros ?? 0,
    perc_cp: juros ?? 0,
    prazo_obra_meses: prazo ?? 0,
  };
}

/**
 * Passo 2 da jornada = ofertas nomeadas da Helenna (`simulacoes_pagamento`)
 * ligadas a um empreendimento do card. O vínculo é inputs.empreendimento_id,
 * o mesmo do accordion Modelo e Simulações IMOB, e o id precisa existir em
 * imob_card_empreendimentos do card com tipo diferente de showroom.
 * Oferta sem esse vínculo fica de fora, em revisão ou não.
 * Nunca lista o snapshot IMOB (`valor_avista` 1.465.200).
 * Oferta cujo bloco IMOB foi removido do card também fica de fora.
 */
async function enriquecerOfertasETemplate(
  cardId: string,
  template: TemplateConfigPublico | null,
): Promise<{
  ofertas: OfertaEmpreendimento[];
  template: TemplateConfigPublico | null;
  ofertasEmRevisao: string[];
  todasOfertasEmRevisao: boolean;
}> {
  const admin = tryCreateAdminClient();
  const supabase = (await createClient()) as unknown as ClientLike;
  const client: ClientLike = admin ?? supabase;

  if (!admin) {
    console.error(
      '[empreendimento] service role indisponível — ofertas da Helenna podem ficar vazias (RLS)',
    );
  }

  const { data: imobRows, error: imobErr } = await client
    .from('imob_card_empreendimentos')
    .select('id, tipo, produto_modelo, valor_base_casa, valor_acoplamento')
    .eq('card_id', cardId);

  if (imobErr) {
    console.error('[empreendimento] enriquecer ofertas IMOB:', imobErr.message);
  }

  const imobById = new Map<
    string,
    {
      produto_modelo: string | null;
      valor_base_casa: number | null;
      valor_acoplamento: number | null;
    }
  >();
  for (const row of (imobRows ?? []) as Record<string, unknown>[]) {
    const id = String(row.id ?? '').trim();
    if (!id) continue;
    if (String(row.tipo ?? 'empreendimento').trim() === 'showroom') continue;
    imobById.set(id, {
      produto_modelo: row.produto_modelo != null ? String(row.produto_modelo).trim() || null : null,
      valor_base_casa: numOrNull(row.valor_base_casa),
      valor_acoplamento: numOrNull(row.valor_acoplamento),
    });
  }

  let simRows: Record<string, unknown>[] | null = null;
  const simQuery = await client
    .from('simulacoes_pagamento')
    .select('*')
    .eq('kanban_card_id', cardId)
    .not('nome', 'is', null)
    .order('created_at', { ascending: true });
  if (simQuery.error) {
    console.error('[empreendimento] enriquecer ofertas simulação:', simQuery.error.message);
    const retry = await client
      .from('simulacoes_pagamento')
      .select('id, nome, valor_lote, valor_casa, valor_customizacao, valor_ja_pago, prazo_meses, renda_cliente, prazo_financiamento_anos, taxa_financiamento_anual, parcela_mensal, resultado, inputs, created_at')
      .eq('kanban_card_id', cardId)
      .not('nome', 'is', null)
      .order('created_at', { ascending: true });
    if (retry.error) {
      console.error('[empreendimento] enriquecer ofertas simulação retry:', retry.error.message);
    } else {
      simRows = (retry.data ?? []) as Record<string, unknown>[];
    }
  } else {
    simRows = (simQuery.data ?? []) as Record<string, unknown>[];
  }

  const { data: tplRow } = await client
    .from('loteamento_simulador_templates')
    .select('*')
    .eq('kanban_card_id', cardId)
    .maybeSingle();
  const templateRow = tplRow ? (tplRow as Record<string, unknown>) : null;

  const ofertasDaHelenna: OfertaEmpreendimento[] = [];
  const ofertasEmRevisao: string[] = [];
  let elegiveis = 0;
  let emRevisao = 0;
  for (const row of simRows ?? []) {
    const sim = mapSimulacaoRow(row);
    const nome = String(sim.nome ?? '').trim();
    if (!sim.id || !nome) continue;
    const inp = asRecord(row.inputs);
    const empId = String(inp.empreendimento_id ?? '').trim();
    if (!empId || !imobById.has(empId)) continue;
    elegiveis += 1;
    const revisao = resultadoPrecisaRevisao(row.resultado);
    if (revisao.precisa) {
      emRevisao += 1;
      ofertasEmRevisao.push(sim.id);
      if (empId) ofertasEmRevisao.push(empId);
      continue;
    }
    const imob = empId ? imobById.get(empId) : undefined;
    const valorAvista = vteAvistaEspelhoHelenna(sim, templateRow);
    if (valorExibidoNaJornada(valorAvista, sim.valor_lote).semTerreno) {
      console.warn('[JORNADA-OFERTA] oferta sem valor de terreno gravado', {
        ofertaId: sim.id,
        nome,
        cardId,
        valor_lote: sim.valor_lote,
      });
    }
    ofertasDaHelenna.push({
      id: sim.id,
      nome,
      ordem: ofertasDaHelenna.length,
      valor_avista: valorAvista,
      imob_empreendimento_id: empId || null,
      valor_base_casa: primeiroPositivo(imob?.valor_base_casa, sim.valor_casa),
      valor_acoplamento: primeiroPositivo(sim.valor_acoplamento, imob?.valor_acoplamento),
      valor_lote_oferta: sim.valor_lote,
      valor_customizacao_oferta: sim.valor_customizacao,
      titulo_oferta: nome,
      produto_modelo: imob?.produto_modelo ?? null,
      descricao: null,
    });
  }

  let templateEnriquecido = template;
  const templateIncompleto = template == null || template.pct_impostos == null;
  if (templateIncompleto && templateRow) {
    const r = templateRow;
    const parsed = parseTemplate({
      ...r,
      perc_entrada_minima: jsonValorNumerico(r.entrada_minima_loteadora),
      perc_entrada_sugerida: null,
      perc_parcela_mensal: jsonValorNumerico(r.premissa_entrada_lote_nao_pago),
      perc_cp: r.taxa_juros_credito_ponte,
      num_meses_cp: r.prazo_desembolso_sugerido,
      itbi_percentual: r.pct_itbi,
    });
    if (parsed) {
      if (!template) {
        templateEnriquecido = parsed;
      } else {
        const rpcPreenchido = Object.fromEntries(
          Object.entries(template).filter(([, v]) => v != null && v !== ''),
        ) as Partial<TemplateConfigPublico>;
        templateEnriquecido = {
          ...parsed,
          ...rpcPreenchido,
          pct_impostos: template.pct_impostos ?? parsed.pct_impostos,
          pct_impostos_recursos_proprios:
            template.pct_impostos_recursos_proprios ?? parsed.pct_impostos_recursos_proprios,
          pct_comissao_corretor: template.pct_comissao_corretor ?? parsed.pct_comissao_corretor,
          pct_lucro_loteadora: template.pct_lucro_loteadora ?? parsed.pct_lucro_loteadora,
          pct_lucro_moni: template.pct_lucro_moni ?? parsed.pct_lucro_moni,
          pct_lucro_franqueado: template.pct_lucro_franqueado ?? parsed.pct_lucro_franqueado,
          pct_taxa_plataforma: template.pct_taxa_plataforma ?? parsed.pct_taxa_plataforma,
          pct_taxa_gestao: template.pct_taxa_gestao ?? parsed.pct_taxa_gestao,
          tipo_taxa_gestao: template.tipo_taxa_gestao ?? parsed.tipo_taxa_gestao,
          taxa_gestao_valor: template.taxa_gestao_valor ?? parsed.taxa_gestao_valor,
          percentual_plataforma_entrada:
            template.percentual_plataforma_entrada ?? parsed.percentual_plataforma_entrada,
          pct_plataforma_entrada: null,
          tipo_juros_cp: template.tipo_juros_cp ?? parsed.tipo_juros_cp,
        };
      }
    }
  }

  if (templateEnriquecido) {
    templateEnriquecido = colunasNovasDoTemplate(templateEnriquecido, templateRow);
  }

  return {
    ofertas: ofertasDaHelenna,
    template: templateEnriquecido,
    ofertasEmRevisao,
    todasOfertasEmRevisao: elegiveis > 0 && emRevisao === elegiveis,
  };
}

async function carregarCustomizacaoItens(
  supabase: Awaited<ReturnType<typeof createClient>>,
  slug: string,
): Promise<{ itens: ItemCustomizacaoCasa[]; erro: string | null }> {
  try {
    const { data, error } = await supabase.rpc('jornada_customizacao_itens');
    if (error) {
      console.error(LOG_JORNADA_CUSTOMIZACAO, 'RPC jornada_customizacao_itens falhou', {
        slug,
        erro: error.message,
      });
      return { itens: [], erro: ERRO_CUSTOMIZACAO_INDISPONIVEL };
    }
    const itens = Array.isArray(data)
      ? data.map(parseItemCustomizacaoCasa).filter((i): i is ItemCustomizacaoCasa => i != null)
      : [];
    if (itens.length === 0) {
      console.error(LOG_JORNADA_CUSTOMIZACAO, 'nenhum item ativo em customizacao_itens', { slug });
    }
    return { itens, erro: null };
  } catch (err) {
    console.error(LOG_JORNADA_CUSTOMIZACAO, 'erro ao carregar itens', { slug, err });
    return { itens: [], erro: ERRO_CUSTOMIZACAO_INDISPONIVEL };
  }
}

export async function carregarEmpreendimento(
  slug: string,
): Promise<EmpreendimentoPublico | null> {
  const s = String(slug ?? '').trim();
  if (!s) return null;

  const supabase = await createClient();
  const { data, error } = await supabase.rpc('empreendimento_publico_carregar', { p_slug: s });

  if (error) {
    console.error('[empreendimento] empreendimento_publico_carregar:', error.message);
    return null;
  }
  if (!data || typeof data !== 'object') return null;

  const raw = data as Record<string, unknown>;
  const card_id = String(raw.card_id ?? '').trim();
  if (!card_id) return null;

  const itens_customizacao = Array.isArray(raw.itens_customizacao)
    ? raw.itens_customizacao.map(parseItem).filter((i): i is ItemCustomizacao => i != null)
    : [];

  const planilhaPath = raw.planilha_lotes_path != null ? String(raw.planilha_lotes_path) : null;
  const planilhaNome = raw.planilha_lotes_nome != null ? String(raw.planilha_lotes_nome) : 'planilha.xlsx';
  let lotes: LotePublicoEmp[] = [];
  let enriquecido: {
    ofertas: OfertaEmpreendimento[];
    template: TemplateConfigPublico | null;
    ofertasEmRevisao: string[];
    todasOfertasEmRevisao: boolean;
  } = {
    ofertas: [],
    template: parseTemplate(raw.template),
    ofertasEmRevisao: [],
    todasOfertasEmRevisao: false,
  };
  const customizacaoPromise = carregarCustomizacaoItens(supabase, s);
  try {
    const [lotesCarregados, ofertasTpl] = await Promise.all([
      planilhaPath ? carregarLotesDaPlanilha(planilhaPath, planilhaNome) : Promise.resolve([]),
      enriquecerOfertasETemplate(card_id, parseTemplate(raw.template)),
    ]);
    lotes = lotesCarregados;
    enriquecido = ofertasTpl;
  } catch (err) {
    console.error('[empreendimento] enriquecer ofertas Helenna:', err);
  }
  const customizacao = await customizacaoPromise;
  if (!planilhaPath) {
    console.error('[empreendimento] card sem planilha_lotes_path', { slug: s, card_id });
  }

  return {
    card_id,
    slug: String(raw.slug ?? s),
    titulo: String(raw.titulo ?? ''),
    descricao: raw.descricao != null ? String(raw.descricao) : null,
    status_imovel: raw.status_imovel != null ? String(raw.status_imovel) : null,
    imagem_principal_path:
      raw.imagem_principal_path != null ? String(raw.imagem_principal_path) : null,
    planilha_lotes_path: planilhaPath,
    planilha_lotes_nome: planilhaNome,
    template: enriquecido.template,
    itens_customizacao,
    customizacao_itens: customizacao.itens,
    customizacao_erro: customizacao.erro,
    ofertas: enriquecido.ofertas,
    ofertas_em_revisao: enriquecido.ofertasEmRevisao,
    todas_ofertas_em_revisao: enriquecido.todasOfertasEmRevisao,
    lotes,
    lotes_erro: lotes.length === 0 ? ERRO_LOTES_INDISPONIVEIS : null,
  };
}
