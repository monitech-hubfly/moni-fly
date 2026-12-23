import { PermuteiroApiErro, comApiPermuteiro, erroDoBanco, lerCorpoJson } from '@/lib/permuteiro/permuteiro-api';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_PONTOS = 20_000;

type Posicao = [number, number];

function invalido(mensagem: string): PermuteiroApiErro {
  return new PermuteiroApiErro(422, 'dados_invalidos', mensagem);
}

/** Anel GeoJSON: lista de [lng, lat], fechado (primeiro ponto = último), com 4 pontos ou mais. */
function validarAnel(anel: unknown, contador: { pontos: number }): Posicao[] {
  if (!Array.isArray(anel) || anel.length < 4) throw invalido('Cada anel do polígono precisa de 4 pontos ou mais.');
  const pontos = anel.map((p) => {
    if (!Array.isArray(p) || p.length < 2) throw invalido('Cada ponto do polígono deve ser [lng, lat].');
    const lng = Number(p[0]);
    const lat = Number(p[1]);
    if (!Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90) {
      throw invalido('Ponto do polígono fora do intervalo. A ordem GeoJSON é [lng, lat].');
    }
    return [lng, lat] as Posicao;
  });
  contador.pontos += pontos.length;
  if (contador.pontos > MAX_PONTOS) throw invalido(`O polígono passa de ${MAX_PONTOS} pontos.`);
  const a = pontos[0];
  const b = pontos[pontos.length - 1];
  if (a[0] !== b[0] || a[1] !== b[1]) throw invalido('Cada anel deve ser fechado (primeiro ponto igual ao último).');
  return pontos;
}

/** Aceita geometria GeoJSON Polygon ou MultiPolygon (ou um Feature com uma delas). Devolve só a geometria. */
function validarPoligono(entrada: unknown): { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown } {
  let g = entrada as { type?: unknown; geometry?: unknown; coordinates?: unknown } | null;
  if (g && typeof g === 'object' && g.type === 'Feature') g = g.geometry as typeof g;
  if (!g || typeof g !== 'object' || Array.isArray(g)) {
    throw invalido('Envie o polígono como geometria GeoJSON (Polygon ou MultiPolygon).');
  }
  const contador = { pontos: 0 };
  if (g.type === 'Polygon') {
    if (!Array.isArray(g.coordinates) || g.coordinates.length === 0) throw invalido('Polígono sem coordenadas.');
    return { type: 'Polygon', coordinates: g.coordinates.map((anel) => validarAnel(anel, contador)) };
  }
  if (g.type === 'MultiPolygon') {
    if (!Array.isArray(g.coordinates) || g.coordinates.length === 0) throw invalido('Polígono sem coordenadas.');
    return {
      type: 'MultiPolygon',
      coordinates: g.coordinates.map((poligono) => {
        if (!Array.isArray(poligono) || poligono.length === 0) throw invalido('Polígono sem coordenadas.');
        return poligono.map((anel) => validarAnel(anel, contador));
      }),
    };
  }
  throw invalido('O tipo da geometria deve ser Polygon ou MultiPolygon.');
}

/**
 * PUT /api/permuteiro/condominios/{id}/poligono — grava (ou limpa) o polígono do condomínio.
 * Corpo: { "poligono": <GeoJSON Polygon | MultiPolygon | null> }. Só a coluna `poligono` muda.
 */
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  return comApiPermuteiro(req, '/api/permuteiro/condominios/{id}/poligono', async ({ admin }) => {
    const id = String(params.id ?? '').trim();
    if (!UUID_RE.test(id)) throw new PermuteiroApiErro(400, 'id_invalido', 'ID do condomínio inválido.');

    const corpo = await lerCorpoJson(req, 2_000_000);
    if (!('poligono' in corpo)) throw invalido('Informe o campo "poligono" (GeoJSON ou null para limpar).');
    const poligono = corpo.poligono === null ? null : validarPoligono(corpo.poligono);

    const { data, error } = await admin
      .from('permuteiro_condominios')
      .update({ poligono })
      .eq('id', id)
      .select('id, nome, codigo_ibge')
      .maybeSingle();
    if (error) throw erroDoBanco(error);
    if (!data) throw new PermuteiroApiErro(404, 'condominio_nao_encontrado', 'Condomínio não encontrado.');

    const c = data as { id: string; nome: string; codigo_ibge: number };
    return {
      status: 200,
      body: { id: c.id, nome: c.nome, codigo_ibge: c.codigo_ibge, poligono_gravado: poligono !== null },
      detalhe: { condominio_id: c.id, poligono: poligono ? poligono.type : null },
    };
  });
}
