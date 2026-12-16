import type { NegocioPrazoDraft } from '@/lib/kanban/dados-negocio-prazo';
import {
  NEGOCIO_PRAZO_INSTRUMENTO_DRAFT_PADRAO,
  NEGOCIO_PRAZO_OPCAO_DRAFT_PADRAO,
  negocioPrazoInstrumentoDraftFromProcesso,
  negocioPrazoOpcaoDraftFromProcesso,
  negocioPrazosDraftVazios,
} from '@/lib/kanban/dados-negocio-prazo';
import type { FaseNegocioPrazoOpcao } from '@/lib/kanban/dados-negocio-prazo';
import type { ProcessoModalNegocioPreObra } from '@/lib/kanban/kanban-card-modal-detalhes';
import { moedaCampoValorInicial } from '@/lib/kanban/moeda-campo';
import {
  negociacaoLinhasDraftFromLinhas,
  negociacaoLinhasDraftPadrao,
  type NegociacaoLinhaDraft,
} from '@/lib/kanban/negociacao-linhas';
import { isTipoNegociacao100CompraVenda } from '@/lib/kanban/tipo-negociacao-terreno';
import { topografiaValida } from '@/lib/livro-empreendimento/recuos-lote';

export type NegocioDraftKanban = {
  tipo_aquisicao_terreno: string;
  valor_terreno: string;
  divida_terreno: string;
  vgv_pretendido: string;
  produto_modelo_casa: string;
  custo_obra: string;
  divida_obra: string;
  link_pasta_drive: string;
  link_bca: string;
  link_gbox: string;
  link_gbox_ozempic: string;
  link_mapa_competidores: string;
  link_acoplamento: string;
  link_apresentacao_comite: string;
  link_opcao_permuta: string;
  link_contrato_permuta: string;
  link_seguro_garantia: string;
  link_moni_capital_seguro_garantia: string;
  comentario_moni_capital_seguro_garantia: string;
  link_moni_capital_gastos_aporte_inicial: string;
  comentario_moni_capital_gastos_aporte_inicial: string;
  prazo_opcao: NegocioPrazoDraft;
  prazo_instrumento_garantidor: NegocioPrazoDraft;
  negociacao_linhas: NegociacaoLinhaDraft[];
  // Novos campos
  pct_compra_parcial_terreno: string;
  valor_compra_parcial: string;
  pct_vgv_terrenista: string;
  m2_terreno: string;
  m2_casa: string;
  extrato_modelo_configurado: string;
  data_aprovacao_comite: string;
  obs_opcao: string;
  data_ass_opcao_terreno: string;
  obs_instrumento_garantidor: string;
  data_ass_contrato_terreno: string;
  valor_recompra: string;
  book_empreendimento: string;
  check_analise_credito: string;
  topografia: string;
  recuo_frontal_m: string;
  recuo_fundo_m: string;
  recuo_lateral_m: string;
  casa_suites: string;
  casa_banheiros: string;
  casa_vagas_cobertas: string;
  casa_area_m2: string;
  mercado_compat_alta: string;
  mercado_compat_media: string;
  mercado_compat_baixa: string;
  mercado_preco_medio: string;
  mercado_valor_m2: string;
  pos_melhores: string;
  pos_similares: string;
  pos_superiores: string;
  topografia_manual: boolean;
  recuo_frontal_manual: boolean;
  recuo_fundo_manual: boolean;
  recuo_lateral_manual: boolean;
  casa_suites_manual: boolean;
  casa_banheiros_manual: boolean;
  casa_vagas_cobertas_manual: boolean;
  casa_area_m2_manual: boolean;
  mercado_compat_alta_manual: boolean;
  mercado_compat_media_manual: boolean;
  mercado_compat_baixa_manual: boolean;
  mercado_preco_medio_manual: boolean;
  mercado_valor_m2_manual: boolean;
  pos_melhores_manual: boolean;
  pos_similares_manual: boolean;
  pos_superiores_manual: boolean;
};

export function negocioDraftVazio(): NegocioDraftKanban {
  return {
    tipo_aquisicao_terreno: '',
    valor_terreno: '',
    divida_terreno: '',
    vgv_pretendido: '',
    produto_modelo_casa: '',
    custo_obra: '',
    divida_obra: '',
    link_pasta_drive: '',
    link_bca: '',
    link_gbox: '',
    link_gbox_ozempic: '',
    link_mapa_competidores: '',
    link_acoplamento: '',
    link_apresentacao_comite: '',
    link_opcao_permuta: '',
    link_contrato_permuta: '',
    link_seguro_garantia: '',
    link_moni_capital_seguro_garantia: '',
    comentario_moni_capital_seguro_garantia: '',
    link_moni_capital_gastos_aporte_inicial: '',
    comentario_moni_capital_gastos_aporte_inicial: '',
    prazo_opcao: { ...NEGOCIO_PRAZO_OPCAO_DRAFT_PADRAO },
    prazo_instrumento_garantidor: { ...NEGOCIO_PRAZO_INSTRUMENTO_DRAFT_PADRAO },
    negociacao_linhas: negociacaoLinhasDraftPadrao(),
    pct_compra_parcial_terreno: '',
    valor_compra_parcial: '',
    pct_vgv_terrenista: '',
    m2_terreno: '',
    m2_casa: '',
    extrato_modelo_configurado: '',
    data_aprovacao_comite: '',
    obs_opcao: '',
    data_ass_opcao_terreno: '',
    obs_instrumento_garantidor: '',
    data_ass_contrato_terreno: '',
    valor_recompra: '',
    book_empreendimento: '',
    check_analise_credito: '',
    topografia: '',
    recuo_frontal_m: '',
    recuo_fundo_m: '',
    recuo_lateral_m: '',
    casa_suites: '',
    casa_banheiros: '',
    casa_vagas_cobertas: '',
    casa_area_m2: '',
    mercado_compat_alta: '',
    mercado_compat_media: '',
    mercado_compat_baixa: '',
    mercado_preco_medio: '',
    mercado_valor_m2: '',
    pos_melhores: '',
    pos_similares: '',
    pos_superiores: '',
    topografia_manual: false,
    recuo_frontal_manual: false,
    recuo_fundo_manual: false,
    recuo_lateral_manual: false,
    casa_suites_manual: false,
    casa_banheiros_manual: false,
    casa_vagas_cobertas_manual: false,
    casa_area_m2_manual: false,
    mercado_compat_alta_manual: false,
    mercado_compat_media_manual: false,
    mercado_compat_baixa_manual: false,
    mercado_preco_medio_manual: false,
    mercado_valor_m2_manual: false,
    pos_melhores_manual: false,
    pos_similares_manual: false,
    pos_superiores_manual: false,
  };
}

export function negocioDraftFromProcesso(
  proc: ProcessoModalNegocioPreObra | null | undefined,
  opcoes: FaseNegocioPrazoOpcao[] = [],
): NegocioDraftKanban {
  if (!proc) return negocioDraftVazio();
  const tipo = proc.tipo_aquisicao_terreno ?? '';
  const prazos100Cv = isTipoNegociacao100CompraVenda(tipo) ? negocioPrazosDraftVazios() : null;
  return {
    tipo_aquisicao_terreno: tipo,
    valor_terreno: moedaCampoValorInicial(proc.valor_terreno),
    divida_terreno: moedaCampoValorInicial(proc.divida_terreno),
    vgv_pretendido: moedaCampoValorInicial(proc.vgv_pretendido),
    produto_modelo_casa: proc.produto_modelo_casa ?? '',
    custo_obra: moedaCampoValorInicial(proc.custo_obra),
    divida_obra: moedaCampoValorInicial(proc.divida_obra),
    link_pasta_drive: proc.link_pasta_drive ?? '',
    link_bca: proc.link_bca ?? '',
    link_gbox: proc.link_gbox ?? '',
    link_gbox_ozempic: proc.link_gbox_ozempic ?? '',
    link_mapa_competidores: proc.link_mapa_competidores ?? '',
    link_acoplamento: proc.link_acoplamento ?? '',
    link_apresentacao_comite: proc.link_apresentacao_comite ?? '',
    link_opcao_permuta: proc.link_opcao_permuta ?? '',
    link_contrato_permuta: proc.link_contrato_permuta ?? '',
    link_seguro_garantia: proc.link_seguro_garantia ?? '',
    link_moni_capital_seguro_garantia: proc.link_moni_capital_seguro_garantia ?? '',
    comentario_moni_capital_seguro_garantia: proc.comentario_moni_capital_seguro_garantia ?? '',
    link_moni_capital_gastos_aporte_inicial: proc.link_moni_capital_gastos_aporte_inicial ?? '',
    comentario_moni_capital_gastos_aporte_inicial:
      proc.comentario_moni_capital_gastos_aporte_inicial ?? '',
    prazo_opcao: prazos100Cv?.prazo_opcao ?? negocioPrazoOpcaoDraftFromProcesso(proc, opcoes),
    prazo_instrumento_garantidor:
      prazos100Cv?.prazo_instrumento_garantidor ??
      negocioPrazoInstrumentoDraftFromProcesso(proc, opcoes),
    negociacao_linhas: negociacaoLinhasDraftFromLinhas(proc.negociacao_linhas ?? []),
    pct_compra_parcial_terreno: proc.pct_compra_parcial_terreno != null ? String(proc.pct_compra_parcial_terreno) : '',
    valor_compra_parcial: moedaCampoValorInicial(proc.valor_compra_parcial),
    pct_vgv_terrenista: proc.pct_vgv_terrenista != null ? String(proc.pct_vgv_terrenista) : '',
    m2_terreno: proc.m2_terreno != null ? String(proc.m2_terreno) : '',
    m2_casa: proc.m2_casa != null ? String(proc.m2_casa) : '',
    extrato_modelo_configurado: proc.extrato_modelo_configurado ?? '',
    data_aprovacao_comite: proc.data_aprovacao_comite ?? '',
    obs_opcao: proc.obs_opcao ?? '',
    data_ass_opcao_terreno: proc.data_ass_opcao_terreno ?? '',
    obs_instrumento_garantidor: proc.obs_instrumento_garantidor ?? '',
    data_ass_contrato_terreno: proc.data_ass_contrato_terreno ?? '',
    valor_recompra: moedaCampoValorInicial(proc.valor_recompra),
    book_empreendimento: proc.book_empreendimento ?? '',
    topografia: topografiaValida(proc.topografia) ?? '',
    recuo_frontal_m: proc.recuo_frontal_m != null ? String(proc.recuo_frontal_m) : '',
    recuo_fundo_m: proc.recuo_fundo_m != null ? String(proc.recuo_fundo_m) : '',
    recuo_lateral_m: proc.recuo_lateral_m != null ? String(proc.recuo_lateral_m) : '',
    casa_suites: proc.casa_suites != null ? String(proc.casa_suites) : '',
    casa_banheiros: proc.casa_banheiros != null ? String(proc.casa_banheiros) : '',
    casa_vagas_cobertas: proc.casa_vagas_cobertas != null ? String(proc.casa_vagas_cobertas) : '',
    casa_area_m2: proc.casa_area_m2 != null ? String(proc.casa_area_m2) : '',
    mercado_compat_alta: proc.mercado_compat_alta != null ? String(proc.mercado_compat_alta) : '',
    mercado_compat_media: proc.mercado_compat_media != null ? String(proc.mercado_compat_media) : '',
    mercado_compat_baixa: proc.mercado_compat_baixa != null ? String(proc.mercado_compat_baixa) : '',
    mercado_preco_medio: moedaCampoValorInicial(
      proc.mercado_preco_medio != null ? String(proc.mercado_preco_medio) : '',
    ),
    mercado_valor_m2: moedaCampoValorInicial(
      proc.mercado_valor_m2 != null ? String(proc.mercado_valor_m2) : '',
    ),
    pos_melhores: proc.pos_melhores != null ? String(proc.pos_melhores) : '',
    pos_similares: proc.pos_similares != null ? String(proc.pos_similares) : '',
    pos_superiores: proc.pos_superiores != null ? String(proc.pos_superiores) : '',
    topografia_manual: proc.topografia_manual === true,
    recuo_frontal_manual: proc.recuo_frontal_manual === true,
    recuo_fundo_manual: proc.recuo_fundo_manual === true,
    recuo_lateral_manual: proc.recuo_lateral_manual === true,
    casa_suites_manual: proc.casa_suites_manual === true,
    casa_banheiros_manual: proc.casa_banheiros_manual === true,
    casa_vagas_cobertas_manual: proc.casa_vagas_cobertas_manual === true,
    casa_area_m2_manual: proc.casa_area_m2_manual === true,
    mercado_compat_alta_manual: proc.mercado_compat_alta_manual === true,
    mercado_compat_media_manual: proc.mercado_compat_media_manual === true,
    mercado_compat_baixa_manual: proc.mercado_compat_baixa_manual === true,
    mercado_preco_medio_manual: proc.mercado_preco_medio_manual === true,
    mercado_valor_m2_manual: proc.mercado_valor_m2_manual === true,
    pos_melhores_manual: proc.pos_melhores_manual === true,
    pos_similares_manual: proc.pos_similares_manual === true,
    pos_superiores_manual: proc.pos_superiores_manual === true,
    check_analise_credito:
      proc.check_analise_credito === 'true' || proc.check_analise_credito === 'false'
        ? ''
        : (proc.check_analise_credito ?? ''),
  };
}
