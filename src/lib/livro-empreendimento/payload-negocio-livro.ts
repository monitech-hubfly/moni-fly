import { parseNumeroPtBr } from '@/lib/dashboard-novos-negocios/parseMoney';
import type { NegocioDraftKanban } from '@/lib/kanban/negocio-draft';
import type { ProcessoNegocioUpdatePayload } from '@/lib/kanban/kanban-card-modal-detalhes';
import { contagemInformada, medidaInformada, moedaInformada } from '@/lib/livro-empreendimento/ficha-tecnica';
import { numeroRecuo, topografiaValida } from '@/lib/livro-empreendimento/recuos-lote';

/** Campos do formulário do Book. Prazo e negociação ficam de fora. */
export const CHAVES_NEGOCIO_LIVRO = [
  'tipo_aquisicao_terreno',
  'link_pasta_drive',
  'valor_terreno',
  'pct_compra_parcial_terreno',
  'pct_vgv_terrenista',
  'm2_terreno',
  'topografia',
  'recuo_frontal_m',
  'recuo_fundo_m',
  'recuo_lateral_m',
  'casa_suites',
  'casa_banheiros',
  'casa_vagas_cobertas',
  'casa_area_m2',
  'mercado_compat_alta',
  'mercado_compat_media',
  'mercado_compat_baixa',
  'mercado_preco_medio',
  'mercado_valor_m2',
  'pos_melhores',
  'pos_similares',
  'pos_superiores',
  'link_opcao_permuta',
  'obs_opcao',
  'data_ass_opcao_terreno',
  'produto_modelo_casa',
  'extrato_modelo_configurado',
  'm2_casa',
  'custo_obra',
  'link_bca',
  'link_mapa_competidores',
  'vgv_pretendido',
  'valor_recompra',
  'link_acoplamento',
  'link_gbox',
  'link_gbox_ozempic',
  'link_apresentacao_comite',
  'data_aprovacao_comite',
  'obs_instrumento_garantidor',
  'data_ass_contrato_terreno',
  'topografia_manual',
  'recuo_frontal_manual',
  'recuo_fundo_manual',
  'recuo_lateral_manual',
  'casa_suites_manual',
  'casa_banheiros_manual',
  'casa_vagas_cobertas_manual',
  'casa_area_m2_manual',
  'mercado_compat_alta_manual',
  'mercado_compat_media_manual',
  'mercado_compat_baixa_manual',
  'mercado_preco_medio_manual',
  'mercado_valor_m2_manual',
  'pos_melhores_manual',
  'pos_similares_manual',
  'pos_superiores_manual',
] as const satisfies readonly (keyof NegocioDraftKanban)[];

export type ChaveNegocioLivro = (typeof CHAVES_NEGOCIO_LIVRO)[number];

const CHAVES = new Set<string>(CHAVES_NEGOCIO_LIVRO);

export function chaveNegocioLivro(valor: string): ChaveNegocioLivro | null {
  return CHAVES.has(valor) ? (valor as ChaveNegocioLivro) : null;
}

export function chavesNegocioAlteradas(
  antes: NegocioDraftKanban,
  depois: NegocioDraftKanban,
): ChaveNegocioLivro[] {
  return CHAVES_NEGOCIO_LIVRO.filter(
    (chave) => String(antes[chave] ?? '').trim() !== String(depois[chave] ?? '').trim(),
  );
}

export function payloadNegocioDoDraftLivro(draft: NegocioDraftKanban): ProcessoNegocioUpdatePayload {
  return {
    tipo_aquisicao_terreno: draft.tipo_aquisicao_terreno || null,
    link_pasta_drive: draft.link_pasta_drive || null,
    valor_terreno: draft.valor_terreno || null,
    pct_compra_parcial_terreno: parseNumeroPtBr(draft.pct_compra_parcial_terreno),
    pct_vgv_terrenista: parseNumeroPtBr(draft.pct_vgv_terrenista),
    m2_terreno: parseNumeroPtBr(draft.m2_terreno),
    topografia: topografiaValida(draft.topografia),
    recuo_frontal_m: numeroRecuo(draft.recuo_frontal_m),
    recuo_fundo_m: numeroRecuo(draft.recuo_fundo_m),
    recuo_lateral_m: numeroRecuo(draft.recuo_lateral_m),
    casa_suites: contagemInformada(draft.casa_suites),
    casa_banheiros: contagemInformada(draft.casa_banheiros),
    casa_vagas_cobertas: contagemInformada(draft.casa_vagas_cobertas),
    casa_area_m2: medidaInformada(draft.casa_area_m2),
    mercado_compat_alta: contagemInformada(draft.mercado_compat_alta),
    mercado_compat_media: contagemInformada(draft.mercado_compat_media),
    mercado_compat_baixa: contagemInformada(draft.mercado_compat_baixa),
    mercado_preco_medio: moedaInformada(draft.mercado_preco_medio),
    mercado_valor_m2: moedaInformada(draft.mercado_valor_m2),
    pos_melhores: contagemInformada(draft.pos_melhores),
    pos_similares: contagemInformada(draft.pos_similares),
    pos_superiores: contagemInformada(draft.pos_superiores),
    link_opcao_permuta: draft.link_opcao_permuta?.trim() || null,
    obs_opcao: draft.obs_opcao?.trim() || null,
    data_ass_opcao_terreno: draft.data_ass_opcao_terreno || null,
    produto_modelo_casa: draft.produto_modelo_casa || null,
    extrato_modelo_configurado: draft.extrato_modelo_configurado?.trim() || null,
    m2_casa: parseNumeroPtBr(draft.m2_casa),
    custo_obra: draft.custo_obra || null,
    link_bca: draft.link_bca?.trim() || null,
    link_mapa_competidores: draft.link_mapa_competidores?.trim() || null,
    vgv_pretendido: draft.vgv_pretendido || null,
    valor_recompra: draft.valor_recompra || null,
    link_acoplamento: draft.link_acoplamento?.trim() || null,
    link_gbox: draft.link_gbox?.trim() || null,
    link_gbox_ozempic: draft.link_gbox_ozempic?.trim() || null,
    link_apresentacao_comite: draft.link_apresentacao_comite?.trim() || null,
    data_aprovacao_comite: draft.data_aprovacao_comite || null,
    obs_instrumento_garantidor: draft.obs_instrumento_garantidor?.trim() || null,
    data_ass_contrato_terreno: draft.data_ass_contrato_terreno || null,
    topografia_manual: draft.topografia_manual,
    recuo_frontal_manual: draft.recuo_frontal_manual,
    recuo_fundo_manual: draft.recuo_fundo_manual,
    recuo_lateral_manual: draft.recuo_lateral_manual,
    casa_suites_manual: draft.casa_suites_manual,
    casa_banheiros_manual: draft.casa_banheiros_manual,
    casa_vagas_cobertas_manual: draft.casa_vagas_cobertas_manual,
    casa_area_m2_manual: draft.casa_area_m2_manual,
    mercado_compat_alta_manual: draft.mercado_compat_alta_manual,
    mercado_compat_media_manual: draft.mercado_compat_media_manual,
    mercado_compat_baixa_manual: draft.mercado_compat_baixa_manual,
    mercado_preco_medio_manual: draft.mercado_preco_medio_manual,
    mercado_valor_m2_manual: draft.mercado_valor_m2_manual,
    pos_melhores_manual: draft.pos_melhores_manual,
    pos_similares_manual: draft.pos_similares_manual,
    pos_superiores_manual: draft.pos_superiores_manual,
  };
}
