import {
  PermuteiroApiErro,
  comApiPermuteiro,
  erroDoBanco,
  numeroDaQuery,
  paginacao,
} from '@/lib/permuteiro/permuteiro-api';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/permuteiro/historico — eventos dos cards do funil, um por linha, do mais novo para o mais antigo.
 * Filtros: id_terreno, evento, desde (ISO). Paginação: limite e pagina.
 */
export async function GET(req: Request) {
  return comApiPermuteiro(req, '/api/permuteiro/historico', async ({ admin, url }) => {
    const q = url.searchParams;
    const { limite, pagina, de, ate } = paginacao(url);
    let consulta = admin.from('vw_permuteiro_historico').select('*', { count: 'exact' });

    const idTerreno = numeroDaQuery(q.get('id_terreno'));
    if (idTerreno != null) consulta = consulta.eq('id_terreno', Math.trunc(idTerreno));
    const evento = q.get('evento')?.trim();
    if (evento) consulta = consulta.eq('evento', evento);
    const desde = q.get('desde')?.trim();
    if (desde) {
      const d = new Date(desde);
      if (Number.isNaN(d.getTime())) {
        throw new PermuteiroApiErro(400, 'filtro_invalido', 'desde deve ser uma data ISO.');
      }
      consulta = consulta.gte('criado_em', d.toISOString());
    }

    const { data, error, count } = await consulta
      .order('criado_em', { ascending: false })
      .order('id', { ascending: false })
      .range(de, ate);
    if (error) throw erroDoBanco(error);
    const eventos = data ?? [];
    return {
      status: 200,
      body: { total: count ?? eventos.length, pagina, limite, eventos },
      idTerreno: idTerreno != null ? Math.trunc(idTerreno) : null,
      detalhe: { linhas: eventos.length },
    };
  });
}
