import { getPublicAppUrl } from '@/lib/app-url';
import { PERMUTEIRO_BASE_PATH, normalizarBuscaPermuteiro } from '@/lib/permuteiro/permuteiro';
import { PermuteiroApiErro, erroDoBanco, type PermuteiroAdmin } from '@/lib/permuteiro/permuteiro-api';

/** Consultas compartilhadas pelas rotas `/api/permuteiro/*` (sempre pelas visões e tabelas do funil). */

export function urlDoCardPermuteiro(cardId: string): string {
  return `${getPublicAppUrl()}${PERMUTEIRO_BASE_PATH}?card=${cardId}`;
}

export type LoteResumo = {
  card_id: string;
  id_terreno: number;
  id_grupo: number;
  lat: number;
  lng: number;
  condominio_id: string | null;
  quadra_lote: string | null;
};

export async function buscarLotePorIdTerreno(admin: PermuteiroAdmin, idTerreno: number): Promise<LoteResumo> {
  const { data, error } = await admin
    .from('permuteiro_lotes')
    .select('card_id, id_terreno, id_grupo, lat, lng, condominio_id, quadra_lote')
    .eq('id_terreno', idTerreno)
    .maybeSingle();
  if (error) throw erroDoBanco(error);
  if (!data) throw new PermuteiroApiErro(404, 'terreno_nao_encontrado', `Terreno #${idTerreno} não encontrado.`);
  const l = data as Record<string, unknown>;
  return {
    card_id: String(l.card_id),
    id_terreno: Number(l.id_terreno),
    id_grupo: Number(l.id_grupo),
    lat: Number(l.lat),
    lng: Number(l.lng),
    condominio_id: l.condominio_id ? String(l.condominio_id) : null,
    quadra_lote: l.quadra_lote ? String(l.quadra_lote) : null,
  };
}

export type DuplicadoApi = {
  id_terreno: number;
  id_grupo: number;
  titulo: string | null;
  fase: string | null;
  status: string;
  distancia_m: number | null;
  criterio: string;
  url: string;
};

/** Candidatos a duplicado: até `raio` metros (padrão 20, máximo 500) ou mesmo condomínio + mesma quadra/lote. */
export async function buscarDuplicadosApi(
  admin: PermuteiroAdmin,
  p: {
    lat?: number | null;
    lng?: number | null;
    raio?: number | null;
    condominioId?: string | null;
    quadraLote?: string | null;
    excluirCardId?: string | null;
  },
): Promise<DuplicadoApi[]> {
  const { data, error } = await admin.rpc('permuteiro_buscar_duplicados', {
    p_lat: p.lat ?? null,
    p_lng: p.lng ?? null,
    p_raio_m: p.raio ?? 20,
    p_condominio_id: p.condominioId ?? null,
    p_quadra_lote: p.quadraLote ?? null,
    p_excluir_card_id: p.excluirCardId ?? null,
  });
  if (error) throw erroDoBanco(error);
  return ((data ?? []) as Record<string, unknown>[]).map((d) => ({
    id_terreno: Number(d.id_terreno),
    id_grupo: Number(d.id_grupo),
    titulo: d.titulo ? String(d.titulo) : null,
    fase: d.fase ? String(d.fase) : null,
    status: String(d.status ?? 'ativo'),
    distancia_m: d.distancia_m == null ? null : Math.round(Number(d.distancia_m) * 10) / 10,
    criterio: String(d.criterio ?? ''),
    url: urlDoCardPermuteiro(String(d.card_id)),
  }));
}

/** "Campinas, SP" (sem acento e sem maiúscula valem) → código IBGE. Fora do formato ou sem correspondência → 422. */
export async function resolverCidadeApi(admin: PermuteiroAdmin, cidade: string): Promise<number> {
  const m = /^(.+),\s*([A-Za-z]{2})$/.exec(String(cidade ?? '').trim());
  if (!m) {
    throw new PermuteiroApiErro(422, 'dados_invalidos', 'Cidade fora do formato "Cidade, UF" (ex.: "Campinas, SP").');
  }
  const { data, error } = await admin
    .from('municipios')
    .select('codigo_ibge')
    .eq('uf', m[2].toUpperCase())
    .eq('nome_busca', normalizarBuscaPermuteiro(m[1]))
    .limit(1)
    .maybeSingle();
  if (error) throw erroDoBanco(error);
  const codigo = Number((data as { codigo_ibge?: number } | null)?.codigo_ibge ?? 0);
  if (!codigo) throw new PermuteiroApiErro(422, 'dados_invalidos', `Cidade não encontrada: "${cidade}".`);
  return codigo;
}

/** Condomínio da cidade pelo nome (comparação sem acento, espaço e pontuação). `null` se não existir. */
export async function buscarCondominioApi(
  admin: PermuteiroAdmin,
  codigoIbge: number,
  nome: string,
): Promise<string | null> {
  const busca = normalizarBuscaPermuteiro(nome);
  if (!busca) return null;
  const { data, error } = await admin
    .from('permuteiro_condominios')
    .select('id')
    .eq('codigo_ibge', codigoIbge)
    .eq('nome_busca', busca)
    .maybeSingle();
  if (error) throw erroDoBanco(error);
  return (data as { id?: string } | null)?.id ?? null;
}
