/**
 * Funil Permuteiro – Terrenos (IMOB): constantes e funções puras, usadas na tela, nas ações e na API.
 * As regras de verdade ficam no banco (migration 705); aqui é só apoio à interface e à validação de entrada.
 */

export const PERMUTEIRO_BASE_PATH = '/funil-permuteiro';
export const PERMUTEIRO_KANBAN_NOME = 'Funil Permuteiro – Terrenos';

export const PERMUTEIRO_CANAIS = [
  { value: 'franqueado', label: 'Franqueado' },
  { value: 'corretor_imobiliaria', label: 'Corretor/imobiliária' },
  { value: 'prospeccao_moni', label: 'Prospecção da Casa Moní' },
  { value: 'direto_dono', label: 'Direto com o dono' },
] as const;

export type PermuteiroCanal = (typeof PERMUTEIRO_CANAIS)[number]['value'];

export function isPermuteiroCanal(v: unknown): v is PermuteiroCanal {
  return PERMUTEIRO_CANAIS.some((c) => c.value === v);
}

export function rotuloCanalPermuteiro(v: string | null | undefined): string {
  return PERMUTEIRO_CANAIS.find((c) => c.value === v)?.label ?? '';
}

export const UFS_BRASIL = [
  'AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA',
  'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO',
] as const;

/** Caixa que contém o Brasil (mesma da função `permuteiro_criar_lote`). */
export const BRASIL_LIMITES = { latMin: -33.8, latMax: 5.3, lngMin: -74.0, lngMax: -28.8 } as const;

export function coordenadaNoBrasil(lat: number, lng: number): boolean {
  return (
    lat >= BRASIL_LIMITES.latMin &&
    lat <= BRASIL_LIMITES.latMax &&
    lng >= BRASIL_LIMITES.lngMin &&
    lng <= BRASIL_LIMITES.lngMax
  );
}

/** Mesmo critério do `permuteiro_norm` do banco: sem acento, minúsculo, sem espaço nem pontuação. */
export function normalizarBuscaPermuteiro(texto: string | null | undefined): string {
  return String(texto ?? '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[^a-z0-9]/g, '');
}

/** 1010 → "1.010"; 1010.5 → "1.010,5". */
export function formatarNumeroPtBr(valor: number | null | undefined): string {
  if (valor == null || !Number.isFinite(valor)) return '';
  return new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(valor);
}

/** Aceita "1.280.000", "1010,5", "1010.5" e "R$ 1.280.000,00". Vazio ou inválido → null. */
export function parseNumeroPtBr(texto: string | number | null | undefined): number | null {
  if (typeof texto === 'number') return Number.isFinite(texto) ? texto : null;
  let s = String(texto ?? '').replace(/[^\d.,-]/g, '');
  if (!s) return null;
  if (s.includes(',')) {
    s = s.replace(/\./g, '').replace(',', '.');
  } else if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, '');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Lê "‑22.832100, ‑46.987600" (colado do mapa) ou "-22,8321; -46,9876". */
export function parseCoordenadas(texto: string | null | undefined): { lat: number; lng: number } | null {
  const bruto = String(texto ?? '').replace(/[\u2010-\u2015\u2212]/g, '-').trim();
  if (!bruto) return null;
  let partes = bruto.split(/[;\s]+/).filter(Boolean);
  if (partes.length !== 2) partes = bruto.split(',').map((p) => p.trim()).filter(Boolean);
  if (partes.length !== 2) {
    const m = bruto.match(/-?\d+(?:[.,]\d+)?/g);
    if (!m || m.length !== 2) return null;
    partes = m;
  }
  const lat = Number(partes[0].replace(/,$/, '').replace(',', '.'));
  const lng = Number(partes[1].replace(/,$/, '').replace(',', '.'));
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { lat, lng };
}

export function formatarCoordenadas(lat: number | null | undefined, lng: number | null | undefined): string {
  if (lat == null || lng == null) return '';
  return `${Number(lat).toFixed(6)}, ${Number(lng).toFixed(6)}`;
}

/** Prévia do título: `#<ID> – <Condomínio> – <Quadra/Lote> – <área> m² – R$ <valor>` (o banco grava o definitivo). */
export function montarTituloPermuteiro(p: {
  idTerreno?: number | null;
  condominio?: string | null;
  quadraLote?: string | null;
  areaM2?: number | null;
  valorPedido?: number | null;
}): string {
  return [
    p.idTerreno != null ? `#${p.idTerreno}` : '#novo',
    String(p.condominio ?? '').trim() || null,
    String(p.quadraLote ?? '').trim() || null,
    p.areaM2 != null ? `${formatarNumeroPtBr(p.areaM2)} m²` : null,
    p.valorPedido != null ? `R$ ${formatarNumeroPtBr(p.valorPedido)}` : null,
  ]
    .filter(Boolean)
    .join(' – ');
}

export type PermuteiroCamposObrigatorios = {
  uf?: string | null;
  codigoIbge?: number | null;
  condominioId?: string | null;
  /** Nome digitado de condomínio novo (ainda sem id). */
  condominioNome?: string | null;
  areaM2?: number | null;
  valorPedido?: number | null;
  canal?: string | null;
  franqueados?: readonly string[];
};

/** Mesma lista (e mesmos nomes) de `permuteiro_campos_faltantes` no banco. */
export function camposFaltantesPermuteiro(p: PermuteiroCamposObrigatorios): string[] {
  const faltas: string[] = [];
  if (!p.uf) faltas.push('estado');
  if (!p.codigoIbge) faltas.push('cidade');
  if (!p.condominioId && !(p.codigoIbge && String(p.condominioNome ?? '').trim())) faltas.push('condomínio');
  if (p.areaM2 == null) faltas.push('área');
  if (p.valorPedido == null) faltas.push('valor');
  if (!p.canal) faltas.push('canal de aquisição');
  if (p.canal === 'franqueado' && (p.franqueados?.length ?? 0) === 0) faltas.push('franqueado vinculado');
  return faltas;
}

export type PermuteiroDuplicado = {
  id_terreno: number;
  id_grupo: number;
  card_id: string;
  titulo: string | null;
  fase: string | null;
  status: 'ativo' | 'perdido' | 'ganho';
  distancia_m: number | null;
  criterio: 'distancia' | 'quadra_lote' | 'distancia+quadra_lote';
};

/** Link do Pipedrive para a organização ou a pessoa. Sem `PIPEDRIVE_BASE_URL` configurada, não há link. */
export function linkPipedrive(
  baseUrl: string | null | undefined,
  tipo: 'organization' | 'person',
  id: number | null | undefined,
): string | null {
  const base = String(baseUrl ?? '').trim().replace(/\/+$/, '');
  if (!base || !id) return null;
  if (!/^https:\/\/[a-z0-9-]+\.pipedrive\.com$/i.test(base)) return null;
  return `${base}/${tipo}/${id}`;
}
