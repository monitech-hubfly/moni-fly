'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { deletarDoGCal, pushParaGCal } from '@/lib/actions/agenda-gcal';
import { useSimulacaoUsuario } from '@/components/carometro/todo/SeletorUsuarioAdmin';

export type AtividadeAgenda = {
  id: string;
  titulo: string;           // acao.tipo_atividade ou gantt.titulo
  hora_inicio: string;
  hora_fim: string | null;
  data: string;             // ISO YYYY-MM-DD
  cor: string;
  card_id: string | null;
  sirene_chamado_id: number | null;
  link_reuniao: string | null;
  origem_tipo: string | null;
  concluido: boolean;
  recorrencia_grupo_id: string | null;
  // Convite interno
  isPendente: boolean;
  isParticipante: boolean;
  organizador_nome: string | null;
  // Flags de origem
  isAllDay: boolean;    // evento de dia inteiro importado do GCal (hora_inicio='00:00', sem hora_fim)
  isFromGCal: boolean;  // evento importado do Google Calendar (somente leitura no Hub Fly)
};

export type DiaAgenda = {
  date: Date;
  label: string;    // "DOM 22"
  dateStr: string;  // ISO YYYY-MM-DD
  isHoje: boolean;
};

export type UseAgendaResult = {
  atividades: AtividadeAgenda[];
  diasDaSemana: DiaAgenda[];
  semanaLabel: string;
  semanaOffset: number;
  isLoading: boolean;
  error: string | null;
  navegar: (delta: number) => void;
  irParaHoje: () => void;
  concluir: (id: string) => Promise<void>;
  desconcluir: (id: string) => Promise<void>;
  atualizarHorario: (id: string, hora_fim: string) => Promise<void>;
  atualizarHorarioInicio: (id: string, hora_inicio: string) => Promise<void>;
  moverEvento: (id: string, data: string, hora_inicio: string, hora_fim: string | null) => Promise<void>;
  excluir: (id: string) => Promise<void>;
};

const DIAS  = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const ADMIN_EMAIL = 'danilo.n@moni.casa';
const COR_PADRAO    = '#378ADD';
const COR_CONCLUIDA = '#6b7280';

// Paleta de cores para auto-atribuição por objetivo (deterministico via hash do id)
const COR_PALETTE = [
  '#4285F4', // azul
  '#0F9D58', // verde
  '#DB4437', // vermelho
  '#AB47BC', // roxo
  '#00ACC1', // ciano
  '#FF7043', // laranja
  '#26A69A', // teal
  '#EC407A', // rosa
  '#F4B400', // amarelo
  '#78909C', // cinza-azul
];

function autoObjetivoColor(objetivoId: string | null): string {
  if (!objetivoId) return COR_PADRAO;
  const hash = objetivoId.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return COR_PALETTE[hash % COR_PALETTE.length]!;
}

function toDateStr(d: Date): string {
  const y  = d.getFullYear();
  const mo = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${mo}-${dd}`;
}

function getDomingo(offsetSemanas: number): Date {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const d = new Date(hoje);
  d.setDate(hoje.getDate() - hoje.getDay() + offsetSemanas * 7);
  return d;
}

function calcDias(offset: number): DiaAgenda[] {
  const dom     = getDomingo(offset);
  const hojeStr = toDateStr(new Date());
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(dom);
    d.setDate(dom.getDate() + i);
    const dateStr = toDateStr(d);
    return { date: d, label: `${DIAS[i]} ${d.getDate()}`, dateStr, isHoje: dateStr === hojeStr };
  });
}

function calcLabel(dias: DiaAgenda[]): string {
  const d1 = dias[0].date;
  const d2 = dias[6].date;
  if (d1.getMonth() === d2.getMonth()) {
    return `${d1.getDate()} – ${d2.getDate()} ${MESES[d1.getMonth()]} ${d1.getFullYear()}`;
  }
  return `${d1.getDate()} ${MESES[d1.getMonth()]} – ${d2.getDate()} ${MESES[d2.getMonth()]} ${d2.getFullYear()}`;
}

type GanttRow = {
  id: string;
  titulo: string | null;
  hora_inicio: string;
  hora_fim: string | null;
  data: string;
  card_id: string | null;
  sirene_chamado_id: number | null;
  link_reuniao: string | null;
  origem_tipo: string | null;
  origem: string | null;
  data_conclusao_real: string | null;
  cor: string | null;
  objetivo_id: string | null;
  recorrencia_grupo_id: string | null;
  profile_id: string | null;
  acoes: { tipo_atividade: string } | { tipo_atividade: string }[] | null;
};

function rowToAtividade(
  row: GanttRow,
  opts?: { isPendente?: boolean; isParticipante?: boolean; organizador_nome?: string | null },
): AtividadeAgenda {
  const acao = Array.isArray(row.acoes) ? row.acoes[0] : row.acoes;
  const titulo = acao?.tipo_atividade ?? row.titulo ?? '(sem título)';
  const concluido = !!row.data_conclusao_real;
  // Prioridade: concluído → cinza | override do usuário → row.cor | meta → auto-cor | fallback → padrão
  const cor = concluido
    ? COR_CONCLUIDA
    : (row.cor ?? autoObjetivoColor(row.objetivo_id));
  const isFromGCal = row.origem === 'google_calendar';
  return {
    id:                   row.id,
    titulo,
    hora_inicio:          row.hora_inicio,
    hora_fim:             row.hora_fim,
    data:                 row.data,
    cor,
    card_id:              row.card_id,
    sirene_chamado_id:    row.sirene_chamado_id,
    link_reuniao:         row.link_reuniao,
    origem_tipo:          row.origem_tipo,
    concluido,
    recorrencia_grupo_id: row.recorrencia_grupo_id,
    isPendente:           opts?.isPendente ?? false,
    isParticipante:       opts?.isParticipante ?? false,
    organizador_nome:     opts?.organizador_nome ?? null,
    isFromGCal,
    isAllDay:             isFromGCal && row.hora_inicio === '00:00' && !row.hora_fim,
  };
}

const SELECT_FIELDS = 'id, titulo, hora_inicio, hora_fim, data, card_id, sirene_chamado_id, link_reuniao, origem_tipo, origem, data_conclusao_real, cor, objetivo_id, recorrencia_grupo_id, profile_id, acoes(tipo_atividade)';

export function useAgenda(refreshKey = 0): UseAgendaResult {
  const supabase = useMemo(() => createClient(), []);
  const [semanaOffset, setSemanaOffset] = useState(0);
  const [isLoading, setIsLoading]       = useState(true);
  const [error, setError]               = useState<string | null>(null);
  const [atividades, setAtividades]     = useState<AtividadeAgenda[]>([]);
  const callIdRef = useRef(0);

  const { simulacao } = useSimulacaoUsuario();
  const simProfileId  = simulacao?.profileId   ?? null;
  const simNome       = simulacao?.nomeUsuario ?? null;

  const diasDaSemana = useMemo(() => calcDias(semanaOffset), [semanaOffset]);
  const semanaLabel  = useMemo(() => calcLabel(diasDaSemana), [diasDaSemana]);

  const navegar    = useCallback((delta: number) => setSemanaOffset(o => o + delta), []);
  const irParaHoje = useCallback(() => setSemanaOffset(0), []);

  const carregar = useCallback(async () => {
    const callId = ++callIdRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error('Não autenticado');

      const isAdmin = user.email === ADMIN_EMAIL;
      let effectiveProfileId = user.id;
      let nomeUsuario: string | null = null;

      if (isAdmin && simProfileId) {
        effectiveProfileId = simProfileId;
        nomeUsuario        = simNome;
      } else {
        // Uma pessoa pode ter mais de um vínculo (ex.: duas áreas): usa o vínculo ativo mais antigo.
        // (.maybeSingle() falhava com mais de uma linha e deixava o nome vazio.)
        const { data: areaPessoaRows } = await supabase
          .from('area_pessoas')
          .select('nome')
          .eq('profile_id', user.id)
          .order('ativo', { ascending: false, nullsFirst: false })
          .order('criado_em', { ascending: true })
          .limit(1);
        const areaPessoa = (areaPessoaRows ?? [])[0] as { nome?: string | null } | undefined;
        nomeUsuario = (areaPessoa?.nome as string | null) ?? null;
      }

      const inicioStr = diasDaSemana[0].dateStr;
      const fimStr    = diasDaSemana[6].dateStr;

      const orFilter = nomeUsuario
        ? `profile_id.eq.${effectiveProfileId},responsavel.ilike.%${nomeUsuario}%`
        : `profile_id.eq.${effectiveProfileId}`;

      // Busca 1: eventos do próprio usuário
      const q1 = supabase
        .from('gantt_planejamento')
        .select(SELECT_FIELDS)
        .or(orFilter)
        .not('hora_inicio', 'is', null)
        .not('data', 'is', null)
        .gte('data', inicioStr)
        .lte('data', fimStr);

      // Busca 2: eventos onde é participante (inclui status do convite)
      const q2 = supabase
        .from('gantt_agenda_participantes')
        .select(`gantt_id, status, gantt_planejamento!inner(${SELECT_FIELDS})`)
        .eq('profile_id', effectiveProfileId)
        .not('gantt_planejamento.hora_inicio', 'is', null)
        .not('gantt_planejamento.data', 'is', null)
        .gte('gantt_planejamento.data', inicioStr)
        .lte('gantt_planejamento.data', fimStr);

      const [r1, r2] = await Promise.all([q1, q2]);
      if (r1.error) throw r1.error;

      if (callId !== callIdRef.current) return;

      const rows1 = (r1.data ?? []) as GanttRow[];

      // Deduplicação Causa A: remover rows de outro usuário (via responsavel.ilike)
      // que representam o mesmo horário já coberto por uma row GCal própria.
      const gcalTimeKeys = new Set(
        rows1
          .filter(r => r.profile_id === effectiveProfileId && r.origem === 'google_calendar')
          .map(r => `${r.data}_${r.hora_inicio}`),
      );
      const rows1Dedup = rows1.filter(r => {
        if (r.profile_id === effectiveProfileId) return true;
        return !gcalTimeKeys.has(`${r.data}_${r.hora_inicio}`);
      });

      // Participante: excluir recusados; pendentes/proposta ficam muted
      const rows2Meta = ((r2.data ?? []) as unknown as { gantt_id: string; status: string | null; gantt_planejamento: GanttRow }[])
        .filter(x => (x.status ?? 'aceito') !== 'recusado');

      // Buscar nomes dos organizadores
      const orgIds = [...new Set(rows2Meta.map(x => x.gantt_planejamento.profile_id).filter((v): v is string => !!v))];
      const orgNameMap = new Map<string, string>();
      if (orgIds.length > 0) {
        const { data: orgData } = await supabase
          .from('profiles')
          .select('id, full_name')
          .in('id', orgIds);
        for (const p of (orgData ?? []) as { id: string; full_name: string | null }[]) {
          orgNameMap.set(p.id, p.full_name ?? '');
        }
      }

      // Deduplicar por id (owns rows1Dedup têm prioridade)
      const seen = new Set(rows1Dedup.map(r => r.id));
      const allAtv: AtividadeAgenda[] = [
        ...rows1Dedup.map(r => rowToAtividade(r)),
        ...rows2Meta
          .filter(x => !seen.has(x.gantt_planejamento.id))
          .map(x => rowToAtividade(x.gantt_planejamento, {
            isPendente: (x.status ?? 'aceito') === 'pendente' || (x.status ?? 'aceito') === 'proposta_horario',
            isParticipante: true,
            organizador_nome: orgNameMap.get(x.gantt_planejamento.profile_id ?? '') ?? null,
          })),
      ];

      setAtividades(allAtv);
    } catch (e) {
      if (callId !== callIdRef.current) return;
      console.error('[useAgenda]', e);
      const msg = e instanceof Error ? e.message : JSON.stringify(e);
      if (!msg.includes('does not exist') && !msg.includes('42703')) {
        setError(msg);
      }
    } finally {
      if (callId === callIdRef.current) setIsLoading(false);
    }
  }, [supabase, simProfileId, simNome, diasDaSemana, refreshKey]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { carregar(); }, [carregar]);

  // ── Concluir atividade ──────────────────────────────────────────────────────
  const concluir = useCallback(async (id: string) => {
    const { data: { user } } = await supabase.auth.getUser();

    const { error } = await supabase
      .from('gantt_planejamento')
      .update({ data_conclusao_real: new Date().toISOString() })
      .eq('id', id);
    if (error) throw error;

    // Atividade Planejada: ao concluir um evento da agenda, conclui também o item de backlog
    // vinculado (mesmo acao_id, sem horário — hora_inicio IS NULL) para que ele desapareça do backlog.
    // Também remove da tabela auxiliar backlog_atividades_usuario se não restar sessão pendente.
    if (user) {
      const { data: ganttRow } = await supabase
        .from('gantt_planejamento')
        .select('acao_id, profile_id')
        .eq('id', id)
        .maybeSingle();
      const acaoId    = (ganttRow as { acao_id?: string | null; profile_id?: string | null } | null)?.acao_id    ?? null;
      // Usa o profile_id do próprio evento (não user.id) para suportar simulação de usuário pelo admin
      const profileId = (ganttRow as { acao_id?: string | null; profile_id?: string | null } | null)?.profile_id ?? user.id;
      if (acaoId) {
        // Conclui o item de backlog original (sem horário) com o mesmo acao_id
        await supabase
          .from('gantt_planejamento')
          .update({ data_conclusao_real: new Date().toISOString() })
          .eq('acao_id', acaoId)
          .eq('profile_id', profileId)
          .is('hora_inicio', null)
          .is('data_conclusao_real', null);

        // Remove da tabela auxiliar se não restar nenhuma sessão sem conclusão
        const { data: pendentes } = await supabase
          .from('gantt_planejamento')
          .select('id')
          .eq('acao_id', acaoId)
          .eq('profile_id', profileId)
          .is('data_conclusao_real', null)
          .limit(1);
        if (!pendentes || pendentes.length === 0) {
          await supabase.from('backlog_atividades_usuario')
            .delete()
            .eq('profile_id', profileId)
            .eq('acao_id', acaoId);
        }
      }
    }

    setAtividades(prev => prev.map(a =>
      a.id === id ? { ...a, concluido: true, cor: COR_CONCLUIDA } : a
    ));
    window.dispatchEvent(new CustomEvent('backlog-reload'));
  }, [supabase]);

  const desconcluir = useCallback(async (id: string) => {
    const { error } = await supabase
      .from('gantt_planejamento')
      .update({ data_conclusao_real: null })
      .eq('id', id);
    if (error) throw error;
    setAtividades(prev => prev.map(a =>
      a.id === id ? { ...a, concluido: false, cor: COR_PADRAO } : a
    ));
  }, [supabase]);

  const atualizarHorario = useCallback(async (id: string, hora_fim: string) => {
    const { error } = await supabase
      .from('gantt_planejamento')
      .update({ hora_fim })
      .eq('id', id);
    if (error) throw error;
    setAtividades(prev => prev.map(a =>
      a.id === id ? { ...a, hora_fim } : a
    ));
    // Sincronizar com Google Calendar (best-effort; ignora eventos importados do GCal)
    void pushParaGCal(id).catch(e => console.warn('[gcal-push-resize]', e));
  }, [supabase]);

  const atualizarHorarioInicio = useCallback(async (id: string, hora_inicio: string) => {
    const { error } = await supabase
      .from('gantt_planejamento')
      .update({ hora_inicio })
      .eq('id', id);
    if (error) throw error;
    setAtividades(prev => prev.map(a =>
      a.id === id ? { ...a, hora_inicio } : a
    ));
    // Sincronizar com Google Calendar (best-effort; ignora eventos importados do GCal)
    void pushParaGCal(id).catch(e => console.warn('[gcal-push-resize-top]', e));
  }, [supabase]);

  const moverEvento = useCallback(async (id: string, data: string, hora_inicio: string, hora_fim: string | null) => {
    const payload: Record<string, unknown> = { data, hora_inicio, hora_fim };
    const { error } = await supabase
      .from('gantt_planejamento')
      .update(payload)
      .eq('id', id);
    if (error) throw error;
    setAtividades(prev => prev.map(a =>
      a.id === id ? { ...a, data, hora_inicio, hora_fim } : a
    ));
    // Sincronizar com Google Calendar (best-effort; ignora eventos importados do GCal)
    void pushParaGCal(id).catch(e => console.warn('[gcal-push-mover]', e));
  }, [supabase]);

  const excluir = useCallback(async (id: string) => {
    // Aguardar deleção no GCal ANTES de apagar do banco:
    // deletarDoGCal precisa consultar gcal_hubfly_push_id que está na row do banco.
    // Se deletarmos o banco primeiro (void/fire-and-forget), a row já não existe e
    // o evento fica preso no Google Calendar silenciosamente.
    await deletarDoGCal(id).catch(e => console.warn('[gcal-delete]', e));
    await supabase.from('gantt_agenda_participantes').delete().eq('gantt_id', id);
    const { error } = await supabase.from('gantt_planejamento').delete().eq('id', id);
    if (error) throw error;
    setAtividades(prev => prev.filter(a => a.id !== id));
    window.dispatchEvent(new CustomEvent('backlog-reload'));
  }, [supabase]);

  return { atividades, diasDaSemana, semanaLabel, semanaOffset, isLoading, error, navegar, irParaHoje, concluir, desconcluir, atualizarHorario, atualizarHorarioInicio, moverEvento, excluir };
}
