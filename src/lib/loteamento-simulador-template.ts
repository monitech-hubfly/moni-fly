import { parseDecimalInput } from '@/lib/condominios';
import { resultadoPrecisaRevisao } from '@/lib/simulador/revisao-oferta';
import { parseMoneyText } from '@/lib/dashboard-novos-negocios/parseMoney';
import type { SupabaseClient } from '@supabase/supabase-js';

export type PremissaEntradaTipo = 'percentual' | 'valor_fixo';
export type TipoTaxaGestao = 'percentual' | 'fixo';
export type TipoJurosCp = 'mes_a_mes' | 'total';

export function parseTipoTaxaGestao(raw: unknown): TipoTaxaGestao {
  return String(raw ?? '').trim().toLowerCase() === 'fixo' ? 'fixo' : 'percentual';
}

export function parseTipoJurosCp(raw: unknown): TipoJurosCp {
  return String(raw ?? '').trim().toLowerCase() === 'total' ? 'total' : 'mes_a_mes';
}

export type PremissaEntrada = {
  tipo: PremissaEntradaTipo;
  valor: number;
};

/** Fração no banco (0.025 = 2,5% a.m.). */
export const JUROS_CREDITO_PONTE_PADRAO_FRACAO = 0.025;
export const JUROS_CREDITO_PONTE_PADRAO_UI = '2,5';
export const TAXA_JUROS_FINANCIAMENTO_ANUAL_PADRAO_FRACAO = 0.1;
export const TAXA_JUROS_FINANCIAMENTO_ANUAL_PADRAO_UI = '10';
export const PCT_ITBI_PADRAO_UI = '3';
export const PCT_IMPOSTOS_PADRAO_UI = '6';
export const PCT_IMPOSTOS_RECURSOS_PROPRIOS_PADRAO_UI = '15';
export const PCT_TAXA_PLATAFORMA_PADRAO_UI = '8';
export const PCT_TAXA_GESTAO_PADRAO_UI = '7';
export const MENSAGEM_PREENCHA_CAMPO = 'Preencha este campo.';
export const MENSAGEM_PREENCHA_TEMPLATE = 'Preencha todos os campos para salvar o template.';

export const VALOR_TAXA_GESTAO_FIXO_PADRAO_UI = '90000';
export const PCT_COMISSAO_CORRETOR_PADRAO_UI = '6';
export const PRAZO_OBRA_MESES_PADRAO = 7;
export const PRAZO_OBRA_MESES_MINIMO = 3;

export const TOAST_TEMPLATE_SALVO = 'Template salvo!';

const SLUG_JORNADA_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/** Slug da jornada pública (`imob_card_modelo.page_slug`). Vazio → null. */
export function normalizarSlugJornadaPublica(
  raw: string,
): { ok: true; slug: string | null } | { ok: false; error: string } {
  const slug = String(raw ?? '').trim().toLowerCase();
  if (!slug) return { ok: true, slug: null };
  if (!SLUG_JORNADA_RE.test(slug)) {
    return {
      ok: false,
      error: 'Use apenas letras minúsculas, números e hífens. Ex: residencial-alfa-goiania',
    };
  }
  return { ok: true, slug };
}

export type LoteamentoSimuladorTemplateRow = {
  id: string;
  kanban_card_id: string | null;
  rede_loteador_id: string | null;
  nome: string | null;
  pct_itbi: number;
  pct_taxa_plataforma: number;
  pct_taxa_gestao: number;
  tipo_taxa_gestao: TipoTaxaGestao;
  taxa_gestao_valor: number | null;
  percentual_plataforma_entrada: number;
  pct_lucro_loteadora: number;
  pct_lucro_moni: number;
  pct_lucro_franqueado: number;
  pct_impostos: number;
  pct_impostos_recursos_proprios: number;
  pct_comissao_corretor: number;
  taxa_juros_credito_ponte: number;
  tipo_juros_cp: TipoJurosCp;
  taxa_juros_financiamento_anual: number | null;
  taxa_juros_parcelado_mes: number | null;
  valor_lote_padrao: number | null;
  entrada_minima_loteadora: PremissaEntrada | null;
  premissa_entrada_lote_parcial: PremissaEntrada | null;
  premissa_entrada_lote_nao_pago: PremissaEntrada | null;
  prazo_obra_meses: number;
  prazo_desembolso_sugerido: number;
  curva_desembolso_override: unknown | null;
  link_token: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type LoteamentoSimuladorTemplateDraft = {
  nome: string;
  pct_itbi: string;
  pct_impostos: string;
  pct_impostos_recursos_proprios: string;
  taxa_juros_credito_ponte: string;
  tipo_juros_cp: TipoJurosCp;
  taxa_juros_financiamento_anual: string;
  pct_taxa_plataforma: string;
  pct_taxa_gestao: string;
  tipo_taxa_gestao: TipoTaxaGestao;
  taxa_gestao_valor: string;
  percentual_plataforma_entrada: string;
  pct_lucro_loteadora: string;
  pct_lucro_moni: string;
  pct_lucro_franqueado: string;
  pct_comissao_corretor: string;
  entrada_minima_tipo: PremissaEntradaTipo;
  entrada_minima_valor: string;
  taxa_juros_parcelado_mes: string;
  prazo_obra_meses: string;
};

type SimuladorPctField = {
  key: keyof Pick<
    LoteamentoSimuladorTemplateDraft,
    | 'pct_itbi'
    | 'pct_impostos'
    | 'pct_impostos_recursos_proprios'
    | 'taxa_juros_credito_ponte'
    | 'taxa_juros_financiamento_anual'
    | 'pct_taxa_plataforma'
    | 'pct_lucro_loteadora'
    | 'pct_lucro_moni'
    | 'pct_lucro_franqueado'
    | 'pct_comissao_corretor'
  >;
  label: string;
  hint: string;
  placeholder?: string;
  suffix?: string;
};

export const PCT_FIELDS: readonly SimuladorPctField[] = [
  { key: 'pct_itbi', label: 'ITBI', hint: 'Sobre o valor do lote, pago na quitação.', placeholder: PCT_ITBI_PADRAO_UI },
  {
    key: 'pct_impostos',
    label: 'Impostos para incorporação em nuvem',
    hint: 'Sobre o VTP (exceto corretagem); pago no último mês.',
    placeholder: PCT_IMPOSTOS_PADRAO_UI,
  },
  {
    key: 'pct_impostos_recursos_proprios',
    label: 'Impostos para pagamento com recursos próprios',
    hint: 'Sobre o custo da obra (casa, acoplamento e customização).',
    placeholder: PCT_IMPOSTOS_RECURSOS_PROPRIOS_PADRAO_UI,
  },
  {
    key: 'taxa_juros_credito_ponte',
    label: 'Juros do crédito-ponte',
    hint: 'Taxa mensal (a.m.). Padrão 2,5%.',
    placeholder: JUROS_CREDITO_PONTE_PADRAO_UI,
  },
  {
    key: 'taxa_juros_financiamento_anual',
    label: 'Taxa de juros do financiamento',
    hint: 'Taxa anual (a.a.). Padrão 10%.',
    placeholder: TAXA_JUROS_FINANCIAMENTO_ANUAL_PADRAO_UI,
    suffix: ' (% ao ano)',
  },
  {
    key: 'pct_taxa_plataforma',
    label: 'Taxa de plataforma',
    hint: 'Sobre custo da casa + customização. Sem fatia na entrada, diluída nos 3 primeiros meses de obra.',
    placeholder: PCT_TAXA_PLATAFORMA_PADRAO_UI,
  },
  {
    key: 'pct_lucro_loteadora',
    label: 'Lucro loteadora',
    hint: 'Sobre custo da casa + lote; pago no último mês.',
  },
  {
    key: 'pct_lucro_moni',
    label: 'Lucro Moní',
    hint: 'Sobre custo da casa + lote; pago no último mês.',
  },
  {
    key: 'pct_lucro_franqueado',
    label: 'Lucro franqueado',
    hint: 'Sobre custo da casa + lote; pago no último mês.',
  },
  {
    key: 'pct_comissao_corretor',
    label: 'Comissão do corretor',
    hint: 'Sobre o VTP; paga na entrada.',
    placeholder: PCT_COMISSAO_CORRETOR_PADRAO_UI,
  },
];

export function emptySimuladorTemplateDraft(): LoteamentoSimuladorTemplateDraft {
  return {
    nome: '',
    pct_itbi: PCT_ITBI_PADRAO_UI,
    pct_impostos: PCT_IMPOSTOS_PADRAO_UI,
    pct_impostos_recursos_proprios: PCT_IMPOSTOS_RECURSOS_PROPRIOS_PADRAO_UI,
    taxa_juros_credito_ponte: JUROS_CREDITO_PONTE_PADRAO_UI,
    tipo_juros_cp: 'mes_a_mes',
    taxa_juros_financiamento_anual: TAXA_JUROS_FINANCIAMENTO_ANUAL_PADRAO_UI,
    pct_taxa_plataforma: PCT_TAXA_PLATAFORMA_PADRAO_UI,
    pct_taxa_gestao: PCT_TAXA_GESTAO_PADRAO_UI,
    tipo_taxa_gestao: 'percentual',
    taxa_gestao_valor: VALOR_TAXA_GESTAO_FIXO_PADRAO_UI,
    percentual_plataforma_entrada: '0',
    pct_lucro_loteadora: '',
    pct_lucro_moni: '',
    pct_lucro_franqueado: '',
    pct_comissao_corretor: PCT_COMISSAO_CORRETOR_PADRAO_UI,
    entrada_minima_tipo: 'percentual',
    entrada_minima_valor: '',
    taxa_juros_parcelado_mes: '0',
    prazo_obra_meses: String(PRAZO_OBRA_MESES_PADRAO),
  };
}

/** Evita "3.5" na UI: parseDecimalInput trata ponto como milhar e viraria 35. */
export function numeroParaInputBr(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return '';
  const rounded = Math.round(Number(n) * 1e6) / 1e6;
  return String(rounded).replace('.', ',');
}

/**
 * Interpreta o que a Helena digitou no campo de % (3 / 3,5 / 2.5).
 * Ponto só é milhar quando há exatamente 3 dígitos depois (ex.: 1.500).
 */
export function parsePercentualUi(raw: unknown): number | null {
  const t = String(raw ?? '').trim().replace(/\s/g, '').replace('%', '');
  if (!t) return null;
  const temVirgula = t.includes(',');
  const temPonto = t.includes('.');
  if (temVirgula && temPonto) {
    return parseDecimalInput(t);
  }
  if (temVirgula) {
    const n = Number(t.replace(',', '.'));
    return Number.isFinite(n) ? n : null;
  }
  if (temPonto) {
    const partes = t.split('.');
    if (partes.length === 2 && partes[1].length === 3 && partes[0] !== '') {
      return parseDecimalInput(t);
    }
    const n = Number(t);
    return Number.isFinite(n) ? n : null;
  }
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

/** Fração 0.03 → "3" na UI. */
export function fracaoParaPercentualUi(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(Number(n))) return '';
  return numeroParaInputBr(Number(n) * 100);
}

export function percentualUiParaFracao(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw / 100;
  const n = parsePercentualUi(raw);
  if (n == null) return 0;
  return n / 100;
}

/**
 * Banco → fração mensal para o motor.
 * 0 é taxa válida (não substitui pelo padrão 2,5%).
 * Valores >= 1 foram gravados como % (2,5) em vez de fração (0,025).
 */
export function normalizarTaxaMensalFracao(
  raw: number | null | undefined,
  fallback: number = JUROS_CREDITO_PONTE_PADRAO_FRACAO,
): number {
  if (raw == null) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return fallback;
  if (n >= 1) return n / 100;
  return n;
}

export function parsePremissaJson(raw: unknown): PremissaEntrada | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const o = raw as { tipo?: unknown; valor?: unknown };
  const tipo = o.tipo === 'valor_fixo' ? 'valor_fixo' : o.tipo === 'percentual' ? 'percentual' : null;
  const valor = typeof o.valor === 'number' ? o.valor : Number(o.valor);
  if (!tipo || !Number.isFinite(valor) || valor < 0) return null;
  return { tipo, valor };
}

function premissaParaDraft(p: PremissaEntrada | null): {
  tipo: PremissaEntradaTipo;
  valor: string;
} {
  if (!p) return { tipo: 'percentual', valor: '' };
  return {
    tipo: p.tipo,
    valor:
      p.tipo === 'percentual' ? fracaoParaPercentualUi(p.valor) : numeroParaInputBr(p.valor),
  };
}

/** 0 é valor válido; só usa a sugestão quando o campo ainda não foi gravado. */
function percentualUiOuSugestao(fracao: number | null | undefined, sugestao: string): string {
  if (fracao == null || !Number.isFinite(Number(fracao))) return sugestao;
  return fracaoParaPercentualUi(fracao);
}

export function rowToSimuladorTemplateDraft(
  row: LoteamentoSimuladorTemplateRow | null,
): LoteamentoSimuladorTemplateDraft {
  const empty = emptySimuladorTemplateDraft();
  if (!row) return empty;
  const entradaDraft = premissaParaDraft(row.entrada_minima_loteadora);
  const prazo =
    row.prazo_obra_meses != null && Number(row.prazo_obra_meses) > 0
      ? row.prazo_obra_meses
      : PRAZO_OBRA_MESES_PADRAO;
  const jurosFracao = normalizarTaxaMensalFracao(row.taxa_juros_credito_ponte);
  return {
    nome: row.nome ?? '',
    pct_itbi: percentualUiOuSugestao(row.pct_itbi, PCT_ITBI_PADRAO_UI),
    pct_impostos: percentualUiOuSugestao(row.pct_impostos, PCT_IMPOSTOS_PADRAO_UI),
    pct_impostos_recursos_proprios: percentualUiOuSugestao(
      row.pct_impostos_recursos_proprios,
      PCT_IMPOSTOS_RECURSOS_PROPRIOS_PADRAO_UI,
    ),
    taxa_juros_credito_ponte: percentualUiOuSugestao(jurosFracao, JUROS_CREDITO_PONTE_PADRAO_UI),
    tipo_juros_cp: parseTipoJurosCp(row.tipo_juros_cp),
    taxa_juros_financiamento_anual:
      row.taxa_juros_financiamento_anual == null
        ? TAXA_JUROS_FINANCIAMENTO_ANUAL_PADRAO_UI
        : percentualUiOuSugestao(
            row.taxa_juros_financiamento_anual,
            TAXA_JUROS_FINANCIAMENTO_ANUAL_PADRAO_UI,
          ),
    pct_taxa_plataforma: percentualUiOuSugestao(row.pct_taxa_plataforma, PCT_TAXA_PLATAFORMA_PADRAO_UI),
    pct_taxa_gestao:
      !Number(row.pct_taxa_gestao)
        ? PCT_TAXA_GESTAO_PADRAO_UI
        : percentualUiOuSugestao(row.pct_taxa_gestao, PCT_TAXA_GESTAO_PADRAO_UI),
    tipo_taxa_gestao: parseTipoTaxaGestao(row.tipo_taxa_gestao),
    taxa_gestao_valor:
      row.taxa_gestao_valor == null || !Number.isFinite(Number(row.taxa_gestao_valor))
        ? VALOR_TAXA_GESTAO_FIXO_PADRAO_UI
        : numeroParaInputBr(row.taxa_gestao_valor),
    percentual_plataforma_entrada: fracaoParaPercentualUi(row.percentual_plataforma_entrada),
    pct_lucro_loteadora: fracaoParaPercentualUi(row.pct_lucro_loteadora),
    pct_lucro_moni: fracaoParaPercentualUi(row.pct_lucro_moni),
    pct_lucro_franqueado: fracaoParaPercentualUi(row.pct_lucro_franqueado),
    pct_comissao_corretor: percentualUiOuSugestao(
      row.pct_comissao_corretor,
      PCT_COMISSAO_CORRETOR_PADRAO_UI,
    ),
    entrada_minima_tipo: entradaDraft.tipo,
    entrada_minima_valor: entradaDraft.valor,
    taxa_juros_parcelado_mes: fracaoParaPercentualUi(row.taxa_juros_parcelado_mes),
    prazo_obra_meses: String(prazo),
  };
}

export function mapTemplateRow(raw: Record<string, unknown>): LoteamentoSimuladorTemplateRow {
  const prazoDesembolso = numOrNull(raw.prazo_desembolso_sugerido);
  const prazoObra = numOrNull(raw.prazo_obra_meses);
  return {
    id: String(raw.id),
    kanban_card_id: raw.kanban_card_id != null ? String(raw.kanban_card_id) : null,
    rede_loteador_id: raw.rede_loteador_id != null ? String(raw.rede_loteador_id) : null,
    nome: raw.nome != null ? String(raw.nome) : null,
    pct_itbi: Number(raw.pct_itbi ?? 0),
    pct_taxa_plataforma: Number(raw.pct_taxa_plataforma ?? 0),
    pct_taxa_gestao: Number(raw.pct_taxa_gestao ?? 0),
    tipo_taxa_gestao: parseTipoTaxaGestao(raw.tipo_taxa_gestao),
    taxa_gestao_valor: numOrNull(raw.taxa_gestao_valor),
    percentual_plataforma_entrada: Number(raw.percentual_plataforma_entrada ?? 0),
    pct_lucro_loteadora: Number(raw.pct_lucro_loteadora ?? 0),
    pct_lucro_moni: Number(raw.pct_lucro_moni ?? 0),
    pct_lucro_franqueado: Number(raw.pct_lucro_franqueado ?? 0),
    pct_impostos: Number(raw.pct_impostos ?? 0),
    pct_impostos_recursos_proprios: Number(raw.pct_impostos_recursos_proprios ?? 0),
    pct_comissao_corretor: Number(raw.pct_comissao_corretor ?? 0),
    taxa_juros_credito_ponte: Number(raw.taxa_juros_credito_ponte ?? 0),
    tipo_juros_cp: parseTipoJurosCp(raw.tipo_juros_cp),
    taxa_juros_financiamento_anual: numOrNull(raw.taxa_juros_financiamento_anual),
    taxa_juros_parcelado_mes: numOrNull(raw.taxa_juros_parcelado_mes),
    valor_lote_padrao: raw.valor_lote_padrao == null ? null : Number(raw.valor_lote_padrao),
    entrada_minima_loteadora: parsePremissaJson(raw.entrada_minima_loteadora),
    premissa_entrada_lote_parcial: null,
    premissa_entrada_lote_nao_pago: null,
    prazo_obra_meses: prazoObra != null && prazoObra >= 0 ? prazoObra : 0,
    prazo_desembolso_sugerido: prazoDesembolso != null && prazoDesembolso >= 0 ? prazoDesembolso : 0,
    curva_desembolso_override: raw.curva_desembolso_override ?? null,
    link_token: raw.link_token != null ? String(raw.link_token) : null,
    created_at: raw.created_at != null ? String(raw.created_at) : null,
    updated_at: raw.updated_at != null ? String(raw.updated_at) : null,
  };
}

/**
 * Colunas antigas. O motor não lê mais estas chaves.
 * A prévia e o recálculo ainda as tiram da linha anterior, para não viajarem com o formulário.
 */
export const COLUNAS_ALIAS_TEMPLATE_ANTIGO = [
  'premissa_entrada_lote_nao_pago',
  'premissa_entrada_lote_parcial',
  'pct_plataforma_entrada',
  'itbi_percentual',
  'perc_cp',
  'perc_entrada_minima',
  'perc_entrada_sugerida',
] as const;

/** Nome vazio grava o título do card. A regra do título não muda. */
export function nomeGravadoDoTemplate(
  nome: string,
  tituloCard: string | null | undefined,
): string | null {
  return nome.trim() || tituloCard || null;
}

function textoVazio(valor: string | null | undefined): boolean {
  return String(valor ?? '').trim() === '';
}

/**
 * Campos do formulário sem texto. Zero ("0") não entra.
 * Nome e slug ficam de fora. Gestão exige só o campo do tipo escolhido.
 */
export function chavesVaziasDoRascunhoTemplate(
  draft: LoteamentoSimuladorTemplateDraft,
): (keyof LoteamentoSimuladorTemplateDraft)[] {
  const sempre: (keyof LoteamentoSimuladorTemplateDraft)[] = [
    'pct_itbi',
    'pct_impostos',
    'pct_impostos_recursos_proprios',
    'taxa_juros_credito_ponte',
    'taxa_juros_financiamento_anual',
    'pct_taxa_plataforma',
    'percentual_plataforma_entrada',
    'pct_lucro_loteadora',
    'pct_lucro_moni',
    'pct_lucro_franqueado',
    'pct_comissao_corretor',
    'prazo_obra_meses',
    'entrada_minima_valor',
    'taxa_juros_parcelado_mes',
  ];
  const vazias = sempre.filter((chave) => textoVazio(String(draft[chave] ?? '')));
  if (draft.tipo_taxa_gestao === 'fixo') {
    if (textoVazio(draft.taxa_gestao_valor)) vazias.push('taxa_gestao_valor');
  } else if (textoVazio(draft.pct_taxa_gestao)) {
    vazias.push('pct_taxa_gestao');
  }
  if (draft.entrada_minima_tipo !== 'percentual' && draft.entrada_minima_tipo !== 'valor_fixo') {
    vazias.push('entrada_minima_tipo');
  }
  if (draft.tipo_juros_cp !== 'mes_a_mes' && draft.tipo_juros_cp !== 'total') {
    vazias.push('tipo_juros_cp');
  }
  if (draft.tipo_taxa_gestao !== 'percentual' && draft.tipo_taxa_gestao !== 'fixo') {
    vazias.push('tipo_taxa_gestao');
  }
  return vazias;
}

/**
 * Mesma conversão do salvamento: percentual da tela → fração (7 → 0,07).
 * Não inclui id nem dono do card.
 * Campo vazio recusa. Zero digitado segue como zero.
 */
export function valoresDoRascunhoTemplate(
  draft: LoteamentoSimuladorTemplateDraft,
): { ok: true; row: Record<string, unknown> } | { ok: false; error: string } {
  if (chavesVaziasDoRascunhoTemplate(draft).length > 0) {
    return { ok: false, error: MENSAGEM_PREENCHA_TEMPLATE };
  }
  const prazo = parseDecimalInput(draft.prazo_obra_meses);
  if (prazo == null || prazo < PRAZO_OBRA_MESES_MINIMO) {
    return { ok: false, error: `Prazo de obra mínimo é ${PRAZO_OBRA_MESES_MINIMO} meses.` };
  }
  const tipoGestao = draft.tipo_taxa_gestao === 'fixo' ? 'fixo' : 'percentual';
  return {
    ok: true,
    row: {
      pct_itbi: percentualUiParaFracao(draft.pct_itbi),
      pct_taxa_plataforma: percentualUiParaFracao(draft.pct_taxa_plataforma),
      pct_taxa_gestao: Number(percentualUiParaFracao(draft.pct_taxa_gestao)),
      tipo_taxa_gestao: tipoGestao,
      taxa_gestao_valor: Math.max(
        0,
        parseMoneyText(draft.taxa_gestao_valor) ?? parseDecimalInput(draft.taxa_gestao_valor) ?? 0,
      ),
      percentual_plataforma_entrada: Number(
        Math.min(1, Math.max(0, percentualUiParaFracao(draft.percentual_plataforma_entrada))),
      ),
      pct_lucro_loteadora: percentualUiParaFracao(draft.pct_lucro_loteadora),
      pct_lucro_moni: percentualUiParaFracao(draft.pct_lucro_moni),
      pct_lucro_franqueado: percentualUiParaFracao(draft.pct_lucro_franqueado),
      pct_impostos: percentualUiParaFracao(draft.pct_impostos),
      pct_impostos_recursos_proprios: percentualUiParaFracao(draft.pct_impostos_recursos_proprios),
      pct_comissao_corretor: percentualUiParaFracao(draft.pct_comissao_corretor),
      taxa_juros_credito_ponte: percentualUiParaFracao(draft.taxa_juros_credito_ponte),
      tipo_juros_cp: draft.tipo_juros_cp === 'total' ? 'total' : 'mes_a_mes',
      taxa_juros_financiamento_anual: percentualUiParaFracao(draft.taxa_juros_financiamento_anual),
      taxa_juros_parcelado_mes: percentualUiParaFracao(draft.taxa_juros_parcelado_mes),
      entrada_minima_loteadora: montarPremissa(draft.entrada_minima_tipo, draft.entrada_minima_valor),
      prazo_obra_meses: Math.round(prazo),
      prazo_desembolso_sugerido: Math.round(prazo),
    },
  };
}

/**
 * A linha que a prévia e o recálculo entregam ao motor.
 * Os valores do rascunho (já convertidos) ficam por cima.
 * Os aliases da linha anterior saem, para o motor não cair no template antigo.
 */
export function linhaDoTemplateComRascunho(
  linhaAnterior: Record<string, unknown> | null,
  linhaDoRascunho: Record<string, unknown>,
): Record<string, unknown> {
  const base: Record<string, unknown> = { ...(linhaAnterior ?? {}) };
  for (const chave of COLUNAS_ALIAS_TEMPLATE_ANTIGO) delete base[chave];
  const id = base.id ?? linhaDoRascunho.id;
  return {
    ...base,
    ...linhaDoRascunho,
    ...(id != null ? { id } : {}),
  };
}

export function montarPremissa(tipo: PremissaEntradaTipo, rawValor: string): PremissaEntrada | null {
  if (tipo === 'percentual') {
    const fracao = percentualUiParaFracao(rawValor);
    if (!rawValor.trim()) return null;
    return { tipo, valor: fracao };
  }
  const n = parseMoneyText(rawValor) ?? parseDecimalInput(rawValor);
  if (n == null) return null;
  return { tipo, valor: n };
}

export function pathSimuladorPublico(token: string | null | undefined): string | null {
  const t = String(token ?? '').trim();
  if (!t) return null;
  return `/simulador/${t}`;
}

export function isTabelaSimuladorAusente(message: string | undefined): boolean {
  // Detecta apenas erros reais de tabela ausente no schema do banco.
  // NÃO inclui o nome da tabela isolado para evitar falso positivo com PGRST116
  // ("The result contains 0 rows" que o PostgREST emite ao retornar 0 linhas com maybeSingle).
  return /schema cache|relation .* does not exist|table .* does not exist/i.test(message ?? '');
}

/** Leitura no cliente (sem Server Action) — o accordion do card não pode depender do cache do Next. */
export async function existeSimuladorTemplateDoCard(
  supabase: SupabaseClient,
  cardId: string,
): Promise<boolean> {
  const id = String(cardId ?? '').trim();
  if (!id) return false;
  const { data, error } = await supabase
    .from('loteamento_simulador_templates')
    .select('id')
    .eq('kanban_card_id', id)
    .limit(1);
  if (error) {
    if (error.code === 'PGRST116') return false;
    if (isTabelaSimuladorAusente(error.message)) return false;
    console.error('[existeSimuladorTemplateDoCard]', error.message);
    return false;
  }
  return Array.isArray(data) ? data.length > 0 : Boolean(data);
}

export function isColunaSimuladorAjusteAusente(message: string | undefined): boolean {
  return /prazo_obra_meses|entrada_minima_loteadora/i.test(message ?? '');
}

export function isColunaSimulador546Ausente(message: string | undefined): boolean {
  return /taxa_juros_parcelado_mes|taxa_juros_financiamento_anual|valor_lote|valor_casa|valor_customizacao|valor_ja_pago|prazo_meses|renda_cliente|prazo_financiamento_anos|taxa_financiamento_anual/i.test(
    message ?? '',
  );
}

export function isColunaSimulador547Ausente(message: string | undefined): boolean {
  return /parcela_mensal/i.test(message ?? '');
}

export function isColunaSimulador571Ausente(message: string | undefined): boolean {
  return /valor_acoplamento/i.test(message ?? '');
}

function isErroColunaSchemaCache(message: string | undefined, colunas: RegExp): boolean {
  const m = message ?? '';
  return colunas.test(m) && /schema cache|could not find|does not exist|PGRST204/i.test(m);
}

export function isColunaSimulador575Ausente(message: string | undefined): boolean {
  return isErroColunaSchemaCache(
    message,
    /tipo_taxa_gestao|percentual_plataforma_entrada|taxa_gestao_valor|pct_plataforma_entrada/i,
  );
}

export function isColunaSimulador576Ausente(message: string | undefined): boolean {
  return isErroColunaSchemaCache(message, /tipo_juros_cp/i);
}

export function isColunaSimulador548Ausente(message: string | undefined): boolean {
  return /'nome' column of 'simulacoes_pagamento'|simulacoes_pagamento\.nome|column "nome" of relation "simulacoes_pagamento"/i.test(
    message ?? '',
  );
}

function numOrNull(raw: unknown): number | null {
  if (raw == null || raw === '') return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

export function percentualUiOpcionalParaFracao(raw: unknown): number | null {
  if (raw == null) return null;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw / 100;
  if (!String(raw).trim()) return null;
  return percentualUiParaFracao(raw);
}

export function formatarMoedaBr(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
 * `simulacoes_pagamento.prazo_meses` é o prazo total do contrato.
 * Ofertas antigas gravaram a Fase 1 (menor ou igual ao prazo de obra).
 */
export function prazoTotalDePrazoSalvo(
  prazoSalvo: number | null | undefined,
  prazoObraMeses: number,
): number | null {
  if (prazoSalvo == null || !Number.isFinite(prazoSalvo)) return null;
  const salvo = Math.round(prazoSalvo);
  const obra = Math.max(0, Math.round(prazoObraMeses));
  if (salvo <= 0) return null;
  return salvo > obra ? salvo : salvo + obra;
}

/** Converte o prazo persistido no total para os meses de Fase 1 do motor. */
export function prazoFase1DePrazoSalvo(
  prazoSalvo: number | null | undefined,
  prazoObraMeses: number,
): number {
  if (prazoSalvo == null || !Number.isFinite(prazoSalvo)) return 1;
  const salvo = Math.round(prazoSalvo);
  const obra = Math.max(0, Math.round(prazoObraMeses));
  if (salvo > obra) return Math.max(1, salvo - obra);
  return Math.max(1, salvo);
}

export type SimuladorOfertaDraft = {
  nome: string;
  valor_lote: string;
  valor_casa: string;
  valor_customizacao: string;
  valor_acoplamento: string;
  valor_ja_pago: string;
  prazo_meses: string;
  parcela_mensal: string;
  renda_cliente: string;
  prazo_financiamento_anos: string;
  taxa_financiamento_anual: string;
  entrada_confirmada?: string;
  parcela_unica_confirmada?: string;
  parcela_mensal_confirmada?: string;
  empreendimento_id?: string;
  vte_avista?: number;
  entrada_sugerida?: number;
  parcela_mensal_sugerida?: number;
  parcela_unica_sugerida?: number;
  prazo_total_meses?: number;
};

export function emptySimuladorOfertaDraft(taxaAnualUi?: string): SimuladorOfertaDraft {
  return {
    nome: '',
    valor_lote: '',
    valor_casa: '',
    valor_customizacao: '',
    valor_acoplamento: '',
    valor_ja_pago: '',
    prazo_meses: '',
    parcela_mensal: '',
    renda_cliente: '',
    prazo_financiamento_anos: '',
    taxa_financiamento_anual: taxaAnualUi?.trim() || TAXA_JUROS_FINANCIAMENTO_ANUAL_PADRAO_UI,
  };
}

export function inferirCondicaoLote(valorJaPago: number): 'nao_pago' | 'parcial' {
  return valorJaPago > 0 ? 'parcial' : 'nao_pago';
}

export const CONDICAO_LOTE_LABEL: Record<string, string> = {
  nao_pago: 'Lote não pago',
  parcial: 'Lote parcial',
  quitado: 'Lote quitado',
  recurso_proprio: 'Recurso próprio',
};

export const STATUS_SIMULACAO_LABEL: Record<string, string> = {
  rascunho: 'Rascunho',
  salva: 'Salva',
  pdf_gerado: 'PDF gerado',
};

export type SimulacaoPagamentoResumo = {
  id: string;
  nome: string | null;
  condicao_lote: string;
  status: string;
  renda_informada_cliente: number | null;
  created_at: string | null;
  valor_lote: number | null;
  valor_casa: number | null;
  valor_customizacao: number | null;
  valor_acoplamento: number | null;
  valor_ja_pago: number | null;
  prazo_meses: number | null;
  renda_cliente: number | null;
  prazo_financiamento_anos: number | null;
  taxa_financiamento_anual: number | null;
  parcela_mensal: number | null;
  entrada_confirmada: number | null;
  parcela_unica_confirmada: number | null;
  parcela_mensal_confirmada: number | null;
  entrada_sugerida: number | null;
  parcela_unica_sugerida: number | null;
  parcela_mensal_sugerida: number | null;
  vte_avista: number | null;
  prazo_total_meses: number | null;
  template_id: string | null;
  empreendimento_id: string | null;
  precisa_revisao: boolean;
  motivo_revisao: string | null;
};

function inputsDaSimulacao(raw: unknown): Record<string, unknown> {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try {
      const parsed = JSON.parse(raw) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
    } catch {
      return {};
    }
    return {};
  }
  if (typeof raw === 'object' && !Array.isArray(raw)) return raw as Record<string, unknown>;
  return {};
}

function textoOuNulo(raw: unknown): string | null {
  const s = String(raw ?? '').trim();
  return s || null;
}

function resultadoDaSimulacao(raw: unknown): Record<string, unknown> {
  return inputsDaSimulacao(raw);
}

export function mapSimulacaoRow(raw: Record<string, unknown>): SimulacaoPagamentoResumo {
  const inp = inputsDaSimulacao(raw.inputs);
  const res = resultadoDaSimulacao(raw.resultado);
  const revisao = resultadoPrecisaRevisao(raw.resultado);
  const pick = (key: string) => numOrNull(raw[key]) ?? numOrNull(inp[key]);
  const rendaCliente = pick('renda_cliente');
  const rendaInformada = numOrNull(raw.renda_informada_cliente);
  const parcelaMensal = pick('parcela_mensal');
  const entradaSugerida = numOrNull(res.entrada_sugerida) ?? numOrNull(inp.entrada_sugerida);
  const parcelaUnicaSugerida =
    numOrNull(res.parcela_unica_sugerida) ?? numOrNull(inp.parcela_unica_sugerida);
  const parcelaMensalSugerida =
    numOrNull(res.parcela_mensal_usada) ??
    numOrNull(res.parcela_mensal_sugerida) ??
    numOrNull(inp.parcela_mensal_sugerida);
  return {
    id: String(raw.id),
    nome: textoOuNulo(raw.nome) ?? textoOuNulo(inp.nome),
    condicao_lote: String(raw.condicao_lote ?? ''),
    status: String(raw.status ?? ''),
    renda_informada_cliente: rendaCliente ?? rendaInformada,
    created_at: raw.created_at != null ? String(raw.created_at) : null,
    valor_lote: pick('valor_lote'),
    valor_casa: pick('valor_casa'),
    valor_customizacao: pick('valor_customizacao'),
    valor_acoplamento:
      pick('valor_acoplamento') ??
      numOrNull(res.acoplamento) ??
      numOrNull(res.valor_acoplamento),
    valor_ja_pago: pick('valor_ja_pago'),
    prazo_meses: pick('prazo_meses'),
    renda_cliente: rendaCliente ?? rendaInformada,
    prazo_financiamento_anos: pick('prazo_financiamento_anos'),
    taxa_financiamento_anual: pick('taxa_financiamento_anual'),
    parcela_mensal: parcelaMensal,
    entrada_confirmada:
      numOrNull(inp.entrada_confirmada) ??
      numOrNull(raw.entrada_confirmada) ??
      numOrNull(raw.entrada_conf),
    parcela_unica_confirmada:
      numOrNull(inp.parcela_unica_confirmada) ??
      numOrNull(raw.parcela_unica_confirmada) ??
      numOrNull(raw.parcela_unica_conf),
    parcela_mensal_confirmada:
      numOrNull(inp.parcela_mensal_confirmada) ??
      numOrNull(raw.parcela_mensal_confirmada) ??
      numOrNull(raw.parcela_mensal_conf) ??
      parcelaMensal,
    entrada_sugerida: entradaSugerida,
    parcela_unica_sugerida: parcelaUnicaSugerida,
    parcela_mensal_sugerida: parcelaMensalSugerida,
    vte_avista:
      numOrNull(res.vte_avista) ??
      numOrNull(inp.vte_avista) ??
      numOrNull(raw.vte_avista) ??
      numOrNull(res.valor_total_vista),
    prazo_total_meses:
      numOrNull(res.quantidade_parcelas_total) ??
      numOrNull(inp.prazo_total_meses) ??
      numOrNull(raw.prazo_total_meses),
    template_id: raw.template_id != null ? String(raw.template_id) : null,
    empreendimento_id:
      raw.empreendimento_id != null
        ? String(raw.empreendimento_id)
        : inp.empreendimento_id != null
          ? String(inp.empreendimento_id)
          : null,
    precisa_revisao: revisao.precisa,
    motivo_revisao: revisao.motivo,
  };
}

/** Valores IMOB a partir da oferta Helena: confirmado ?? sugerido. */
export function valoresImobDaSimulacao(oferta: SimulacaoPagamentoResumo): {
  valor_avista: number | null;
  entrada: number | null;
  parcelas_mensais: number | null;
  prazo_total_meses: number | null;
  parcela_unica: number | null;
  valor_acoplamento: number | null;
  valor_base_casa: number | null;
} {
  const prazoTotal =
    oferta.prazo_total_meses != null && Number.isFinite(oferta.prazo_total_meses)
      ? Math.round(oferta.prazo_total_meses)
      : oferta.prazo_meses != null && Number.isFinite(oferta.prazo_meses)
        ? Math.round(oferta.prazo_meses)
        : null;
  return {
    valor_avista: oferta.vte_avista,
    entrada: oferta.entrada_confirmada ?? oferta.entrada_sugerida,
    parcelas_mensais:
      oferta.parcela_mensal_confirmada ?? oferta.parcela_mensal_sugerida ?? oferta.parcela_mensal,
    prazo_total_meses: prazoTotal != null && prazoTotal > 0 ? prazoTotal : null,
    parcela_unica: oferta.parcela_unica_confirmada ?? oferta.parcela_unica_sugerida,
    valor_acoplamento: oferta.valor_acoplamento,
    valor_base_casa: oferta.valor_casa,
  };
}
