import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import {
  calcularScoresFechamento,
  calcularScoresFechamentoCiclo,
  cicloFechamentoPorId,
} from '@/lib/carometro/fechamento-scores';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/carometro/fechamento-scores?mes=YYYY-MM[&area_id=<uuid>]
 * GET /api/carometro/fechamento-scores?ciclo=<id>[&area_id=<uuid>]
 *
 * IND / ENG / SIR do Fechamento Boné Day por área (cálculo único no servidor).
 * - Com `ciclo` (fechamento único, ver CICLOS_FECHAMENTO_UNICO): `areas` traz a nota do
 *   ciclo e `porMes` a nota de cada mês.
 * - Requer sessão de usuário interno (profiles.role admin ou team).
 * - Lê com service role para que todos vejam os mesmos números (o RLS de
 *   carometro_status_diario só mostra os próprios registros a quem não é admin).
 * - Devolve apenas números agregados por área, nunca notas individuais.
 */
export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }

    const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
    const role = (prof as { role?: string | null } | null)?.role ?? null;
    if (role !== 'admin' && role !== 'team') {
      return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const mes = (searchParams.get('mes') ?? '').trim();
    const cicloId = (searchParams.get('ciclo') ?? '').trim();
    const areaId = (searchParams.get('area_id') ?? '').trim() || null;

    if (areaId && !UUID_RE.test(areaId)) {
      return NextResponse.json({ error: 'area_id inválido' }, { status: 400 });
    }

    if (cicloId) {
      const ciclo = cicloFechamentoPorId(cicloId);
      if (!ciclo) {
        return NextResponse.json({ error: 'ciclo não encontrado' }, { status: 400 });
      }
      const scores = await calcularScoresFechamentoCiclo(createAdminClient(), ciclo.meses, areaId);
      return NextResponse.json(
        { ciclo: ciclo.id, meses: ciclo.meses, areas: scores.ciclo, porMes: scores.porMes },
        { headers: { 'Cache-Control': 'no-store' } },
      );
    }

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
      return NextResponse.json({ error: 'mes obrigatório no formato YYYY-MM' }, { status: 400 });
    }

    const db = createAdminClient();
    const areas = await calcularScoresFechamento(db, mes, areaId);

    return NextResponse.json({ mes, areas }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[fechamento-scores]', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
