'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { listarAreas } from '@/utils/areasOrder';
import { proximoMes, getMonthLabel, getMonthOptions } from '@/hooks/useFechamentoBoneDay';
import {
  CICLOS_FECHAMENTO_UNICO,
  cicloFechamentoPorId,
  MES_INICIO_REGRA_METAS,
  METAS_FORA_DO_BONE_DAY,
} from '@/lib/carometro/fechamento-scores';
import type { ScoresFechamentoArea } from '@/lib/carometro/fechamento-scores';

export { proximoMes, getMonthLabel, getMonthOptions };

// ── Período do seletor: um mês ("YYYY-MM") ou um fechamento único (id do ciclo) ──

/** Meses do período, em ordem: os do ciclo ou o próprio mês. */
export function mesesDoPeriodo(periodo: string): readonly string[] {
  return cicloFechamentoPorId(periodo)?.meses ?? [periodo];
}

export function getPeriodoLabel(periodo: string): string {
  return cicloFechamentoPorId(periodo)?.label ?? getMonthLabel(periodo);
}

/** Opções do seletor: os meses e, logo depois do último mês de cada ciclo, o fechamento único. */
export function getPeriodoOptions(): { value: string; label: string }[] {
  const opcoes: { value: string; label: string }[] = [];
  for (const o of getMonthOptions()) {
    opcoes.push(o);
    for (const c of CICLOS_FECHAMENTO_UNICO) {
      if (c.meses[c.meses.length - 1] === o.value) opcoes.push({ value: c.id, label: c.label });
    }
  }
  return opcoes;
}

/** Nome curto do mês: "2026-11" → "Nov". */
export function getMonthShortLabel(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  const raw = new Date(y, m - 1, 1).toLocaleString('pt-BR', { month: 'short' }).replace('.', '');
  return raw.charAt(0).toUpperCase() + raw.slice(1);
}

// ── Tipos ─────────────────────────────────────────────────────────────────────
export type GrupoId = 'verde-escuro' | 'verde-claro' | 'amarelo' | 'vermelho';

export type ScoresRelatorio = { indicadores: number | null; engajamento: number | null; sirene: number | null };

export type MetaSimples = {
  id: string;
  descricao: string;
  is_chave: boolean;
  tipo: string | null;
  meta_unidade: string | null;
  /** Mês da meta ("YYYY-MM"). */
  mes: string;
  /** Não foi entregue no mês e foi relançada para o seguinte. */
  relancada: boolean;
  /** Meta Mãe sem responsável: listada como não entregue, mesmo se marcada como concluída. */
  semResponsavel?: boolean;
};

export type BlockerSimples = {
  id: string;
  descricao: string;
  /** Meta Mãe a que o blocker se refere (exibido como "Meta Mãe: Blocker"). */
  metaDescricao: string | null;
  /** Mês em que o blocker foi registrado ("YYYY-MM"). */
  mes: string;
};

export type AreaRelatorio = {
  id: string;
  nome: string;
  /** Nota do período selecionado (do mês, ou do ciclo no fechamento único). */
  scores: ScoresRelatorio;
  /** Só no fechamento único: a nota de cada mês do ciclo, para referência. */
  scoresPorMes: { mes: string; scores: ScoresRelatorio }[];
  grupo: GrupoId | 'sem-dados';
  /** Avisos de cadastro que afetam a nota (ex.: metas sem responsável). */
  alertas: string[];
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

/**
 * Ajustes só desta tela, válidos apenas para os meses anteriores à regra atual
 * (até 2026-10), para que continuem aparecendo como foram apresentados.
 */
function aplicarAjusteExibicaoLegado(area: AreaRelatorio): AreaRelatorio {
  const nome = nomeArea(area.nome);
  if (nome === 'imob') {
    return {
      ...area,
      scores: { indicadores: null, engajamento: null, sirene: null },
      grupo: 'sem-dados',
    };
  }
  if (nome === 'projetos - executivos locais') {
    return {
      ...area,
      scores: { ...area.scores, indicadores: 0 },
      grupo: 'vermelho',
    };
  }
  return area;
}

/** Avisos de cadastro exibidos junto ao nome da área. */
export function alertasDaArea(s: ScoresFechamentoArea | undefined): string[] {
  if (!s) return [];
  const alertas: string[] = [];
  if (s.metasSemResponsavel > 0) {
    alertas.push(
      s.metasSemResponsavel === 1
        ? '1 meta sem responsável (não entregue)'
        : `${s.metasSemResponsavel} metas sem responsável (não entregues)`,
    );
  }
  if (s.semMembros) alertas.push('Área sem pessoas cadastradas');
  return alertas;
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
type MetaRow = {
  id: string;
  area_id: string;
  mes: string;
  status: string;
  descricao: string;
  is_chave: boolean | null;
  tipo: string | null;
  meta_unidade: string | null;
};

function scoresRelatorio(s: ScoresFechamentoArea | undefined): ScoresRelatorio {
  return {
    indicadores: s?.indicadores ?? null,
    engajamento: s?.engajamento ?? null,
    sirene: s?.sirene ?? null,
  };
}

// ── Hook principal ────────────────────────────────────────────────────────────
export function useFechamentoBoneDayPorIndicadores(effectiveProfileId: string | null) {
  const supabase = useMemo(() => createClient(), []);

  // Período selecionado: um mês ("YYYY-MM") ou o id de um fechamento único
  const [mes, setMes] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [areas, setAreas] = useState<AreaRelatorio[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Só a carga mais recente pode atualizar a tela (trocar de período no meio de uma carga)
  const cargaRef = useRef(0);

  const carregar = useCallback(async () => {
    const carga = ++cargaRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const ciclo = cicloFechamentoPorId(mes);
      const meses = mesesDoPeriodo(mes);
      const primeiroDia = `${meses[0]}-01`;
      const proxMesInicio = `${proximoMes(meses[meses.length - 1])}-01`;

      // 1. Todas as áreas ordenadas
      const areasRes = await (
        listarAreas as (s: unknown, f: string) => Promise<{ data: { id: string; nome: string }[] | null }>
      )(supabase, 'id, nome');
      const todasAreas = (areasRes.data ?? []) as { id: string; nome: string }[];

      // 2. Queries em paralelo
      const [scoresRes, objRes, blockersRes, fechRes] = await Promise.all([
        // IND / ENG / SIR: cálculo único no servidor (mesmos números para todos os usuários).
        // No fechamento único vem a nota do ciclo e, à parte, a de cada mês.
        fetch(
          ciclo
            ? `/api/carometro/fechamento-scores?ciclo=${encodeURIComponent(ciclo.id)}`
            : `/api/carometro/fechamento-scores?mes=${encodeURIComponent(mes)}`,
          { cache: 'no-store' },
        ),

        supabase
          .from('objetivos')
          .select('id, area_id, mes, status, descricao, is_chave, tipo, meta_unidade')
          .in('mes', [...meses])
          .in('status', ['ativo', 'concluido', 'relancada', 'arquivado'])
          .is('objetivo_pai_id', null)
          .order('is_chave', { ascending: false })
          .order('ordem', { ascending: true }),

        supabase
          .from('blockers')
          .select('id, area_id, descricao, objetivo_id, criado_em')
          .eq('resolvido', false)
          .gte('criado_em', primeiroDia)
          .lt('criado_em', proxMesInicio),

        // O comentário do fechamento único fica em registro próprio (mes = id do ciclo),
        // separado dos comentários de cada mês
        supabase.from('bone_day_fechamento').select('area_id, id, comentario').eq('mes', mes),
      ]);

      const scoresJson = (await scoresRes.json().catch(() => null)) as
        | {
            areas?: Record<string, ScoresFechamentoArea>;
            porMes?: Record<string, Record<string, ScoresFechamentoArea>>;
            error?: string;
          }
        | null;
      if (!scoresRes.ok || !scoresJson?.areas) {
        throw new Error(scoresJson?.error ?? 'Não foi possível calcular as notas do fechamento');
      }
      const scoresPorArea = scoresJson.areas;
      const scoresPorMes = scoresJson.porMes ?? {};

      // 3. Indexar por area_id
      // Metas que não entram em nenhum relatório do Boné Day ficam fora das listas
      const metasAll = ((objRes.data ?? []) as MetaRow[]).filter(o => !METAS_FORA_DO_BONE_DAY.has(o.id));
      // Meta sem responsável é listada como não entregue, mesmo se marcada como concluída
      const semResponsavel = new Set<string>();
      for (const s of Object.values(scoresPorArea)) {
        for (const id of s.metasSemResponsavelIds ?? []) semResponsavel.add(id);
      }
      const metasConcPorArea = new Map<string, MetaSimples[]>();
      const metasAbertoPorArea = new Map<string, MetaSimples[]>();
      for (const o of metasAll) {
        const meta: MetaSimples = {
          id: o.id,
          descricao: o.descricao,
          is_chave: Boolean(o.is_chave),
          tipo: o.tipo,
          meta_unidade: o.meta_unidade,
          mes: o.mes,
          relancada: o.status === 'relancada',
          semResponsavel: semResponsavel.has(o.id),
        };
        if (o.status === 'concluido' && !meta.semResponsavel) {
          if (!metasConcPorArea.has(o.area_id)) metasConcPorArea.set(o.area_id, []);
          metasConcPorArea.get(o.area_id)!.push(meta);
        } else if (o.status !== 'arquivado') {
          if (!metasAbertoPorArea.has(o.area_id)) metasAbertoPorArea.set(o.area_id, []);
          metasAbertoPorArea.get(o.area_id)!.push(meta);
        }
      }

      type BlockerRow = {
        id: string;
        area_id: string;
        descricao: string;
        objetivo_id: string | null;
        criado_em: string;
      };
      const blockersRows = (blockersRes.data ?? []) as BlockerRow[];

      // Nome da Meta Mãe de cada blocker: aproveita as metas do mês já carregadas e
      // busca à parte as que são de outro mês.
      const nomeMeta = new Map<string, string>(
        ((objRes.data ?? []) as MetaRow[]).map(o => [o.id, o.descricao]),
      );
      const metasFaltantes = [
        ...new Set(
          blockersRows
            .map(b => b.objetivo_id)
            .filter((id): id is string => id !== null && !nomeMeta.has(id)),
        ),
      ];
      if (metasFaltantes.length > 0) {
        const { data: objExtra } = await supabase
          .from('objetivos')
          .select('id, descricao')
          .in('id', metasFaltantes);
        for (const o of (objExtra ?? []) as { id: string; descricao: string }[]) {
          nomeMeta.set(o.id, o.descricao);
        }
      }

      const blockersPorArea = new Map<string, BlockerSimples[]>();
      for (const b of blockersRows) {
        if (!blockersPorArea.has(b.area_id)) blockersPorArea.set(b.area_id, []);
        blockersPorArea.get(b.area_id)!.push({
          id: b.id,
          descricao: b.descricao,
          metaDescricao: b.objetivo_id ? (nomeMeta.get(b.objetivo_id) ?? null) : null,
          // Mesmo recorte do filtro acima (data do registro, sem converter fuso)
          mes: String(b.criado_em ?? '').slice(0, 7),
        });
      }

      type FechRow = { area_id: string; id: string; comentario: string | null };
      const fechPorArea = new Map<string, FechRow>();
      for (const f of (fechRes.data ?? []) as FechRow[]) {
        fechPorArea.set(f.area_id, f);
      }

      // 4. Montar AreaRelatorio por área
      const resultado: AreaRelatorio[] = todasAreas.map(a => {
        const s = scoresPorArea[a.id];
        const scores = scoresRelatorio(s);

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

        const area: AreaRelatorio = {
          id: a.id,
          nome: a.nome,
          scores,
          scoresPorMes: ciclo
            ? meses.map(m => ({ mes: m, scores: scoresRelatorio(scoresPorMes[m]?.[a.id]) }))
            : [],
          grupo: calcularGrupo(scores.indicadores),
          alertas: alertasDaArea(s),
          metasConcluidas: metasConcPorArea.get(a.id) ?? [],
          metasEmAberto: metasAbertoPorArea.get(a.id) ?? [],
          blockers: blockersPorArea.get(a.id) ?? [],
          comentario,
          fechamentoId: fechRec?.id ?? null,
        };
        return !ciclo && mes < MES_INICIO_REGRA_METAS ? aplicarAjusteExibicaoLegado(area) : area;
      });

      if (carga !== cargaRef.current) return;
      setAreas(resultado);
    } catch (e) {
      if (carga !== cargaRef.current) return;
      console.error('[useFechamentoBoneDayPorIndicadores]', e);
      setError(e instanceof Error ? e.message : JSON.stringify(e));
    } finally {
      if (carga === cargaRef.current) setIsLoading(false);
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
