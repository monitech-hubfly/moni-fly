import { PermuteiroApiErro, comApiPermuteiro, erroDoBanco, idTerrenoDoCaminho } from '@/lib/permuteiro/permuteiro-api';
import { urlDoCardPermuteiro } from '@/lib/permuteiro/permuteiro-api-dados';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/permuteiro/lotes/{id_terreno} — um terreno, com as datas por fase. */
export async function GET(req: Request, { params }: { params: { id_terreno: string } }) {
  return comApiPermuteiro(req, '/api/permuteiro/lotes/{id_terreno}', async ({ admin }) => {
    const idTerreno = idTerrenoDoCaminho(params.id_terreno);

    const [lote, datas] = await Promise.all([
      admin.from('vw_permuteiro_lotes').select('*').eq('id_terreno', idTerreno).maybeSingle(),
      admin.from('vw_permuteiro_datas').select('ganho_em, fases').eq('id_terreno', idTerreno).maybeSingle(),
    ]);
    if (lote.error) throw erroDoBanco(lote.error);
    if (!lote.data) {
      throw new PermuteiroApiErro(404, 'terreno_nao_encontrado', `Terreno #${idTerreno} não encontrado.`);
    }
    const l = lote.data as Record<string, unknown>;
    const d = (datas.data ?? {}) as { ganho_em?: string | null; fases?: unknown };

    return {
      status: 200,
      body: {
        ...l,
        url: urlDoCardPermuteiro(String(l.card_id)),
        ganho_em: d.ganho_em ?? null,
        datas_fases: d.fases ?? {},
      },
      idTerreno,
    };
  });
}
