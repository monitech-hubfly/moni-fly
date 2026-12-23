import { comApiPermuteiro, erroDoBanco, numeroDaQuery, paginacao } from '@/lib/permuteiro/permuteiro-api';
import { resolverCidadeApi } from '@/lib/permuteiro/permuteiro-api-dados';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/**
 * GET /api/permuteiro/condominios — condomínios do funil, com a cidade e o polígono (quando houver).
 * Filtros: cidade ("Campinas, SP"), codigo_ibge, sem_poligono=1. Paginação: limite e pagina.
 */
export async function GET(req: Request) {
  return comApiPermuteiro(req, '/api/permuteiro/condominios', async ({ admin, url }) => {
    const q = url.searchParams;
    const { limite, pagina, de, ate } = paginacao(url);
    let consulta = admin
      .from('permuteiro_condominios')
      .select('id, nome, nome_busca, codigo_ibge, poligono, criado_em, municipios(nome_uf)', { count: 'exact' });

    const cidade = q.get('cidade')?.trim();
    if (cidade) consulta = consulta.eq('codigo_ibge', await resolverCidadeApi(admin, cidade));
    const codigoIbge = numeroDaQuery(q.get('codigo_ibge'));
    if (codigoIbge != null) consulta = consulta.eq('codigo_ibge', Math.trunc(codigoIbge));
    if (['1', 'true', 'sim'].includes(String(q.get('sem_poligono') ?? '').toLowerCase())) {
      consulta = consulta.is('poligono', null);
    }

    const { data, error, count } = await consulta.order('nome', { ascending: true }).range(de, ate);
    if (error) throw erroDoBanco(error);

    const condominios = ((data ?? []) as Record<string, unknown>[]).map((c) => {
      const m = c.municipios as { nome_uf?: string } | { nome_uf?: string }[] | null;
      const cidadeNome = Array.isArray(m) ? m[0]?.nome_uf : m?.nome_uf;
      return {
        id: c.id,
        nome: c.nome,
        nome_busca: c.nome_busca,
        codigo_ibge: c.codigo_ibge,
        cidade: cidadeNome ?? null,
        poligono: c.poligono ?? null,
        criado_em: c.criado_em,
      };
    });
    return {
      status: 200,
      body: { total: count ?? condominios.length, pagina, limite, condominios },
      detalhe: { linhas: condominios.length },
    };
  });
}
