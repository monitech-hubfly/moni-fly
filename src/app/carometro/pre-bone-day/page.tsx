'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { BoneDayTabs } from '@/components/carometro/BoneDayTabs';
import { createClient } from '@/lib/supabase/client';
import { useEffectiveUser } from '@/hooks/useEffectiveUser';
import {
  usePlanoBoneDay, IndicadorBone, ComportamentoItem, AgendaMacroItem,
  ObjetivoResponsavel, MetaFilhaItem, PrazoHistoricoItem, semanasDoMes, getMonthOptions,
} from '@/hooks/usePlanoBoneDay';
import type { MetaItem, ResponsavelItem } from '@/hooks/useMetasIndicadores';
import { SeletorUsuarioAdmin } from '@/components/carometro/todo/SeletorUsuarioAdmin';
import DatePickerComSemanas from '@/components/DatePickerComSemanas';
import { registrarLog } from '@/hooks/useAuditLog';
import { isoWeek, segundaUtcIsoWeekStart } from '@/utils/periodos';
import { listarAreas } from '@/utils/areasOrder';
import { dataBrasilia } from '@/lib/carometro/scoring-utils';
import { listarEscalasCustom, carregarEscalasCustom, salvarNovaEscalaCustom } from '@/utils/escalasCustom';
import { isGestorMetas, regraNovaMetas } from '@/lib/carometro/gestores-metas';

const LOG = (args: Record<string, unknown>) =>
  void (registrarLog as unknown as (a: Record<string, unknown>) => Promise<void>)(args);

/** Falha ao vincular o responsável a uma meta. O vínculo exige que a pessoa tenha acesso (login) ao sistema. */
function msgErroResponsavel(e: { code?: string; message: string }): string {
  if (e.code === '23503') return 'esta pessoa ainda não tem acesso (login) ao sistema, por isso não pode ser responsável por meta';
  return e.message;
}

// ── Utilitários ───────────────────────────────────────────────────────────────
/** Data pura (YYYY-MM-DD) fica ao meio-dia para não voltar um dia no fuso. Timestamp completo é lido como está. */
function parseDataFlexivel(iso: string): Date {
  const s = iso.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T12:00:00`);
  return new Date(s);
}

function formatarDataCurta(iso: string | null): string {
  if (!iso) return '';
  const d = parseDataFlexivel(iso);
  if (Number.isNaN(d.getTime())) return '';
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function formatarDataHora(iso: string | null): string {
  if (!iso) return '';
  const d = parseDataFlexivel(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
}

/** Retorna apenas o número da semana ISO: "S44" */
function semanaISO(dataISO: string | null): string {
  if (!dataISO) return '';
  const d = parseDataFlexivel(dataISO);
  if (Number.isNaN(d.getTime())) return '';
  return `S${isoWeek(d)}`;
}

/** Formata data com dia, mês e semana ISO: "26/10 · S44" */
function formatDataSemana(dataISO: string | null): string {
  if (!dataISO) return '';
  const d = parseDataFlexivel(dataISO);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm} · S${isoWeek(d)}`;
}

function textoData(iso: string | null): string {
  return formatarDataCurta(iso) || 'vazio';
}

function HistoricoPrazo({ itens }: { itens: PrazoHistoricoItem[] }) {
  const [aberto, setAberto] = useState(false);
  const edicoes = itens
    .filter(i => i.tipo === 'alteracao')
    .slice()
    .sort((a, b) => a.criado_em.localeCompare(b.criado_em));
  if (edicoes.length === 0) return null;
  const base = itens.find(i => i.tipo === 'definicao') ?? itens.find(i => i.tipo === 'vigente') ?? null;

  return (
    <>
      <button
        type="button"
        onClick={() => setAberto(v => !v)}
        className="moni-tag-atencao flex-shrink-0"
        style={{ fontSize: 9, padding: '2px 6px', cursor: 'pointer' }}
        aria-expanded={aberto}
      >
        {edicoes.length} {edicoes.length === 1 ? 'alt. prazo' : 'alt. prazo'}
      </button>
      {aberto && (
        <div
          className="basis-full mt-1 p-3 flex flex-col gap-2"
          style={{
            background: 'var(--moni-surface-50)',
            border: 'var(--moni-border-width) solid var(--moni-border-default)',
            borderRadius: 'var(--moni-radius-lg)',
            fontFamily: 'var(--moni-font-sans)',
          }}
        >
          <div className="flex items-center justify-between gap-2">
            <span style={{ color: 'var(--moni-text-primary)', fontSize: 12, fontWeight: 600 }}>Histórico do prazo</span>
            <button type="button" onClick={() => setAberto(false)} className="text-[10px] text-gray-400 hover:text-gray-600">✕</button>
          </div>
          {base && (
            <div style={{ color: 'var(--moni-text-secondary)', fontSize: 12 }}>
              <div style={{ color: 'var(--moni-text-primary)', fontWeight: 600 }}>
                {base.tipo === 'definicao' ? 'Data inicial' : 'Prazo que já estava salvo quando o histórico começou'}
              </div>
              <div>Início {textoData(base.data_inicio_nova)} · Fim {textoData(base.data_fim_nova)}</div>
              {base.tipo === 'definicao' && (
                <div>{base.autor_nome || 'Usuário não identificado'} · {formatarDataHora(base.criado_em)}</div>
              )}
            </div>
          )}
          {edicoes.map((ed, idx) => (
            <div key={ed.id} style={{ color: 'var(--moni-text-secondary)', fontSize: 12 }}>
              <div style={{ color: 'var(--moni-text-primary)', fontWeight: 600 }}>Alteração {idx + 1}</div>
              {ed.data_inicio_anterior !== ed.data_inicio_nova && (
                <div>Início: {textoData(ed.data_inicio_anterior)} → {textoData(ed.data_inicio_nova)}</div>
              )}
              {ed.data_fim_anterior !== ed.data_fim_nova && (
                <div>Fim: {textoData(ed.data_fim_anterior)} → {textoData(ed.data_fim_nova)}</div>
              )}
              <div>{ed.autor_nome || 'Usuário não identificado'} · {formatarDataHora(ed.criado_em)}</div>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

// ── Conta dias úteis (seg-sex) entre duas datas, inclusive ──────────────────
function contarDiasUteisRange(inicio: Date, fim: Date): number {
  let count = 0;
  const d = new Date(inicio);
  while (d <= fim) { if (d.getDay() !== 0 && d.getDay() !== 6) count++; d.setDate(d.getDate() + 1); }
  return count;
}

// ── Helper: % esperado de um projeto com base em dias úteis decorridos ──────
function calcularEsperadoPct(dataInicio: string | null, dataFim: string | null, diasUteis: number | null): number | null {
  if (!dataInicio || !dataFim) return null;
  const inicio = new Date(dataInicio + 'T00:00:00');
  const fim    = new Date(dataFim    + 'T00:00:00');
  // Fallback: calcula dias úteis localmente se não veio do banco
  const du = (diasUteis && diasUteis > 0) ? diasUteis : contarDiasUteisRange(inicio, fim);
  if (du <= 0) return null;
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  if (hoje < inicio) return 0;
  if (hoje > fim)    return 100;
  return Math.min(100, Math.round((contarDiasUteisRange(inicio, hoje) / du) * 100));
}

// ── Helper: semanas do projeto com % esperado no fim de cada semana ──────────
function calcularSemanasTimeline(
  dataInicio: string,
  dataFim: string,
  rawDias: number | null,
): Array<{ semana: number; esperadoPct: number; isCurrent: boolean; isFuture: boolean }> {
  if (!dataInicio || !dataFim) return [];
  const inicio = new Date(dataInicio + 'T00:00:00');
  const fim    = new Date(dataFim    + 'T00:00:00');
  const diasUteis = (rawDias && rawDias > 0) ? rawDias : contarDiasUteisRange(inicio, fim);
  if (diasUteis <= 0) return [];
  const hoje   = new Date(); hoje.setHours(0, 0, 0, 0);
  const sAtual = isoWeek(hoje);
  const result: Array<{ semana: number; esperadoPct: number; isCurrent: boolean; isFuture: boolean }> = [];
  const seen   = new Set<number>();

  // Começa na segunda-feira da semana de início
  const d = new Date(inicio);
  const dow = d.getDay();
  d.setDate(d.getDate() - (dow === 0 ? 6 : dow - 1));

  while (d <= fim) {
    const s = isoWeek(d);
    if (!seen.has(s)) {
      seen.add(s);
      const sexta = new Date(d); sexta.setDate(d.getDate() + 4);
      const ref   = sexta > fim ? new Date(fim) : new Date(sexta);
      let count   = 0;
      const dd    = new Date(inicio);
      while (dd <= ref) {
        if (dd.getDay() !== 0 && dd.getDay() !== 6) count++;
        dd.setDate(dd.getDate() + 1);
      }
      result.push({
        semana: s,
        esperadoPct: Math.min(100, Math.round((count / diasUteis) * 100)),
        isCurrent: s === sAtual,
        isFuture:  s > sAtual,
      });
    }
    d.setDate(d.getDate() + 7);
  }
  return result;
}

// ── Mini barra de cores para a semana atual do Projeto (coluna Semáforo) ─────
function MiniProjetoBar({ esperadoPct }: { esperadoPct: number }) {
  const e = Math.max(0, Math.min(100, esperadoPct));
  if (e <= 0) return <span className="text-[9px] text-purple-400">Projeto · aguarda início</span>;
  const ve = Math.round(e * 0.75);
  const vc = Math.round(e * 0.60);
  const am = Math.round(e * 0.30);
  const tip = `Meta desta semana: ${e}%\n≥${ve}% → verde escuro\n≥${vc}% → verde claro\n≥${am}% → amarelo\n<${am}% → vermelho`;
  return (
    <div className="flex flex-col gap-0.5" title={tip}>
      <span className="text-[9px] text-purple-600 font-medium">meta: {e}%</span>
      <div className="flex rounded-sm overflow-hidden h-2 w-full">
        <div style={{ width: `${am}%`,      backgroundColor: '#d24141' }} />
        <div style={{ width: `${vc - am}%`, backgroundColor: '#f2c94c' }} />
        <div style={{ width: `${ve - vc}%`, backgroundColor: '#52b36f' }} />
        <div style={{ width: `${e  - ve}%`, backgroundColor: '#1e7a3a' }} />
        {e < 100 && <div style={{ width: `${100 - e}%`, backgroundColor: '#e5e7eb' }} />}
      </div>
      <div className="flex text-[8px] gap-1.5">
        <span style={{ color: '#d24141' }}>•&lt;{am}%</span>
        <span style={{ color: '#f2c94c' }}>•&lt;{vc}%</span>
        <span style={{ color: '#52b36f' }}>•&lt;{ve}%</span>
        <span style={{ color: '#1e7a3a' }}>•≥{ve}%</span>
      </div>
    </div>
  );
}

// ── Timeline semanal do Projeto (dentro da seção de datas na meta) ────────────
function ProjetoTimeline({ dataInicio, dataFim, diasUteis }: {
  dataInicio: string; dataFim: string; diasUteis: number | null;
}) {
  const semanas = calcularSemanasTimeline(dataInicio, dataFim, diasUteis);
  if (semanas.length === 0) return null;
  return (
    <div className="flex items-center gap-1 overflow-x-auto py-0.5 flex-wrap">
      {semanas.map((s, i) => {
        const e  = s.esperadoPct;
        const ve = Math.round(e * 0.75);
        const vc = Math.round(e * 0.60);
        const am = Math.round(e * 0.30);
        const tip = `S${s.semana} · meta ${e}%\n≥${ve}% verde escuro  ≥${vc}% verde claro  ≥${am}% amarelo  <${am}% vermelho`;
        return (
          <div key={s.semana} className="flex items-center gap-1 flex-shrink-0">
            {i > 0 && <span className="text-gray-300 text-[9px]">→</span>}
            {s.isFuture ? (
              <span className="text-[9px] px-1.5 py-0.5 rounded cursor-default text-gray-400 bg-gray-50 border border-gray-200" title={tip}>
                S{s.semana} · {e}%
              </span>
            ) : (
              <div className={`flex flex-col gap-0.5 min-w-[72px] ${!s.isCurrent ? 'opacity-60' : ''}`} title={tip}>
                <span className={`text-[9px] font-semibold ${s.isCurrent ? 'text-purple-700' : 'text-gray-500'}`}>
                  S{s.semana} · {e}%
                </span>
                <div className="flex rounded-sm overflow-hidden h-1.5 w-full">
                  <div style={{ width: `${am}%`,      backgroundColor: '#d24141' }} />
                  <div style={{ width: `${vc - am}%`, backgroundColor: '#f2c94c' }} />
                  <div style={{ width: `${ve - vc}%`, backgroundColor: '#52b36f' }} />
                  <div style={{ width: `${e  - ve}%`, backgroundColor: '#1e7a3a' }} />
                  {e < 100 && <div style={{ width: `${100 - e}%`, backgroundColor: '#e5e7eb' }} />}
                </div>
                <div className="flex text-[8px] gap-1 flex-wrap">
                  <span style={{ color: '#d24141' }}>•&lt;{am}%</span>
                  <span style={{ color: '#f2c94c' }}>•&lt;{vc}%</span>
                  <span style={{ color: '#1e7a3a' }}>•≥{ve}%</span>
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

const TIPO_BADGE: Record<string, string> = {
  atingivel:           'bg-blue-100 text-blue-700',
  recorrente:          'bg-green-100 text-green-700',
  'atingivel - projeto': 'bg-purple-100 text-purple-700',
};

const TIPO_LABEL: Record<string, string> = {
  atingivel:           'Atingível',
  recorrente:          'Recorrente',
  'atingivel - projeto': 'Projeto',
};

function TipoBadge({ tipo }: { tipo: string | null }) {
  if (!tipo) return null;
  const key = tipo.toLowerCase();
  const cls = TIPO_BADGE[key] ?? 'bg-gray-100 text-gray-600';
  const label = TIPO_LABEL[key] ?? (tipo.charAt(0).toUpperCase() + tipo.slice(1).toLowerCase());
  return (
    <span className={`text-[10px] font-medium px-1.5 py-0.5 rounded ${cls}`}>
      {label}
    </span>
  );
}

// Semáforo badges coloridos a partir do JSON de faixas
type FaixaItem = { cor: string; limite: string; comparacao: string };

function SemaforoBadges({ semaforo_faixas }: { semaforo_faixas: unknown }) {
  const faixas = (semaforo_faixas as { faixas?: FaixaItem[] } | null)?.faixas ?? [];
  // Deduplica por cor para mostrar no máximo 4 badges distintos
  const vistos = new Set<string>();
  const badge = faixas.filter(f => {
    if (!f.cor || vistos.has(f.cor)) return false;
    vistos.add(f.cor);
    return true;
  });
  if (!badge.length) return <span className="text-[10px] text-gray-300">—</span>;
  return (
    <div className="flex gap-0.5 flex-wrap">
      {badge.map((f, i) => (
        <span key={i} className="text-[9px] px-1 py-0.5 rounded text-white font-medium"
          style={{ backgroundColor: f.cor }}>
          {f.comparacao === 'gte' ? `≥${f.limite}` : f.comparacao === 'lte' ? `≤${f.limite}` : f.limite}
        </span>
      ))}
    </div>
  );
}

function buildSemaforoFaixas(tipo: string, verde: string, amarelo: string): object {
  if (tipo.startsWith('custom:')) {
    return { escala_tipo: 'custom', escala_custom_id: tipo.slice(7), faixas: [] };
  }
  if (tipo === 'sim_nao') {
    return { escala_tipo: 'sim_nao', escala_custom_id: null, faixas: [
      { cor: '#1e7a3a', limite: 'SIM', comparacao: 'eq' }, { cor: '#52b36f', limite: 'SIM', comparacao: 'eq' },
      { cor: '#f2c94c', limite: 'NAO', comparacao: 'eq' }, { cor: '#d24141', limite: 'NAO', comparacao: 'eq' },
    ] };
  }
  if (tipo === 'status_3') {
    return { escala_tipo: 'status_3', escala_custom_id: null, faixas: [
      { cor: '#1e7a3a', limite: 'OK', comparacao: 'eq' }, { cor: '#52b36f', limite: 'OK', comparacao: 'eq' },
      { cor: '#f2c94c', limite: 'ANDAMENTO', comparacao: 'eq' }, { cor: '#d24141', limite: 'NAO_OK', comparacao: 'eq' },
    ] };
  }
  const escala = tipo === 'percentual' ? 'percentual' : 'numero';
  const v = parseFloat(verde) || 75, a = parseFloat(amarelo) || 35;
  return { escala_tipo: escala, escala_custom_id: null, faixas: [
    { cor: '#1e7a3a', limite: String(v), comparacao: 'gte' },
    { cor: '#52b36f', limite: String(Math.round(v * 0.85)), comparacao: 'gte' },
    { cor: '#f2c94c', limite: String(a), comparacao: 'gte' },
    { cor: '#d24141', limite: '0', comparacao: 'gte' },
  ] };
}

// ── Bloco 1: Metas não concluídas ─────────────────────────────────────────────
function MetaNaoConcluida({ meta, podeRelançar, podeArquivar, onRelançar, onArquivar }: {
  meta: MetaItem;
  /** Relançar abre uma Meta Mãe nova: só gestor das metas. */
  podeRelançar: boolean;
  podeArquivar: boolean;
  onRelançar: (id: string) => Promise<void>;
  onArquivar: (id: string) => Promise<void>;
}) {
  const [aberto,   setAberto]   = useState(false);
  const [salvando, setSalvando] = useState(false);

  const handleSalvar = async () => {
    setSalvando(true);
    try { await onRelançar(meta.id); setAberto(false); }
    finally { setSalvando(false); }
  };

  return (
    <div className="bg-white border border-amber-200 rounded-lg p-3 shadow-sm">
      <div className="flex items-start gap-2 flex-wrap">
        {meta.is_chave && <span>🔑</span>}
        <TipoBadge tipo={meta.tipo} />
        <span className="text-sm font-medium text-gray-800 flex-1 leading-snug">{meta.descricao}</span>
        <div className="flex items-center gap-2 text-xs text-gray-500 flex-shrink-0">
          {meta.criado_em && (
            <span className="text-gray-400">· aberta {formatarDataCurta(meta.criado_em)}</span>
          )}
          {meta.responsavel_nome && <span>· {meta.responsavel_nome}</span>}
        </div>
        {(podeRelançar || podeArquivar) && !aberto && (
          <div className="flex gap-1.5 flex-shrink-0">
            {podeRelançar && (
              <button type="button" onClick={() => setAberto(true)}
                className="text-xs px-2.5 py-1 bg-amber-50 hover:bg-amber-100 text-amber-700 border border-amber-300 rounded-lg transition-colors">
                Relançar
              </button>
            )}
            {podeArquivar && (
              <button type="button" onClick={() => void onArquivar(meta.id)}
                className="text-xs px-2.5 py-1 bg-gray-50 hover:bg-gray-100 text-gray-500 border border-gray-300 rounded-lg transition-colors"
                title="Arquivar — não relançar esta meta">
                Arquivar
              </button>
            )}
          </div>
        )}
      </div>
      {aberto && (
        <div className="mt-3 pt-3 border-t border-amber-100 flex flex-col gap-2">
          <p className="text-xs text-gray-600">Deseja relançar esta meta? Ela será criada zerada para o mês atual.</p>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setAberto(false)} className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
            <button type="button" onClick={handleSalvar} disabled={salvando}
              className="text-xs px-3 py-1 bg-amber-500 text-white rounded disabled:opacity-50 hover:bg-amber-600">
              {salvando ? 'Salvando...' : 'Confirmar relançamento'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Indicadores da Área (standalone, sem vinculo com metas) ──────────────────

function LinhaIndicadorArea({ ind, responsaveisIds, responsaveis, isAdmin, currentUserId, onUpdate }: {
  ind: IndicadorBone;
  /** Lista de profile_ids que assumiram este indicador (pivot indicadores_responsaveis) */
  responsaveisIds: string[];
  responsaveis: ResponsavelItem[];
  isAdmin: boolean; currentUserId: string | null; onUpdate: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [salvando,       setSalvando]       = useState(false);
  const [editando,       setEditando]       = useState(false);
  const [confirmArquivar, setConfirmArquivar] = useState(false);

  // Admin: adicionar usuário como responsável via select
  const handleAdminAdicionarResp = async (pid: string) => {
    if (!pid || responsaveisIds.includes(pid)) return;
    setSalvando(true);
    await supabase.from('indicadores_responsaveis').insert({ indicador_id: ind.id, profile_id: pid });
    setSalvando(false);
    onUpdate();
  };

  // Admin: remover responsável
  const handleAdminRemoverResp = async (pid: string) => {
    setSalvando(true);
    await supabase.from('indicadores_responsaveis').delete()
      .eq('indicador_id', ind.id).eq('profile_id', pid);
    setSalvando(false);
    onUpdate();
  };

  // Admin: arquivar indicador (soft-delete — preserva histórico de lançamentos)
  const handleArquivar = async () => {
    setSalvando(true);
    await supabase.from('indicadores').update({ ativo: false }).eq('id', ind.id);
    setSalvando(false);
    onUpdate();
  };

  if (editando) {
    return (
      <div className="py-2 px-3 bg-blue-50/40 rounded-lg border border-blue-100">
        <FormEditarIndicador ind={ind} onSalvo={() => { setEditando(false); onUpdate(); }} onCancelar={() => setEditando(false)} />
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3 py-2 px-3 rounded-lg bg-white border border-gray-100 flex-wrap">
      {ind.indicador_chave && <span className="text-yellow-500 text-xs flex-shrink-0" title="Indicador chave">★</span>}
      <span className="text-xs text-gray-700 flex-1 min-w-[120px]">{ind.nome}</span>
      <SemaforoBadges semaforo_faixas={ind.semaforo_faixas} />

      {/* Bolinhas de iniciais dos responsáveis */}
      <div className="flex items-center gap-1 flex-wrap">
        {responsaveisIds.map(pid => {
          const nome = responsaveis.find(r => r.profile_id === pid)?.nome ?? '?';
          const inicial = nome.charAt(0).toUpperCase();
          return (
            <span key={pid} className="flex items-center gap-0.5">
              <span
                title={nome}
                className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-blue-100 text-blue-700 text-[9px] font-bold border border-blue-200 flex-shrink-0 cursor-default">
                {inicial}
              </span>
              {isAdmin && (
                <button type="button" disabled={salvando}
                  onClick={() => void handleAdminRemoverResp(pid)}
                  className="text-[8px] text-gray-300 hover:text-red-500 leading-none">×</button>
              )}
            </span>
          );
        })}
        {responsaveisIds.length === 0 && (
          <span className="text-[10px] text-gray-300 italic">sem responsável</span>
        )}
      </div>

      {/* Admin: adicionar responsável + Editar + Arquivar */}
      {isAdmin && (
        <span className="flex gap-1 items-center flex-shrink-0">
          <select className="text-[10px] border border-gray-200 rounded px-1 py-0.5 max-w-[110px]"
            value=""
            onChange={e => { void handleAdminAdicionarResp(e.target.value); }}
            disabled={salvando}>
            <option value="">+ Responsável</option>
            {responsaveis
              .filter(r => !responsaveisIds.includes(r.profile_id))
              .map(r => <option key={r.profile_id} value={r.profile_id}>{r.nome}</option>)}
          </select>
          {confirmArquivar ? (
            <span className="flex gap-1 text-[10px] text-amber-700 bg-amber-50 border border-amber-300 rounded px-1.5 py-0.5 items-center">
              <span>Arquivar? Histórico preservado.</span>
              <button type="button" onClick={handleArquivar} disabled={salvando}
                className="font-medium hover:underline ml-1">Sim</button>
              <button type="button" onClick={() => setConfirmArquivar(false)}
                className="text-gray-400 ml-0.5">Não</button>
            </span>
          ) : (
            <span className="flex gap-1 items-center">
              <button type="button" onClick={() => setEditando(true)}
                className="text-blue-400 hover:text-blue-600 text-xs" title="Editar">✎</button>
              <button type="button" onClick={() => setConfirmArquivar(true)}
                className="text-amber-400 hover:text-amber-600 text-xs" title="Arquivar (preserva histórico)">🗂</button>
            </span>
          )}
        </span>
      )}
    </div>
  );
}

// ── GrupoIndicadores: header colapsável com menu de admin e botão + Indicador ─
function GrupoIndicadores({
  grupo, indsGrupo, indicadoresResponsaveis, responsaveis,
  isAdmin, currentUserId, areaId, gruposExistentes, onUpdate,
}: {
  grupo: string;
  indsGrupo: IndicadorBone[];
  indicadoresResponsaveis: Record<string, string[]>;
  responsaveis: ResponsavelItem[];
  isAdmin: boolean;
  currentUserId: string | null;
  areaId: string;
  gruposExistentes: string[];
  onUpdate: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [confirmArquivarGrupo, setConfirmArquivarGrupo] = useState(false);
  const [arquivando, setArquivando] = useState(false);
  const [mostrarFormNovoInd, setMostrarFormNovoInd] = useState(false);

  const handleArquivarGrupo = async () => {
    setArquivando(true);
    // Soft-delete em todos indicadores do grupo (preserva histórico de lançamentos)
    const ids = indsGrupo.map(i => i.id);
    if (ids.length > 0) {
      await supabase.from('indicadores').update({ ativo: false }).in('id', ids);
    }
    setArquivando(false);
    setConfirmArquivarGrupo(false);
    onUpdate();
  };

  return (
    <div className="flex flex-col gap-1.5">
      {/* Cabeçalho do grupo */}
      <div className="flex items-center gap-2 border-b border-purple-200 pb-1">
        <p className="text-[10px] font-bold text-purple-600 uppercase tracking-widest flex-1">
          {grupo}
          <span className="ml-1.5 font-normal text-purple-400 normal-case tracking-normal">
            ({indsGrupo.length} indicador{indsGrupo.length !== 1 ? 'es' : ''})
          </span>
        </p>
        {/* Admin: botão + Indicador dentro do grupo */}
        {isAdmin && !mostrarFormNovoInd && (
          <button type="button"
            onClick={() => setMostrarFormNovoInd(true)}
            className="text-[10px] text-purple-500 hover:text-purple-700 border border-purple-300 hover:border-purple-500 rounded px-1.5 py-0.5 transition-colors flex-shrink-0">
            + Indicador
          </button>
        )}
        {/* Admin: menu de Arquivar grupo */}
        {isAdmin && (
          confirmArquivarGrupo ? (
            <span className="flex gap-1 text-[10px] text-amber-700 bg-amber-50 border border-amber-300 rounded px-1.5 py-0.5 items-center flex-shrink-0">
              <span>Arquivar {indsGrupo.length} ind.?</span>
              <button type="button" onClick={handleArquivarGrupo} disabled={arquivando}
                className="font-medium hover:underline ml-1">{arquivando ? '...' : 'Sim'}</button>
              <button type="button" onClick={() => setConfirmArquivarGrupo(false)}
                className="text-gray-400 ml-0.5">Não</button>
            </span>
          ) : (
            <button type="button"
              onClick={() => setConfirmArquivarGrupo(true)}
              className="text-[10px] text-amber-400 hover:text-amber-600 flex-shrink-0"
              title={`Arquivar grupo "${grupo}" (preserva histórico)`}>
              🗂 grupo
            </button>
          )
        )}
      </div>

      {/* Form inline para novo indicador dentro deste grupo */}
      {mostrarFormNovoInd && (
        <div className="mb-2">
          <FormNovoIndicadorArea
            areaId={areaId}
            onSalvo={() => { setMostrarFormNovoInd(false); onUpdate(); }}
            gruposExistentes={gruposExistentes}
            grupoPreSelecionado={grupo !== 'SEM GRUPO' ? grupo : undefined}
          />
          {!mostrarFormNovoInd || (
            <button type="button" onClick={() => setMostrarFormNovoInd(false)}
              className="text-[10px] text-gray-400 hover:text-gray-600 mt-1">Cancelar</button>
          )}
        </div>
      )}

      {/* Indicadores do grupo */}
      {indsGrupo.map(ind => (
        <LinhaIndicadorArea
          key={ind.id} ind={ind}
          responsaveisIds={indicadoresResponsaveis[ind.id] ?? []}
          responsaveis={responsaveis}
          isAdmin={isAdmin} currentUserId={currentUserId}
          onUpdate={onUpdate}
        />
      ))}
    </div>
  );
}

// NOVO_GRUPO_SENTINEL: valor especial no select que indica que o usuário quer criar um grupo novo
const NOVO_GRUPO_SENTINEL = '__NOVO_GRUPO__';

function FormNovoIndicadorArea({
  areaId, onSalvo, gruposExistentes = [], grupoPreSelecionado,
}: {
  areaId: string;
  onSalvo: () => void;
  /** Grupos já cadastrados nesta área (em UPPER_CASE) — vêm de indicadores.grupo */
  gruposExistentes?: string[];
  /** Se clicado dentro de um grupo, pré-seleciona */
  grupoPreSelecionado?: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [aberto,   setAberto]   = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');

  // Grupo: seleção por lista ou criação inline
  const [grupoSel,  setGrupoSel]  = useState(grupoPreSelecionado ?? (gruposExistentes[0] ?? NOVO_GRUPO_SENTINEL));
  const [grupoNovo, setGrupoNovo] = useState('');
  const grupoFinal = (grupoSel === NOVO_GRUPO_SENTINEL ? grupoNovo : grupoSel).trim().toUpperCase();

  // Ao abrir, pré-seleciona o grupo se fornecido
  useEffect(() => {
    if (aberto) {
      setGrupoSel(grupoPreSelecionado ?? (gruposExistentes[0] ?? NOVO_GRUPO_SENTINEL));
      setGrupoNovo('');
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aberto, grupoPreSelecionado]);

  const [form, setForm] = useState({ nome: '', tipo: 'percentual', chave: false });
  const [faixas, setFaixas] = useState<FaixaForm[]>(() => PRESET_FAIXAS_MAP.percentual.map(f => ({ ...f })));

  const handleTipoChange = (v: string) => {
    setForm(p => ({ ...p, tipo: v }));
    setFaixas(presetFaixasParaTipo(v, []));
  };

  const updateFaixa = (i: number, k: keyof FaixaForm, v: string) =>
    setFaixas(prev => prev.map((f, j) => j === i ? { ...f, [k]: v } : f));

  const handleSalvar = async () => {
    if (!form.nome.trim()) { setErroForm('Nome do indicador é obrigatório'); return; }
    if (!grupoFinal) { setErroForm('Informe o nome do grupo'); return; }
    setSalvando(true); setErroForm('');
    try {
      const tipo = form.tipo;
      const sf = { escala_tipo: tipo, escala_custom_id: null, faixas };
      const tipoDb = tipo === 'percentual' ? 'percentual' : 'quantidade';
      const { error: e } = await supabase.from('indicadores').insert({
        area_id: areaId,
        objetivo_id: null,
        nome: form.nome.trim(),
        grupo: grupoFinal,
        indicador_chave: form.chave,
        tipo: tipoDb,
        semaforo_faixas: sf,
        profile_id: null,
        ativo: true,
      });
      if (e) { setErroForm(e.message); return; }
      setForm({ nome: '', tipo: 'percentual', chave: false });
      setFaixas(PRESET_FAIXAS_MAP.percentual.map(f => ({ ...f })));
      setAberto(false); onSalvo();
    } finally { setSalvando(false); }
  };

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)}
        className="text-xs px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg font-medium transition-colors flex items-center gap-1.5">
        + Novo Indicador
      </button>
    );
  }

  return (
    <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 flex flex-col gap-2">
      <p className="text-[10px] text-gray-500 font-semibold uppercase tracking-wide">Novo Indicador da Área</p>

      {/* Nome */}
      <input
        className={`w-full text-xs border rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-purple-300 ${erroForm ? 'border-red-400 bg-red-50' : 'border-gray-300'}`}
        placeholder="Nome do indicador *" value={form.nome}
        onChange={e => { setForm(p => ({ ...p, nome: e.target.value })); setErroForm(''); }}
        autoFocus />

      {/* Grupo: select de existentes + opção Criar novo */}
      <div className="flex flex-col gap-1">
        <label className="text-[10px] text-gray-500">Grupo *</label>
        <select
          className="text-xs border border-gray-300 rounded px-2 py-1.5 w-full"
          value={grupoSel}
          onChange={e => setGrupoSel(e.target.value)}>
          {gruposExistentes.map(g => <option key={g} value={g}>{g}</option>)}
          <option value={NOVO_GRUPO_SENTINEL}>+ Criar novo grupo…</option>
        </select>
        {grupoSel === NOVO_GRUPO_SENTINEL && (
          <input
            className="text-xs border border-purple-300 rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-purple-300 bg-purple-50"
            placeholder="Nome do novo grupo (ex: COMERCIAL)"
            value={grupoNovo}
            onChange={e => setGrupoNovo(e.target.value)}
            autoFocus
          />
        )}
      </div>

      {/* Tipo: apenas % ou Nº */}
      <div className="flex gap-2">
        {TIPOS_SEMAFORO.map(t => (
          <label key={t.value}
            className={`flex-1 flex items-center justify-center gap-1.5 text-xs border rounded px-2 py-1.5 cursor-pointer transition-colors ${form.tipo === t.value ? 'bg-purple-100 border-purple-400 text-purple-800 font-medium' : 'border-gray-200 text-gray-500 hover:border-purple-200'}`}>
            <input type="radio" name="tipo_ind" value={t.value} checked={form.tipo === t.value}
              onChange={() => handleTipoChange(t.value)} className="sr-only" />
            {t.label}
          </label>
        ))}
      </div>

      {/* Faixas do semáforo */}
      <div className="flex flex-col gap-1 bg-white border border-gray-100 rounded px-2 py-1.5">
        <p className="text-[9px] text-gray-400 uppercase tracking-wide mb-0.5">Faixas do Semáforo</p>
        {faixas.map((f, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <label className="relative w-4 h-4 rounded-full cursor-pointer flex-shrink-0 overflow-hidden" style={{ backgroundColor: f.cor }}>
              <input type="color" value={f.cor} onChange={e => updateFaixa(i, 'cor', e.target.value)}
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
            </label>
            <select className="text-[10px] border border-gray-200 rounded px-1 py-0.5 w-10"
              value={f.comparacao} onChange={e => updateFaixa(i, 'comparacao', e.target.value as 'gte' | 'lte' | 'eq')}>
              <option value="gte">≥</option><option value="lte">≤</option><option value="eq">=</option>
            </select>
            <input className="text-xs border border-gray-300 rounded px-2 py-0.5 flex-1 min-w-0"
              value={f.limite} onChange={e => updateFaixa(i, 'limite', e.target.value)} placeholder="Valor" />
            {faixas.length > 1 && (
              <button type="button" onClick={() => setFaixas(prev => prev.filter((_, j) => j !== i))}
                className="text-red-300 hover:text-red-500 text-xs flex-shrink-0">✕</button>
            )}
          </div>
        ))}
        <button type="button"
          onClick={() => setFaixas(prev => [...prev, { cor: '#cccccc', limite: '', comparacao: 'gte' }])}
          className="text-[10px] text-blue-500 hover:underline text-left mt-0.5">+ Adicionar faixa</button>
      </div>

      <label className="flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer">
        <input type="checkbox" checked={form.chave} onChange={e => setForm(p => ({ ...p, chave: e.target.checked }))} />
        Indicador chave 🔑
      </label>
      {erroForm && <p className="text-[10px] text-red-500">{erroForm}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={() => setAberto(false)} className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
        <button type="button" onClick={handleSalvar} disabled={!form.nome.trim() || salvando}
          className="text-xs px-3 py-1 bg-purple-600 text-white rounded disabled:opacity-50 hover:bg-purple-700">
          {salvando ? 'Salvando...' : 'Criar indicador'}
        </button>
      </div>
    </div>
  );
}

// ── Bloco 2: Meta + seus indicadores ─────────────────────────────────────────
// Apenas % e Nº — SIM/NÃO e OK/And./NãoOK removidos da área
const TIPOS_SEMAFORO = [
  { value: 'percentual', label: '%' },
  { value: 'quantidade', label: 'Nº' },
];

// Indicadores — responsável editável por admin; todos podem assumir.
function LinhaIndicador({ ind, responsaveis, isAdmin, currentUserId, onUpdate, esperadoPct }: {
  ind: IndicadorBone; responsaveis: ResponsavelItem[];
  isAdmin: boolean; currentUserId: string | null; onUpdate: () => void;
  esperadoPct?: number | null;
}) {
  const supabase  = useMemo(() => createClient(), []);
  const [salvandoResp, setSalvandoResp] = useState(false);
  const [confirmExcl,  setConfirmExcl]  = useState(false);
  const [editando,     setEditando]     = useState(false);

  const handleRespChange = async (profileId: string) => {
    setSalvandoResp(true);
    await supabase.from('indicadores').update({ profile_id: profileId || null }).eq('id', ind.id);
    setSalvandoResp(false);
    onUpdate();
  };

  const handleExcluir = async () => {
    await supabase.from('indicadores').delete().eq('id', ind.id);
    onUpdate();
  };

  const respNome = responsaveis.find(r => r.profile_id === ind.profile_id)?.nome ?? 'Sem responsável';

  const isMinha = !!currentUserId && ind.profile_id === currentUserId;

  if (editando) {
    return (
      <tr className="border-b border-gray-100 bg-blue-50/40">
        <td colSpan={isAdmin ? 4 : 3} className="px-3 py-2">
          <FormEditarIndicador ind={ind} onSalvo={() => { setEditando(false); onUpdate(); }} onCancelar={() => setEditando(false)} />
        </td>
      </tr>
    );
  }

  return (
    <tr className="border-b border-gray-100 hover:bg-gray-50/50">
      <td className="px-3 py-2 text-xs text-gray-700">
        <div className="flex items-center gap-1">
          {ind.indicador_chave && <span title="Indicador chave" className="text-[11px]">🔑</span>}
          <span>{ind.nome}</span>
          {ind.tipo && <span className="text-[9px] text-gray-400 bg-gray-100 px-1 rounded">{ind.tipo}</span>}
        </div>
      </td>
      <td className="px-3 py-2">
        {(ind.semaforo_faixas as { is_projeto_relativo?: boolean } | null)?.is_projeto_relativo
          ? (esperadoPct !== null && esperadoPct !== undefined
            ? <MiniProjetoBar esperadoPct={esperadoPct} />
            : <span className="text-[9px] text-purple-400">Projeto</span>)
          : <SemaforoBadges semaforo_faixas={ind.semaforo_faixas} />
        }
      </td>
      <td className="px-3 py-2">
        {isAdmin ? (
          <select className="text-[11px] border border-gray-200 rounded px-1.5 py-0.5 max-w-[130px] disabled:opacity-50"
            value={ind.profile_id ?? ''} onChange={e => handleRespChange(e.target.value)} disabled={salvandoResp}>
            <option value="">Sem responsável</option>
            {responsaveis.map(r => <option key={r.profile_id} value={r.profile_id}>{r.nome}</option>)}
          </select>
        ) : (
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-[11px] text-gray-500 flex-1 min-w-0 truncate">{respNome}</span>
            {currentUserId && (
              <button type="button" disabled={salvandoResp}
                onClick={() => handleRespChange(isMinha ? '' : currentUserId)}
                className={`text-[10px] px-1.5 py-0.5 rounded border transition-colors flex-shrink-0 disabled:opacity-50 ${
                  isMinha
                    ? 'bg-blue-100 text-blue-700 border-blue-300'
                    : 'text-gray-400 border-gray-200 hover:border-blue-300 hover:text-blue-500'
                }`}>
                {isMinha ? '✓ Minha' : 'Assumir'}
              </button>
            )}
          </div>
        )}
      </td>
      {isAdmin && (
        <td className="px-2 py-2 text-right">
          {confirmExcl ? (
            <span className="flex gap-1 text-[10px] text-red-600 justify-end">
              <button type="button" onClick={handleExcluir} className="font-medium hover:underline">Sim</button>
              <button type="button" onClick={() => setConfirmExcl(false)} className="text-gray-400">Não</button>
            </span>
          ) : (
            <span className="flex gap-1 justify-end items-center">
              <button type="button" onClick={() => setEditando(true)}
                className="text-blue-400 hover:text-blue-600 text-xs" title="Editar">✎</button>
              <button type="button" onClick={() => setConfirmExcl(true)}
                className="text-red-400 hover:text-red-600 text-xs" title="Excluir">✕</button>
            </span>
          )}
        </td>
      )}
    </tr>
  );
}

type EscalaCustom = { id: string; nome: string; modo: 'lista' | 'percentual' | 'numero'; valores?: string[] };
type FaixaForm   = { cor: string; limite: string; comparacao: 'gte' | 'lte' | 'eq' };

const PRESET_FAIXAS_MAP: Record<string, FaixaForm[]> = {
  percentual: [
    { cor: '#1e7a3a', limite: '75', comparacao: 'gte' },
    { cor: '#52b36f', limite: '64', comparacao: 'gte' },
    { cor: '#f2c94c', limite: '35', comparacao: 'gte' },
    { cor: '#d24141', limite: '0',  comparacao: 'gte' },
  ],
  quantidade: [
    { cor: '#1e7a3a', limite: '75', comparacao: 'gte' },
    { cor: '#52b36f', limite: '64', comparacao: 'gte' },
    { cor: '#f2c94c', limite: '35', comparacao: 'gte' },
    { cor: '#d24141', limite: '0',  comparacao: 'gte' },
  ],
  sim_nao: [
    { cor: '#1e7a3a', limite: 'SIM',      comparacao: 'eq' },
    { cor: '#52b36f', limite: 'SIM',      comparacao: 'eq' },
    { cor: '#f2c94c', limite: 'NAO',      comparacao: 'eq' },
    { cor: '#d24141', limite: 'NAO',      comparacao: 'eq' },
  ],
  status_3: [
    { cor: '#1e7a3a', limite: 'OK',       comparacao: 'eq' },
    { cor: '#52b36f', limite: 'OK',       comparacao: 'eq' },
    { cor: '#f2c94c', limite: 'ANDAMENTO',comparacao: 'eq' },
    { cor: '#d24141', limite: 'NAO_OK',   comparacao: 'eq' },
  ],
};

function presetFaixasParaTipo(tipo: string, ecs: EscalaCustom[]): FaixaForm[] {
  if (PRESET_FAIXAS_MAP[tipo]) return PRESET_FAIXAS_MAP[tipo].map(f => ({ ...f }));
  if (tipo.startsWith('custom:')) {
    const ec = ecs.find(e => e.id === tipo.slice(7));
    if (!ec) return [{ cor: '#1e7a3a', limite: '', comparacao: 'gte' }];
    if (ec.modo === 'lista') {
      const v = ec.valores ?? ['', ''];
      return [
        { cor: '#1e7a3a', limite: v[0] ?? '',              comparacao: 'eq' },
        { cor: '#52b36f', limite: v[0] ?? '',              comparacao: 'eq' },
        { cor: '#f2c94c', limite: v[1] ?? '',              comparacao: 'eq' },
        { cor: '#d24141', limite: v[v.length - 1] ?? '',   comparacao: 'eq' },
      ];
    }
    return PRESET_FAIXAS_MAP.percentual.map(f => ({ ...f }));
  }
  return PRESET_FAIXAS_MAP.percentual.map(f => ({ ...f }));
}

function FormEditarIndicador({ ind, onSalvo, onCancelar }: {
  ind: IndicadorBone; onSalvo: () => void; onCancelar: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [salvando, setSalvando] = useState(false);

  const sf = ind.semaforo_faixas as { escala_tipo?: string; escala_custom_id?: string; faixas?: FaixaItem[] } | null;
  const initialTipo = sf?.escala_custom_id ? `custom:${sf.escala_custom_id}`
    : sf?.escala_tipo === 'sim_nao' ? 'sim_nao'
    : sf?.escala_tipo === 'status_3' ? 'status_3'
    : ind.tipo ?? 'percentual';
  const initialFaixas: FaixaForm[] = (sf?.faixas ?? []).map(f => ({
    cor: f.cor, limite: String(f.limite), comparacao: (f.comparacao as 'gte' | 'lte' | 'eq') ?? 'gte',
  }));

  const [form, setForm] = useState({ nome: ind.nome, tipo: initialTipo, chave: ind.indicador_chave });
  const [faixas, setFaixas] = useState<FaixaForm[]>(
    initialFaixas.length > 0 ? initialFaixas : PRESET_FAIXAS_MAP.percentual.map(f => ({ ...f }))
  );
  const [escalasCustom, setEscalasCustom] = useState<EscalaCustom[]>(() => (listarEscalasCustom as () => EscalaCustom[])());

  useEffect(() => {
    void (carregarEscalasCustom as (s: ReturnType<typeof createClient>) => Promise<unknown>)(supabase)
      .then(() => setEscalasCustom((listarEscalasCustom as () => EscalaCustom[])()));
  }, [supabase]);

  const handleTipoChange = (v: string) => {
    setForm(p => ({ ...p, tipo: v }));
    setFaixas(presetFaixasParaTipo(v, escalasCustom));
  };

  const handleSalvar = async () => {
    if (!form.nome.trim()) return;
    setSalvando(true);
    try {
      const tipo = form.tipo;
      const escalaCustomId = tipo.startsWith('custom:') ? tipo.slice(7) : null;
      const escalaTipo = escalaCustomId ? 'custom' : tipo === 'sim_nao' ? 'sim_nao' : tipo === 'status_3' ? 'status_3' : tipo;
      const sfPayload = { escala_tipo: escalaTipo, escala_custom_id: escalaCustomId, faixas };
      const tipoDb = tipo === 'percentual' ? 'percentual' : tipo === 'quantidade' ? 'quantidade' : 'outro';
      const { error: e } = await supabase.from('indicadores')
        .update({ nome: form.nome.trim(), indicador_chave: form.chave, tipo: tipoDb, semaforo_faixas: sfPayload })
        .eq('id', ind.id);
      if (e) { console.error('[EditIndMeta]', e); return; }
      onSalvo();
    } finally { setSalvando(false); }
  };

  const isEq = form.tipo === 'sim_nao' || form.tipo === 'status_3' ||
    (form.tipo.startsWith('custom:') && escalasCustom.find(e => e.id === form.tipo.slice(7))?.modo === 'lista');
  const updateFaixa = (i: number, k: keyof FaixaForm, v: string) =>
    setFaixas(prev => prev.map((f, j) => j === i ? { ...f, [k]: v } : f));

  return (
    <div className="flex flex-col gap-2">
      <div className="flex gap-2 items-center flex-wrap">
        <input className="flex-1 min-w-[120px] text-xs border border-gray-300 rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-300"
          value={form.nome} onChange={e => setForm(p => ({ ...p, nome: e.target.value }))} autoFocus />
        <select className="text-xs border border-gray-300 rounded px-2 py-1.5" value={form.tipo} onChange={e => handleTipoChange(e.target.value)}>
          {TIPOS_SEMAFORO.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
          {escalasCustom.length > 0 && (
            <optgroup label="Escalas personalizadas">
              {escalasCustom.map(ec => <option key={ec.id} value={`custom:${ec.id}`}>{ec.nome}</option>)}
            </optgroup>
          )}
        </select>
        <label className="flex items-center gap-1 text-xs text-gray-600 cursor-pointer flex-shrink-0">
          <input type="checkbox" checked={form.chave} onChange={e => setForm(p => ({ ...p, chave: e.target.checked }))} />🔑
        </label>
      </div>
      <div className="flex flex-col gap-1 bg-white border border-gray-100 rounded px-2 py-1.5">
        <p className="text-[9px] text-gray-400 uppercase tracking-wide mb-0.5">Faixas do semáforo</p>
        {faixas.map((f, i) => (
          <div key={i} className="flex items-center gap-1.5">
            <label className="relative w-4 h-4 rounded-full cursor-pointer flex-shrink-0 overflow-hidden" style={{ backgroundColor: f.cor }}>
              <input type="color" value={f.cor} onChange={e => updateFaixa(i, 'cor', e.target.value)}
                className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
            </label>
            {isEq ? (
              <span className="text-[10px] text-gray-400 w-6 text-center">=</span>
            ) : (
              <select className="text-[10px] border border-gray-200 rounded px-1 py-0.5 w-10"
                value={f.comparacao} onChange={e => updateFaixa(i, 'comparacao', e.target.value as 'gte' | 'lte' | 'eq')}>
                <option value="gte">≥</option><option value="lte">≤</option><option value="eq">=</option>
              </select>
            )}
            <input className="text-xs border border-gray-300 rounded px-2 py-0.5 flex-1 min-w-0"
              value={f.limite} onChange={e => updateFaixa(i, 'limite', e.target.value)} placeholder="Valor" />
            {faixas.length > 1 && (
              <button type="button" onClick={() => setFaixas(prev => prev.filter((_, j) => j !== i))}
                className="text-red-300 hover:text-red-500 text-xs flex-shrink-0">✕</button>
            )}
          </div>
        ))}
        <button type="button"
          onClick={() => setFaixas(prev => [...prev, { cor: '#cccccc', limite: '', comparacao: isEq ? 'eq' : 'gte' as 'gte' | 'eq' }])}
          className="text-[10px] text-blue-500 hover:underline text-left mt-0.5">+ Adicionar faixa</button>
      </div>
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancelar} className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
        <button type="button" onClick={handleSalvar} disabled={!form.nome.trim() || salvando}
          className="text-xs px-3 py-1 bg-blue-500 text-white rounded disabled:opacity-50 hover:bg-blue-600">
          {salvando ? 'Salvando...' : 'Salvar'}
        </button>
      </div>
    </div>
  );
}

function FormNovoIndicadorMeta({ metaId, areaId, responsaveis, onSalvo }: {
  metaId: string; areaId: string; responsaveis: ResponsavelItem[]; onSalvo: () => void;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [aberto,   setAberto]   = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');
  const [form, setForm] = useState({ nome: '', tipo: 'percentual', chave: false });
  const [faixas, setFaixas] = useState<FaixaForm[]>(() => PRESET_FAIXAS_MAP.percentual.map(f => ({ ...f })));
  const set = (k: string, v: string | boolean) => setForm(p => ({ ...p, [k]: v }));

  // Escalas customizadas
  const [escalasCustom,     setEscalasCustom]     = useState<EscalaCustom[]>(() => (listarEscalasCustom as () => EscalaCustom[])());
  const [adicionandoEscala, setAdicionandoEscala] = useState(false);
  const [novaEscalaNome,    setNovaEscalaNome]    = useState('');
  const [novaEscalaModo,    setNovaEscalaModo]    = useState<'lista' | 'percentual' | 'numero'>('lista');
  const [novaEscalaValores, setNovaEscalaValores] = useState(['', '']);
  const [salvandoEscala,    setSalvandoEscala]    = useState(false);
  const [erroEscala,        setErroEscala]        = useState('');

  useEffect(() => {
    if (aberto) {
      void (carregarEscalasCustom as (s: ReturnType<typeof createClient>) => Promise<unknown>)(supabase)
        .then(() => setEscalasCustom((listarEscalasCustom as () => EscalaCustom[])()));
    }
  }, [aberto, supabase]);

  const handleTipoChange = (v: string) => {
    if (v === '__add_escala__') { setAdicionandoEscala(true); return; }
    set('tipo', v);
    setFaixas(presetFaixasParaTipo(v, escalasCustom));
  };

  const handleSalvarEscala = async () => {
    if (!novaEscalaNome.trim()) { setErroEscala('Nome obrigatório'); return; }
    setSalvandoEscala(true);
    setErroEscala('');
    try {
      const res = await (salvarNovaEscalaCustom as (s: ReturnType<typeof createClient>, d: unknown) => Promise<{ ok: boolean; erro?: string; escala: EscalaCustom }>)(supabase, {
        nome: novaEscalaNome.trim(),
        modo: novaEscalaModo,
        valores: novaEscalaModo === 'lista' ? novaEscalaValores.filter(v => v.trim()) : undefined,
      });
      if (!res.ok) { setErroEscala(res.erro ?? 'Erro ao salvar'); return; }
      const novasEscalas = (listarEscalasCustom as () => EscalaCustom[])();
      setEscalasCustom(novasEscalas);
      const novoTipo = `custom:${res.escala.id}`;
      set('tipo', novoTipo);
      setFaixas(presetFaixasParaTipo(novoTipo, novasEscalas));
      setAdicionandoEscala(false);
      setNovaEscalaNome(''); setNovaEscalaModo('lista'); setNovaEscalaValores(['', '']);
    } finally { setSalvandoEscala(false); }
  };

  const handleSalvar = async () => {
    if (!form.nome.trim()) { setErroForm('Nome do indicador é obrigatório'); return; }
    setSalvando(true);
    setErroForm('');
    try {
      const tipo = form.tipo;
      const escalaCustomId = tipo.startsWith('custom:') ? tipo.slice(7) : null;
      const escalaTipo = escalaCustomId ? 'custom' : tipo === 'sim_nao' ? 'sim_nao' : tipo === 'status_3' ? 'status_3' : tipo;
      const sf = { escala_tipo: escalaTipo, escala_custom_id: escalaCustomId, faixas };
      const tipoDb = tipo === 'percentual' ? 'percentual' : tipo === 'quantidade' ? 'quantidade' : 'outro';
      const { data: ins, error: e } = await supabase.from('indicadores')
        .insert({ area_id: areaId || null, nome: form.nome.trim(), objetivo_id: metaId || null,
          profile_id: null, indicador_chave: form.chave,
          tipo: tipoDb, semaforo_faixas: sf })
        .select('id').single();
      if (e) { console.error('[AddIndMeta]', e); setErroForm(e.message); return; }
      LOG({ modulo: 'Planejamento', entidade: 'indicadores',
        entidade_id: String((ins as { id: unknown }).id), operacao: 'INSERT',
        descricao: `Indicador criado para meta ${metaId}: ${form.nome}` });
      setForm({ nome: '', tipo: 'percentual', chave: false });
      setFaixas(PRESET_FAIXAS_MAP.percentual.map(f => ({ ...f })));
      setAberto(false); onSalvo();
    } finally { setSalvando(false); }
  };

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)}
        className="text-xs text-gray-400 hover:text-blue-600 transition-colors">
        + Adicionar indicador a esta meta
      </button>
    );
  }
  return (
    <div className="bg-gray-50 border border-gray-200 rounded-lg p-3 mt-2 flex flex-col gap-2">
      <input
        className={`w-full text-xs border rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-300 ${erroForm && !form.nome.trim() ? 'border-red-400 bg-red-50' : 'border-gray-300'}`}
        placeholder="Nome do indicador *" value={form.nome}
        onChange={e => { set('nome', e.target.value); if (erroForm) setErroForm(''); }}
        autoFocus />
      <select className="text-xs border border-gray-300 rounded px-2 py-1.5 w-full" value={form.tipo} onChange={e => handleTipoChange(e.target.value)}>
        {TIPOS_SEMAFORO.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
        {escalasCustom.length > 0 && (
          <optgroup label="Escalas personalizadas">
            {escalasCustom.map(ec => (
              <option key={ec.id} value={`custom:${ec.id}`}>{ec.nome}</option>
            ))}
          </optgroup>
        )}
        <option value="__add_escala__">+ Adicionar escala…</option>
      </select>

      {/* Editor completo de faixas */}
      {(() => {
        const isEq = form.tipo === 'sim_nao' || form.tipo === 'status_3' ||
          (form.tipo.startsWith('custom:') && escalasCustom.find(e => e.id === form.tipo.slice(7))?.modo === 'lista');
        const updateFaixa = (i: number, k: keyof FaixaForm, v: string) =>
          setFaixas(prev => prev.map((f, j) => j === i ? { ...f, [k]: v } : f));
        return (
          <div className="flex flex-col gap-1 bg-white border border-gray-100 rounded-lg px-3 py-2">
            <p className="text-[9px] text-gray-400 uppercase tracking-wide mb-0.5">Faixas do semáforo</p>
            {faixas.map((f, i) => (
              <div key={i} className="flex items-center gap-1.5">
                {/* Bolinha = color picker */}
                <label className="relative w-4 h-4 rounded-full cursor-pointer flex-shrink-0 overflow-hidden"
                  style={{ backgroundColor: f.cor }}>
                  <input type="color" value={f.cor} onChange={e => updateFaixa(i, 'cor', e.target.value)}
                    className="absolute inset-0 opacity-0 w-full h-full cursor-pointer" />
                </label>
                {/* Comparação */}
                {isEq ? (
                  <span className="text-[10px] text-gray-400 w-6 text-center">=</span>
                ) : (
                  <select className="text-[10px] border border-gray-200 rounded px-1 py-0.5 w-10"
                    value={f.comparacao} onChange={e => updateFaixa(i, 'comparacao', e.target.value as 'gte' | 'lte' | 'eq')}>
                    <option value="gte">≥</option>
                    <option value="lte">≤</option>
                    <option value="eq">=</option>
                  </select>
                )}
                {/* Limite */}
                <input className="text-xs border border-gray-300 rounded px-2 py-0.5 flex-1 min-w-0"
                  value={f.limite} onChange={e => updateFaixa(i, 'limite', e.target.value)}
                  placeholder="Valor" />
                {/* Remover */}
                {faixas.length > 1 && (
                  <button type="button" onClick={() => setFaixas(prev => prev.filter((_, j) => j !== i))}
                    className="text-red-300 hover:text-red-500 text-xs flex-shrink-0">✕</button>
                )}
              </div>
            ))}
            <button type="button"
              onClick={() => setFaixas(prev => [...prev, { cor: '#cccccc', limite: '', comparacao: isEq ? 'eq' : 'gte' as 'gte' | 'eq' }])}
              className="text-[10px] text-blue-500 hover:underline text-left mt-0.5">+ Adicionar faixa</button>
          </div>
        );
      })()}

      {/* Sub-formulário: nova escala personalizada */}
      {adicionandoEscala && (
        <div className="border border-blue-200 rounded-lg p-3 bg-blue-50 flex flex-col gap-2">
          <p className="text-[10px] font-semibold text-blue-700">Nova escala personalizada</p>
          <input className="text-xs border border-gray-300 rounded px-2 py-1.5"
            placeholder="Nome da escala *" value={novaEscalaNome} onChange={e => setNovaEscalaNome(e.target.value)} autoFocus />
          <select className="text-xs border border-gray-300 rounded px-2 py-1.5"
            value={novaEscalaModo} onChange={e => setNovaEscalaModo(e.target.value as 'lista' | 'percentual' | 'numero')}>
            <option value="lista">Lista de valores</option>
            <option value="percentual">Percentual</option>
            <option value="numero">Número</option>
          </select>
          {novaEscalaModo === 'lista' && (
            <div className="flex flex-col gap-1">
              <p className="text-[10px] text-gray-500">Valores (mín. 2)</p>
              {novaEscalaValores.map((v, i) => (
                <div key={i} className="flex gap-1 items-center">
                  <input className="flex-1 text-xs border border-gray-300 rounded px-2 py-1"
                    placeholder={`Valor ${i + 1}`} value={v}
                    onChange={e => { const n = [...novaEscalaValores]; n[i] = e.target.value; setNovaEscalaValores(n); }} />
                  {novaEscalaValores.length > 2 && (
                    <button type="button" onClick={() => setNovaEscalaValores(novaEscalaValores.filter((_, j) => j !== i))}
                      className="text-red-400 hover:text-red-600 text-xs">✕</button>
                  )}
                </div>
              ))}
              <button type="button" onClick={() => setNovaEscalaValores([...novaEscalaValores, ''])}
                className="text-[10px] text-blue-600 hover:underline text-left">+ Adicionar valor</button>
            </div>
          )}
          {erroEscala && <p className="text-[10px] text-red-500">{erroEscala}</p>}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => { setAdicionandoEscala(false); setErroEscala(''); }}
              className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
            <button type="button" onClick={handleSalvarEscala} disabled={salvandoEscala || !novaEscalaNome.trim()}
              className="text-xs px-3 py-1 bg-blue-500 text-white rounded disabled:opacity-50 hover:bg-blue-600">
              {salvandoEscala ? 'Salvando...' : 'Salvar escala'}
            </button>
          </div>
        </div>
      )}

      <label className="flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer">
        <input type="checkbox" checked={form.chave} onChange={e => set('chave', e.target.checked)} />
        Indicador chave 🔑
      </label>
      {erroForm && (
        <p className="text-[11px] text-red-600 bg-red-50 border border-red-200 rounded px-2 py-1">{erroForm}</p>
      )}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={() => { setAberto(false); setErroForm(''); }} className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
        <button type="button" onClick={handleSalvar} disabled={salvando}
          className="text-xs px-3 py-1 bg-blue-500 text-white rounded disabled:opacity-50 hover:bg-blue-600">
          {salvando ? 'Criando...' : 'Criar indicador'}
        </button>
      </div>
    </div>
  );
}

function MetaComIndicadores({ meta, indicadores, responsaveis, isAdmin, areaId, mes, filhasDaMeta, onUpdate, onConcluir, onConcluirIndividual, onExcluir, objetivoResponsaveis, currentUserId, currentUserEmail, podeEditarMeta, podeEditarFilha, podeCriarFilha, podeAtribuir, pessoasOutrasAreas, historicoPrazo, onToggleResponsavel, onAtribuirProjeto }: {
  meta: MetaItem; indicadores: IndicadorBone[]; responsaveis: ResponsavelItem[];
  isAdmin: boolean; areaId: string; mes: string; filhasDaMeta: MetaFilhaItem[];
  onUpdate: () => void;
  onConcluir: (id: string) => Promise<void>;
  onConcluirIndividual: (id: string, reabrir?: boolean) => Promise<void>;
  onExcluir: (id: string) => Promise<void>;
  objetivoResponsaveis: ObjetivoResponsavel[];
  currentUserId: string | null;
  currentUserEmail: string | null;
  podeEditarMeta: boolean;
  podeEditarFilha: boolean;
  /** Abrir Meta Filha: só gestor das metas, em qualquer mês. */
  podeCriarFilha: boolean;
  /** Escolher e remover responsáveis (no lugar do antigo "Assumir"): só gestor das metas. */
  podeAtribuir: boolean;
  /** Pessoas de outras áreas, para Meta Filha de Sinergia. */
  pessoasOutrasAreas: ResponsavelItem[];
  historicoPrazo: PrazoHistoricoItem[];
  onToggleResponsavel: (objetivoId: string, profileId: string) => Promise<void>;
  onAtribuirProjeto: (objetivoId: string, profileId: string, dataInicio: string, dataFim: string) => Promise<void>;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [confirmExcl,   setConfirmExcl]   = useState(false);
  const [confirmConc,   setConfirmConc]   = useState(false);
  const [salvando,      setSalvando]      = useState(false);
  const [editandoMeta,  setEditandoMeta]  = useState(false);
  const [salvandoMeta,  setSalvandoMeta]  = useState(false);
  // Editar meta filha
  const [editandoFilhaId,  setEditandoFilhaId]  = useState<string | null>(null);
  const [formFilhaEdit,    setFormFilhaEdit]    = useState({ descricao: '', dataInicio: '', dataFim: '', respId: '' });
  const [salvandoFilhaEdit, setSalvandoFilhaEdit] = useState(false);
  // Metas filhas
  const [adicionandoFilha, setAdicionandoFilha] = useState(false);
  const [novaFilhaDesc,    setNovaFilhaDesc]    = useState('');
  const [novaFilhaResp,    setNovaFilhaResp]    = useState('');
  const [novaFilhaInicio,  setNovaFilhaInicio]  = useState('');
  const [novaFilhaPrazo,   setNovaFilhaPrazo]   = useState('');
  const [salvandoFilha,    setSalvandoFilha]    = useState(false);
  const [erroFilha,        setErroFilha]        = useState<string | null>(null);
  // Responsáveis da Meta Mãe (quem aparece no cabeçalho)
  const respsDaMeta = objetivoResponsaveis.filter(r => r.objetivo_id === meta.id);
  const nomeDePessoa = (pid: string) =>
    responsaveis.find(p => p.profile_id === pid)?.nome
    ?? pessoasOutrasAreas.find(p => p.profile_id === pid)?.nome
    ?? '?';
  /** Opções do campo Responsável da Meta Filha: pessoas da área e, para Sinergia, de outras áreas. */
  const opcoesResponsavelFilha = (atualId: string) => {
    const outras = pessoasOutrasAreas.filter(p => !responsaveis.some(r => r.profile_id === p.profile_id));
    const conhecido = !atualId
      || responsaveis.some(r => r.profile_id === atualId)
      || outras.some(p => p.profile_id === atualId);
    return (
      <>
        <option value="">— Responsável * —</option>
        {!conhecido && <option value={atualId}>Responsável atual</option>}
        <optgroup label="Desta área">
          {responsaveis.map(r => <option key={r.profile_id} value={r.profile_id}>{r.nome}</option>)}
        </optgroup>
        {outras.length > 0 && (
          <optgroup label="Outras áreas (Sinergia)">
            {outras.map(p => <option key={p.profile_id} value={p.profile_id}>{p.nome}</option>)}
          </optgroup>
        )}
      </>
    );
  };
  /** Pessoa da área que tem Meta Filha mas não é responsável pela Meta Mãe: a meta não aparece em Minhas Metas dela. */
  const avisoSemVinculoMae = (pid: string) => {
    if (!pid) return null;
    if (respsDaMeta.some(r => r.profile_id === pid)) return null;
    if (pessoasOutrasAreas.some(p => p.profile_id === pid)) return null; // Sinergia não precisa do vínculo
    return (
      <p className="text-[10px]" style={{ color: 'var(--moni-status-attention-text)' }}>
        {nomeDePessoa(pid)} ainda não é responsável por esta Meta Mãe. Inclua em &quot;+ Responsável&quot; para a meta aparecer em Minhas Metas dessa pessoa.
      </p>
    );
  };
  const handleSalvarFilha = async () => {
    if (!novaFilhaDesc.trim()) { setErroFilha('Informe a descrição da meta filha.'); return; }
    if (!novaFilhaResp)        { setErroFilha('Escolha o responsável pela meta filha.'); return; }
    if (!novaFilhaInicio)      { setErroFilha('Informe a data de início.'); return; }
    if (!novaFilhaPrazo)       { setErroFilha('Informe a data de fim.'); return; }
    if (novaFilhaPrazo < novaFilhaInicio) { setErroFilha('Data de fim deve ser igual ou posterior ao início.'); return; }
    setSalvandoFilha(true); setErroFilha(null);
    try {
      const { data: ins, error } = await supabase.from('objetivos').insert({
        descricao: novaFilhaDesc.trim(),
        objetivo_pai_id: meta.id,
        area_id: areaId,
        profile_id: novaFilhaResp, // responsável escolhido pelo gestor (antes: quem criava)
        mes, // usa o mês selecionado na página, não new Date()
        status: 'ativo',
        tipo: 'atingivel - projeto',
        data_inicio: novaFilhaInicio,
        data_fim: novaFilhaPrazo,
      }).select('id').single();
      if (error) { setErroFilha(`Erro ao salvar: ${error.message}`); return; }
      LOG({ modulo: 'Planejamento', entidade: 'objetivos', entidade_id: String((ins as { id?: unknown } | null)?.id ?? meta.id), operacao: 'INSERT',
        descricao: `Nova meta filha para ${nomeDePessoa(novaFilhaResp)}: ${novaFilhaDesc.trim()}` });
      setNovaFilhaDesc(''); setNovaFilhaResp(''); setNovaFilhaInicio(''); setNovaFilhaPrazo(''); setAdicionandoFilha(false);
      onUpdate();
    } finally { setSalvandoFilha(false); }
  };
  // Responsável escolhido pelo gestor: em meta do tipo Projeto, pede o período antes de gravar
  const [respAlvoId,      setRespAlvoId]      = useState<string | null>(null);
  const [removendoRespId, setRemovendoRespId] = useState<string | null>(null);
  const [salvandoResp,    setSalvandoResp]    = useState(false);
  const [modalAssumir,  setModalAssumir]  = useState(false);
  const [formDatas,     setFormDatas]     = useState({ inicio: '', fim: '' });
  const [diasPreview,   setDiasPreview]   = useState<number | null>(null);
  const [calculando,    setCalculando]    = useState(false);
  const [salvandoDatas, setSalvandoDatas] = useState(false);
  const [editandoDatas,           setEditandoDatas]           = useState(false);
  const [msgAdmin,                setMsgAdmin]                = useState(false);
  const [formMeta, setFormMeta] = useState({
    descricao: meta.descricao,
    tipo: (meta.tipo === 'atingivel' ? 'recorrente' : (meta.tipo ?? 'recorrente')),
    dataInicio: meta.data_inicio ?? '',
    dataFim: meta.data_fim ?? '',
    isChave: meta.is_chave,
  });

  const handleConcluir = async () => {
    setSalvando(true); try { await onConcluir(meta.id); } finally { setSalvando(false); }
  };
  const handleExcluir = async () => {
    setSalvando(true); try { await onExcluir(meta.id); } finally { setSalvando(false); }
  };
  const handleSalvarMeta = async () => {
    if (!formMeta.descricao.trim()) return;
    setSalvandoMeta(true);
    try {
      const { error } = await supabase.from('objetivos').update({
        descricao: formMeta.descricao.trim(),
        tipo: formMeta.tipo,
        data_inicio: formMeta.dataInicio || null,
        data_fim: formMeta.dataFim || null,
        is_chave: formMeta.isChave,
      }).eq('id', meta.id);
      if (error) { alert(`Erro ao salvar meta: ${error.message}`); return; }
      // Para projeto: sincroniza datas em objetivo_responsaveis
      // (é a fonte exibida no header — sem sincronizar, a edição fica invisível)
      if (meta.tipo?.toLowerCase() === 'atingivel - projeto'
          && formMeta.dataInicio && formMeta.dataFim) {
        await supabase.from('objetivo_responsaveis').update({
          data_inicio: formMeta.dataInicio,
          data_fim: formMeta.dataFim,
        }).eq('objetivo_id', meta.id);
      }
      setEditandoMeta(false);
      onUpdate();
    } finally { setSalvandoMeta(false); }
  };

  // ── Editar / arquivar meta filha ──────────────────────────────────────────
  const handleEditarFilha = (f: MetaFilhaItem) => {
    setEditandoFilhaId(f.id);
    setFormFilhaEdit({ descricao: f.descricao, dataInicio: f.data_inicio ?? '', dataFim: f.data_fim ?? '', respId: f.profile_id ?? '' });
  };

  const handleSalvarFilhaEdit = async () => {
    if (!editandoFilhaId || !formFilhaEdit.descricao.trim()) return;
    setSalvandoFilhaEdit(true);
    try {
      const { error } = await supabase.from('objetivos').update({
        descricao:   formFilhaEdit.descricao.trim(),
        data_inicio: formFilhaEdit.dataInicio || null,
        data_fim:    formFilhaEdit.dataFim    || null,
        // Trocar o responsável da filha: só gestor das metas
        ...(podeAtribuir && formFilhaEdit.respId ? { profile_id: formFilhaEdit.respId } : {}),
      }).eq('id', editandoFilhaId);
      if (error) { alert(`Erro ao salvar: ${error.message}`); return; }
      setEditandoFilhaId(null);
      onUpdate();
    } finally { setSalvandoFilhaEdit(false); }
  };

  const handleArquivarFilha = async (filhaId: string) => {
    const { error } = await supabase.from('objetivos').update({ status: 'arquivado' }).eq('id', filhaId);
    if (error) { alert(`Erro ao arquivar: ${error.message}`); return; }
    onUpdate();
  };

  const handleAbrirFilha = async (filhaId: string) => {
    const { error } = await supabase.from('objetivos').update({ status: 'ativo' }).eq('id', filhaId);
    if (error) { alert(`Erro ao abrir: ${error.message}`); return; }
    onUpdate();
  };

  const handleAbrirMeta = async () => {
    const { error } = await supabase.from('objetivos').update({ status: 'ativo' }).eq('id', meta.id);
    if (error) { alert(`Erro ao abrir: ${error.message}`); return; }
    onUpdate();
  };

  // ── Projeto: calcular dias úteis ao mudar datas ──────────────────────────
  const calcularDiasUteis = async (inicio: string, fim: string) => {
    if (!inicio || !fim || fim < inicio) { setDiasPreview(null); return; }
    setCalculando(true);
    try {
      const { data } = await supabase.rpc('calcular_dias_uteis', { data_inicio: inicio, data_fim: fim });
      setDiasPreview(typeof data === 'number' ? data : null);
    } finally { setCalculando(false); }
  };

  const handleFormDatasChange = (k: 'inicio' | 'fim', v: string) => {
    const next = { ...formDatas, [k]: v };
    setFormDatas(next);
    void calcularDiasUteis(next.inicio, next.fim);
  };

  const handleConfirmarAssumir = async () => {
    if (!respAlvoId || !formDatas.inicio || !formDatas.fim) return;
    setSalvandoDatas(true);
    try {
      await onAtribuirProjeto(meta.id, respAlvoId, formDatas.inicio, formDatas.fim);
      setModalAssumir(false);
      setRespAlvoId(null);
    } finally { setSalvandoDatas(false); }
  };

  // Gestor escolhe o responsável na lista (no lugar do antigo "Assumir")
  const handleEscolherResponsavel = async (pid: string) => {
    if (!pid) return;
    if (meta.tipo?.toLowerCase() === 'atingivel - projeto') {
      setRespAlvoId(pid); setFormDatas({ inicio: '', fim: '' }); setDiasPreview(null); setModalAssumir(true);
      return;
    }
    setSalvandoResp(true);
    try { await onToggleResponsavel(meta.id, pid); } finally { setSalvandoResp(false); }
  };

  const handleConfirmarRemoverResponsavel = async () => {
    if (!removendoRespId) return;
    setSalvandoResp(true);
    try { await onToggleResponsavel(meta.id, removendoRespId); setRemovendoRespId(null); }
    finally { setSalvandoResp(false); }
  };

  // Admin: atualizar datas de um responsável já assumido
  const handleSalvarDatasAdmin = async (profileId: string) => {
    if (!formDatas.inicio || !formDatas.fim) return;
    setSalvandoDatas(true);
    try {
      const dias = diasPreview ?? 0;
      await supabase.from('objetivo_responsaveis').update({
        data_inicio: formDatas.inicio, data_fim: formDatas.fim, dias_uteis: dias,
      }).eq('objetivo_id', meta.id).eq('profile_id', profileId);
      // Sincroniza datas no semaforo_faixas do indicador relativo
      const ind = indicadores.find(i => i.objetivo_id === meta.id && i.profile_id === profileId);
      if (ind) {
        const sf = ind.semaforo_faixas as { is_projeto_relativo?: boolean } | null;
        if (sf?.is_projeto_relativo) {
          await supabase.from('indicadores').update({
            semaforo_faixas: { ...sf, data_inicio: formDatas.inicio, data_fim: formDatas.fim, dias_uteis: dias },
          }).eq('id', ind.id);
        }
      }
      setEditandoDatas(false);
      onUpdate();
    } finally { setSalvandoDatas(false); }
  };

  return (
    <div className="bg-white border border-gray-200 rounded-lg shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-start gap-2 px-3 py-2.5 flex-wrap border-b border-gray-100">
        {meta.is_chave && <span className="text-sm">🔑</span>}
        <TipoBadge tipo={meta.tipo} />
        {meta.status === 'arquivado' && (
          <span className="moni-tag-arquivado text-[10px] px-1.5 py-0.5 rounded flex-shrink-0">Arquivada</span>
        )}
        <span className={`text-sm font-medium leading-snug ${meta.status === 'concluido' ? 'line-through text-gray-400' : meta.status === 'arquivado' ? 'text-gray-400' : 'text-gray-800'}`}>
          {meta.descricao}
        </span>

        {/* Datas inline ao lado do título */}
        {(() => {
          const isProjeto = meta.tipo?.toLowerCase() === 'atingivel - projeto';
          const respComDatas = isProjeto
            ? objetivoResponsaveis.find(r => r.objetivo_id === meta.id && r.data_inicio && r.data_fim)
            : null;
          const inicio = respComDatas?.data_inicio ?? meta.data_inicio;
          const fim    = respComDatas?.data_fim    ?? meta.data_fim;
          const histMae = historicoPrazo.filter(h => h.objetivo_id === meta.id);
          if (!inicio && !fim && !histMae.some(h => h.tipo === 'alteracao')) return null;
          return (
            <div className="flex items-center gap-1.5 flex-shrink-0 text-[11px]">
              {inicio && (
                <>
                  <span className="text-gray-400">Início</span>
                  <span className="text-gray-500">{formatarDataCurta(inicio)}</span>
                </>
              )}
              {inicio && fim && <span className="text-gray-300 mx-0.5">—</span>}
              {fim && (
                <>
                  <span className="text-gray-400">Fim</span>
                  <span className="font-semibold text-gray-800">{formatarDataCurta(fim)}</span>
                  <span className="text-[9px] font-bold px-1.5 py-0.5 rounded-md"
                    style={{ background: 'var(--moni-navy-800)', color: '#fff', letterSpacing: '0.04em' }}>
                    {semanaISO(fim)}
                  </span>
                </>
              )}
              <HistoricoPrazo itens={histMae} />
            </div>
          );
        })()}
        {/* Responsáveis da Meta Mãe: todos veem; só o gestor das metas escolhe na lista e remove */}
        {(() => {
          if (meta.status === 'arquivado') return null;
          const disponiveis = responsaveis.filter(p => !respsDaMeta.some(r => r.profile_id === p.profile_id));
          return (
            <div className="flex items-center gap-1 flex-shrink-0 flex-wrap">
              {respsDaMeta.map(r => {
                const nome = nomeDePessoa(r.profile_id);
                return (
                  <span key={r.profile_id} className="flex items-center gap-0.5">
                    <span
                      className={`w-5 h-5 rounded-full text-[9px] font-bold flex items-center justify-center flex-shrink-0 ${r.concluido ? 'bg-green-100 text-green-700' : 'bg-blue-100 text-blue-700'}`}
                      title={`${nome}${r.concluido ? ' ✓ concluído' : ''}`}>
                      {r.concluido ? '✓' : nome.charAt(0).toUpperCase()}
                    </span>
                    {podeAtribuir && (
                      <button type="button" disabled={salvandoResp}
                        onClick={() => setRemovendoRespId(r.profile_id)}
                        title={`Remover ${nome} desta meta`}
                        className="text-[10px] text-gray-300 hover:text-red-500 leading-none disabled:opacity-50">×</button>
                    )}
                  </span>
                );
              })}
              {respsDaMeta.length === 0 && (
                <span className="text-[10px] italic" style={{ color: 'var(--moni-text-tertiary)' }}>sem responsável</span>
              )}
              {podeAtribuir && (
                <select
                  className="text-[10px] rounded px-1 py-0.5 max-w-[120px]"
                  style={{
                    border: 'var(--moni-border-width) solid var(--moni-border-default)',
                    color: 'var(--moni-text-secondary)',
                    background: 'var(--moni-surface-0)',
                    fontFamily: 'var(--moni-font-sans)',
                  }}
                  value=""
                  onChange={e => { void handleEscolherResponsavel(e.target.value); }}
                  disabled={salvandoResp}
                  title="Escolher o responsável por esta meta">
                  <option value="">+ Responsável</option>
                  {disponiveis.map(p => <option key={p.profile_id} value={p.profile_id}>{p.nome}</option>)}
                </select>
              )}
            </div>
          );
        })()}
        <div className="flex items-center gap-1.5 text-xs text-gray-500 flex-shrink-0">
          {meta.responsavel_nome && <span>{meta.responsavel_nome}</span>}
          {meta.tipo?.toLowerCase() !== 'recorrente' && meta.criado_em && (
            <span className="text-gray-300">· aberta {formatarDataCurta(meta.criado_em)}</span>
          )}
        </div>
        <div className="flex items-center gap-1 flex-shrink-0">
          {podeEditarMeta && meta.status !== 'arquivado' && (
            <button type="button" onClick={() => setEditandoMeta(v => !v)} title="Editar meta"
              className={`text-sm transition-colors ${editandoMeta ? 'text-blue-600' : 'text-blue-400 hover:text-blue-600'}`}>✎</button>
          )}
          {podeEditarMeta && meta.status !== 'arquivado' && (
            <button type="button" onClick={() => setConfirmExcl(true)} title="Arquivar meta"
              className="text-amber-400 hover:text-amber-600 text-[13px] transition-colors">🗂</button>
          )}
          {podeEditarMeta && meta.status === 'arquivado' && (
            <button type="button" onClick={() => void handleAbrirMeta()} title="Abrir meta"
              className="text-[10px] text-blue-500 hover:text-blue-700 transition-colors">Abrir</button>
          )}
        </div>
      </div>

      {/* Confirmações inline */}
      {confirmConc && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs text-green-700 bg-green-50 border-b border-green-100">
          <span className="flex-1">Concluir esta meta?</span>
          <button type="button" onClick={handleConcluir} disabled={salvando} className="font-medium hover:underline disabled:opacity-50">{salvando ? '…' : 'Confirmar'}</button>
          <button type="button" onClick={() => setConfirmConc(false)} className="text-gray-400">Cancelar</button>
        </div>
      )}
      {confirmExcl && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs text-red-600 bg-red-50 border-b border-red-100">
          <span className="flex-1">Excluir esta meta?</span>
          <button type="button" onClick={handleExcluir} disabled={salvando} className="font-medium hover:underline disabled:opacity-50">{salvando ? '…' : 'Confirmar'}</button>
          <button type="button" onClick={() => setConfirmExcl(false)} className="text-gray-400">Cancelar</button>
        </div>
      )}

      {/* Confirmação de remover responsável — arquiva as metas filhas da pessoa nesta meta */}
      {removendoRespId && (
        <div className="flex items-center gap-2 px-3 py-2 text-xs flex-wrap"
          style={{
            background: 'var(--moni-status-attention-bg)',
            color: 'var(--moni-status-attention-text)',
            borderBottom: 'var(--moni-border-width) solid var(--moni-status-attention-border)',
          }}>
          <span className="flex-1 font-medium">
            Remover {nomeDePessoa(removendoRespId)} desta meta? As metas filhas dessa pessoa nesta meta serão arquivadas.
          </span>
          <button
            type="button"
            disabled={salvandoResp}
            onClick={() => void handleConfirmarRemoverResponsavel()}
            className="font-semibold transition-colors disabled:opacity-50">
            {salvandoResp ? '…' : 'Sim, remover'}
          </button>
          <button
            type="button"
            onClick={() => setRemovendoRespId(null)}
            style={{ color: 'var(--moni-text-tertiary)' }}
            className="transition-colors">
            Cancelar
          </button>
        </div>
      )}

      {/* Responsável de meta Projeto: período de execução (date pickers) */}
      {modalAssumir && respAlvoId && (
        <div className="px-3 py-2.5 bg-purple-50 border-b border-purple-100 flex flex-col gap-2">
          <p className="text-[10px] font-semibold text-purple-700">Definir período de execução · {nomeDePessoa(respAlvoId)}</p>
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-0.5">
              <label className="text-[10px] text-gray-500">Data de início</label>
              <input type="date" className="text-xs border border-gray-300 rounded px-2 py-1.5"
                value={formDatas.inicio} onChange={e => handleFormDatasChange('inicio', e.target.value)} />
            </div>
            <div className="flex flex-col gap-0.5">
              <label className="text-[10px] text-gray-500">Data de entrega</label>
              <input type="date" className="text-xs border border-gray-300 rounded px-2 py-1.5"
                value={formDatas.fim} onChange={e => handleFormDatasChange('fim', e.target.value)} />
            </div>
          </div>
          {diasPreview !== null && (
            <p className="text-[10px] text-purple-600">
              {calculando ? 'Calculando…' : `${diasPreview} dias úteis · progresso linear de ${diasPreview > 0 ? Math.round(100 / diasPreview) : 0}%/dia`}
            </p>
          )}
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => { setModalAssumir(false); setRespAlvoId(null); }} className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
            <button type="button" onClick={handleConfirmarAssumir}
              disabled={!formDatas.inicio || !formDatas.fim || formDatas.fim < formDatas.inicio || salvandoDatas}
              className="text-xs px-3 py-1 rounded disabled:opacity-50"
              style={{ background: 'var(--moni-navy-800)', color: 'var(--moni-text-inverse)', borderRadius: 'var(--moni-radius-md)' }}>
              {salvandoDatas ? 'Salvando...' : 'Definir responsável'}
            </button>
          </div>
        </div>
      )}

      {/* Metas Filhas (sem linha de responsável) */}
      {filhasDaMeta.length > 0 && (
        <div className="px-3 py-2 border-b border-gray-100">
          <div className="flex flex-col gap-1">
            <span className="text-[9px] uppercase tracking-widest text-gray-400 font-semibold">Metas Filhas</span>
            {filhasDaMeta.filter(f => f.status !== 'arquivado').map(f => {
              const respsComDatas = objetivoResponsaveis.filter(r => r.objetivo_id === meta.id && r.data_inicio && r.data_fim);
              const maeFim    = respsComDatas[0]?.data_fim    ?? meta.data_fim;
              const maeInicio = respsComDatas[0]?.data_inicio ?? meta.data_inicio;
              const filhaFimFora    = maeFim    && f.data_fim    && f.data_fim    > maeFim;
              const filhaInicioFora = maeInicio && f.data_inicio && f.data_inicio < maeInicio;
              const foraRange = filhaFimFora || filhaInicioFora;

              return editandoFilhaId === f.id ? (
                /* Form inline edição de filha */
                <div key={f.id} className="flex flex-col gap-1.5 px-2 py-2 bg-blue-50 rounded border border-blue-100">
                  <input className="w-full text-xs border border-gray-300 rounded px-2 py-1 focus:outline-none focus:ring-1 focus:ring-blue-300"
                    value={formFilhaEdit.descricao}
                    onChange={e => setFormFilhaEdit(p => ({ ...p, descricao: e.target.value }))}
                    autoFocus />
                  {podeAtribuir && (
                    <div className="flex flex-col gap-0.5">
                      <label className="text-[10px] text-gray-500">Responsável</label>
                      <select className="w-full text-xs border border-gray-300 rounded px-2 py-1"
                        value={formFilhaEdit.respId}
                        onChange={e => setFormFilhaEdit(p => ({ ...p, respId: e.target.value }))}>
                        {opcoesResponsavelFilha(formFilhaEdit.respId)}
                      </select>
                      {avisoSemVinculoMae(formFilhaEdit.respId)}
                    </div>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    <div className="flex flex-col gap-0.5">
                      <label className="text-[10px] text-gray-500">Início</label>
                      <DatePickerComSemanas
                        value={formFilhaEdit.dataInicio}
                        onChange={(v: string) => setFormFilhaEdit(p => ({ ...p, dataInicio: v }))}
                        placeholder="Início" />
                    </div>
                    <div className="flex flex-col gap-0.5">
                      <label className="text-[10px] text-gray-500">Fim</label>
                      <DatePickerComSemanas
                        value={formFilhaEdit.dataFim}
                        onChange={(v: string) => setFormFilhaEdit(p => ({ ...p, dataFim: v }))}
                        placeholder="Fim" />
                    </div>
                  </div>
                  <div className="flex gap-2 justify-end">
                    <button type="button" onClick={() => setEditandoFilhaId(null)}
                      className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
                    <button type="button" onClick={() => void handleSalvarFilhaEdit()} disabled={salvandoFilhaEdit}
                      className="text-xs px-2 py-0.5 bg-blue-500 text-white rounded disabled:opacity-50 hover:bg-blue-600">
                      {salvandoFilhaEdit ? '...' : 'Salvar'}
                    </button>
                  </div>
                </div>
              ) : (
                /* Row normal com botões */
                <div key={f.id} className={`flex items-center gap-2 px-2 py-1 rounded text-[10px] flex-wrap ${foraRange ? 'bg-amber-50 border border-amber-200' : 'bg-gray-50 border border-gray-100'}`}>
                  <div className={`w-1.5 h-1.5 rounded-full flex-shrink-0 ${f.status === 'concluido' ? 'bg-green-500' : 'bg-blue-400'}`} />
                  <span className={`flex-1 min-w-[80px] ${f.status === 'concluido' ? 'line-through text-gray-400' : 'text-gray-700'}`}>{f.descricao}</span>
                  {f.data_inicio && (
                    <span className="font-semibold text-gray-700 bg-white border border-gray-200 rounded px-1.5 py-0.5">
                      {formatDataSemana(f.data_inicio)}
                    </span>
                  )}
                  {f.data_fim && (
                    <>
                      <span className="text-gray-400">→</span>
                      <span className="font-semibold text-gray-700 bg-white border border-gray-200 rounded px-1.5 py-0.5">
                        {formatDataSemana(f.data_fim)}
                      </span>
                    </>
                  )}
                  {foraRange && (
                    <span className="text-amber-600 font-medium text-[9px] flex-shrink-0">⚠ fora do período</span>
                  )}
                  <HistoricoPrazo itens={historicoPrazo.filter(h => h.objetivo_id === f.id)} />
                  {/* Responsável pela filha: avatar + primeiro nome */}
                  {(() => {
                    if (!f.profile_id) return null;
                    const resp = responsaveis.find(r => r.profile_id === f.profile_id);
                    if (!resp) return null;
                    const primeiroNome = resp.nome.split(' ')[0];
                    const inicial = primeiroNome.charAt(0).toUpperCase();
                    return (
                      <span className="flex items-center gap-1 flex-shrink-0" title={resp.nome}>
                        <span className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-gray-200 text-[8px] font-bold text-gray-600 border border-gray-300 flex-shrink-0">
                          {inicial}
                        </span>
                        <span className="text-[10px] text-gray-500">{primeiroNome}</span>
                      </span>
                    );
                  })()}
                  {podeEditarFilha && (
                    <>
                      <button type="button" onClick={() => handleEditarFilha(f)} title="Editar filha"
                        className="text-[11px] text-blue-400 hover:text-blue-600 flex-shrink-0 ml-1">✎</button>
                      <button type="button" onClick={() => void handleArquivarFilha(f.id)} title="Arquivar filha"
                        className="text-[12px] text-amber-400 hover:text-amber-600 flex-shrink-0">🗂</button>
                    </>
                  )}
                </div>
              );
            })}
            {podeEditarFilha && filhasDaMeta.filter(f => f.status === 'arquivado').map(f => (
              <div key={f.id} className="flex items-center gap-2 px-2 py-1 rounded text-[10px] bg-gray-50 border border-gray-100">
                <div className="w-1.5 h-1.5 rounded-full flex-shrink-0 bg-gray-300" />
                <span className="flex-1 min-w-[80px] line-through text-gray-400">{f.descricao}</span>
                <span className="moni-tag-arquivado" style={{ fontSize: 9, padding: '1px 5px' }}>Arquivada</span>
                <button type="button" onClick={() => void handleAbrirFilha(f.id)}
                  className="text-[10px] text-blue-400 hover:text-blue-600 flex-shrink-0">
                  Abrir
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Mensagem: acionar admin para datas */}
      {msgAdmin && (
        <div className="px-3 py-2 border-b border-amber-100 bg-amber-50 flex items-center gap-2">
          <span className="text-[10px] text-amber-700 flex-1">Para alterar as datas, acione um administrador da área.</span>
          <button type="button" onClick={() => setMsgAdmin(false)} className="text-[10px] text-gray-400">✕</button>
        </div>
      )}

      {/* Form editar meta (admin only) */}
      {editandoMeta && (
        <div className="px-3 py-2.5 bg-blue-50 border-b border-blue-100 flex flex-col gap-2">
          <p className="text-[10px] font-semibold text-blue-700">Editar meta</p>
          <input className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-300"
            value={formMeta.descricao} onChange={e => setFormMeta(p => ({ ...p, descricao: e.target.value }))} autoFocus />
          <div className="grid grid-cols-2 gap-2">
            <select className="text-xs border border-gray-300 rounded px-2 py-1.5" value={formMeta.tipo} onChange={e => setFormMeta(p => ({ ...p, tipo: e.target.value }))}>
              <option value="recorrente">Recorrente</option>
              <option value="atingivel - projeto">Atingível - Projeto</option>
            </select>
            <label className="flex items-center gap-1 text-xs text-gray-600 cursor-pointer">
              <input type="checkbox" checked={formMeta.isChave} onChange={e => setFormMeta(p => ({ ...p, isChave: e.target.checked }))} />
              Chave 🔑
            </label>
          </div>
          {/* Datas */}
          <div className="grid grid-cols-2 gap-2">
            <div className="flex flex-col gap-0.5">
              <label className="text-[10px] text-gray-500">Início</label>
              <DatePickerComSemanas
                value={formMeta.dataInicio}
                onChange={(v: string) => setFormMeta(p => ({ ...p, dataInicio: v }))}
                placeholder="Início" />
            </div>
            <div className="flex flex-col gap-0.5">
              <label className="text-[10px] text-gray-500">Fim</label>
              <DatePickerComSemanas
                value={formMeta.dataFim}
                onChange={(v: string) => setFormMeta(p => ({ ...p, dataFim: v }))}
                placeholder="Fim" />
            </div>
          </div>
          <div className="flex gap-2 justify-end">
            <button type="button" onClick={() => setEditandoMeta(false)} className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
            <button type="button" onClick={handleSalvarMeta} disabled={!formMeta.descricao.trim() || salvandoMeta}
              className="text-xs px-3 py-1 bg-blue-500 text-white rounded disabled:opacity-50 hover:bg-blue-600">
              {salvandoMeta ? 'Salvando...' : 'Salvar'}
            </button>
          </div>
        </div>
      )}

      {/* Tabela de indicadores */}
      {indicadores.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full text-xs table-fixed">
            <colgroup>
              <col style={{ width: '45%' }} />
              <col style={{ width: '30%' }} />
              <col style={{ width: '25%' }} />
              {isAdmin && <col style={{ width: '60px' }} />}
            </colgroup>
            <thead>
              <tr className="bg-gray-50 text-gray-500 text-[10px] uppercase tracking-wide">
                <th className="px-3 py-1.5 text-left">Indicador</th>
                <th className="px-3 py-1.5 text-left">Semáforo</th>
                <th className="px-3 py-1.5 text-left">Responsável</th>
                {isAdmin && <th className="px-2 py-1.5" />}
              </tr>
            </thead>
            <tbody>
              {indicadores.map(ind => {
                const isRecorrente = meta.tipo?.toLowerCase() === 'recorrente';
                const isProjeto = meta.tipo?.toLowerCase() === 'atingivel - projeto';
                let esperadoPct: number | null = null;
                if (isProjeto && ind.profile_id) {
                  const or = objetivoResponsaveis.find(r => r.objetivo_id === meta.id && r.profile_id === ind.profile_id);
                  if (or) esperadoPct = calcularEsperadoPct(or.data_inicio, or.data_fim, or.dias_uteis);
                }
                return (
                  <LinhaIndicador key={ind.id} ind={ind} responsaveis={responsaveis}
                    isAdmin={isAdmin} currentUserId={currentUserId} onUpdate={onUpdate}
                    esperadoPct={isProjeto ? esperadoPct : undefined} />
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* + Adicionar meta filha — só gestor das metas, que escolhe o responsável */}
      {(() => {
        if (!podeCriarFilha) return null;
        if (meta.status === 'arquivado' || meta.status === 'concluido') return null;
        return (
          <div className="px-3 py-2 border-t border-gray-100">
            {adicionandoFilha ? (
              <div className="flex flex-col gap-2">
                <p className="text-[10px] font-semibold text-gray-600">Nova meta filha de: <em>{meta.descricao}</em></p>
                <input
                  className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-300"
                  placeholder="Descrição da meta filha *"
                  value={novaFilhaDesc}
                  onChange={e => setNovaFilhaDesc(e.target.value)}
                  autoFocus
                />
                <div className="flex flex-col gap-0.5">
                  <label className="text-[10px] text-gray-500">Responsável *</label>
                  <select className="w-full text-xs border border-gray-300 rounded px-2 py-1.5"
                    value={novaFilhaResp}
                    onChange={e => { setNovaFilhaResp(e.target.value); setErroFilha(null); }}>
                    {opcoesResponsavelFilha(novaFilhaResp)}
                  </select>
                  {avisoSemVinculoMae(novaFilhaResp)}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex flex-col gap-0.5">
                    <label className="text-[10px] text-gray-500">Início *</label>
                    <DatePickerComSemanas
                      value={novaFilhaInicio}
                      onChange={(v: string) => setNovaFilhaInicio(v)}
                      placeholder="Início" />
                  </div>
                  <div className="flex flex-col gap-0.5">
                    <label className="text-[10px] text-gray-500">Fim *</label>
                    <DatePickerComSemanas
                      value={novaFilhaPrazo}
                      onChange={(v: string) => setNovaFilhaPrazo(v)}
                      placeholder="Fim" />
                  </div>
                </div>
                {/* Aviso se datas da filha estão fora do período da mãe */}
                {(() => {
                  const maeFimRef = objetivoResponsaveis.find(r => r.objetivo_id === meta.id && r.data_fim)?.data_fim ?? null;
                  const maeInicioRef = objetivoResponsaveis.find(r => r.objetivo_id === meta.id && r.data_inicio)?.data_inicio ?? null;
                  const fimFora = maeFimRef && novaFilhaPrazo && novaFilhaPrazo > maeFimRef;
                  const inicioFora = maeInicioRef && novaFilhaInicio && novaFilhaInicio < maeInicioRef;
                  if (!fimFora && !inicioFora) return null;
                  return (
                    <div className="flex items-start gap-1.5 px-2 py-1.5 rounded bg-amber-50 border border-amber-300">
                      <span className="text-amber-600 text-[10px] flex-shrink-0">⚠</span>
                      <p className="text-[10px] text-amber-700">
                        {fimFora && `Fim (${formatDataSemana(novaFilhaPrazo)}) ultrapassa o prazo da meta mãe (${formatDataSemana(maeFimRef!)}). `}
                        {inicioFora && `Início (${formatDataSemana(novaFilhaInicio)}) é anterior ao início da meta mãe (${formatDataSemana(maeInicioRef!)}). `}
                        A meta filha pode ser salva assim mesmo.
                      </p>
                    </div>
                  );
                })()}
                {erroFilha && <p className="text-[10px] text-red-500">{erroFilha}</p>}
                <div className="flex gap-2 justify-end">
                  <button type="button" onClick={() => { setAdicionandoFilha(false); setNovaFilhaDesc(''); setNovaFilhaResp(''); setNovaFilhaInicio(''); setNovaFilhaPrazo(''); setErroFilha(null); }}
                    className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
                  <button type="button" onClick={() => { void handleSalvarFilha(); }} disabled={salvandoFilha}
                    className="text-xs px-3 py-1 bg-blue-500 text-white rounded disabled:opacity-50 hover:bg-blue-600">
                    {salvandoFilha ? 'Salvando...' : 'Salvar filha'}
                  </button>
                </div>
              </div>
            ) : (
              <button type="button"
                onClick={() => {
                  // Meta com um único responsável: já vem escolhido
                  setNovaFilhaResp(respsDaMeta.length === 1 ? respsDaMeta[0].profile_id : '');
                  setAdicionandoFilha(true);
                }}
                className="text-[10px] text-blue-500 hover:text-blue-700 transition-colors">
                + Adicionar meta filha
              </button>
            )}
          </div>
        );
      })()}
    </div>
  );
}

// ── Bloco 3: Agenda Macro ─────────────────────────────────────────────────────
type CelulaKey = `${string}::${number}`; // "comportamentoId::semana"

const META_CORES = [
  { bg: '#dbeafe', border: '#93c5fd', text: '#1e40af' },
  { bg: '#dcfce7', border: '#86efac', text: '#166534' },
  { bg: '#ede9fe', border: '#c4b5fd', text: '#5b21b6' },
  { bg: '#fed7aa', border: '#fb923c', text: '#9a3412' },
  { bg: '#fce7f3', border: '#f9a8d4', text: '#9d174d' },
  { bg: '#ccfbf1', border: '#5eead4', text: '#115e59' },
  { bg: '#fef9c3', border: '#fde047', text: '#92400e' },
  { bg: '#e0f2fe', border: '#7dd3fc', text: '#075985' },
];

function AgendaMacroPessoa({ pessoa, comportamentos, metas, objetivoResponsaveis, filhas, atividades, semanas, isAdmin, currentUserId, mes, areaId, onAdd, onDelete, onAddLivre }: {
  pessoa: ResponsavelItem; comportamentos: ComportamentoItem[]; metas: MetaItem[];
  objetivoResponsaveis: ObjetivoResponsavel[];
  filhas: MetaFilhaItem[];
  atividades: AgendaMacroItem[]; semanas: number[]; isAdmin: boolean; currentUserId: string | null; mes: string; areaId: string;
  onAdd: (profileId: string, acoId: string, semana: number, horas: number, objetivoId: string | null) => Promise<void>;
  onDelete: (id: string, grupoId: string | null) => Promise<void>;
  onAddLivre: (profileId: string, nome: string, semanas: number[], horasPorSemana: Record<number, number>, objetivoId: string | null) => Promise<void>;
}) {
  // Pode editar: admin pode qualquer card; usuário comum pode apenas o próprio
  const podeEditar = isAdmin || currentUserId === pessoa.profile_id;
  const [expandido,          setExpandido]          = useState(true);
  const [celAtiva,           setCelAtiva]           = useState<CelulaKey | null>(null);
  const [novaComportamentoId, setNovaComportamentoId] = useState('');
  const [novaHoras,          setNovaHoras]          = useState('1');
  const [salvando,           setSalvando]           = useState(false);
  // Popup "nova atividade livre"
  const [popupSem,           setPopupSem]           = useState<number | null>(null);
  const [novoNome,           setNovoNome]           = useState('');
  const [novoObjId,          setNovoObjId]          = useState('');
  const [novaHoras2,         setNovaHoras2]         = useState('1');
  const [salvandoNovo,       setSalvandoNovo]       = useState(false);
  // Timeline de metas: expandida ou compacta (linha única)
  const [timelineExpandida,  setTimelineExpandida]  = useState(false);
  // Recorrência
  const [novoRecorrente,     setNovoRecorrente]     = useState(false);
  const [novoSemanasChecked, setNovoSemanasChecked] = useState<Set<number>>(new Set());
  const [novoHorasPorSemana, setNovoHorasPorSemana] = useState<Record<number, string>>({});

  // Linhas = apenas comportamentos que já têm atividades (grade começa vazia)
  const comportamentosUsados = useMemo(() => {
    const ids = new Set(
      atividades
        .filter(a => a.profile_id === pessoa.profile_id && (a.tarefa_id || a.acao_id))
        .map(a => a.tarefa_id ?? a.acao_id)
    );
    return comportamentos.filter(c => ids.has(c.id));
  }, [atividades, comportamentos, pessoa.profile_id]);

  // Itens livres (descricao_livre, sem tarefa/acao) — agrupados por descrição
  const atividadesLivres = useMemo(() =>
    atividades.filter(a => a.profile_id === pessoa.profile_id && !a.tarefa_id && !a.acao_id && a.descricao_livre),
  [atividades, pessoa.profile_id]);

  const atividadesLivresAgrupadas = useMemo(() => {
    const map = new Map<string, AgendaMacroItem[]>();
    atividadesLivres.forEach(a => {
      const key = a.descricao_livre ?? '';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(a);
    });
    return [...map.entries()].map(([desc, items]) => ({ desc, items }));
  }, [atividadesLivres]);

  // Mapa: "acoId::semana" → atividade
  const mapaAtiv = useMemo(() => {
    const m = new Map<string, AgendaMacroItem>();
    atividades.filter(a => a.profile_id === pessoa.profile_id && (a.tarefa_id || a.acao_id)).forEach(a => {
      const s = a.semana_ano_inicio ?? 0;
      m.set(`${a.tarefa_id ?? a.acao_id}::${s}`, a);
    });
    return m;
  }, [atividades, pessoa.profile_id]);

  const totalHoras = useMemo(() =>
    atividades.filter(a => a.profile_id === pessoa.profile_id)
      .reduce((s, a) => s + (a.tempo_estimado_horas ?? 0), 0),
  [atividades, pessoa.profile_id]);

  // Metas que essa pessoa assumiu (via objetivo_responsaveis) — usado no grid
  const metasAssumidas = useMemo(() => {
    const ids = new Set(
      objetivoResponsaveis
        .filter(r => r.profile_id === pessoa.profile_id)
        .map(r => r.objetivo_id)
    );
    return metas.filter(m => ids.has(m.id));
  }, [metas, objetivoResponsaveis, pessoa.profile_id]);

  // Todas as Metas Mãe da área (para o dropdown de vincular atividade) — excluindo arquivadas
  const todasMetasMae = useMemo(() =>
    metas.filter(m => m.status !== 'arquivado'),
  [metas]);
  // Metas Filha desta pessoa (filhas onde é responsável) — excluindo arquivadas
  const minhasFilhas = useMemo(() =>
    filhas.filter(f => f.profile_id === pessoa.profile_id && f.status !== 'arquivado'),
  [filhas, pessoa.profile_id]);

  const corDeMeta = useMemo(() => {
    const m = new Map<string, typeof META_CORES[0]>();
    metas.forEach((meta, i) => { m.set(meta.id, META_CORES[i % META_CORES.length]); });
    // filhas herdam a cor da meta mãe
    filhas.forEach(f => {
      const corPai = f.objetivo_pai_id ? m.get(f.objetivo_pai_id) : undefined;
      if (corPai) m.set(f.id, corPai);
    });
    return m;
  }, [metas, filhas]);

  const metasUsadasNaGrade = useMemo(() => {
    const ids = new Set(
      atividades
        .filter(a => a.profile_id === pessoa.profile_id && a.objetivo_id)
        .map(a => {
          const objId = a.objetivo_id as string;
          // Se o objetivo é uma filha, resolve para a meta mãe
          const filha = filhas.find(f => f.id === objId);
          return filha?.objetivo_pai_id ?? objId;
        })
    );
    return metas.filter(m => ids.has(m.id));
  }, [atividades, metas, filhas, pessoa.profile_id]);

  const handleAdd = async () => {
    if (!novaComportamentoId || !celAtiva) return;
    const semana = parseInt(celAtiva.split('::')[1], 10);
    setSalvando(true);
    try { await onAdd(pessoa.profile_id, novaComportamentoId, semana, parseFloat(novaHoras) || 1, null); setCelAtiva(null); }
    finally { setSalvando(false); }
  };

  const linhas = comportamentosUsados;

  const handleAddLivre = async (sem: number) => {
    if (!novoNome.trim()) return;
    setSalvandoNovo(true);
    try {
      const semanasFinal = novoRecorrente
        ? semanas.filter(s => novoSemanasChecked.has(s))
        : [sem];
      if (semanasFinal.length === 0) return;
      const horasMap: Record<number, number> = {};
      semanasFinal.forEach(s => {
        horasMap[s] = parseFloat(novoHorasPorSemana[s] ?? novaHoras2) || 1;
      });
      await onAddLivre(pessoa.profile_id, novoNome.trim(), semanasFinal, horasMap, novoObjId || null);
      setPopupSem(null);
      setNovoNome(''); setNovoObjId(''); setNovaHoras2('1');
      setNovoRecorrente(false); setNovoSemanasChecked(new Set()); setNovoHorasPorSemana({});
    } finally { setSalvandoNovo(false); }
  };

  const resetPopup = () => {
    setNovoNome(''); setNovoObjId(''); setNovaHoras2('1');
    setNovoRecorrente(false); setNovoSemanasChecked(new Set()); setNovoHorasPorSemana({});
  };
  const abrirPopup = (sem: number) => { setPopupSem(sem); resetPopup(); };
  const fecharPopup = () => { setPopupSem(null); resetPopup(); };

  return (
    <>
    {/* Modal popup nova atividade livre */}
    {popupSem !== null && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40"
        onClick={fecharPopup}>
        <div className="bg-white rounded-xl shadow-xl w-[520px] flex flex-col max-h-[90vh] overflow-hidden"
          onClick={e => e.stopPropagation()}>
          {/* Cabeçalho fixo */}
          <div className="px-6 pt-5 pb-3 border-b border-gray-100">
            <h3 className="text-sm font-semibold text-gray-800">Nova atividade — S{popupSem}</h3>
          </div>

          {/* Corpo com scroll */}
          <div className="px-6 py-4 overflow-y-auto flex flex-col gap-4">
            {/* Descrição */}
            <div>
              <label className="text-[10px] text-gray-500 mb-1 block">O que será feito?</label>
              <textarea autoFocus rows={4}
                className="w-full text-xs border border-gray-300 rounded-lg px-3 py-2 focus:outline-none focus:ring-2 focus:ring-blue-300 resize-none"
                placeholder="Descreva seus comportamentos e atividades para atingir as metas de sua área"
                value={novoNome} onChange={e => setNovoNome(e.target.value)}
                onKeyDown={e => { if (e.key === 'Escape') fecharPopup(); }}
              />
            </div>

            {/* Meta vinculada */}
            <div>
              <label className="text-[10px] text-gray-500 mb-1 block">Meta vinculada</label>
              <select className="w-full text-xs border border-gray-300 rounded-lg px-3 py-2"
                value={novoObjId} onChange={e => setNovoObjId(e.target.value)}>
                <option value="">— opcional —</option>
                {todasMetasMae.map(mae => {
                  const filhasDaMae = minhasFilhas.filter(f => f.objetivo_pai_id === mae.id);
                  return [
                    <option key={mae.id} value={mae.id}>📌 {mae.descricao}</option>,
                    ...filhasDaMae.map(f => (
                      <option key={f.id} value={f.id}>&nbsp;&nbsp;↳ {f.descricao}</option>
                    ))
                  ];
                })}
              </select>
            </div>

            {/* Horas padrão — visível apenas quando não recorrente */}
            {!novoRecorrente && (
              <div>
                <label className="text-[10px] text-gray-500 mb-1 block">Horas Estimadas Semanais</label>
                <input type="number" min="0.5" step="0.5"
                  className="w-24 text-xs border border-gray-300 rounded-lg px-3 py-2"
                  value={novaHoras2} onChange={e => setNovaHoras2(e.target.value)} />
              </div>
            )}

            {/* Divisor */}
            <div className="border-t border-gray-100" />

            {/* Toggle recorrente */}
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="text-xs font-medium text-gray-700">Repetir nas demais semanas?</span>
                  <span className="text-[10px] font-semibold text-blue-600 bg-blue-50 rounded px-1.5 py-0.5">NOVO</span>
                </div>
                <p className="text-[11px] text-gray-400 mt-0.5">
                  {novoRecorrente
                    ? `${semanas.filter(s => novoSemanasChecked.has(s)).length} semana(s) — ${
                        +(semanas.filter(s => novoSemanasChecked.has(s))
                          .reduce((acc, s) => acc + (parseFloat(novoHorasPorSemana[s] ?? novaHoras2) || 0), 0)
                          .toFixed(1))
                      }h no total`
                    : `Apenas S${popupSem}`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  const ativo = !novoRecorrente;
                  setNovoRecorrente(ativo);
                  if (ativo) {
                    setNovoSemanasChecked(new Set(semanas));
                    const init: Record<number, string> = {};
                    semanas.forEach(s => { init[s] = novaHoras2; });
                    setNovoHorasPorSemana(init);
                  } else {
                    setNovoSemanasChecked(new Set());
                    setNovoHorasPorSemana({});
                  }
                }}
                className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus:outline-none ${novoRecorrente ? 'bg-blue-500' : 'bg-gray-200'}`}
                role="switch"
                aria-checked={novoRecorrente}
              >
                <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white shadow transition-transform ${novoRecorrente ? 'translate-x-[18px]' : 'translate-x-0.5'}`} />
              </button>
            </div>

            {/* Seletor de semanas com horas individuais */}
            {novoRecorrente && (
              <div className="flex flex-col gap-1.5">
                {/* Cabeçalho colunas */}
                <div className="grid grid-cols-[28px_48px_1fr_72px] gap-2 px-2">
                  <div />
                  <span className="text-[10px] text-gray-400 text-center">Semana</span>
                  <div />
                  <span className="text-[10px] text-gray-400 text-center">Horas</span>
                </div>

                {semanas.map(s => {
                  const isLocked = s === popupSem;
                  const checked = novoSemanasChecked.has(s);
                  const hrs = novoHorasPorSemana[s] ?? novaHoras2;
                  return (
                    <div key={s}
                      className={`grid grid-cols-[28px_48px_1fr_72px] items-center gap-2 px-2 py-1.5 rounded-lg border transition-all ${
                        checked ? 'border-blue-200 bg-blue-50/40' : 'border-gray-100 opacity-50'
                      }`}
                    >
                      {/* Checkbox */}
                      <div className="flex justify-center">
                        <input type="checkbox"
                          checked={checked}
                          disabled={isLocked}
                          onChange={() => {
                            if (isLocked) return;
                            setNovoSemanasChecked(prev => {
                              const next = new Set(prev);
                              if (next.has(s)) next.delete(s); else next.add(s);
                              return next;
                            });
                          }}
                          className="w-3.5 h-3.5 rounded text-blue-500 disabled:cursor-default"
                        />
                      </div>
                      {/* Badge semana */}
                      <span className={`text-xs text-center font-${checked ? 'semibold' : 'normal'} ${checked ? 'text-blue-600' : 'text-gray-400'}`}>
                        S{s}
                      </span>
                      {/* Label */}
                      <span className="text-[11px] text-gray-400">
                        {isLocked ? 'semana de origem' : 'incluída'}
                      </span>
                      {/* Input horas */}
                      <input type="number" min="0.5" step="0.5"
                        value={hrs}
                        disabled={!checked}
                        onChange={e => setNovoHorasPorSemana(prev => ({ ...prev, [s]: e.target.value }))}
                        className="w-full text-xs text-center border border-gray-300 rounded-md px-1 py-1 disabled:bg-gray-50 disabled:text-gray-300"
                      />
                    </div>
                  );
                })}

                {/* Total */}
                <div className="flex justify-end items-center gap-2 px-2 pt-1">
                  <span className="text-[11px] text-gray-400">Total estimado:</span>
                  <span className="text-xs font-semibold text-gray-700">
                    {+(semanas
                      .filter(s => novoSemanasChecked.has(s))
                      .reduce((acc, s) => acc + (parseFloat(novoHorasPorSemana[s] ?? novaHoras2) || 0), 0)
                      .toFixed(1))}h
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Rodapé fixo */}
          <div className="px-6 py-4 border-t border-gray-100 flex gap-2 justify-end">
            <button type="button" onClick={fecharPopup}
              className="text-xs px-3 py-1.5 text-gray-500 hover:text-gray-700">Cancelar</button>
            <button type="button"
              disabled={!novoNome.trim() || salvandoNovo || (novoRecorrente && semanas.filter(s => novoSemanasChecked.has(s)).length === 0)}
              onClick={() => void handleAddLivre(popupSem)}
              className="text-xs px-4 py-1.5 bg-[var(--moni-navy-800,#0C2633)] text-white rounded-lg hover:opacity-90 disabled:opacity-50 transition-opacity">
              {salvandoNovo
                ? 'Salvando…'
                : novoRecorrente
                  ? `Adicionar em ${semanas.filter(s => novoSemanasChecked.has(s)).length} semana(s)`
                  : 'Adicionar'}
            </button>
          </div>
        </div>
      </div>
    )}
    <div className="bg-white border border-gray-200 rounded-xl shadow-sm overflow-hidden">
      {/* Header da pessoa */}
      <button type="button" onClick={() => setExpandido(v => !v)}
        className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-gray-50 transition-colors border-b border-gray-100">
        <div className="w-7 h-7 rounded-full bg-blue-100 text-blue-700 flex items-center justify-center text-xs font-bold flex-shrink-0">
          {pessoa.nome.charAt(0).toUpperCase()}
        </div>
        <span className="text-sm font-medium text-gray-700 flex-1">{pessoa.nome}</span>
        {totalHoras > 0 && <span className="text-xs text-gray-400">{totalHoras}h est.</span>}
        <span className="text-gray-400 text-xs">{expandido ? '▲' : '▼'}</span>
      </button>

      {expandido && (
        <>
        <div className="overflow-x-auto">
          {/* ── Faixa mini-Gantt: Metas do período ── */}
          {(() => {
            // ── Constantes de proporção ────────────────────────────────────────────
            const MIN_LBWT = 180;
            const MIN_CLWT = 140;
            const MIN_TOTAL = MIN_LBWT + semanas.length * MIN_CLWT;
            // Posicionamento percentual — sincronizado com a tabela w-full
            const lbwPct = (MIN_LBWT / MIN_TOTAL) * 100;
            const clwPct = (MIN_CLWT / MIN_TOTAL) * 100;
            const colXPct = (idx: number) => lbwPct + idx * clwPct;

            const BAR_H = 18, BAR_GAP = 5, BAR_Y = 8;
            const filhasPessoa = filhas.filter(f => f.profile_id === pessoa.profile_id && f.status !== 'arquivado');
            const metasPessoa  = metasAssumidas;
            if (filhasPessoa.length === 0 && metasPessoa.length === 0) return null;

            // Altura: compacta = pills de metas mãe; expandida = barras filhas + pinos
            const stripH = timelineExpandida
              ? BAR_Y + Math.max(filhasPessoa.length, 1) * (BAR_H + BAR_GAP) + 24
              : 44;

            // Helper: posição percentual de cada barra das filhas
            const barProps = (filha: typeof filhasPessoa[0], fIdx: number) => {
              const cor = corDeMeta.get(filha.objetivo_pai_id ?? filha.id);
              if (!cor) return null;
              const semIni  = filha.data_inicio ? isoWeek(new Date(filha.data_inicio + 'T12:00:00')) : -1;
              const semFimV = filha.data_fim    ? isoWeek(new Date(filha.data_fim    + 'T12:00:00')) : -1;
              const startIdx = semanas.indexOf(semIni);
              const endIdx   = semanas.indexOf(semFimV);

              const isBeforeRange = semFimV > 0 && semFimV < semanas[0];
              const isAfterRange  = semIni  > 0 && semIni  > semanas[semanas.length - 1];

              let xPct: number, wPct: number;
              if (isBeforeRange) {
                xPct = lbwPct + 0.3; wPct = clwPct * 0.6;
              } else if (isAfterRange) {
                xPct = colXPct(semanas.length - 1) + clwPct * 0.35; wPct = clwPct * 0.6;
              } else {
                const si = startIdx >= 0 ? startIdx : 0;
                const ei = endIdx   >= 0 ? endIdx   : semanas.length - 1;
                xPct = colXPct(si) + clwPct * 0.07;
                wPct = (ei - si + 1) * clwPct - clwPct * 0.14;
              }

              return {
                cor, xPct, wPct,
                y: BAR_Y + fIdx * (BAR_H + BAR_GAP),
                isEdge: isBeforeRange || isAfterRange,
                prefix: isBeforeRange ? '◁ ' : isAfterRange ? '▷ ' : '',
                tooltip: `${filha.descricao}: ${formatarDataCurta(filha.data_inicio) || '?'} – ${formatarDataCurta(filha.data_fim) || '?'}`,
              };
            };

            return (
              <div style={{ position: 'relative', width: '100%', minWidth: MIN_TOTAL,
                height: stripH, borderBottom: '1px solid #e5e7eb', background: '#fff',
                overflow: 'hidden' }}>

                {/* Label sticky + botão expandir/recolher */}
                <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${lbwPct}%`,
                  borderRight: '0.5px solid #e5e7eb', display: 'flex', alignItems: 'center',
                  justifyContent: 'space-between', padding: '0 8px 0 12px', background: '#fff', zIndex: 2 }}>
                  <span style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.1em',
                    textTransform: 'uppercase', color: '#9ca3af' }}>Metas do período</span>
                  <button
                    type="button"
                    onClick={() => setTimelineExpandida(v => !v)}
                    title={timelineExpandida ? 'Recolher' : 'Expandir metas'}
                    style={{
                      display: 'flex', alignItems: 'center', gap: 3,
                      fontSize: 9, fontWeight: 600,
                      color: timelineExpandida ? '#0C2633' : '#6b7280',
                      background: timelineExpandida ? '#e8eef2' : '#f3f4f6',
                      border: '0.5px solid ' + (timelineExpandida ? '#b6c7d1' : '#e5e7eb'),
                      borderRadius: 5, cursor: 'pointer',
                      padding: '3px 7px', lineHeight: 1, flexShrink: 0,
                      transition: 'all 0.15s',
                    }}>
                    <span style={{ fontSize: 10 }}>{timelineExpandida ? '▲' : '▼'}</span>
                    {timelineExpandida ? 'Recolher' : 'Expandir'}
                  </button>
                </div>

                {/* Separadores de coluna */}
                {semanas.map((_, idx) => (
                  <div key={idx} style={{ position: 'absolute', left: `${colXPct(idx)}%`, top: 0, bottom: 0,
                    width: `${clwPct}%`, borderLeft: '0.5px solid #f3f4f6' }} />
                ))}

                {/* ── MODO COMPACTO: pills nomeadas por Meta Mãe ── */}
                {!timelineExpandida && (() => {
                  // Rastrear quantas pills já foram colocadas em cada coluna (para evitar sobreposição)
                  const contagemPorCol: Record<number, number> = {};
                  return metasPessoa.map(meta => {
                    const respComDatas = objetivoResponsaveis.find(r => r.objetivo_id === meta.id && r.data_fim);
                    const dataFimStr = respComDatas?.data_fim ?? meta.data_fim;
                    if (!dataFimStr) return null;
                    const cor = corDeMeta.get(meta.id);
                    if (!cor) return null;
                    const semFim = isoWeek(new Date(dataFimStr + 'T12:00:00'));
                    const idx = semanas.indexOf(semFim);
                    const isBeforePin = semFim < semanas[0];
                    const isAfterPin  = semFim > semanas[semanas.length - 1];
                    const colKey = isBeforePin ? -1 : isAfterPin ? semanas.length : idx;
                    const stackPos = contagemPorCol[colKey] ?? 0;
                    contagemPorCol[colKey] = stackPos + 1;

                    // Posição X: centro-direito da coluna de prazo
                    const xPct = isBeforePin
                      ? lbwPct + 0.5
                      : isAfterPin
                        ? colXPct(semanas.length - 1) + clwPct * 0.1
                        : colXPct(idx) + clwPct * 0.08;
                    const topPx = 5 + stackPos * 18; // offset vertical para metas no mesmo prazo

                    const descAbrev = meta.descricao.length > 22
                      ? meta.descricao.slice(0, 20) + '…'
                      : meta.descricao;

                    return (
                      <div key={meta.id}
                        title={`${meta.descricao} · prazo ${formatarDataCurta(dataFimStr)}`}
                        style={{ position: 'absolute', left: `${xPct}%`, top: topPx,
                          display: 'flex', alignItems: 'center', gap: 4,
                          background: cor.bg, border: `0.5px solid ${cor.border}`,
                          borderLeft: `3px solid ${cor.border}`, borderRadius: '0 4px 4px 0',
                          padding: '2px 6px 2px 4px', maxWidth: `${clwPct * 1.6}%`,
                          opacity: (isBeforePin || isAfterPin) ? 0.6 : 1,
                          cursor: (isBeforePin || isAfterPin) ? 'help' : 'default',
                          overflow: 'hidden', whiteSpace: 'nowrap' }}>
                        <span style={{ fontSize: 9, fontWeight: 600, color: cor.text,
                          overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>
                          {isBeforePin ? '◁ ' : isAfterPin ? '▷ ' : ''}{descAbrev}
                        </span>
                        <span style={{ fontSize: 9, fontWeight: 700, color: cor.border,
                          flexShrink: 0, marginLeft: 2 }}>
                          {formatarDataCurta(dataFimStr)}
                        </span>
                      </div>
                    );
                  });
                })()}

                {/* ── MODO EXPANDIDO: barras filhas ── */}
                {timelineExpandida && filhasPessoa.map((filha, fIdx) => {
                  const bp = barProps(filha, fIdx);
                  if (!bp) return null;
                  const { cor, xPct, wPct, y, isEdge, prefix, tooltip } = bp;
                  return (
                    <div key={filha.id} title={tooltip}
                      style={{ position: 'absolute', left: `${xPct}%`, top: y, width: `${wPct}%`, height: BAR_H,
                        background: cor.bg, border: `0.5px solid ${cor.border}`,
                        borderLeft: `2px solid ${cor.border}`, borderRadius: '0 4px 4px 0',
                        display: 'flex', alignItems: 'center', padding: '0 7px', gap: 4,
                        overflow: 'hidden', opacity: isEdge ? 0.65 : 1,
                        cursor: isEdge ? 'help' : 'default' }}>
                      <span style={{ fontSize: 10, fontWeight: 600, color: cor.text,
                        whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>
                        {prefix}{filha.descricao}
                      </span>
                      {!isEdge && (
                        <span style={{ fontSize: 8, color: cor.text, opacity: 0.7, flexShrink: 0 }}>
                          {formatarDataCurta(filha.data_inicio)} – {formatarDataCurta(filha.data_fim)}
                        </span>
                      )}
                    </div>
                  );
                })}

                {/* ── MODO EXPANDIDO: marcos de entrega das Metas Mãe ── */}
                {timelineExpandida && metasPessoa.map((meta, mIdx) => {
                  const respComDatas = objetivoResponsaveis.find(r => r.objetivo_id === meta.id && r.data_fim);
                  const dataFimStr = respComDatas?.data_fim ?? meta.data_fim;
                  if (!dataFimStr) return null;
                  const cor = corDeMeta.get(meta.id);
                  if (!cor) return null;
                  const semFimMeta = isoWeek(new Date(dataFimStr + 'T12:00:00'));
                  const idx = semanas.indexOf(semFimMeta);
                  const isBeforePin = semFimMeta < semanas[0];
                  const isAfterPin  = semFimMeta > semanas[semanas.length - 1];
                  const pinOpacity = (isBeforePin || isAfterPin) ? 0.55 : 1;
                  const pinLeftPct = isBeforePin
                    ? lbwPct + 1
                    : isAfterPin
                      ? colXPct(semanas.length - 1) + clwPct - 2
                      : colXPct(idx) + clwPct - 2;
                  const pinTitle = `${meta.descricao}: prazo ${formatarDataCurta(dataFimStr)}`;
                  // Labels empilhadas: cada meta sobe 34px para não sobrepor quando compartilham a mesma coluna
                  const labelBottom = 4 + mIdx * 34;

                  return (
                    <div key={meta.id} title={pinTitle}
                      style={{ position: 'absolute', left: `${pinLeftPct}%`, top: 0, bottom: 0, width: 0,
                        opacity: pinOpacity, cursor: (isBeforePin || isAfterPin) ? 'help' : 'default' }}>

                      {/* Linha vertical — marco de entrega */}
                      <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0,
                        width: 2, background: cor.border }} />

                      {/* Losango no topo — símbolo de milestone */}
                      <div style={{ position: 'absolute', left: -7, top: 3,
                        width: 14, height: 14, background: cor.border,
                        transform: 'rotate(45deg)', borderRadius: 2,
                        boxShadow: `0 0 0 2px #fff` }} />

                      {/* Labels à ESQUERDA do marco — sem vazar à direita */}
                      <div style={{ position: 'absolute', left: 4, bottom: labelBottom,
                        transform: 'translateX(-100%)',
                        display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                        {/* Nome da meta (truncado) */}
                        <div style={{ fontSize: 8, fontWeight: 600, color: cor.text,
                          maxWidth: 100, overflow: 'hidden', textOverflow: 'ellipsis',
                          whiteSpace: 'nowrap', textAlign: 'right' }}>
                          {meta.descricao}
                        </div>
                        {/* Badge de data */}
                        <div style={{ fontSize: 9, fontWeight: 700, color: '#fff',
                          background: cor.border, borderRadius: 3, padding: '1px 5px',
                          whiteSpace: 'nowrap' }}>
                          {isBeforePin ? '◁' : isAfterPin ? '▷' : formatarDataCurta(dataFimStr)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
          <table className="w-full text-xs" style={{ minWidth: `${180 + semanas.length * 140}px` }}>
            <colgroup>
              <col style={{ width: `${(180 / (180 + semanas.length * 140)) * 100}%` }} />
              {semanas.map(s => <col key={s} style={{ width: `${(140 / (180 + semanas.length * 140)) * 100}%` }} />)}
            </colgroup>
            <thead>
              <tr className="bg-gray-50 border-b border-gray-100 text-[10px] text-gray-500 uppercase tracking-wide">
                <th className="sticky left-0 bg-gray-50 z-10 px-3 py-2 text-left border-r border-gray-100">
                  Comportamento
                </th>
                {semanas.map(s => {
                  const year = parseInt(mes.split('-')[0], 10);
                  const seg = segundaUtcIsoWeekStart(year, s);
                  let rangeLabel = '';
                  if (seg) {
                    const dom = new Date(seg); dom.setUTCDate(seg.getUTCDate() + 6);
                    const fmt = (d: Date) => `${String(d.getUTCDate()).padStart(2,'0')}/${String(d.getUTCMonth()+1).padStart(2,'0')}`;
                    rangeLabel = `${fmt(seg)} – ${fmt(dom)}`;
                  }
                  return (
                    <th key={s} className="px-3 py-2 text-center">
                      <div className="font-semibold">S{s}</div>
                      {rangeLabel && <div className="text-[9px] text-gray-400 normal-case tracking-normal font-normal">{rangeLabel}</div>}
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody>
              {linhas.map(comportamento => (
                <tr key={comportamento.id} className="border-b border-gray-100 hover:bg-gray-50/50">
                  <td className="sticky left-0 bg-white z-10 px-3 py-2 text-gray-700 border-r border-gray-100 font-medium max-w-[180px]"
                    title={comportamento.nome}>
                    <span className="block truncate">{comportamento.nome}</span>
                  </td>
                  {semanas.map(sem => {
                    const key = `${comportamento.id}::${sem}` as CelulaKey;
                    const atv = mapaAtiv.get(`${comportamento.id}::${sem}`);
                    if (atv) {
                      const cor = atv.objetivo_id ? corDeMeta.get(atv.objetivo_id) : undefined;
                      return (
                        <td key={sem} className="px-2 py-1.5 text-center"
                          style={cor ? { backgroundColor: cor.bg } : undefined}>
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="font-medium"
                              style={cor ? { color: cor.text } : { color: '#374151' }}>
                              {atv.tempo_estimado_horas ? `${atv.tempo_estimado_horas}h` : '—'}
                            </span>
                            {podeEditar && (
                              <button type="button" onClick={() => onDelete(atv.id, atv.recorrencia_grupo_id ?? null)}
                                className="text-red-400 hover:text-red-600 text-[10px]">✕</button>
                            )}
                          </div>
                        </td>
                      );
                    }
                    if (podeEditar) {
                      return (
                        <td key={sem} className="px-2 py-1.5 text-center">
                          {celAtiva === key ? (
                            <div className="flex flex-col gap-1">
                              <input type="number" min="0.5" step="0.5"
                                className="w-14 mx-auto text-center text-xs border border-blue-300 rounded px-1 py-0.5"
                                value={novaHoras} onChange={e => setNovaHoras(e.target.value)}
                                placeholder="h" autoFocus />
                              <div className="flex gap-1 justify-center">
                                <button type="button" onClick={handleAdd} disabled={salvando}
                                  className="text-[10px] text-blue-600 hover:underline disabled:opacity-50">
                                  {salvando ? '…' : 'OK'}
                                </button>
                                <button type="button" onClick={() => setCelAtiva(null)}
                                  className="text-[10px] text-gray-400">✕</button>
                              </div>
                            </div>
                          ) : (
                            <button type="button" onClick={() => { setNovaComportamentoId(comportamento.id); setCelAtiva(key); }}
                              className="text-gray-300 hover:text-blue-500 text-lg transition-colors">+</button>
                          )}
                        </td>
                      );
                    }
                    return <td key={sem} className="px-2 py-1.5 text-center text-gray-200">—</td>;
                  })}
                </tr>
              ))}

              {/* Linha vazia se grade está vazia */}
              {linhas.length === 0 && atividadesLivres.length === 0 && (
                <tr>
                  <td colSpan={semanas.length + 1} className="px-3 py-4 text-center text-xs text-gray-400">
                    Nenhum comportamento planejado ainda.
                  </td>
                </tr>
              )}

              {/* Atividades livres — agrupadas por descrição (1 linha por descrição única) */}
              {atividadesLivresAgrupadas.map(({ desc, items }) => {
                const isRecorrente = items.some(a => a.recorrente);
                return (
                <tr key={desc} className="border-b border-gray-100 hover:bg-gray-50/50">
                  <td className="sticky left-0 bg-white z-10 px-3 py-2 text-gray-600 border-r border-gray-100 text-[12px] italic max-w-[180px]"
                    title={desc}>
                    <span className="flex items-center gap-1 truncate">
                      {isRecorrente && (
                        <span className="text-blue-500 text-[11px] flex-shrink-0" title="Atividade recorrente">↻</span>
                      )}
                      <span className="truncate">{desc}</span>
                    </span>
                  </td>
                  {semanas.map(sem => {
                    const atv = items.find(a => (a.semana_ano_inicio ?? 0) === sem);
                    if (atv) {
                      const cor = atv.objetivo_id ? corDeMeta.get(atv.objetivo_id) : undefined;
                      return (
                        <td key={sem} className="px-2 py-1.5 text-center"
                          style={cor ? { backgroundColor: cor.bg } : undefined}>
                          <div className="flex flex-col items-center gap-0.5">
                            <span className="font-medium"
                              style={cor ? { color: cor.text } : { color: '#374151' }}>
                              {atv.tempo_estimado_horas ? `${atv.tempo_estimado_horas}h` : '—'}
                            </span>
                            {podeEditar && (
                              <button type="button" onClick={() => onDelete(atv.id, atv.recorrencia_grupo_id ?? null)}
                                className="text-red-400 hover:text-red-600 text-[10px]">✕</button>
                            )}
                          </div>
                        </td>
                      );
                    }
                    return <td key={sem} className="px-2 py-1.5 text-center text-gray-200">—</td>;
                  })}
                </tr>
              ); })}

              {podeEditar && (
                <tr>
                  <td className="sticky left-0 bg-white z-10 px-3 py-2 text-gray-400 border-r border-gray-100 text-[11px] italic">
                    + nova atividade
                  </td>
                  {semanas.map(sem => (
                    <td key={sem} className="px-2 py-1.5 text-center">
                      <button type="button" onClick={() => abrirPopup(sem)}
                        className="text-gray-300 hover:text-blue-500 text-xl transition-colors leading-none">+</button>
                    </td>
                  ))}
                </tr>
              )}

              {/* Meta Mãe e Filhas Previstas movidas para a faixa mini-Gantt acima da tabela */}
            </tbody>
          </table>
        </div>

        {/* Legenda de cores por meta */}
        {metasUsadasNaGrade.length > 0 && (
          <div className="px-3 py-2 border-t border-gray-100 flex flex-wrap gap-3">
            {metasUsadasNaGrade.map(m => {
              const cor = corDeMeta.get(m.id);
              return (
                <span key={m.id} className="flex items-center gap-1 text-[10px]">
                  <span className="w-3 h-3 rounded-sm flex-shrink-0 inline-block"
                    style={{ backgroundColor: cor?.bg, border: `1px solid ${cor?.border}` }} />
                  <span style={{ color: cor?.text }}>{m.descricao}</span>
                </span>
              );
            })}
          </div>
        )}

        </>
      )}
    </div>
    </>
  );
}

// ── Formulário de nova meta ───────────────────────────────────────────────────
// Faixas do indicador automático de Projeto: <30% vm, 30-59% am, 60-74% vc, >=75% ve
const FAIXAS_PROJETO = {
  escala_tipo: 'percentual',
  escala_custom_id: null,
  faixas: [
    { cor: '#1e7a3a', limite: '75', comparacao: 'gte' },
    { cor: '#52b36f', limite: '60', comparacao: 'gte' },
    { cor: '#f2c94c', limite: '30', comparacao: 'gte' },
    { cor: '#d24141', limite: '0',  comparacao: 'gte' },
  ],
};

function FormNovaMeta({ areaId, responsaveis, onSalvo, mes }: {
  areaId: string; responsaveis: ResponsavelItem[]; onSalvo: () => void; mes: string;
}) {
  const supabase = useMemo(() => createClient(), []);
  const [aberto,   setAberto]   = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erroForm, setErroForm] = useState('');
  // Tipos disponíveis: apenas Atingível - Projeto e Recorrente
  const [form, setForm] = useState({
    descricao: '',
    tipo: 'recorrente',
    respId: '',
    isChave: false,
    inicio: '',
    fim: '',
  });
  const set = (k: string, v: string) => { setForm(p => ({ ...p, [k]: v })); setErroForm(''); };
  // Responsável escolhido em meta Projeto: o período é obrigatório (mesma regra do antigo "Assumir")
  const pedePeriodo = Boolean(form.respId) && form.tipo === 'atingivel - projeto';

  const handleSalvar = async () => {
    if (!form.descricao.trim()) { setErroForm('Informe a descrição da meta.'); return; }
    if (pedePeriodo) {
      if (!form.inicio || !form.fim) { setErroForm('Informe início e entrega do projeto para o responsável escolhido.'); return; }
      if (form.fim < form.inicio) { setErroForm('A data de entrega deve ser igual ou posterior ao início.'); return; }
    }
    setSalvando(true);
    try {
      const { data: ins, error: e } = await supabase.from('objetivos')
        .insert({
          area_id: areaId,
          descricao: form.descricao.trim(),
          tipo: form.tipo,
          profile_id: form.respId || null,
          status: 'ativo',
          mes,
          data_inicio: null,
          data_fim: null,
          is_chave: form.isChave,
        })
        .select('id').single();
      if (e) { console.error('[NovaMeta]', e); setErroForm(e.message); return; }
      const metaId = (ins as { id: string }).id;
      LOG({ modulo: 'Planejamento', entidade: 'objetivos', entidade_id: metaId,
        operacao: 'INSERT', descricao: `Nova meta no Plano Boné Day: ${form.descricao}` });
      // O responsável escolhido já fica vinculado à meta (é o vínculo que TO DO & Planning lê)
      if (form.respId) {
        let periodo: { data_inicio: string; data_fim: string; dias_uteis: number | null } | null = null;
        if (pedePeriodo) {
          const { data: dias } = await supabase.rpc('calcular_dias_uteis', { data_inicio: form.inicio, data_fim: form.fim });
          periodo = { data_inicio: form.inicio, data_fim: form.fim, dias_uteis: typeof dias === 'number' ? dias : null };
        }
        const { error: eResp } = await supabase.from('objetivo_responsaveis')
          .insert({ objetivo_id: metaId, profile_id: form.respId, ...(periodo ?? {}) });
        if (eResp) {
          console.error('[NovaMeta] responsável', eResp);
          alert(`A meta foi criada, mas não foi possível definir o responsável: ${msgErroResponsavel(eResp)}.`);
        }
      }
      setForm({ descricao: '', tipo: 'recorrente', respId: '', isChave: false, inicio: '', fim: '' });
      setAberto(false); onSalvo();
    } finally { setSalvando(false); }
  };

  if (!aberto) {
    return (
      <button type="button" onClick={() => setAberto(true)}
        className="w-full text-xs text-gray-400 hover:text-blue-600 border border-dashed border-gray-300 hover:border-blue-300 rounded-lg py-2 transition-colors">
        + Adicionar meta
      </button>
    );
  }
  return (
    <div className="bg-white border border-gray-200 rounded-lg p-3 shadow-sm flex flex-col gap-2">
      <p className="text-xs font-medium text-gray-700">Nova meta</p>
      <input className="w-full text-xs border border-gray-300 rounded px-2 py-1.5 focus:outline-none focus:ring-1 focus:ring-blue-300"
        placeholder="Descrição *" value={form.descricao} onChange={e => set('descricao', e.target.value)} autoFocus />
      {/* Tipo + Responsável */}
      <div className="grid grid-cols-2 gap-2">
        <select className="text-xs border border-gray-300 rounded px-2 py-1.5" value={form.tipo} onChange={e => set('tipo', e.target.value)}>
          <option value="recorrente">Recorrente</option>
          <option value="atingivel - projeto">Atingível - Projeto</option>
        </select>
        {responsaveis.length > 0 && (
          <select className="text-xs border border-gray-300 rounded px-2 py-1.5" value={form.respId} onChange={e => set('respId', e.target.value)}>
            <option value="">— Responsável —</option>
            {responsaveis.map(r => <option key={r.profile_id} value={r.profile_id}>{r.nome}</option>)}
          </select>
        )}
      </div>
      {/* Período do projeto: pedido quando já há responsável escolhido */}
      {pedePeriodo && (
        <div className="grid grid-cols-2 gap-2">
          <div className="flex flex-col gap-0.5">
            <label className="text-[10px] text-gray-500">Início *</label>
            <input type="date" className="text-xs border border-gray-300 rounded px-2 py-1.5"
              value={form.inicio} onChange={e => set('inicio', e.target.value)} />
          </div>
          <div className="flex flex-col gap-0.5">
            <label className="text-[10px] text-gray-500">Entrega *</label>
            <input type="date" className="text-xs border border-gray-300 rounded px-2 py-1.5"
              value={form.fim} onChange={e => set('fim', e.target.value)} />
          </div>
        </div>
      )}
      {/* Meta chave */}
      <label className="flex items-center gap-1.5 text-xs text-gray-600 cursor-pointer select-none">
        <input type="checkbox" checked={form.isChave}
          onChange={e => setForm(p => ({ ...p, isChave: e.target.checked }))} />
        Meta Chave 🔑
      </label>
      {erroForm && <p className="text-[10px] text-red-500">{erroForm}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={() => { setAberto(false); setErroForm(''); }}
          className="text-xs text-gray-500 hover:text-gray-700">Cancelar</button>
        <button type="button" onClick={handleSalvar} disabled={!form.descricao.trim() || salvando}
          className="text-xs px-3 py-1 bg-blue-500 text-white rounded disabled:opacity-50 hover:bg-blue-600">
          {salvando ? 'Criando...' : 'Criar meta'}
        </button>
      </div>
    </div>
  );
}

// ── Página principal ──────────────────────────────────────────────────────────
function PreBoneDayPageContent() {
  const supabase = useMemo(() => createClient(), []);
  const { effectiveProfileId, areaId: homeAreaId } = useEffectiveUser();

  // Select de área independente (persistido em localStorage)
  const [areas,          setAreas]          = useState<{ id: string; nome: string }[]>([]);
  const [selectedAreaId, setSelectedAreaId] = useState<string>('');

  useEffect(() => {
    const saved = localStorage.getItem('carometro_ultima_area');
    if (saved) setSelectedAreaId(saved);
  }, []);

  useEffect(() => {
    void (listarAreas as (s: unknown, f: string) => Promise<{ data: { id: string; nome: string }[] | null }>)(
      supabase, 'id, nome'
    ).then(({ data }) => {
      const list = data ?? [];
      setAreas(list);
      setSelectedAreaId(prev => {
        if (prev && list.some(a => a.id === prev)) return prev;
        return list[0]?.id ?? '';
      });
    });
  }, [supabase]);

  const areaId = selectedAreaId || null; // alias usado por handlers e hook

  /**
   * Dispara recálculo e save do snapshot imediatamente após qualquer ação que
   * altere o score (concluir meta, relançar, criar meta).
   * Fire-and-forget: erros são logados mas não bloqueiam a UI.
   */
  const triggerSnapshot = useCallback(async (profileId?: string | null) => {
    if (!areaId) return;
    try {
      await fetch('/api/carometro/snapshot-agora', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ area_id: areaId, ...(profileId ? { profile_id: profileId } : {}) }),
      });
    } catch (e) {
      console.warn('[triggerSnapshot] erro (não crítico):', e);
    }
  }, [areaId]);

  const [isAdmin,          setIsAdmin]          = useState<boolean | null>(null);
  const [isTeam,           setIsTeam]           = useState(false);
  const [currentUserId,    setCurrentUserId]    = useState<string | null>(null);
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);
  const [bloco0Open, setBloco0Open] = useState(true);
  const [bloco1Open, setBloco1Open] = useState(false);
  const [blocoMinhasOpen, setBlocoMinhasOpen] = useState(true);
  const [bloco2Open, setBloco2Open] = useState(true);
  const [bloco3Open, setBloco3Open] = useState(true);
  const [blocoIndOpen, setBlocoIndOpen] = useState(true);

  const {
    metas, metasConcluidas, metasNaoConcluidas, indicadores, indicadoresResponsaveis,
    responsaveis, comportamentos, agendaMacro,
    objetivoResponsaveis, filhas, prazoHistorico, mes, setMes, isLoading, error, recarregar, removerMetaNaoConcluida,
  } = usePlanoBoneDay(areaId, effectiveProfileId);

  const monthOptions = useMemo(() => getMonthOptions(), []);
  const semanas      = useMemo(() => semanasDoMes(mes), [mes]);
  const semanaAtual  = useMemo(() => isoWeek(new Date()), []);

  // Admin check
  useEffect(() => {
    void (async () => {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { setIsAdmin(false); setIsTeam(false); return; }
      setCurrentUserId(user.id);
      setCurrentUserEmail(user.email ?? null);
      const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
      const role = (prof as { role?: string } | null)?.role ?? '';
      setIsAdmin(role === 'admin');
      setIsTeam(role === 'team');
    })();
  }, [supabase]);

  // ── Permissões das metas (Meta Mãe e Meta Filha) ──────────────────────────
  // Indicadores e Agenda Macro continuam pelas regras de antes (isAdmin / usuário logado).
  const isGestor   = isGestorMetas(currentUserId);       // abre metas e escolhe responsáveis, em qualquer mês
  const regraNova  = regraNovaMetas(mes);                // jan/2027 em diante: só gestor edita, arquiva e reabre
  const podeGerirMeta   = regraNova ? isGestor : Boolean(isAdmin);
  const podeEditarFilha = regraNova ? isGestor : (Boolean(isAdmin) || isTeam);

  // Pessoas de outras áreas, para o gestor escolher o responsável de Meta Filha de Sinergia
  const [pessoasAtivas, setPessoasAtivas] = useState<{ profile_id: string; nome: string; area_id: string }[]>([]);
  useEffect(() => {
    if (!isGestor) return;
    void (async () => {
      const { data } = await supabase.from('area_pessoas')
        .select('profile_id, nome, area_id')
        .eq('ativo', true)
        .not('profile_id', 'is', null)
        .order('nome');
      setPessoasAtivas((data ?? []) as { profile_id: string; nome: string; area_id: string }[]);
    })();
  }, [supabase, isGestor]);
  const pessoasOutrasAreas = useMemo<ResponsavelItem[]>(() => {
    const daArea = new Set([
      ...responsaveis.map(r => r.profile_id),
      ...pessoasAtivas.filter(p => p.area_id === areaId).map(p => p.profile_id),
    ]);
    const vistos = new Set<string>();
    const lista: ResponsavelItem[] = [];
    for (const p of pessoasAtivas) {
      if (daArea.has(p.profile_id) || vistos.has(p.profile_id)) continue;
      vistos.add(p.profile_id);
      const areaNome = areas.find(a => a.id === p.area_id)?.nome?.trim();
      lista.push({ profile_id: p.profile_id, nome: areaNome ? `${p.nome} (${areaNome})` : p.nome });
    }
    return lista;
  }, [pessoasAtivas, responsaveis, areas, areaId]);

  // ── Handlers ──────────────────────────────────────────────────────────────
  const handleRelançar = useCallback(async (id: string) => {
    const metaOriginal = metasNaoConcluidas.find(m => m.id === id);
    if (!metaOriginal || !areaId) return;

    // 1. Criar nova Meta Mãe zerada no mês atual (sem datas — usuário vai replanejar)
    const { data: novaMeta, error: e } = await supabase.from('objetivos').insert({
      area_id: areaId,
      descricao: metaOriginal.descricao,
      tipo: metaOriginal.tipo,
      is_chave: metaOriginal.is_chave,
      profile_id: null,
      meta_unidade: null,
      criado_em: metaOriginal.criado_em,
      status: 'ativo',
      mes,
      data_inicio: null,
      data_fim: null,
    }).select('id').single();
    if (e || !novaMeta) { console.error('[Relançar]', e); return; }

    const novaMetaId = (novaMeta as { id: string }).id;

    // 2. Para Recorrente: copiar Filhas sem datas (usuário define novos prazos)
    if ((metaOriginal.tipo ?? '').toLowerCase() === 'recorrente') {
      const { data: filhasOriginais } = await supabase
        .from('objetivos')
        .select('descricao, profile_id')
        .eq('objetivo_pai_id', id)
        .not('status', 'eq', 'arquivado');
      for (const f of (filhasOriginais ?? []) as { descricao: string; profile_id: string | null }[]) {
        await supabase.from('objetivos').insert({
          objetivo_pai_id: novaMetaId,
          area_id: areaId,
          descricao: f.descricao,
          profile_id: f.profile_id,
          status: 'ativo',
          mes,
          data_inicio: null,
          data_fim: null,
        });
      }
    }
    // Projeto: Filhas não são copiadas — usuário cria do zero

    // 3. Marcar original como relançada
    const { error: eUpdate } = await supabase.from('objetivos')
      .update({ status: 'relancada' }).eq('id', id);
    if (eUpdate) { console.error('[Relançar] update status falhou:', eUpdate); return; }

    LOG({ modulo: 'Planejamento', entidade: 'objetivos', entidade_id: id,
      operacao: 'INSERT', descricao: `Meta relançada no mês ${mes}: ${metaOriginal.descricao}` });
    removerMetaNaoConcluida(id);
    recarregar();
    void triggerSnapshot();
  }, [supabase, areaId, mes, metasNaoConcluidas, recarregar, removerMetaNaoConcluida, triggerSnapshot]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleArquivarMeta = useCallback(async (id: string) => {
    await supabase.from('objetivos').update({ status: 'arquivado' }).eq('id', id);
    LOG({ modulo: 'Planejamento', entidade: 'objetivos', entidade_id: id, operacao: 'UPDATE', descricao: 'Meta arquivada' });
    removerMetaNaoConcluida(id);
    recarregar();
  }, [supabase, recarregar, removerMetaNaoConcluida]); // eslint-disable-line react-hooks/exhaustive-deps

  // Conclusão global (admin): encerra o objetivo para todos (move para Bloco 1)
  const handleConcluirMeta = useCallback(async (id: string) => {
    // Bloqueia se houver Metas Filhas ainda abertas
    const { data: filhasAbertas } = await supabase
      .from('objetivos').select('id').eq('objetivo_pai_id', id)
      .not('status', 'in', '("concluido","arquivado","relancada")');
    if (filhasAbertas && filhasAbertas.length > 0) {
      alert('Feche todas as Metas Filhas antes de concluir esta meta.');
      return;
    }
    // objetivos.concluido_em é numérica; a data de conclusão fica em concluido_em_data (dia de Brasília)
    const { error: e } = await supabase.from('objetivos')
      .update({ status: 'concluido', concluido_em_data: dataBrasilia() }).eq('id', id);
    if (e) { console.error('[ConcluirMeta]', e); return; }
    LOG({ modulo: 'Planejamento', entidade: 'objetivos', entidade_id: id, operacao: 'UPDATE', descricao: 'Meta encerrada globalmente' });
    recarregar();
    void triggerSnapshot();
  }, [supabase, recarregar, triggerSnapshot]); // eslint-disable-line react-hooks/exhaustive-deps

  // Conclusão individual (per-user): marca/desmarca a própria participação
  const handleConcluirMetaIndividual = useCallback(async (id: string, reabrir = false) => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return;
    // Bloqueia conclusão individual se houver Filhas do próprio usuário ainda abertas
    if (!reabrir) {
      const { data: filhasAbertas } = await supabase
        .from('objetivos').select('id').eq('objetivo_pai_id', id)
        .eq('profile_id', user.id)
        .not('status', 'in', '("concluido","arquivado","relancada")');
      if (filhasAbertas && filhasAbertas.length > 0) {
        alert('Feche todas as Metas Filhas antes de concluir esta meta.');
        return;
      }
    }
    const { error: e } = await supabase.from('objetivo_responsaveis')
      .update({ concluido: !reabrir, concluido_em: reabrir ? null : new Date().toISOString() })
      .eq('objetivo_id', id).eq('profile_id', user.id);
    if (e) { console.error('[ConcluirMetaIndividual]', e); return; }
    LOG({ modulo: 'Planejamento', entidade: 'objetivo_responsaveis', entidade_id: id,
      operacao: 'UPDATE', descricao: reabrir ? 'Meta reaberta (individual)' : 'Meta concluída (individual)' });
    recarregar();
    void triggerSnapshot(user.id);
  }, [supabase, recarregar, triggerSnapshot]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleExcluirMeta = useCallback(async (id: string) => {
    const { error: e } = await supabase.from('objetivos').delete().eq('id', id);
    if (e) { console.error('[ExcluirMeta]', e); return; }
    LOG({ modulo: 'Planejamento', entidade: 'objetivos', entidade_id: id, operacao: 'DELETE' });
    recarregar();
  }, [supabase, recarregar]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleAddAtividade = useCallback(async (profileId: string, tarefaId: string, semana: number, horas: number, objetivoId: string | null) => {
    if (!areaId) return;

    // Agenda Macro é visual por pessoa — o INSERT usa sempre o usuário logado para evitar FK violation
    const pidValido = effectiveProfileId ?? profileId;

    // Atividades de comportamento ainda precisam de acao_id — buscar ou criar placeholder
    const { data: acaoExistente } = await supabase
      .from('acoes').select('id').eq('tarefa_id', tarefaId).limit(1).maybeSingle();

    let acaoId = (acaoExistente as { id: string } | null)?.id;
    if (!acaoId) {
      const { data: novaAcao, error: errAcao } = await supabase
        .from('acoes')
        .insert({ nome: tarefaId, tarefa_id: tarefaId })
        .select('id').single();
      if (errAcao || !novaAcao) { console.error('[AddAtividade] Falha ao criar acao placeholder:', errAcao); return; }
      acaoId = (novaAcao as { id: string }).id;
    }

    const { data: ins, error: e } = await supabase.from('gantt_planejamento')
      .insert({ acao_id: acaoId, profile_id: pidValido, semana_ano_inicio: semana, semana_ano_fim: semana,
        tempo_estimado_horas: horas, origem: 'pre_bone_day', pre_bone_day_mes: mes,
        comportamento_chave: false, objetivo_id: objetivoId })
      .select('id').single();
    if (e) { console.error('[AddAtividade] Falha no INSERT gantt_planejamento:', e); alert('Não foi possível salvar a atividade. Tente novamente em instantes.'); return; }
    LOG({ modulo: 'Planejamento', entidade: 'gantt_planejamento',
      entidade_id: String((ins as { id: unknown }).id), operacao: 'INSERT',
      descricao: `Atividade Boné Day inserida S${semana}` });
    recarregar();
  }, [supabase, areaId, effectiveProfileId, mes, recarregar]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleDeleteAtividade = useCallback(async (id: string, grupoId: string | null) => {
    if (grupoId) {
      // Recorrente: apaga todas as semanas do mesmo grupo de uma vez
      const { error: e } = await supabase.from('gantt_planejamento').delete().eq('recorrencia_grupo_id', grupoId);
      if (e) { console.error('[DeleteAtividade grupo]', e); return; }
    } else {
      const { error: e } = await supabase.from('gantt_planejamento').delete().eq('id', id);
      if (e) { console.error('[DeleteAtividade]', e); return; }
    }
    recarregar();
  }, [supabase, recarregar]);

  const handleAddAtividadeLivre = useCallback(async (profileId: string, nome: string, semanas: number[], horasPorSemana: Record<number, number>, objetivoId: string | null) => {
    if (!areaId) {
      console.error('[AddLivre] areaId nulo ao salvar — área não carregada', { semanas, nome });
      alert('Área não carregada. Aguarde alguns segundos e tente novamente, ou recarregue a página.');
      return;
    }
    if (semanas.length === 0) {
      alert('Nenhuma semana selecionada.');
      return;
    }
    const pidValido = effectiveProfileId ?? profileId;
    const isRecorrente = semanas.length > 1;
    const grupoId = isRecorrente ? crypto.randomUUID() : null;

    const rows = semanas.map(semana => ({
      acao_id: null,
      descricao_livre: nome.trim(),
      profile_id: pidValido,
      semana_ano_inicio: semana,
      semana_ano_fim: semana,
      tempo_estimado_horas: horasPorSemana[semana] ?? 1,
      origem: 'pre_bone_day',
      pre_bone_day_mes: mes,
      comportamento_chave: false,
      objetivo_id: objetivoId,
      recorrente: isRecorrente,
      recorrencia_grupo_id: grupoId,
    }));

    const { data: ins, error: e } = await supabase.from('gantt_planejamento').insert(rows).select('id');
    if (e) { console.error('[AddLivre] gantt:', e); alert('Não foi possível salvar a atividade. Tente novamente em instantes.'); return; }
    if (!ins || (ins as unknown[]).length === 0) {
      console.error('[AddLivre] INSERT retornou 0 linhas sem erro', { rows });
      alert('Atividade não foi salva. Verifique sua conexão e tente novamente.');
      return;
    }
    const ids = (ins as { id: unknown }[]).map(r => String(r.id)).join(', ');
    LOG({ modulo: 'Planejamento', entidade: 'gantt_planejamento',
      entidade_id: ids, operacao: 'INSERT',
      descricao: isRecorrente
        ? `Atividade recorrente (${semanas.length}x) S${semanas[0]}–S${semanas[semanas.length - 1]}: ${nome}`
        : `Atividade livre S${semanas[0]}: ${nome}` });
    recarregar();
  }, [supabase, areaId, effectiveProfileId, mes, recarregar]); // eslint-disable-line react-hooks/exhaustive-deps

  // Gestor das metas define ou remove o responsável de uma Meta Mãe (no lugar do antigo "Assumir")
  const handleToggleResponsavel = useCallback(async (objetivoId: string, profileId: string) => {
    if (!isGestor || !profileId) return;
    const jaExiste = objetivoResponsaveis.some(r => r.objetivo_id === objetivoId && r.profile_id === profileId);
    const nomeResp = responsaveis.find(r => r.profile_id === profileId)?.nome ?? profileId;

    if (jaExiste) {
      // Remove responsabilidade
      const { error: eDel } = await supabase.from('objetivo_responsaveis').delete()
        .eq('objetivo_id', objetivoId).eq('profile_id', profileId);
      if (eDel) {
        console.error('[Remover Responsável]', eDel);
        alert(`Erro ao remover o responsável: ${eDel.message}`);
        return;
      }

      // Arquiva as filhas desta pessoa nesta meta (sem afetar as de outras pessoas)
      await supabase.from('objetivos')
        .update({ status: 'arquivado' })
        .eq('objetivo_pai_id', objetivoId)
        .eq('profile_id', profileId)
        .neq('status', 'arquivado');

      const restantes = objetivoResponsaveis.filter(r => r.objetivo_id === objetivoId && r.profile_id !== profileId);
      if (restantes.length === 0) {
        await (supabase.from('indicadores') as any).update({ profile_id: null }).eq('objetivo_id', objetivoId); // eslint-disable-line
      } else if (restantes.length === 1) {
        const unico = restantes[0].profile_id;
        const indsObj = indicadores.filter(i => i.objetivo_id === objetivoId && !i.profile_id);
        if (indsObj.length > 0) {
          await supabase.from('indicadores').update({ profile_id: unico }).in('id', indsObj.map(i => i.id));
        }
      }
      LOG({ modulo: 'Planejamento', entidade: 'objetivos', entidade_id: objetivoId, operacao: 'UPDATE',
        descricao: `Responsável removido da meta pelo gestor: ${nomeResp}` });
    } else {
      const { error } = await supabase.from('objetivo_responsaveis').insert({ objetivo_id: objetivoId, profile_id: profileId });
      if (error) {
        console.error('[Definir Responsável]', error);
        alert(`Não foi possível definir o responsável: ${msgErroResponsavel(error)}.`);
        return;
      }

      // Restaura as filhas desta pessoa nesta meta, arquivadas quando ela saiu da meta
      await supabase.from('objetivos')
        .update({ status: 'ativo' })
        .eq('objetivo_pai_id', objetivoId)
        .eq('profile_id', profileId)
        .eq('status', 'arquivado');

      LOG({ modulo: 'Planejamento', entidade: 'objetivos', entidade_id: objetivoId, operacao: 'UPDATE',
        descricao: `Responsável definido pelo gestor: ${nomeResp}` });
    }
    recarregar();
  }, [supabase, isGestor, objetivoResponsaveis, responsaveis, indicadores, recarregar]); // eslint-disable-line react-hooks/exhaustive-deps

  // Meta do tipo Projeto: o gestor define o responsável já com o período de execução
  const handleAtribuirProjeto = useCallback(async (objetivoId: string, profileId: string, dataInicio: string, dataFim: string) => {
    if (!isGestor || !profileId) return;
    const { data: dias } = await supabase.rpc('calcular_dias_uteis', { data_inicio: dataInicio, data_fim: dataFim });
    const diasUteis = typeof dias === 'number' ? dias : null;
    const { error } = await supabase.from('objetivo_responsaveis').insert({
      objetivo_id: objetivoId, profile_id: profileId,
      data_inicio: dataInicio, data_fim: dataFim, dias_uteis: diasUteis,
    });
    if (error) {
      console.error('[Definir Responsável Projeto]', error);
      alert(`Não foi possível definir o responsável: ${msgErroResponsavel(error)}.`);
      return;
    }
    const nomeResp = responsaveis.find(r => r.profile_id === profileId)?.nome ?? profileId;
    LOG({ modulo: 'Planejamento', entidade: 'objetivos', entidade_id: objetivoId, operacao: 'UPDATE',
      descricao: `Responsável definido pelo gestor (projeto, ${dataInicio} a ${dataFim}): ${nomeResp}` });
    recarregar();
  }, [supabase, isGestor, responsaveis, recarregar]); // eslint-disable-line react-hooks/exhaustive-deps

  const mesLabel = monthOptions.find(o => o.value === mes)?.label ?? mes;

  return (
    <div className="flex flex-col gap-6 p-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-800">Plano Boné Day</h1>
          <div className="flex items-center gap-2 mt-1">
            <span className="text-xs bg-blue-100 text-blue-700 font-medium px-2 py-0.5 rounded-full">{mesLabel}</span>
            <span className="text-xs text-gray-500">S{semanaAtual}</span>
          </div>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          {areas.length > 0 && (
            <div className="flex items-center gap-1.5">
              <label className="text-xs text-gray-500">Área:</label>
              <select className="text-xs border border-gray-300 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300"
                value={selectedAreaId}
                onChange={e => { setSelectedAreaId(e.target.value); localStorage.setItem('carometro_ultima_area', e.target.value); }}>
                {areas.map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}
              </select>
            </div>
          )}
          <div className="flex items-center gap-1.5">
            <label className="text-xs text-gray-500">Mês:</label>
            <select className="text-xs border border-gray-300 rounded-lg px-2.5 py-1.5 bg-white focus:outline-none focus:ring-2 focus:ring-blue-300"
              value={mes} onChange={e => setMes(e.target.value)}>
              {monthOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          </div>
          <SeletorUsuarioAdmin />
        </div>
      </div>

      {error && <p className="text-xs text-red-500">Erro: {error}</p>}

      {isLoading ? (
        <div className="flex flex-col gap-3">
          {[0, 1, 2].map(i => <div key={i} className="h-20 bg-gray-200 animate-pulse rounded-xl" />)}
        </div>
      ) : (
        <>
          {/* ── Bloco 0: Metas Concluídas do mês — admin; de jan/2027 em diante, só gestor das metas ─── */}
          {podeGerirMeta && <section className="rounded-xl border border-green-200 bg-green-50 shadow-sm overflow-hidden">
            <button type="button"
              className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-green-100 transition-colors"
              onClick={() => setBloco0Open(v => !v)}>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-green-800">Metas Concluídas</span>
                <span className="text-xs text-green-700 bg-green-200 rounded-full px-2 py-0.5">
                  {metasConcluidas.length}
                </span>
              </div>
              <span className="text-green-600 text-xs">{bloco0Open ? '▲' : '▼'}</span>
            </button>
            {bloco0Open && (
              <div className="px-4 pb-4 border-t border-green-200 pt-3">
                {metasConcluidas.length === 0 ? (
                  <p className="text-xs text-green-700">Nenhuma meta concluída neste mês ainda.</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {metasConcluidas.map(meta => (
                      <div key={meta.id} className="flex items-center gap-3 py-1.5 px-2 rounded-lg bg-white border border-green-100">
                        <span className="text-green-600 text-sm font-semibold flex-shrink-0">✓</span>
                        <div className="flex items-center gap-2 flex-1 min-w-0">
                          {meta.tipo && (
                            <span className="text-[10px] font-medium px-1.5 py-0.5 rounded bg-green-100 text-green-700 whitespace-nowrap flex-shrink-0">
                              {meta.tipo}
                            </span>
                          )}
                          <span className="text-xs text-gray-400 line-through truncate">
                            {meta.descricao}
                          </span>
                        </div>
                        <span className="text-[10px] text-green-600 font-medium whitespace-nowrap flex-shrink-0">
                          Concluída
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>}

          {/* ── Bloco 1: Metas não concluídas — admin; de jan/2027 em diante, só gestor das metas ───── */}
          {podeGerirMeta && <section className="rounded-xl border border-amber-200 bg-amber-50 shadow-sm overflow-hidden">
            <button type="button"
              className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-amber-100 transition-colors"
              onClick={() => setBloco1Open(v => !v)}>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-amber-800">⚠ Metas não concluídas</span>
                {metasNaoConcluidas.length > 0 && (
                  <span className="text-xs text-amber-700 bg-amber-200 rounded-full px-2 py-0.5">
                    {metasNaoConcluidas.length}
                  </span>
                )}
              </div>
              <span className="text-amber-600 text-xs">{bloco1Open ? '▲' : '▼'}</span>
            </button>
            {bloco1Open && (
              <div className="px-4 pb-4 border-t border-amber-200 pt-3">
                {metasNaoConcluidas.length === 0 ? (
                  <p className="text-xs text-amber-700">Todas as metas foram concluídas! 🎉</p>
                ) : (
                  <div className="flex flex-col gap-2">
                    {metasNaoConcluidas.map(meta => (
                      <MetaNaoConcluida key={meta.id} meta={meta}
                        podeRelançar={isGestor}
                        podeArquivar={podeGerirMeta}
                        onRelançar={handleRelançar}
                        onArquivar={handleArquivarMeta} />
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>}

          {/* ── Bloco 2: Metas & Indicadores ───────────────────────────────── */}
          <section className="rounded-xl border border-gray-200 bg-gray-50 shadow-sm overflow-hidden">
            <button type="button"
              className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-100 transition-colors"
              onClick={() => setBloco2Open(v => !v)}>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-gray-700">Metas da Área</span>
                {metas.length > 0 && (
                  <span className="text-xs text-gray-400 bg-gray-200 rounded-full px-2 py-0.5">
                    {metas.length} metas · {indicadores.length} indicadores
                  </span>
                )}
              </div>
              <span className="text-gray-400 text-xs">{bloco2Open ? '▲' : '▼'}</span>
            </button>
            {bloco2Open && (
              <div className="px-4 pb-4 border-t border-gray-200 pt-3 flex flex-col gap-3">
                {metas.length === 0 ? (
                  <p className="text-xs text-gray-400">Nenhuma meta ativa para esta área.</p>
                ) : (
                  metas.map(meta => (
                    <MetaComIndicadores
                      key={meta.id} meta={meta}
                      indicadores={indicadores.filter(i => i.objetivo_id === meta.id)}
                      responsaveis={responsaveis}
                      isAdmin={Boolean(isAdmin)} areaId={areaId ?? ''}
                      mes={mes}
                      filhasDaMeta={filhas.filter(f => f.objetivo_pai_id === meta.id)}
                      onUpdate={recarregar}
                      onConcluir={handleConcluirMeta}
                      onConcluirIndividual={handleConcluirMetaIndividual}
                      onExcluir={handleExcluirMeta}
                      objetivoResponsaveis={objetivoResponsaveis}
                      currentUserId={currentUserId}
                      currentUserEmail={currentUserEmail}
                      podeEditarMeta={podeGerirMeta}
                      podeEditarFilha={podeEditarFilha}
                      podeCriarFilha={isGestor}
                      podeAtribuir={isGestor}
                      pessoasOutrasAreas={pessoasOutrasAreas}
                      historicoPrazo={prazoHistorico}
                      onToggleResponsavel={handleToggleResponsavel}
                      onAtribuirProjeto={handleAtribuirProjeto}
                    />
                  ))
                )}
                {/* Abrir Meta Mãe: só gestor das metas, em qualquer mês */}
                {isGestor && areaId && (
                  <FormNovaMeta areaId={areaId} responsaveis={responsaveis} onSalvo={() => { recarregar(); void triggerSnapshot(); }} mes={mes} />
                )}
              </div>
            )}
          </section>

          {/* ── Bloco Minhas Metas ─────────────────────────────────────────── */}
          {(() => {
            // Checa tanto effectiveProfileId (visualizar como) quanto currentUserId (auth real)
            // para garantir que o assume sempre apareça, independente de qual foi usado no insert
            const minhasMetas = metas.filter(m => {
              const ids = [effectiveProfileId, currentUserId].filter(Boolean) as string[];
              return ids.some(id =>
                m.profile_id === id ||
                objetivoResponsaveis.some(or => or.objetivo_id === m.id && or.profile_id === id)
              );
            });
            // Sinergia: o usuário está visualizando uma área diferente da sua área principal
            const isSinergia = Boolean(homeAreaId && selectedAreaId && homeAreaId !== selectedAreaId);
            const areaSinergiaLabel = isSinergia
              ? (areas.find(a => a.id === selectedAreaId)?.nome ?? null)
              : null;
            return (
              <section className="rounded-xl border border-indigo-200 bg-indigo-50 shadow-sm overflow-hidden">
                <button type="button"
                  className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-indigo-100 transition-colors"
                  onClick={() => setBlocoMinhasOpen(v => !v)}>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-indigo-800">👤 Minhas Metas</span>
                    <span className="text-xs text-indigo-700 bg-indigo-200 rounded-full px-2 py-0.5">
                      {minhasMetas.length}
                    </span>
                    {isSinergia && areaSinergiaLabel && (
                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border"
                        style={{ background: 'var(--moni-navy-800)', color: 'var(--moni-text-inverse)', borderColor: 'var(--moni-navy-800)' }}>
                        🔀 Sinergia · {areaSinergiaLabel}
                      </span>
                    )}
                  </div>
                  <span className="text-indigo-600 text-xs">{blocoMinhasOpen ? '▲' : '▼'}</span>
                </button>
                {blocoMinhasOpen && (
                  <div className="px-4 pb-4 border-t border-indigo-200 pt-3">
                    {minhasMetas.length === 0 ? (
                      <p className="text-xs text-indigo-700">Nenhuma meta atribuída a você neste mês.</p>
                    ) : (
                      <div className="flex flex-col gap-3">
                        {minhasMetas.map(meta => (
                          <MetaComIndicadores
                            key={meta.id} meta={meta}
                            indicadores={indicadores.filter(i => i.objetivo_id === meta.id)}
                            responsaveis={responsaveis}
                            isAdmin={Boolean(isAdmin)} areaId={areaId ?? ''}
                            mes={mes}
                            filhasDaMeta={filhas.filter(f => f.objetivo_pai_id === meta.id && (!f.profile_id || ([effectiveProfileId, currentUserId].filter(Boolean) as string[]).includes(f.profile_id)))}
                            onUpdate={recarregar}
                            onConcluir={handleConcluirMeta}
                            onConcluirIndividual={handleConcluirMetaIndividual}
                            onExcluir={handleExcluirMeta}
                            objetivoResponsaveis={objetivoResponsaveis}
                            currentUserId={currentUserId}
                            currentUserEmail={currentUserEmail}
                            podeEditarMeta={podeGerirMeta}
                            podeEditarFilha={podeEditarFilha}
                            podeCriarFilha={isGestor}
                            podeAtribuir={isGestor}
                            pessoasOutrasAreas={pessoasOutrasAreas}
                            historicoPrazo={prazoHistorico}
                            onToggleResponsavel={handleToggleResponsavel}
                            onAtribuirProjeto={handleAtribuirProjeto}
                          />
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            );
          })()}

          {/* ── Bloco 3: Agenda Macro ───────────────────────────────────────── */}
          <section className="rounded-xl border border-gray-200 bg-gray-50 shadow-sm overflow-hidden">
            <button type="button"
              className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-gray-100 transition-colors"
              onClick={() => setBloco3Open(v => !v)}>
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold text-gray-700">Agenda Macro</span>
                <span className="text-xs text-gray-400 bg-gray-200 rounded-full px-2 py-0.5">
                  {semanas.map(s => `S${s}`).join(' · ')}
                </span>
              </div>
              <span className="text-gray-400 text-xs">{bloco3Open ? '▲' : '▼'}</span>
            </button>
            {bloco3Open && (
              <div className="px-4 pb-4 border-t border-gray-200 pt-3 flex flex-col gap-3">
                {responsaveis.length === 0 ? (
                  <p className="text-xs text-gray-400">Nenhum responsável cadastrado para esta área.</p>
                ) : (
                  responsaveis.map(p => (
                    <AgendaMacroPessoa
                      key={p.profile_id} pessoa={p} comportamentos={comportamentos}
                      metas={metas} objetivoResponsaveis={objetivoResponsaveis}
                      filhas={filhas}
                      atividades={agendaMacro} semanas={semanas}
                      isAdmin={Boolean(isAdmin)} currentUserId={currentUserId} mes={mes} areaId={areaId ?? ''}
                      onAdd={handleAddAtividade} onDelete={handleDeleteAtividade}
                      onAddLivre={handleAddAtividadeLivre}
                    />
                  ))
                )}
              </div>
            )}
          </section>

          {/* ── Bloco Indicadores da Área (standalone, sem vínculo com metas) ── */}
          {(() => {
            // Apenas indicadores sem vínculo com meta (objetivo_id === null)
            const indsArea = indicadores.filter(i => i.objetivo_id === null);
            // Grupos únicos na ordem em que aparecem
            const grupos = Array.from(new Set(indsArea.map(i => i.grupo ?? 'SEM GRUPO')));
            const totalGrupos = grupos.length;
            return (
              <section className="rounded-xl border border-purple-200 bg-purple-50 shadow-sm overflow-hidden">
                <button type="button"
                  className="w-full flex items-center justify-between px-4 py-3 text-left hover:bg-purple-100 transition-colors"
                  onClick={() => setBlocoIndOpen(v => !v)}>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-semibold text-purple-900">📊 Indicadores da Área</span>
                    <span className="text-xs text-purple-700 bg-purple-200 rounded-full px-2 py-0.5">
                      {totalGrupos} grupo{totalGrupos !== 1 ? 's' : ''} · {indsArea.length} indicador{indsArea.length !== 1 ? 'es' : ''}
                    </span>
                  </div>
                  <span className="text-purple-600 text-xs flex-shrink-0">{blocoIndOpen ? '▲' : '▼'}</span>
                </button>
                {blocoIndOpen && (
                  <div className="px-4 pb-4 border-t border-purple-200 pt-3 flex flex-col gap-4">
                    {indsArea.length === 0 && grupos.length === 0 ? (
                      <p className="text-xs text-purple-600">Nenhum indicador cadastrado para esta área ainda.</p>
                    ) : (
                      <div className="flex flex-col gap-4">
                        {grupos.map(grupo => {
                          const indsGrupo = indsArea.filter(i => (i.grupo ?? 'SEM GRUPO') === grupo);
                          return (
                            <GrupoIndicadores
                              key={grupo}
                              grupo={grupo}
                              indsGrupo={indsGrupo}
                              indicadoresResponsaveis={indicadoresResponsaveis}
                              responsaveis={responsaveis}
                              isAdmin={Boolean(isAdmin)}
                              currentUserId={currentUserId}
                              areaId={areaId!}
                              gruposExistentes={grupos.filter(g => g !== 'SEM GRUPO')}
                              onUpdate={recarregar}
                            />
                          );
                        })}
                      </div>
                    )}

                    {/* Admin: form novo indicador da área (fora de grupos) */}
                    {isAdmin && areaId && (
                      <div className="pt-2 border-t border-purple-200">
                        <FormNovoIndicadorArea
                          areaId={areaId}
                          onSalvo={recarregar}
                          gruposExistentes={grupos.filter(g => g !== 'SEM GRUPO')}
                        />
                      </div>
                    )}

                  </div>
                )}
              </section>
            );
          })()}
        </>
      )}
    </div>
  );
}

export default function PreBoneDayPage() {
  return (
    <>
      <BoneDayTabs />
      <PreBoneDayPageContent />
    </>
  );
}
