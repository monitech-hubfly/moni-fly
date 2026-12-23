import { comApiPermuteiro, erroDoBanco } from '@/lib/permuteiro/permuteiro-api';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/permuteiro/fases — as fases do funil, na ordem do board. */
export async function GET(req: Request) {
  return comApiPermuteiro(req, '/api/permuteiro/fases', async ({ admin }) => {
    const { data, error } = await admin.from('vw_permuteiro_fases').select('*').order('ordem', { ascending: true });
    if (error) throw erroDoBanco(error);
    return { status: 200, body: { fases: data ?? [] }, detalhe: { linhas: (data ?? []).length } };
  });
}
