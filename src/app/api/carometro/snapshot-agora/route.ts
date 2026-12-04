import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { gerarSnapshotCarometro } from '@/lib/carometro/carometro-status-snapshot';

/**
 * POST /api/carometro/snapshot-agora
 *
 * Trigger de snapshot em tempo real: recalcula e salva o snapshot imediatamente
 * após qualquer ação que altere o score (concluir meta, relançar, etc.).
 *
 * Body: { profile_id?: string; area_id?: string }
 *
 * O snapshot é sempre gravado na área em que a pessoa está cadastrada (area_pessoas),
 * nunca na área que estava aberta na tela — isso misturava a nota de quem clicou
 * (ex.: GP/admin) com as notas da área visualizada.
 *
 * - Com profile_id: regrava essa pessoa nas áreas ativas dela.
 * - Sem profile_id (ação sobre as metas de uma área): regrava as pessoas ativas de area_id.
 * - Requer autenticação (cookies de sessão).
 */
export async function POST(request: Request) {
  try {
    // Valida sessão
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const body = await request.json() as { profile_id?: string; area_id?: string };
    const profileId = body.profile_id?.trim() || null;
    const areaId    = body.area_id?.trim() || null;

    if (!profileId && !areaId) {
      return NextResponse.json({ error: 'area_id obrigatório' }, { status: 400 });
    }

    // Usa admin client para contornar RLS (mesmo padrão do cron)
    const db = createAdminClient();

    let vinculosQuery = db
      .from('area_pessoas')
      .select('profile_id, area_id')
      .eq('ativo', true)
      .not('profile_id', 'is', null)
      .not('area_id', 'is', null);
    vinculosQuery = profileId
      ? vinculosQuery.eq('profile_id', profileId)
      : vinculosQuery.eq('area_id', areaId as string);

    const { data: vinculos, error: vinculosErr } = await vinculosQuery;
    if (vinculosErr) throw new Error(vinculosErr.message);

    const alvos = new Map<string, { profile_id: string; area_id: string }>();
    for (const v of (vinculos ?? []) as { profile_id: string; area_id: string }[]) {
      alvos.set(`${v.profile_id}|${v.area_id}`, v);
    }

    const hoje = new Date();
    await Promise.all(
      [...alvos.values()].map(v => gerarSnapshotCarometro(db, v.profile_id, v.area_id, null, hoje)),
    );

    return NextResponse.json({ ok: true, gravados: alvos.size });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[snapshot-agora]', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
