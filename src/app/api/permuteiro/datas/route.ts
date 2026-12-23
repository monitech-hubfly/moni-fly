import { comApiPermuteiro, erroDoBanco, numeroDaQuery, paginacao } from '@/lib/permuteiro/permuteiro-api';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/permuteiro/datas — datas de cada terreno por fase (calculadas do histórico).
 * Uma linha por terreno; `fases` traz, por slug: primeira_entrada, ultima_entrada, ultima_saida,
 * passagens, dias (soma das passagens, dias corridos, fuso America/Sao_Paulo) e fase_atual.
 * Filtro: id_terreno. Paginação: limite e pagina.
 */
export async function GET(req: Request) {
  return comApiPermuteiro(req, '/api/permuteiro/datas', async ({ admin, url }) => {
    const { limite, pagina, de, ate } = paginacao(url);
    let consulta = admin.from('vw_permuteiro_datas').select('*', { count: 'exact' });
    const idTerreno = numeroDaQuery(url.searchParams.get('id_terreno'));
    if (idTerreno != null) consulta = consulta.eq('id_terreno', Math.trunc(idTerreno));

    const { data, error, count } = await consulta.order('id_terreno', { ascending: true }).range(de, ate);
    if (error) throw erroDoBanco(error);
    const datas = data ?? [];
    return {
      status: 200,
      body: { total: count ?? datas.length, pagina, limite, datas },
      idTerreno: idTerreno != null ? Math.trunc(idTerreno) : null,
      detalhe: { linhas: datas.length },
    };
  });
}
