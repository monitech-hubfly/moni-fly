/** Colunas que ligam o valor digitado no lugar da leitura automática. */
export const COLUNAS_CAMPO_MANUAL = [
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
] as const;

export type ColunaCampoManual = (typeof COLUNAS_CAMPO_MANUAL)[number];

/** No Book, estes Digitado nascem marcados: topografia, recuos e ficha da casa. */
export const MANUAIS_PADRAO_BOOK: readonly ColunaCampoManual[] = [
  'topografia_manual',
  'recuo_frontal_manual',
  'recuo_fundo_manual',
  'recuo_lateral_manual',
  'casa_suites_manual',
  'casa_banheiros_manual',
  'casa_vagas_cobertas_manual',
  'casa_area_m2_manual',
];

export function campoManualMarcado(valor: unknown): boolean {
  return valor === true || valor === 'true' || valor === 't' || valor === 1 || valor === '1';
}

export function textoComFonte(valor: string, manual: boolean): string {
  if (!manual) return valor;
  if (!valor || valor === '—') return 'Digitado';
  return `${valor} · digitado`;
}
