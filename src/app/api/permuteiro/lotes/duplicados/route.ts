import { BRASIL_LIMITES, coordenadaNoBrasil } from '@/lib/permuteiro/permuteiro';
import { PermuteiroApiErro, comApiPermuteiro, numeroDaQuery } from '@/lib/permuteiro/permuteiro-api';
import {
  buscarCondominioApi,
  buscarDuplicadosApi,
  resolverCidadeApi,
} from '@/lib/permuteiro/permuteiro-api-dados';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/permuteiro/lotes/duplicados
 *   ?lat=..&lng=..&raio=20                        (raio em metros; padrão 20, máximo 500)
 *   ?cidade=Campinas, SP&condominio=..&quadra_lote=..
 * As duas formas podem ser combinadas. Inclui terrenos perdidos. Não altera nada.
 */
export async function GET(req: Request) {
  return comApiPermuteiro(req, '/api/permuteiro/lotes/duplicados', async ({ admin, url }) => {
    const q = url.searchParams;
    const lat = numeroDaQuery(q.get('lat'));
    const lng = numeroDaQuery(q.get('lng'));
    const raio = numeroDaQuery(q.get('raio'));
    const cidade = q.get('cidade')?.trim() ?? '';
    const condominio = q.get('condominio')?.trim() ?? '';
    const quadraLote = q.get('quadra_lote')?.trim() ?? '';

    const temCoord = lat != null && lng != null;
    const temEndereco = Boolean(cidade && condominio && quadraLote);
    if (!temCoord && !temEndereco) {
      throw new PermuteiroApiErro(
        400,
        'parametros_invalidos',
        'Informe lat e lng, ou cidade, condominio e quadra_lote.',
      );
    }
    if ((lat == null) !== (lng == null)) {
      throw new PermuteiroApiErro(400, 'parametros_invalidos', 'Informe lat e lng juntos.');
    }
    if (temCoord && !coordenadaNoBrasil(lat, lng)) {
      throw new PermuteiroApiErro(
        422,
        'dados_invalidos',
        `Coordenada fora do Brasil (lat ${BRASIL_LIMITES.latMin} a ${BRASIL_LIMITES.latMax}, lng ${BRASIL_LIMITES.lngMin} a ${BRASIL_LIMITES.lngMax}).`,
      );
    }
    if (raio != null && (raio <= 0 || raio > 500)) {
      throw new PermuteiroApiErro(400, 'parametros_invalidos', 'raio deve ficar entre 1 e 500 metros.');
    }

    let condominioId: string | null = null;
    if (temEndereco) {
      const codigoIbge = await resolverCidadeApi(admin, cidade);
      condominioId = await buscarCondominioApi(admin, codigoIbge, condominio);
    }

    const duplicados =
      temCoord || condominioId
        ? await buscarDuplicadosApi(admin, {
            lat: temCoord ? lat : null,
            lng: temCoord ? lng : null,
            raio: raio ?? 20,
            condominioId,
            quadraLote: condominioId ? quadraLote : null,
          })
        : [];

    return {
      status: 200,
      body: { total: duplicados.length, possiveis_duplicados: duplicados },
      detalhe: { linhas: duplicados.length },
    };
  });
}
