'use client';

import { useEffect, useMemo, useState } from 'react';
import { createClient } from '@/lib/supabase/client';
import { useEffectiveUser } from '@/hooks/useEffectiveUser';
import { SeletorUsuarioAdmin } from '@/components/carometro/todo/SeletorUsuarioAdmin';
import { BoneDayTabs } from '@/components/carometro/BoneDayTabs';
import {
  useFechamentoBoneDayPorIndicadores,
  getMonthLabel,
  getPeriodoLabel,
  getPeriodoOptions,
  mesesDoPeriodo,
  GRUPOS_CONFIG,
  ehAreaDiretoria,
} from '@/hooks/useFechamentoBoneDayPorIndicadores';
import type {
  AreaRelatorio,
  GrupoRelatorio,
  MetaSimples,
  BlockerSimples,
} from '@/hooks/useFechamentoBoneDayPorIndicadores';

/** Só o nome do mês: "2026-11" → "Novembro". */
function nomeDoMes(mes: string): string {
  return getMonthLabel(mes).split(' ')[0];
}

/** Quantas linhas de cada mês há na lista: "Nov 1 · Dez 2". */
function resumoPorMes(areas: AreaRelatorio[], meses: readonly string[]): string {
  return meses
    .map(m => `${nomeDoMes(m).slice(0, 3)} ${areas.filter(a => a.mes === m).length}`)
    .join(' · ');
}

// ── Etiqueta do mês da linha (fechamento único) ───────────────────────────────
// O primeiro mês do período é contornado e os seguintes preenchidos, para distinguir de relance.
function EtiquetaMes({ mes, preenchida }: { mes: string; preenchida: boolean }) {
  return (
    <span style={{
      display: 'inline-block',
      fontSize: '11px',
      fontFamily: 'var(--moni-font-sans)',
      fontWeight: 700,
      letterSpacing: '0.06em',
      textTransform: 'uppercase',
      whiteSpace: 'nowrap',
      color: preenchida ? 'var(--moni-text-inverse)' : 'var(--moni-navy-800)',
      background: preenchida ? 'var(--moni-navy-800)' : 'var(--moni-surface-0)',
      border: '0.5px solid var(--moni-navy-800)',
      borderRadius: 'var(--moni-radius-md)',
      padding: '2px 8px',
    }}>
      {nomeDoMes(mes)}
    </span>
  );
}

// ── Imagem da carinha por score — thresholds idênticos ao MeuCarometroCard ────
function getCarinhaImg(score: number | null): string {
  if (score === null) return '/carometro/carometro-emoji-branco.png';
  if (score >= 90) return '/carometro/carometro-emoji-verde-escuro.png';
  if (score >= 70) return '/carometro/carometro-emoji-verde-claro.png';
  if (score > 50) return '/carometro/carometro-emoji-amarelo.png';
  return '/carometro/carometro-emoji-vermelho.png';
}

function getScoreColor(score: number | null): string {
  if (score === null) return 'var(--moni-text-tertiary)';
  if (score >= 90) return 'var(--moni-green-600)';
  if (score >= 70) return 'var(--moni-green-400)';
  if (score > 50) return 'var(--moni-gold-600)';
  return 'var(--moni-status-overdue-text)';
}

// ── Cartões de resumo no topo ─────────────────────────────────────────────────
const GRUPOS_RESUMO = [
  { id: 'verde-escuro', label: 'Verde Escuro',  sublabel: 'Indicadores ≥ 90%', corFundo: 'var(--moni-green-800)', corTexto: 'var(--moni-text-inverse)' },
  { id: 'verde-claro',  label: 'Verde Claro',   sublabel: '70% – 89%',         corFundo: 'var(--moni-green-400)', corTexto: 'var(--moni-text-inverse)' },
  { id: 'amarelo',      label: 'Amarelo',        sublabel: '51% – 69%',         corFundo: 'var(--moni-gold-400)',  corTexto: 'var(--moni-earth-800)' },
  { id: 'vermelho',     label: 'Vermelho',       sublabel: 'Indicadores ≤ 50%', corFundo: 'var(--moni-status-overdue-text)', corTexto: 'var(--moni-text-inverse)' },
] as const;

function CartoesResumo({
  grupos,
  meses,
}: {
  grupos: { id: string; areas: AreaRelatorio[] }[];
  /** Fechamento único: meses exibidos, para mostrar quantas linhas de cada mês há na faixa. */
  meses: readonly string[];
}) {
  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
      {GRUPOS_RESUMO.map(g => {
        const areasGrupo = grupos.find(gr => gr.id === g.id)?.areas ?? [];
        const count = areasGrupo.length;
        return (
          <div
            key={g.id}
            style={{
              background: 'var(--moni-surface-0)',
              border: '0.5px solid var(--moni-border-default)',
              borderRadius: 'var(--moni-radius-lg)',
              padding: '16px 20px',
              display: 'flex',
              flexDirection: 'column',
              gap: '4px',
            }}
          >
            <span style={{
              fontSize: '32px',
              fontFamily: 'var(--moni-font-display)',
              fontWeight: 700,
              color: g.corFundo,
              lineHeight: 1,
            }}>
              {count}
            </span>
            <span style={{
              fontSize: '13px',
              fontFamily: 'var(--moni-font-sans)',
              fontWeight: 600,
              color: 'var(--moni-text-primary)',
            }}>
              {g.label}
            </span>
            <span style={{
              fontSize: '11px',
              fontFamily: 'var(--moni-font-sans)',
              color: 'var(--moni-text-tertiary)',
              textTransform: 'uppercase',
              letterSpacing: '0.05em',
            }}>
              {g.sublabel}
            </span>
            {meses.length > 1 && (
              <span style={{
                marginTop: '4px',
                fontSize: '13px',
                fontFamily: 'var(--moni-font-sans)',
                fontWeight: 600,
                color: 'var(--moni-text-secondary)',
              }}>
                {resumoPorMes(areasGrupo, meses)}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ── Coluna Resultado: 3 carinhas em ordem fixa IND → ENG → SIR (vertical) ────
function ColunaResultado({ scores }: { scores: AreaRelatorio['scores'] }) {
  const itens = [
    { label: 'IND', score: scores.indicadores },
    { label: 'ENG', score: scores.engajamento },
    { label: 'SIR', score: scores.sirene },
  ];
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
      {itens.map(({ label, score }) => (
        <div key={label} style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <img
            src={getCarinhaImg(score)}
            alt={label}
            style={{ width: '43px', height: '43px', flexShrink: 0 }}
          />
          <span style={{ fontSize: '16px', fontFamily: 'var(--moni-font-sans)', color: 'var(--moni-text-tertiary)', fontWeight: 500, minWidth: '32px' }}>
            {label}
          </span>
          <span style={{ fontSize: '19px', fontFamily: 'var(--moni-font-sans)', fontWeight: 700, color: getScoreColor(score) }}>
            {score !== null ? `${score}%` : '—'}
          </span>
        </div>
      ))}
    </div>
  );
}

// ── Item individual de meta ────────────────────────────────────────────────────
function MetaItem({ m, concluida }: { m: MetaSimples; concluida: boolean }) {
  return (
    <li style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
      <span style={{
        flexShrink: 0,
        marginTop: '2px',
        fontSize: '14px',
        color: concluida ? 'var(--moni-green-600)' : 'var(--moni-text-tertiary)',
        fontWeight: 700,
      }}>
        {concluida ? '✓' : '–'}
      </span>
      <span style={{ flex: 1, fontSize: '16px', fontFamily: 'var(--moni-font-sans)', lineHeight: 1.45 }}>
        {m.is_chave && (
          <span style={{
            display: 'inline-block',
            fontSize: '12px',
            fontFamily: 'var(--moni-font-sans)',
            fontWeight: 700,
            color: 'var(--moni-gold-800)',
            background: 'var(--moni-gold-50)',
            border: '0.5px solid var(--moni-gold-400)',
            borderRadius: '4px',
            padding: '1px 5px',
            marginRight: '5px',
            verticalAlign: 'middle',
            letterSpacing: '0.04em',
          }}>
            CHAVE
          </span>
        )}
        <span style={{
          color: concluida ? 'var(--moni-text-tertiary)' : 'var(--moni-text-secondary)',
          textDecoration: concluida ? 'line-through' : 'none',
        }}>
          {m.descricao}
        </span>
        {m.meta_unidade && (
          <span style={{ color: 'var(--moni-text-tertiary)', textDecoration: 'none', marginLeft: '4px', fontSize: '14px' }}>
            · {m.meta_unidade}
          </span>
        )}
        {m.semResponsavel && (
          <span className="moni-tag-atencao" style={{ marginLeft: '6px', verticalAlign: 'middle' }}>
            sem responsável
          </span>
        )}
      </span>
    </li>
  );
}

// ── Lista de metas com separação Atingível / Recorrente ───────────────────────
function ListaMetas({ metas, concluidas }: { metas: MetaSimples[]; concluidas: boolean }) {
  if (metas.length === 0) {
    return (
      <span style={{ fontSize: '16px', fontFamily: 'var(--moni-font-sans)', color: 'var(--moni-text-tertiary)', fontStyle: 'italic' }}>—</span>
    );
  }

  const atingiveis = metas.filter(m => m.tipo?.toLowerCase() !== 'recorrente');
  const recorrentes = metas.filter(m => m.tipo?.toLowerCase() === 'recorrente');
  const temAmbos = atingiveis.length > 0 && recorrentes.length > 0;

  const subLabel = (texto: string) => (
    <p style={{
      margin: temAmbos ? '8px 0 4px' : '0 0 4px',
      fontSize: '11px',
      fontFamily: 'var(--moni-font-sans)',
      fontWeight: 600,
      color: 'var(--moni-text-tertiary)',
      textTransform: 'uppercase',
      letterSpacing: '0.06em',
    }}>
      {texto}
    </p>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column' }}>
      {atingiveis.length > 0 && (
        <div>
          {temAmbos && subLabel('Atingível')}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {atingiveis.map(m => <MetaItem key={m.id} m={m} concluida={concluidas} />)}
          </ul>
        </div>
      )}
      {recorrentes.length > 0 && (
        <div>
          {temAmbos && subLabel('Recorrente')}
          <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
            {recorrentes.map(m => <MetaItem key={m.id} m={m} concluida={concluidas} />)}
          </ul>
        </div>
      )}
    </div>
  );
}

// ── Lista de blockers ─────────────────────────────────────────────────────────
function ListaBlockers({ blockers }: { blockers: BlockerSimples[] }) {
  if (blockers.length === 0) {
    return (
      <span style={{ fontSize: '16px', fontFamily: 'var(--moni-font-sans)', color: 'var(--moni-text-tertiary)', fontStyle: 'italic' }}>—</span>
    );
  }
  return (
    <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {blockers.map(b => (
        <li key={b.id} style={{ display: 'flex', alignItems: 'flex-start', gap: '6px' }}>
          <span style={{ flexShrink: 0, marginTop: '2px', fontSize: '14px', color: 'var(--moni-status-overdue-text)', fontWeight: 700 }}>•</span>
          {/* Formato: "Meta Mãe: Blocker" */}
          <span style={{ fontSize: '16px', fontFamily: 'var(--moni-font-sans)', color: 'var(--moni-status-overdue-text)', lineHeight: 1.45 }}>
            {b.metaDescricao && <span style={{ fontWeight: 600 }}>{b.metaDescricao}: </span>}
            {b.descricao}
          </span>
        </li>
      ))}
    </ul>
  );
}

// ── Editor de comentário inline ───────────────────────────────────────────────
function ComentarioCell({
  valor,
  isAdmin,
  onSalvar,
}: {
  valor: string;
  isAdmin: boolean;
  onSalvar: (v: string) => void;
}) {
  const [editando, setEditando] = useState(false);
  const [texto, setTexto] = useState(valor);

  useEffect(() => {
    setTexto(valor);
  }, [valor]);

  if (!isAdmin) {
    return valor ? (
      <span style={{ fontSize: '16px', fontFamily: 'var(--moni-font-sans)', color: 'var(--moni-text-secondary)', whiteSpace: 'pre-wrap', lineHeight: 1.5 }}>
        {valor}
      </span>
    ) : (
      <span style={{ fontSize: '16px', fontFamily: 'var(--moni-font-sans)', color: 'var(--moni-text-tertiary)', fontStyle: 'italic' }}>—</span>
    );
  }

  if (editando) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: '180px' }}>
        <textarea
          autoFocus
          rows={3}
          value={texto}
          onChange={e => setTexto(e.target.value)}
          style={{
            width: '100%',
            fontSize: '16px',
            fontFamily: 'var(--moni-font-sans)',
            color: 'var(--moni-text-secondary)',
            border: '0.5px solid var(--moni-border-default)',
            borderRadius: 'var(--moni-radius-md)',
            padding: '6px 8px',
            resize: 'vertical',
            outline: 'none',
            background: 'var(--moni-surface-0)',
            lineHeight: 1.5,
          }}
        />
        <div style={{ display: 'flex', gap: '6px' }}>
          <button
            type="button"
            onClick={() => { onSalvar(texto); setEditando(false); }}
            style={{
              fontSize: '14px',
              fontFamily: 'var(--moni-font-sans)',
              background: 'var(--moni-navy-800)',
              color: 'var(--moni-text-inverse)',
              border: 'none',
              borderRadius: 'var(--moni-radius-md)',
              padding: '4px 12px',
              cursor: 'pointer',
              minHeight: '32px',
            }}
          >
            Salvar
          </button>
          <button
            type="button"
            onClick={() => { setTexto(valor); setEditando(false); }}
            style={{
              fontSize: '14px',
              fontFamily: 'var(--moni-font-sans)',
              background: 'transparent',
              color: 'var(--moni-text-tertiary)',
              border: '0.5px solid var(--moni-border-default)',
              borderRadius: 'var(--moni-radius-md)',
              padding: '4px 12px',
              cursor: 'pointer',
              minHeight: '32px',
            }}
          >
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => setEditando(true)}
      style={{
        display: 'block',
        width: '100%',
        textAlign: 'left',
        background: 'transparent',
        border: 'none',
        padding: '4px 2px',
        cursor: 'pointer',
        fontSize: '16px',
        fontFamily: 'var(--moni-font-sans)',
        color: valor ? 'var(--moni-text-secondary)' : 'var(--moni-text-tertiary)',
        fontStyle: valor ? 'normal' : 'italic',
        lineHeight: 1.5,
        whiteSpace: 'pre-wrap',
      }}
    >
      {valor || 'Adicionar comentário...'}
    </button>
  );
}

// ── Tabela de um grupo ────────────────────────────────────────────────────────
function TabelaGrupo({
  areas,
  meses,
  isAdmin,
  onSalvarComentario,
}: {
  /** Uma linha por área e mês. */
  areas: AreaRelatorio[];
  /** Meses exibidos. No fechamento único (mais de um), cada linha traz a etiqueta do seu mês. */
  meses: readonly string[];
  isAdmin: boolean;
  onSalvarComentario: (mes: string, areaId: string, texto: string) => void;
}) {
  const fechamentoUnico = meses.length > 1;

  if (areas.length === 0) {
    return (
      <p style={{ fontSize: '13px', fontFamily: 'var(--moni-font-sans)', color: 'var(--moni-text-tertiary)', fontStyle: 'italic', padding: '16px 20px' }}>
        {fechamentoUnico
          ? `Nenhuma área neste grupo em ${meses.map(nomeDoMes).join(' nem em ')}.`
          : 'Nenhuma área neste grupo para o mês selecionado.'}
      </p>
    );
  }

  const thStyle: React.CSSProperties = {
    padding: '10px 16px',
    fontSize: '13px',
    fontFamily: 'var(--moni-font-sans)',
    fontWeight: 600,
    color: 'var(--moni-text-tertiary)',
    textTransform: 'uppercase',
    letterSpacing: '0.06em',
    textAlign: 'left',
    borderBottom: '0.5px solid var(--moni-border-subtle)',
    whiteSpace: 'nowrap',
    background: 'var(--moni-surface-50)',
  };

  const tdStyle: React.CSSProperties = {
    padding: '14px 16px',
    fontSize: '17px',
    fontFamily: 'var(--moni-font-sans)',
    color: 'var(--moni-text-secondary)',
    borderBottom: '0.5px solid var(--moni-border-subtle)',
    verticalAlign: 'top',
  };

  return (
    <div style={{ overflowX: 'auto' }}>
      <table style={{ width: '100%', borderCollapse: 'collapse' }}>
        <thead>
          <tr>
            <th style={{ ...thStyle, minWidth: '140px' }}>Área</th>
            <th style={{ ...thStyle, minWidth: '180px' }}>Resultado</th>
            <th style={{ ...thStyle, minWidth: '180px' }}>Metas Concluídas</th>
            <th style={{ ...thStyle, minWidth: '180px' }}>Metas em Aberto</th>
            <th style={{ ...thStyle, minWidth: '160px' }}>Blockers</th>
            <th style={{ ...thStyle, minWidth: '200px' }}>Comentários</th>
          </tr>
        </thead>
        <tbody>
          {areas.map(area => (
            <tr key={`${area.mes}-${area.id}`}>
              <td style={{ ...tdStyle, fontWeight: 600, color: 'var(--moni-text-primary)', fontSize: '18px', verticalAlign: 'middle' }}>
                {fechamentoUnico ? (
                  <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: '6px 10px' }}>
                    <span>{area.nome}</span>
                    <EtiquetaMes mes={area.mes} preenchida={meses.indexOf(area.mes) > 0} />
                  </div>
                ) : (
                  area.nome
                )}
                {area.alertas.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: '4px', marginTop: '8px' }}>
                    {area.alertas.map(alerta => (
                      <span
                        key={alerta}
                        className="moni-tag-atencao"
                        style={{ whiteSpace: 'normal', textAlign: 'left' }}
                      >
                        {alerta}
                      </span>
                    ))}
                  </div>
                )}
              </td>
              <td style={{ ...tdStyle, verticalAlign: 'middle' }}>
                <ColunaResultado scores={area.scores} />
              </td>
              <td style={tdStyle}>
                <ListaMetas metas={area.metasConcluidas} concluidas={true} />
              </td>
              <td style={tdStyle}>
                <ListaMetas metas={area.metasEmAberto} concluidas={false} />
              </td>
              <td style={tdStyle}>
                <ListaBlockers blockers={area.blockers} />
              </td>
              <td style={tdStyle}>
                <ComentarioCell
                  valor={area.comentario}
                  isAdmin={isAdmin}
                  onSalvar={txt => onSalvarComentario(area.mes, area.id, txt)}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ── Relatório: cartões de resumo + faixas ─────────────────────────────────────
// Um único conjunto de faixas. No fechamento único (mais de um mês) cada área aparece
// uma vez por mês, na faixa do resultado daquele mês, com a etiqueta do mês na linha.
function FaixasRelatorio({
  grupos,
  areasSemDados,
  meses,
  mostrarDiretoria,
  isAdmin,
  onSalvarComentario,
}: {
  grupos: GrupoRelatorio[];
  areasSemDados: AreaRelatorio[];
  meses: readonly string[];
  mostrarDiretoria: boolean;
  isAdmin: boolean;
  onSalvarComentario: (mes: string, areaId: string, texto: string) => void;
}) {
  const fechamentoUnico = meses.length > 1;
  const gruposVisiveis = useMemo(
    () => grupos.map(g => ({
      ...g,
      areas: mostrarDiretoria ? g.areas : g.areas.filter(a => !ehAreaDiretoria(a.nome)),
    })),
    [grupos, mostrarDiretoria],
  );
  const semDadosVisiveis = useMemo(
    () => (mostrarDiretoria ? areasSemDados : areasSemDados.filter(a => !ehAreaDiretoria(a.nome))),
    [areasSemDados, mostrarDiretoria],
  );
  /** Contador do cabeçalho da faixa: "2 áreas" ou, no fechamento único, "Nov 1 · Dez 2". */
  const contador = (areas: AreaRelatorio[]) =>
    fechamentoUnico
      ? resumoPorMes(areas, meses)
      : `${areas.length} ${areas.length === 1 ? 'área' : 'áreas'}`;

  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      {/* Cartões de resumo */}
      <CartoesResumo grupos={gruposVisiveis} meses={meses} />

      {/* Grupos com tabelas */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {GRUPOS_CONFIG.map(grupo => {
          const grupoData = gruposVisiveis.find(g => g.id === grupo.id);
          const areasGrupo = grupoData?.areas ?? [];

          return (
            <div
              key={grupo.id}
              style={{
                background: 'var(--moni-surface-0)',
                border: '0.5px solid var(--moni-border-default)',
                borderRadius: 'var(--moni-radius-lg)',
                overflow: 'hidden',
                boxShadow: 'var(--moni-shadow-card, 0 1px 4px rgba(12,38,51,0.07))',
              }}
            >
              {/* Cabeçalho do grupo */}
              <div
                style={{
                  background: grupo.corFundo,
                  padding: '12px 20px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <h2 style={{
                  fontFamily: 'var(--moni-font-sans)',
                  fontSize: '15px',
                  fontWeight: 700,
                  color: grupo.corTexto,
                  margin: 0,
                }}>
                  {grupo.label}
                </h2>
                <span style={{
                  fontSize: '12px',
                  fontFamily: 'var(--moni-font-sans)',
                  fontWeight: 600,
                  color: grupo.corTexto,
                  background: 'rgba(255,255,255,0.18)',
                  borderRadius: 'var(--moni-radius-md)',
                  padding: '2px 10px',
                  flexShrink: 0,
                }}>
                  {contador(areasGrupo)}
                </span>
              </div>

              {/* Tabela */}
              <TabelaGrupo
                areas={areasGrupo}
                meses={meses}
                isAdmin={isAdmin}
                onSalvarComentario={onSalvarComentario}
              />
            </div>
          );
        })}

        {/* Áreas sem dados de Carômetro (ex: novas ou sem tracking ativo) */}
        {semDadosVisiveis.length > 0 && (
          <div
            style={{
              background: 'var(--moni-surface-0)',
              border: '0.5px solid var(--moni-border-default)',
              borderRadius: 'var(--moni-radius-lg)',
              overflow: 'hidden',
              boxShadow: 'var(--moni-shadow-card, 0 1px 4px rgba(12,38,51,0.07))',
            }}
          >
            <div
              style={{
                background: 'var(--moni-neutral-200)',
                padding: '12px 20px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '12px',
              }}
            >
              <h2 style={{
                fontFamily: 'var(--moni-font-sans)',
                fontSize: '15px',
                fontWeight: 700,
                color: 'var(--moni-text-primary)',
                margin: 0,
              }}>
                Sem dados de Carômetro
              </h2>
              <span style={{
                fontSize: '12px',
                fontFamily: 'var(--moni-font-sans)',
                fontWeight: 600,
                color: 'var(--moni-text-secondary)',
                background: 'rgba(0,0,0,0.08)',
                borderRadius: 'var(--moni-radius-md)',
                padding: '2px 10px',
                flexShrink: 0,
              }}>
                {contador(semDadosVisiveis)}
              </span>
            </div>
            <TabelaGrupo
              areas={semDadosVisiveis}
              meses={meses}
              isAdmin={isAdmin}
              onSalvarComentario={onSalvarComentario}
            />
          </div>
        )}
      </div>
    </section>
  );
}

// ── Página ────────────────────────────────────────────────────────────────────
export default function FechamentoBoneDayPorIndicadoresPage() {
  const supabase = useMemo(() => createClient(), []);
  const { effectiveProfileId } = useEffectiveUser();
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);

  useEffect(() => {
    void (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user) { setIsAdmin(false); return; }
      const { data: prof } = await supabase
        .from('profiles')
        .select('role')
        .eq('id', user.id)
        .maybeSingle();
      setIsAdmin((prof as { role?: string } | null)?.role === 'admin');
    })();
  }, [supabase]);

  const { grupos, areasSemDados, mesesExibidos, mes, setMes, isLoading, error, salvarComentario } =
    useFechamentoBoneDayPorIndicadores(effectiveProfileId);
  const [mostrarDiretoria, setMostrarDiretoria] = useState(false);

  // Meses e, quando houver, o fechamento único (ex.: Novembro + Dezembro)
  const monthOptions = useMemo(() => getPeriodoOptions(), []);
  const admin = Boolean(isAdmin);
  // Fechamento único: cada área aparece uma vez por mês, na faixa do resultado de cada mês
  const mesesSelecionados = useMemo(() => mesesDoPeriodo(mes), [mes]);
  const fechamentoUnico = mesesSelecionados.length > 1;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--moni-surface-50)' }}>
      <BoneDayTabs />

      <div style={{ padding: '24px', display: 'flex', flexDirection: 'column', gap: '24px' }}>
        {/* Header */}
        <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h1 style={{
              fontFamily: 'var(--moni-font-display)',
              fontSize: '22px',
              fontWeight: 700,
              color: 'var(--moni-text-primary)',
              margin: 0,
            }}>
              Fechamento Boné Day por Indicadores
            </h1>
            <p style={{ fontSize: '13px', fontFamily: 'var(--moni-font-sans)', color: 'var(--moni-text-tertiary)', marginTop: '4px' }}>
              Áreas agrupadas pela nota de Indicadores {fechamentoUnico ? 'de cada mês' : 'do mês'}
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <label style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              minHeight: '44px',
              cursor: 'pointer',
              fontSize: '13px',
              fontFamily: 'var(--moni-font-sans)',
              color: 'var(--moni-text-secondary)',
            }}>
              <input
                type="checkbox"
                checked={mostrarDiretoria}
                onChange={e => setMostrarDiretoria(e.target.checked)}
                style={{ width: '16px', height: '16px', accentColor: 'var(--moni-navy-800)' }}
              />
              Mostrar Diretoria
            </label>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <label style={{ fontSize: '12px', fontFamily: 'var(--moni-font-sans)', color: 'var(--moni-text-tertiary)' }}>
                Mês:
              </label>
              <select
                value={mes}
                onChange={e => setMes(e.target.value)}
                style={{
                  fontSize: '13px',
                  fontFamily: 'var(--moni-font-sans)',
                  border: '0.5px solid var(--moni-border-default)',
                  borderRadius: 'var(--moni-radius-md)',
                  padding: '6px 10px',
                  background: 'var(--moni-surface-0)',
                  color: 'var(--moni-text-primary)',
                  outline: 'none',
                  cursor: 'pointer',
                }}
              >
                {monthOptions.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
              </select>
            </div>
            <SeletorUsuarioAdmin />
          </div>
        </div>

        {error && (
          <p style={{ fontSize: '12px', color: 'var(--moni-status-overdue-text)', fontFamily: 'var(--moni-font-sans)' }}>
            Erro: {error}
          </p>
        )}

        {/* Rótulo do mês */}
        <p style={{ fontSize: '14px', fontFamily: 'var(--moni-font-sans)', color: 'var(--moni-text-secondary)', marginTop: '-12px' }}>
          {getPeriodoLabel(mes)}
          {fechamentoUnico && (
            <span style={{ display: 'block', marginTop: '4px', fontSize: '13px', color: 'var(--moni-text-tertiary)' }}>
              Cada área aparece uma vez por mês ({mesesSelecionados.map(nomeDoMes).join(' e ')}),
              na faixa do resultado de cada mês.
            </span>
          )}
        </p>

        {isLoading ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '12px' }}>
              {[0, 1, 2, 3].map(i => (
                <div key={i} style={{ height: '80px', borderRadius: 'var(--moni-radius-lg)', background: 'var(--moni-surface-200)', animation: 'pulse 1.5s ease-in-out infinite' }} />
              ))}
            </div>
            {[0, 1, 2, 3].map(i => (
              <div key={i} style={{ height: '120px', borderRadius: 'var(--moni-radius-lg)', background: 'var(--moni-surface-200)', animation: 'pulse 1.5s ease-in-out infinite' }} />
            ))}
          </div>
        ) : (
          <FaixasRelatorio
            grupos={grupos}
            areasSemDados={areasSemDados}
            meses={mesesExibidos}
            mostrarDiretoria={mostrarDiretoria}
            isAdmin={admin}
            onSalvarComentario={salvarComentario}
          />
        )}
      </div>
    </div>
  );
}
