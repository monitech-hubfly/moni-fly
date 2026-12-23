import { comApiPermuteiro, erroDoBanco } from '@/lib/permuteiro/permuteiro-api';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

/** GET /api/permuteiro/motivos — os motivos de perda só deste funil. */
export async function GET(req: Request) {
  return comApiPermuteiro(req, '/api/permuteiro/motivos', async ({ admin }) => {
    const { data, error } = await admin
      .from('vw_permuteiro_motivos')
      .select('*')
      .order('ordem', { ascending: true })
      .order('descricao', { ascending: true });
    if (error) throw erroDoBanco(error);
    return { status: 200, body: { motivos: data ?? [] }, detalhe: { linhas: (data ?? []).length } };
  });
}
