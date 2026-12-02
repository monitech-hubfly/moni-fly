'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { isoWeek } from '@/utils/periodos';
import { listarAreas } from '@/utils/areasOrder';
import { proximoMes, getMonthLabel, getMonthOptions } from '@/hooks/useFechamentoBoneDay';
import { scoreIndicadorMetaMae } from '@/lib/carometro/scoring-utils';

export { proximoMes, getMonthLabel, getMonthOptions };

// ── Tipos ─────────────────────────────────────────────────────────────────────
export type GrupoId = 'verde-escuro' | 'verde-claro' | 'amarelo' | 'vermelho';

export type MetaSimples = {
  id: string;
  descricao: string;
  is_chave: boolean;
  tipo: string | null;
  meta_unidade: string | null;
};

export type BlockerSimples = {
  id: string;
  descricao: string;
};

export type AreaRelatorio = {
  id: string;
  nome: string;
  scores: { indicadores: number | null; engajamento: number | null; sirene: number | null };
  grupo: GrupoId | 'sem-dados';
  metasConcluidas: MetaSimples[];
  metasEmAberto: MetaSimples[];
  blockers: BlockerSimples[];
  comentario: string;
  fechamentoId: string | null;
};

export type GrupoRelatorio = {
  id: GrupoId;
  label: string;
  corFundo: string;
  corTexto: string;
  areas: AreaRelatorio[];
};

// ── Thresholds — idênticos ao MeuCarometroCard (alinhados em nov/2026) ────────
function calcularGrupo(indScore: number | null): GrupoId | 'sem-dados' {
  if (indScore === null) return 'sem-dados';
  if (indScore >= 90) return 'verde-escuro';
  if (indScore >= 70) return 'verde-claro';
  if (indScore > 50) return 'amarelo';
  return 'vermelho';
}

function nomeArea(nome: string): string {
  return nome.trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}

export function ehAreaDiretoria(nome: string): boolean {
  return nomeArea(nome) === 'diretoria';
}

function ordenarPorIndicador(lista: AreaRelatorio[]): AreaRelatorio[] {
  return [...lista].sort((a, b) => {
    const ia = a.scores.indicadores ?? Number.POSITIVE_INFINITY;
    const ib = b.scores.indicadores ?? Number.POSITIVE_INFINITY;
    if (ia !== ib) return ib - ia;
    return a.nome.localeCompare(b.nome, 'pt-BR');
  });
}

// ── Grupos na ordem de exibição ───────────────────────────────────────────────
export const GRUPOS_CONFIG: { id: GrupoId; label: string; corFundo: string; corTexto: string }[] = [
  {
    id: 'verde-escuro',
    label: 'Verde Escuro — Indicadores ≥ 90%',
    corFundo: 'var(--moni-green-800)',
    corTexto: 'var(--moni-text-inverse)',
  },
  {
    id: 'verde-claro',
    label: 'Verde Claro — Indicadores ≥ 70%',
    corFundo: 'var(--moni-green-400)',
    corTexto: 'var(--moni-text-inverse)',
  },
  {
    id: 'amarelo',
    label: 'Amarelo — Indicadores > 50%',
    corFundo: 'var(--moni-gold-400)',
    corTexto: 'var(--moni-earth-800)',
  },
  {
    id: 'vermelho',
    label: 'Vermelho — Indicadores ≤ 50%',
    corFundo: 'var(--moni-status-overdue-text)',
    corTexto: 'var(--moni-text-inverse)',
  },
];

// ── Tipos internos ────────────────────────────────────────────────────────────
type StatusRow = {
  area_id: string;
  profile_id: string;
  data: string;
  sirene: unknown;
  engajamento: unknown;
};

type MetaIndRow = {
  id: string;
  area_id: string;
  status: string;
  descricao: string;
  is_chave: boolean | null;
  tipo: string | null;
  meta_unidade: string | null;
  data_fim: string | null;
  concluido_em: string | null;
};

type RespRow = {
  objetivo_id: string;
  profile_id: string;
  concluido: boolean | null;
  concluido_em: string | null;
};

/** ENG + SIR a partir dos snapshots semanais (média do mês). IND não entra aqui. */
function calcularEngSirArea(
  statusArr: StatusRow[],
): { engajamento: number | null; sirene: number | null } {
  if (statusArr.length === 0) return { engajamento: null, sirene: null };

  const porSemanaProfile = new Map<number, Map<string, StatusRow>>();
  for (const r of statusArr) {
    const semana = isoWeek(new Date(`${r.data}T12:00:00`));
    if (!porSemanaProfile.has(semana)) porSemanaProfile.set(semana, new Map());
    const profMap = porSemanaProfile.get(semana)!;
    const existing = profMap.get(r.profile_id);
    if (!existing || r.data > existing.data) profMap.set(r.profile_id, r);
  }
  const snapshots: StatusRow[] = [];
  for (const profMap of porSemanaProfile.values()) {
    for (const snap of profMap.values()) snapshots.push(snap);
  }

  const sireneScoresArr = snapshots
    .map(r => {
      const s = r.sirene as Record<string, unknown> | null;
      if (!s || typeof s !== 'object') return null;
      const v = s.score;
      return typeof v === 'number' ? Math.round(v) : null;
    })
    .filter((v): v is number => v !== null);
  const sireneScore = sireneScoresArr.length > 0
    ? Math.round(sireneScoresArr.reduce((a, b) => a + b, 0) / sireneScoresArr.length)
    : null;

  const engScores = snapshots
    .map(r => {
      const e = r.engajamento as Record<string, unknown> | null;
      if (!e || typeof e !== 'object') return null;
      const v = e.score;
      return typeof v === 'number' ? Math.round(v) : null;
    })
    .filter((v): v is number => v !== null);
  const engScore =
    engScores.length > 0 ? Math.round(engScores.reduce((a, b) => a + b, 0) / engScores.length) : null;

  return { engajamento: engScore, sirene: sireneScore };
}

/**
 * IND pelo estado final das Metas Mães (mesma regra do Meu Carômetro).
 * Média por pessoa → média da área. Sem Meta Mãe / sem responsável → 0%.
 */
function calcularIndArea(
  metas: MetaIndRow[],
  responsaveis: RespRow[],
  mes: string,
): number | null {
  if (metas.length === 0) return null;

  const [ano, mesNum] = mes.split('-').map(Number);
  const respPorMeta = new Map<string, RespRow[]>();
  for (const r of responsaveis) {
    if (!respPorMeta.has(r.objetivo_id)) respPorMeta.set(r.objetivo_id, []);
    respPorMeta.get(r.objetivo_id)!.push(r);
  }

  // Scores por pessoa (profile_id)
  const scoresPorPessoa = new Map<string, number[]>();

  for (const meta of metas) {
    if (meta.status === 'arquivado') continue;
    const resps = respPorMeta.get(meta.id) ?? [];

    if (resps.length === 0) {
      // Meta sem responsável cadastrado: conta no bucket da área
      const score = scoreIndicadorMetaMae({
        tipo: meta.tipo,
        data_fim: meta.data_fim,
        status: meta.status,
        concluido: meta.status === 'concluido',
        concluido_em: meta.concluido_em,
        ano,
        mes: mesNum,
      });
      if (!scoresPorPessoa.has('__area__')) scoresPorPessoa.set('__area__', []);
      scoresPorPessoa.get('__area__')!.push(score);
      continue;
    }

    for (const resp of resps) {
      const score = scoreIndicadorMetaMae({
        tipo: meta.tipo,
        data_fim: meta.data_fim,
        status: meta.status,
        concluido: resp.concluido,
        concluido_em: resp.concluido_em ?? meta.concluido_em,
        ano,
        mes: mesNum,
      });
      if (!scoresPorPessoa.has(resp.profile_id)) scoresPorPessoa.set(resp.profile_id, []);
      scoresPorPessoa.get(resp.profile_id)!.push(score);
    }
  }

  if (scoresPorPessoa.size === 0) return 0;

  const indPessoas: number[] = [];
  for (const scores of scoresPorPessoa.values()) {
    if (scores.length === 0) continue;
    indPessoas.push(Math.round(scores.reduce((a, b) => a + b, 0) / scores.length));
  }
  if (indPessoas.length === 0) return 0;
  return Math.round(indPessoas.reduce((a, b) => a + b, 0) / indPessoas.length);
}

// ── Hook principal ────────────────────────────────────────────────────────────
export function useFechamentoBoneDayPorIndicadores(effectiveProfileId: string | null) {
  const supabase = useMemo(() => createClient(), []);

  const [mes, setMes] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [areas, setAreas] = useState<AreaRelatorio[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const [y, m] = mes.split('-').map(Number);
      const primeiroDia = `${mes}-01`;
      const ultimoDia = new Date(y, m, 0).toISOString().slice(0, 10);
      const proximo = proximoMes(mes);
      const proxMesInicio = `${proximo}-01`;

      // 1. Todas as áreas ordenadas
      const areasRes = await (
        listarAreas as (s: unknown, f: string) => Promise<{ data: { id: string; nome: string }[] | null }>
      )(supabase, 'id, nome');
      const todasAreas = (areasRes.data ?? []) as { id: string; nome: string }[];

      // 2. Queries em paralelo
      const [statusRes, objRes, blockersRes, fechRes] = await Promise.all([
        supabase
          .from('carometro_status_diario')
          .select('area_id, profile_id, data, sirene, engajamento')
          .gte('data', primeiroDia)
          .lte('data', ultimoDia),

        supabase
          .from('objetivos')
          .select('id, area_id, status, descricao, is_chave, tipo, meta_unidade, data_fim, concluido_em')
          .eq('mes', mes)
          .in('status', ['ativo', 'concluido', 'relancada', 'arquivado'])
          .is('objetivo_pai_id', null)
          .order('is_chave', { ascending: false })
          .order('ordem', { ascending: true }),

        supabase
          .from('blockers')
          .select('id, area_id, descricao')
          .eq('resolvido', false)
          .gte('criado_em', primeiroDia)
          .lt('criado_em', proxMesInicio),

        supabase.from('bone_day_fechamento').select('area_id, id, comentario').eq('mes', mes),
      ]);

      const metasAll = (objRes.data ?? []) as MetaIndRow[];
      const metaIds = metasAll.map(o => o.id);

      // Responsáveis das Metas Mães do mês
      let responsaveis: RespRow[] = [];
      if (metaIds.length > 0) {
        const { data: respData } = await supabase
          .from('objetivo_responsaveis')
          .select('objetivo_id, profile_id, concluido, concluido_em')
          .in('objetivo_id', metaIds);
        responsaveis = (respData ?? []) as RespRow[];
      }

      // 3. Indexar por area_id
      const statusPorArea = new Map<string, StatusRow[]>();
      for (const r of (statusRes.data ?? []) as StatusRow[]) {
        if (!statusPorArea.has(r.area_id)) statusPorArea.set(r.area_id, []);
        statusPorArea.get(r.area_id)!.push(r);
      }

      const metasPorArea = new Map<string, MetaIndRow[]>();
      const metasConcPorArea = new Map<string, MetaSimples[]>();
      const metasAbertoPorArea = new Map<string, MetaSimples[]>();
      for (const o of metasAll) {
        if (!metasPorArea.has(o.area_id)) metasPorArea.set(o.area_id, []);
        metasPorArea.get(o.area_id)!.push(o);

        const meta: MetaSimples = {
          id: o.id,
          descricao: o.descricao,
          is_chave: Boolean(o.is_chave),
          tipo: o.tipo,
          meta_unidade: o.meta_unidade,
        };
        if (o.status === 'concluido') {
          if (!metasConcPorArea.has(o.area_id)) metasConcPorArea.set(o.area_id, []);
          metasConcPorArea.get(o.area_id)!.push(meta);
        } else if (o.status !== 'arquivado') {
          if (!metasAbertoPorArea.has(o.area_id)) metasAbertoPorArea.set(o.area_id, []);
          metasAbertoPorArea.get(o.area_id)!.push(meta);
        }
      }

      const respPorAreaMeta = new Map<string, RespRow[]>();
      const metaAreaMap = new Map(metasAll.map(m => [m.id, m.area_id]));
      for (const r of responsaveis) {
        const areaId = metaAreaMap.get(r.objetivo_id);
        if (!areaId) continue;
        if (!respPorAreaMeta.has(areaId)) respPorAreaMeta.set(areaId, []);
        respPorAreaMeta.get(areaId)!.push(r);
      }

      type BlockerRow = { id: string; area_id: string; descricao: string };
      const blockersPorArea = new Map<string, BlockerSimples[]>();
      for (const b of (blockersRes.data ?? []) as BlockerRow[]) {
        if (!blockersPorArea.has(b.area_id)) blockersPorArea.set(b.area_id, []);
        blockersPorArea.get(b.area_id)!.push({ id: b.id, descricao: b.descricao });
      }

      type FechRow = { area_id: string; id: string; comentario: string | null };
      const fechPorArea = new Map<string, FechRow>();
      for (const f of (fechRes.data ?? []) as FechRow[]) {
        fechPorArea.set(f.area_id, f);
      }

      // 4. Montar AreaRelatorio por área
      const resultado: AreaRelatorio[] = todasAreas.map(a => {
        const statusArr = statusPorArea.get(a.id) ?? [];
        const { engajamento, sirene } = calcularEngSirArea(statusArr);
        const indicadores = calcularIndArea(
          metasPorArea.get(a.id) ?? [],
          respPorAreaMeta.get(a.id) ?? [],
          mes,
        );

        // Sem metas e sem snapshots → sem dados; com metas → IND calculado (pode ser 0)
        const scores = {
          indicadores: indicadores ?? (statusArr.length > 0 ? 0 : null),
          engajamento,
          sirene,
        };

        const fechRec = fechPorArea.get(a.id);
        let comentario = '';
        if (fechRec?.comentario) {
          try {
            const parsed = JSON.parse(fechRec.comentario);
            comentario =
              typeof parsed.comentario_por_indicadores === 'string' ? parsed.comentario_por_indicadores : '';
          } catch {
            comentario = '';
          }
        }

        return {
          id: a.id,
          nome: a.nome,
          scores,
          grupo: calcularGrupo(scores.indicadores),
          metasConcluidas: metasConcPorArea.get(a.id) ?? [],
          metasEmAberto: metasAbertoPorArea.get(a.id) ?? [],
          blockers: blockersPorArea.get(a.id) ?? [],
          comentario,
          fechamentoId: fechRec?.id ?? null,
        };
      });

      setAreas(resultado);
    } catch (e) {
      console.error('[useFechamentoBoneDayPorIndicadores]', e);
      setError(e instanceof Error ? e.message : JSON.stringify(e));
    } finally {
      setIsLoading(false);
    }
  }, [supabase, mes]);

  useEffect(() => {
    void carregar();
  }, [carregar]);

  // Salva apenas a chave comentario_por_indicadores, preservando o restante do JSON
  const salvarComentario = useCallback(
    async (areaId: string, texto: string) => {
      const area = areas.find(a => a.id === areaId);
      if (!area) return;

      let parsed: Record<string, unknown> = {};
      if (area.fechamentoId) {
        const { data } = await supabase
          .from('bone_day_fechamento')
          .select('comentario')
          .eq('id', area.fechamentoId)
          .maybeSingle();
        if (data?.comentario) {
          try {
            parsed = JSON.parse(data.comentario as string);
          } catch {
            parsed = {};
          }
        }
      }
      parsed.comentario_por_indicadores = texto;
      const json = JSON.stringify(parsed);

      if (area.fechamentoId) {
        await supabase
          .from('bone_day_fechamento')
          .update({ comentario: json, atualizado_em: new Date().toISOString() })
          .eq('id', area.fechamentoId);
        setAreas(prev => prev.map(a => (a.id === areaId ? { ...a, comentario: texto } : a)));
      } else {
        const { data, error: err } = await supabase
          .from('bone_day_fechamento')
          .insert({ area_id: areaId, mes, comentario: json, criado_por: effectiveProfileId })
          .select('id')
          .maybeSingle();
        if (!err && data) {
          setAreas(prev =>
            prev.map(a =>
              a.id === areaId
                ? { ...a, comentario: texto, fechamentoId: (data as { id: string }).id }
                : a,
            ),
          );
        }
      }
    },
    [supabase, areas, mes, effectiveProfileId],
  );

  const grupos: GrupoRelatorio[] = useMemo(
    () => GRUPOS_CONFIG.map(g => ({
      ...g,
      areas: ordenarPorIndicador(areas.filter(a => a.grupo === g.id)),
    })),
    [areas],
  );

  // Áreas sem dados de Carômetro (score null → não classificáveis nos 4 grupos)
  const areasSemDados = useMemo(() => areas.filter(a => a.grupo === 'sem-dados'), [areas]);

  return { grupos, areasSemDados, mes, setMes, isLoading, error, salvarComentario };
}
