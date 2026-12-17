import { NextResponse } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import { MES_INICIO_REGRA_METAS } from '@/lib/carometro/fechamento-scores';
import { podeVerHistoricoBoneDay } from '@/lib/carometro/historico-acesso';
import { montarHistoricoBoneDay } from '@/lib/carometro/historico-bone-day';
import { listarAreas } from '@/utils/areasOrder';

export const dynamic = 'force-dynamic';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * GET /api/carometro/historico-bone-day?mes=YYYY-MM[&area_id=<uuid>]
 *
 * Histórico do Boné Day: como cada nota do mês foi formada, por pessoa.
 * - Traz notas individuais: só responde a quem está na lista de acesso (historico-acesso.ts).
 * - Lê com service role (o RLS de carometro_status_diario só mostra os próprios registros).
 * - Sem area_id devolve apenas a lista de áreas; com area_id, o histórico da área.
 * - Somente leitura.
 */
export async function GET(request: Request) {
  try {
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Não autenticado' }, { status: 401 });
    }
    if (!podeVerHistoricoBoneDay(user.id)) {
      return NextResponse.json({ error: 'Sem permissão' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const mes = (searchParams.get('mes') ?? '').trim();
    const areaId = (searchParams.get('area_id') ?? '').trim() || null;

    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) {
      return NextResponse.json({ error: 'mes obrigatório no formato YYYY-MM' }, { status: 400 });
    }
    if (mes < MES_INICIO_REGRA_METAS) {
      return NextResponse.json(
        { error: `Histórico disponível a partir de ${MES_INICIO_REGRA_METAS}` },
        { status: 400 },
      );
    }
    if (areaId && !UUID_RE.test(areaId)) {
      return NextResponse.json({ error: 'area_id inválido' }, { status: 400 });
    }

    const db = createAdminClient();

    const [areasRes, minhasAreasRes] = await Promise.all([
      listarAreas(db, 'id, nome'),
      db.from('area_pessoas').select('area_id').eq('profile_id', user.id).eq('ativo', true),
    ]);
    if (areasRes.error) throw new Error(`areas: ${areasRes.error.message}`);
    const areas = ((areasRes.data ?? []) as { id: string; nome: string | null }[]).map(a => ({
      id: a.id,
      nome: (a.nome ?? '').trim(),
    }));
    // Área sugerida ao abrir a tela: a de quem está consultando
    const minhaAreaId = ((minhasAreasRes.data ?? []) as { area_id: string }[])[0]?.area_id ?? null;
    const areaPadraoId = areas.some(a => a.id === minhaAreaId) ? minhaAreaId : areas[0]?.id ?? null;

    if (areaId && !areas.some(a => a.id === areaId)) {
      return NextResponse.json({ error: 'Área não encontrada' }, { status: 404 });
    }
    const historico = areaId ? await montarHistoricoBoneDay(db, mes, areaId) : null;

    return NextResponse.json(
      { mes, areas, areaPadraoId, historico },
      { headers: { 'Cache-Control': 'no-store' } },
    );
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[historico-bone-day]', msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
