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

/** Meses do período, em ordem: os do fechamento único ou o próprio mês. */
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

// ── Tipos ─────────────────────────────────────────────────────────────────────
export type GrupoId = 'verde-escuro' | 'verde-claro' | 'amarelo' | 'vermelho';

export type MetaSimples = {
  id: string;
  descricao: string;
  is_chave: boolean;
  tipo: string | null;
  meta_unidade: string | null;
  /** Meta Mãe sem responsável: listada como não entregue, mesmo se marcada como concluída. */
  semResponsavel?: boolean;
};

export type BlockerSimples = {
  id: string;
  descricao: string;
  /** Meta Mãe a que o blocker se refere (exibido como "Meta Mãe: Blocker"). */
  metaDescricao: string | null;
};

/** Resultado de uma área em um mês. No fechamento único há uma linha por mês para cada área. */
export type AreaRelatorio = {
  id: string;
  nome: string;
  /** Mês ("YYYY-MM") a que as notas, metas, blockers e comentário se referem. */
  mes: string;
  scores: { indicadores: number | null; engajamento: number | null; sirene: number | null };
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

/**
 * Ordem das linhas dentro de uma faixa: maior nota de Indicadores primeiro, depois nome.
 * No fechamento único, os meses da mesma área que caem na mesma faixa ficam juntos
 * (posicionados pela maior nota da área na faixa), em ordem de mês.
 */
function ordenarNaFaixa(lista: AreaRelatorio[]): AreaRelatorio[] {
  const nota = (a: AreaRelatorio) => a.scores.indicadores ?? Number.POSITIVE_INFINITY;
  const melhorNota = new Map<string, number>();
  for (const a of lista) {
    melhorNota.set(a.id, Math.max(melhorNota.get(a.id) ?? Number.NEGATIVE_INFINITY, nota(a)));
  }
  return [...lista].sort((a, b) => {
    const ia = melhorNota.get(a.id) ?? Number.NEGATIVE_INFINITY;
    const ib = melhorNota.get(b.id) ?? Number.NEGATIVE_INFINITY;
    if (ia !== ib) return ib - ia;
    const porNome = a.nome.localeCompare(b.nome, 'pt-BR');
    if (porNome !== 0) return porNome;
    if (a.id !== b.id) return a.id.localeCompare(b.id);
    return a.mes.localeCompare(b.mes);
  });
}

/** Áreas sem dados: ordem padrão das áreas; no fechamento único, os meses da área ficam juntos. */
function ordenarSemDados(lista: AreaRelatorio[], ordemDaArea: Map<string, number>): AreaRelatorio[] {
  return [...lista].sort((a, b) => {
    const oa = ordemDaArea.get(a.id) ?? 0;
    const ob = ordemDaArea.get(b.id) ?? 0;
    if (oa !== ob) return oa - ob;
    return a.mes.localeCompare(b.mes);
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
  status: string;
  descricao: string;
  is_chave: boolean | null;
  tipo: string | null;
  meta_unidade: string | null;
};

type AreaBase = { id: string; nome: string };

/** Áreas carregadas de um mês — a unidade que a tela guarda. */
type AreasDoMes = { mes: string; areas: AreaRelatorio[] };

/**
 * Relatório de um mês: notas, metas, blockers e comentário de cada área.
 * É o único caminho de carga — no fechamento único roda uma vez para cada mês, então
 * os números são sempre os do relatório individual do mês.
 */
async function carregarAreasDoMes(
  supabase: ReturnType<typeof createClient>,
  mes: string,
  todasAreas: AreaBase[],
): Promise<AreaRelatorio[]> {
  const primeiroDia = `${mes}-01`;
  const proximo = proximoMes(mes);
  const proxMesInicio = `${proximo}-01`;

  // Queries em paralelo
  const [scoresRes, objRes, blockersRes, fechRes] = await Promise.all([
    // IND / ENG / SIR: cálculo único no servidor (mesmos números para todos os usuários)
    fetch(`/api/carometro/fechamento-scores?mes=${encodeURIComponent(mes)}`, { cache: 'no-store' }),

    supabase
      .from('objetivos')
      .select('id, area_id, status, descricao, is_chave, tipo, meta_unidade')
      .eq('mes', mes)
      .in('status', ['ativo', 'concluido', 'relancada', 'arquivado'])
      .is('objetivo_pai_id', null)
      .order('is_chave', { ascending: false })
      .order('ordem', { ascending: true }),

    supabase
      .from('blockers')
      .select('id, area_id, descricao, objetivo_id')
      .eq('resolvido', false)
      .gte('criado_em', primeiroDia)
      .lt('criado_em', proxMesInicio),

    supabase.from('bone_day_fechamento').select('area_id, id, comentario').eq('mes', mes),
  ]);

  const scoresJson = (await scoresRes.json().catch(() => null)) as
    | { areas?: Record<string, ScoresFechamentoArea>; error?: string }
    | null;
  if (!scoresRes.ok || !scoresJson?.areas) {
    throw new Error(scoresJson?.error ?? 'Não foi possível calcular as notas do fechamento');
  }
  const scoresPorArea = scoresJson.areas;

  // Indexar por area_id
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

  type BlockerRow = { id: string; area_id: string; descricao: string; objetivo_id: string | null };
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
    });
  }

  type FechRow = { area_id: string; id: string; comentario: string | null };
  const fechPorArea = new Map<string, FechRow>();
  for (const f of (fechRes.data ?? []) as FechRow[]) {
    fechPorArea.set(f.area_id, f);
  }

  // Montar AreaRelatorio por área
  return todasAreas.map(a => {
    const s = scoresPorArea[a.id];
    const scores = {
      indicadores: s?.indicadores ?? null,
      engajamento: s?.engajamento ?? null,
      sirene: s?.sirene ?? null,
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

    const area: AreaRelatorio = {
      id: a.id,
      nome: a.nome,
      mes,
      scores,
      grupo: calcularGrupo(scores.indicadores),
      alertas: alertasDaArea(s),
      metasConcluidas: metasConcPorArea.get(a.id) ?? [],
      metasEmAberto: metasAbertoPorArea.get(a.id) ?? [],
      blockers: blockersPorArea.get(a.id) ?? [],
      comentario,
      fechamentoId: fechRec?.id ?? null,
    };
    return mes < MES_INICIO_REGRA_METAS ? aplicarAjusteExibicaoLegado(area) : area;
  });
}

// ── Hook principal ────────────────────────────────────────────────────────────
export function useFechamentoBoneDayPorIndicadores(effectiveProfileId: string | null) {
  const supabase = useMemo(() => createClient(), []);

  // Período selecionado: um mês ("YYYY-MM") ou o id de um fechamento único
  const [mes, setMes] = useState(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  });
  const [porMes, setPorMes] = useState<AreasDoMes[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Só a carga mais recente atualiza a tela (trocar de período no meio de uma carga)
  const cargaRef = useRef(0);

  const carregar = useCallback(async () => {
    const carga = ++cargaRef.current;
    setIsLoading(true);
    setError(null);
    try {
      // Todas as áreas ordenadas
      const areasRes = await (
        listarAreas as (s: unknown, f: string) => Promise<{ data: { id: string; nome: string }[] | null }>
      )(supabase, 'id, nome');
      const todasAreas = (areasRes.data ?? []) as AreaBase[];

      // Um relatório por mês do período (um só, fora do fechamento único)
      const resultado = await Promise.all(
        mesesDoPeriodo(mes).map(async m => ({ mes: m, areas: await carregarAreasDoMes(supabase, m, todasAreas) })),
      );

      if (carga !== cargaRef.current) return;
      setPorMes(resultado);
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

  // Salva apenas a chave comentario_por_indicadores, preservando o restante do JSON.
  // O comentário é sempre do mês da linha (`mesDaArea`), também no fechamento único.
  const salvarComentario = useCallback(
    async (mesDaArea: string, areaId: string, texto: string) => {
      const area = porMes.find(p => p.mes === mesDaArea)?.areas.find(a => a.id === areaId);
      if (!area) return;

      const atualizarArea = (dados: Partial<AreaRelatorio>) =>
        setPorMes(prev =>
          prev.map(p =>
            p.mes === mesDaArea
              ? { ...p, areas: p.areas.map(a => (a.id === areaId ? { ...a, ...dados } : a)) }
              : p,
          ),
        );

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
        atualizarArea({ comentario: texto });
      } else {
        const { data, error: err } = await supabase
          .from('bone_day_fechamento')
          .insert({ area_id: areaId, mes: mesDaArea, comentario: json, criado_por: effectiveProfileId })
          .select('id')
          .maybeSingle();
        if (!err && data) {
          atualizarArea({ comentario: texto, fechamentoId: (data as { id: string }).id });
        }
      }
    },
    [supabase, porMes, effectiveProfileId],
  );

  // Meses que estão na tela (um só, ou os do fechamento único)
  const mesesExibidos = useMemo(() => porMes.map(p => p.mes), [porMes]);

  // Um único conjunto de faixas. No fechamento único, cada área entra uma vez por mês,
  // na faixa do resultado daquele mês.
  const linhas = useMemo(() => porMes.flatMap(p => p.areas), [porMes]);

  const grupos: GrupoRelatorio[] = useMemo(
    () =>
      GRUPOS_CONFIG.map(g => ({
        ...g,
        areas: ordenarNaFaixa(linhas.filter(a => a.grupo === g.id)),
      })),
    [linhas],
  );

  // Áreas sem dados de Carômetro (score null → não classificáveis nos 4 grupos)
  const areasSemDados = useMemo(() => {
    const ordemDaArea = new Map<string, number>();
    for (const a of linhas) {
      if (!ordemDaArea.has(a.id)) ordemDaArea.set(a.id, ordemDaArea.size);
    }
    return ordenarSemDados(linhas.filter(a => a.grupo === 'sem-dados'), ordemDaArea);
  }, [linhas]);

  return { grupos, areasSemDados, mesesExibidos, mes, setMes, isLoading, error, salvarComentario };
}
