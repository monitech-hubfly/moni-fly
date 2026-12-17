'use client';

import { useEffect, useMemo, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import Image from 'next/image';
import { BoneDayTabs } from '@/components/carometro/BoneDayTabs';
import { getMesesHistorico, useHistoricoBoneDay } from '@/hooks/useHistoricoBoneDay';
import type {
  CategoriaHistorico,
  EventoHistorico,
  HistoricoBoneDay,
  LinhaHistorico,
  MetaMaeHistorico,
  PessoaHistorico,
  TipoEventoHistorico,
} from '@/lib/carometro/historico-bone-day';

// ── Semáforo — faixas idênticas às do Fechamento Boné Day / MeuCarometroCard ──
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

function getFaixa(score: number | null): string {
  if (score === null) return 'sem nota';
  if (score >= 90) return 'verde escuro';
  if (score >= 70) return 'verde claro';
  if (score > 50) return 'amarelo';
  return 'vermelho';
}

function pct(n: number | null): string {
  return n === null ? '—' : `${n}%`;
}

/** "YYYY-MM-DD" → "DD/MM". */
function fmtDia(data: string | null): string {
  return data ? `${data.slice(8, 10)}/${data.slice(5, 7)}` : '—';
}

// ── Estilos compartilhados ───────────────────────────────────────────────────
const SANS = 'var(--moni-font-sans)';

const cardStyle: CSSProperties = {
  background: 'var(--moni-surface-0)',
  border: '0.5px solid var(--moni-border-default)',
  borderRadius: 'var(--moni-radius-lg)',
  boxShadow: 'var(--moni-shadow-card)',
};

const thStyle: CSSProperties = {
  padding: '10px 14px',
  fontSize: '11px',
  fontFamily: SANS,
  fontWeight: 600,
  color: 'var(--moni-text-tertiary)',
  textTransform: 'uppercase',
  letterSpacing: '0.06em',
  textAlign: 'left',
  borderBottom: '0.5px solid var(--moni-border-subtle)',
  whiteSpace: 'nowrap',
  background: 'var(--moni-surface-50)',
};

const tdStyle: CSSProperties = {
  padding: '10px 14px',
  fontSize: '14px',
  fontFamily: SANS,
  color: 'var(--moni-text-secondary)',
  borderBottom: '0.5px solid var(--moni-border-subtle)',
  verticalAlign: 'top',
};

const selectStyle: CSSProperties = {
  fontSize: '13px',
  fontFamily: SANS,
  border: '0.5px solid var(--moni-border-default)',
  borderRadius: 'var(--moni-radius-md)',
  padding: '6px 10px',
  minHeight: '44px',
  background: 'var(--moni-surface-0)',
  color: 'var(--moni-text-primary)',
  outline: 'none',
  cursor: 'pointer',
  maxWidth: '100%',
};

const textoApoio: CSSProperties = {
  fontSize: '12px',
  fontFamily: SANS,
  color: 'var(--moni-text-tertiary)',
  margin: 0,
};

// ── Peças pequenas ───────────────────────────────────────────────────────────
function Nota({ valor, tamanho = 14 }: { valor: number | null; tamanho?: number }) {
  return (
    <span style={{ fontSize: `${tamanho}px`, fontFamily: SANS, fontWeight: 700, color: getScoreColor(valor) }}>
      {pct(valor)}
    </span>
  );
}

function CartaoNota({ titulo, valor }: { titulo: string; valor: number | null }) {
  return (
    <div style={{ ...cardStyle, padding: '16px 20px', display: 'flex', alignItems: 'center', gap: '14px' }}>
      <Image src={getCarinhaImg(valor)} alt="" width={44} height={44} unoptimized style={{ flexShrink: 0 }} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', minWidth: 0 }}>
        <span style={{
          fontSize: '30px',
          fontFamily: 'var(--moni-font-display)',
          fontWeight: 700,
          color: getScoreColor(valor),
          lineHeight: 1,
        }}>
          {pct(valor)}
        </span>
        <span style={{ fontSize: '13px', fontFamily: SANS, fontWeight: 600, color: 'var(--moni-text-primary)' }}>
          {titulo}
        </span>
        <span style={{
          fontSize: '11px',
          fontFamily: SANS,
          color: 'var(--moni-text-tertiary)',
          textTransform: 'uppercase',
          letterSpacing: '0.05em',
        }}>
          {getFaixa(valor)}
        </span>
      </div>
    </div>
  );
}

/** Seção que abre e fecha — fechada por padrão. */
function Recolhivel({
  titulo,
  resumo,
  nivel = 1,
  children,
}: {
  titulo: string;
  resumo?: ReactNode;
  nivel?: 1 | 2;
  children: ReactNode;
}) {
  const [aberto, setAberto] = useState(false);
  return (
    <div style={{
      border: '0.5px solid var(--moni-border-default)',
      borderRadius: 'var(--moni-radius-md)',
      background: nivel === 1 ? 'var(--moni-surface-50)' : 'var(--moni-surface-0)',
      overflow: 'hidden',
    }}>
      <button
        type="button"
        onClick={() => setAberto(a => !a)}
        aria-expanded={aberto}
        style={{
          width: '100%',
          minHeight: '44px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
          padding: '8px 14px',
          background: 'transparent',
          border: 'none',
          cursor: 'pointer',
          textAlign: 'left',
        }}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <span aria-hidden style={{
            display: 'inline-block',
            fontSize: '10px',
            color: 'var(--moni-text-tertiary)',
            transform: aberto ? 'rotate(90deg)' : 'none',
            transition: 'transform 0.15s ease',
          }}>
            ▶
          </span>
          <span style={{ fontSize: '13px', fontFamily: SANS, fontWeight: 600, color: 'var(--moni-text-primary)' }}>
            {titulo}
          </span>
        </span>
        {resumo && <span style={{ ...textoApoio, textAlign: 'right' }}>{resumo}</span>}
      </button>
      {aberto && (
        <div style={{ padding: '4px 14px 14px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
          {children}
        </div>
      )}
    </div>
  );
}

// ── Dia a dia ────────────────────────────────────────────────────────────────
const EVENTOS: Record<TipoEventoHistorico, { rotulo: string; classe: string }> = {
  novo: { rotulo: 'Novo', classe: 'moni-tag-info' },
  concluido: { rotulo: 'Concluído', classe: 'moni-tag-concluido' },
  atrasado: { rotulo: 'Atrasado', classe: 'moni-tag-atrasado' },
  subiu: { rotulo: 'Nota subiu', classe: 'moni-tag-concluido' },
  caiu: { rotulo: 'Nota caiu', classe: 'moni-tag-atrasado' },
  prazo: { rotulo: 'Prazo alterado', classe: 'moni-tag-atencao' },
  saiu: { rotulo: 'Saiu da lista', classe: 'moni-tag-arquivado' },
  reaberto: { rotulo: 'Reaberto', classe: 'moni-tag-atencao' },
  info: { rotulo: 'Regra', classe: 'moni-tag-arquivado' },
};

function classeDoEvento(ev: EventoHistorico): string {
  // Concluído com atraso: destaque de atenção, não de sucesso
  if (ev.tipo === 'concluido' && ev.detalhe.includes('de atraso')) return 'moni-tag-atencao';
  return EVENTOS[ev.tipo].classe;
}

function LinhasDoDia({
  linhas,
  itemNome,
  notaNome,
}: {
  linhas: LinhaHistorico[];
  itemNome: string;
  notaNome: string;
}) {
  if (linhas.length === 0) {
    return <p style={{ ...textoApoio, fontStyle: 'italic' }}>Sem registro nesta semana.</p>;
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
      {linhas.map((l, i) => {
        if (l.tipo === 'quieto') {
          return (
            <p key={i} style={{
              ...textoApoio,
              fontStyle: 'italic',
              padding: '6px 10px',
              borderRadius: 'var(--moni-radius-md)',
              background: 'var(--moni-surface-100)',
            }}>
              {l.rotulo}{l.nota !== null ? ` · ${notaNome} ${l.nota}%` : ''}
            </p>
          );
        }
        return (
          <div key={i} style={{
            padding: '10px 12px',
            borderRadius: 'var(--moni-radius-md)',
            border: '0.5px solid var(--moni-border-default)',
            background: 'var(--moni-surface-0)',
            display: 'flex',
            flexDirection: 'column',
            gap: '8px',
          }}>
            <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
              <span style={{ fontSize: '13px', fontFamily: SANS, fontWeight: 600, color: 'var(--moni-text-primary)' }}>
                {l.rotulo}
              </span>
              {l.nota !== null && (
                <span style={{ fontSize: '12px', fontFamily: SANS, color: 'var(--moni-text-secondary)' }}>
                  {notaNome} <Nota valor={l.nota} tamanho={12} />
                </span>
              )}
            </div>
            {l.eventos.map((ev, j) => {
              const itens = ev.itens.map(s => s.trim());
              return (
                <div key={j} style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                  <span className={classeDoEvento(ev)} style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
                    {EVENTOS[ev.tipo].rotulo}
                  </span>
                  <div style={{ fontSize: '13px', fontFamily: SANS, color: 'var(--moni-text-secondary)', lineHeight: 1.45, minWidth: 0 }}>
                    {itens.length === 1 ? (
                      <>
                        {itens[0]} <span style={{ color: 'var(--moni-text-tertiary)' }}>· {ev.detalhe}</span>
                      </>
                    ) : (
                      <>
                        {itens.length} {itemNome} <span style={{ color: 'var(--moni-text-tertiary)' }}>· {ev.detalhe}</span>
                        <div style={{ fontSize: '12px', color: 'var(--moni-text-tertiary)', marginTop: '2px', overflowWrap: 'anywhere' }}>
                          {itens.join(' · ')}
                        </div>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

// ── Bloco de uma categoria (Sirene, Engajamento ou Indicadores) ──────────────
function BlocoCategoria({
  titulo,
  subtitulo,
  cat,
  itemNome,
  metas,
  observacao,
}: {
  titulo: string;
  subtitulo: string;
  cat: CategoriaHistorico;
  itemNome: string;
  metas?: MetaMaeHistorico[];
  observacao?: string | null;
}) {
  const ehIndicadores = metas !== undefined;
  const notaNome = ehIndicadores ? 'nota se fechasse no dia' : 'nota do dia';
  const diasComAlteracao = cat.semanas.reduce((n, s) => n + s.linhas.filter(l => l.tipo === 'evento').length, 0);

  return (
    <section style={{ ...cardStyle, padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: '12px', flexWrap: 'wrap' }}>
        <div>
          <h2 style={{ fontFamily: SANS, fontSize: '16px', fontWeight: 700, color: 'var(--moni-text-primary)', margin: 0 }}>
            {titulo}
          </h2>
          <p style={{ ...textoApoio, marginTop: '2px' }}>{subtitulo}</p>
        </div>
        <span style={{ fontSize: '14px', fontFamily: SANS, fontWeight: 600, color: 'var(--moni-text-primary)' }}>
          Resultado do mês: <Nota valor={cat.mes} tamanho={16} />
        </span>
      </div>

      {!cat.confere && (
        <span className="moni-tag-atencao" style={{ alignSelf: 'flex-start', whiteSpace: 'normal' }}>
          O detalhe abaixo não fecha com o resultado do mês. Avise o time do Hub Fly.
        </span>
      )}

      {observacao && <p style={{ ...textoApoio, fontSize: '13px' }}>{observacao}</p>}

      {cat.semanas.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={thStyle}>Semana</th>
                {ehIndicadores ? (
                  <th style={{ ...thStyle, textAlign: 'right', whiteSpace: 'normal' }}>
                    Nota se o Boné Day fechasse no fim da semana
                  </th>
                ) : (
                  <>
                    <th style={thStyle}>Notas dos dias (segunda a sexta)</th>
                    <th style={{ ...thStyle, textAlign: 'right' }}>Nota da semana</th>
                  </>
                )}
              </tr>
            </thead>
            <tbody>
              {cat.semanas.map(s => (
                <tr key={s.rotulo}>
                  <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>
                    <span style={{ fontWeight: 600, color: 'var(--moni-text-primary)' }}>{s.rotulo}</span> · {s.periodo}
                  </td>
                  {!ehIndicadores && (
                    <td style={tdStyle}>{s.notasDias.length > 0 ? s.notasDias.join(' · ') : '—'}</td>
                  )}
                  <td style={{ ...tdStyle, textAlign: 'right' }}><Nota valor={s.nota} /></td>
                </tr>
              ))}
              {!ehIndicadores && (
                <tr>
                  <td style={{ ...tdStyle, fontWeight: 600, color: 'var(--moni-text-primary)', borderBottom: 'none' }}>
                    Resultado do mês
                  </td>
                  <td style={{ ...tdStyle, color: 'var(--moni-text-tertiary)', fontSize: '12px', borderBottom: 'none' }}>
                    média das semanas
                  </td>
                  <td style={{ ...tdStyle, textAlign: 'right', borderBottom: 'none' }}><Nota valor={cat.mes} /></td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {metas && metas.length > 0 && (
        <Recolhivel
          titulo={`Metas Mães do mês (${metas.length})`}
          resumo="a nota é a média delas · aberta vale 0%"
        >
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', background: 'var(--moni-surface-0)' }}>
              <thead>
                <tr>
                  <th style={thStyle}>Meta Mãe</th>
                  <th style={thStyle}>Tipo</th>
                  <th style={thStyle}>Assumiu</th>
                  <th style={thStyle}>Prazo</th>
                  <th style={thStyle}>Concluiu</th>
                  <th style={{ ...thStyle, textAlign: 'right' }}>Nota</th>
                </tr>
              </thead>
              <tbody>
                {metas.map(m => (
                  <tr key={m.id}>
                    <td style={{ ...tdStyle, color: 'var(--moni-text-primary)', minWidth: '180px' }}>{m.nome}</td>
                    <td style={tdStyle}>{m.tipo}</td>
                    <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{fmtDia(m.assumiu)}</td>
                    <td style={{ ...tdStyle, whiteSpace: 'nowrap' }}>{fmtDia(m.prazo)}</td>
                    <td style={tdStyle}>
                      {m.concluiu === null
                        ? 'em aberto'
                        : m.diasAtraso !== null && m.diasAtraso > 0
                          ? `${fmtDia(m.concluiu)} (${m.diasAtraso} ${m.diasAtraso === 1 ? 'dia' : 'dias'} de atraso)`
                          : fmtDia(m.concluiu)}
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right' }}><Nota valor={m.nota} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Recolhivel>
      )}

      {cat.semanas.length > 0 && (
        <Recolhivel
          titulo="Histórico dia a dia"
          resumo={`${diasComAlteracao} ${diasComAlteracao === 1 ? 'dia com alteração' : 'dias com alteração'}`}
        >
          {cat.semanas.map(s => {
            const n = s.linhas.filter(l => l.tipo === 'evento').length;
            return (
              <Recolhivel
                key={s.rotulo}
                nivel={2}
                titulo={`${s.rotulo} · ${s.periodo}`}
                resumo={
                  <>
                    {n === 0 ? 'sem alterações' : `${n} ${n === 1 ? 'dia com alteração' : 'dias com alteração'}`} · {pct(s.nota)}
                  </>
                }
              >
                <LinhasDoDia linhas={s.linhas} itemNome={itemNome} notaNome={notaNome} />
              </Recolhivel>
            );
          })}
        </Recolhivel>
      )}
    </section>
  );
}

// ── Visão de uma pessoa ──────────────────────────────────────────────────────
function VisaoPessoa({ p }: { p: PessoaHistorico }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {p.sirene && <CartaoNota titulo="Sirene" valor={p.sirene.mes} />}
        {p.engajamento && <CartaoNota titulo="Engajamento" valor={p.engajamento.mes} />}
        <CartaoNota titulo="Indicadores" valor={p.indicadores.mes} />
      </div>

      {!p.membro && (
        <p style={{ ...textoApoio, fontSize: '13px' }}>
          {p.nome} não é da equipe desta área: entra aqui só pelas Metas Mães que assumiu nela (Indicadores).
        </p>
      )}

      {p.sirene && (
        <BlocoCategoria
          titulo="Sirene"
          subtitulo="Chamados e tópicos · a semana vale a média de segunda a sexta"
          cat={p.sirene}
          itemNome="chamados"
        />
      )}
      {p.engajamento && (
        <BlocoCategoria
          titulo="Engajamento"
          subtitulo="Metas Filhas · a semana vale a média de segunda a sexta"
          cat={p.engajamento}
          itemNome="Metas Filhas"
        />
      )}
      <BlocoCategoria
        titulo="Indicadores"
        subtitulo="Metas Mães · concluída vale a nota por atraso, aberta vale 0%"
        cat={p.indicadores}
        itemNome="Metas Mães"
        metas={p.indicadores.metas}
        observacao={p.indicadores.observacao}
      />
    </div>
  );
}

// ── Visão da área ────────────────────────────────────────────────────────────
function CelulaCategoria({ cat, semanas }: { cat: CategoriaHistorico | null; semanas: HistoricoBoneDay['semanas'] }) {
  if (!cat) return <span style={{ color: 'var(--moni-text-tertiary)' }}>—</span>;
  // Só as semanas do mês (Indicadores pode ter um trecho "Depois do mês")
  const notas = cat.semanas.slice(0, semanas.length);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
      <Nota valor={cat.mes} />
      {notas.length > 0 && (
        <span style={{ fontSize: '12px', color: 'var(--moni-text-tertiary)', whiteSpace: 'nowrap' }}>
          {notas.map(s => `${s.rotulo} ${s.nota === null ? '–' : s.nota}`).join(' · ')}
        </span>
      )}
    </div>
  );
}

function VisaoArea({ h, abrir }: { h: HistoricoBoneDay; abrir: (profileId: string) => void }) {
  const semResp = h.area.metasSemResponsavel;
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <CartaoNota titulo="Sirene da área" valor={h.area.sirene} />
        <CartaoNota titulo="Engajamento da área" valor={h.area.engajamento} />
        <CartaoNota titulo="Indicadores da área" valor={h.area.indicadores} />
      </div>

      <section style={{ ...cardStyle, overflow: 'hidden' }}>
        <div style={{ padding: '16px 20px 12px' }}>
          <h2 style={{ fontFamily: SANS, fontSize: '16px', fontWeight: 700, color: 'var(--moni-text-primary)', margin: 0 }}>
            Resultado de cada pessoa
          </h2>
          <p style={{ ...textoApoio, marginTop: '2px' }}>
            Nota do mês e, abaixo, a nota de cada semana. A nota da área é a média das pessoas.
          </p>
        </div>
        {h.pessoas.length === 0 ? (
          <p style={{ ...textoApoio, fontSize: '13px', fontStyle: 'italic', padding: '0 20px 20px' }}>
            Nenhuma pessoa ativa cadastrada nesta área.
          </p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse' }}>
              <thead>
                <tr>
                  <th style={thStyle}>Pessoa</th>
                  <th style={thStyle}>Sirene</th>
                  <th style={thStyle}>Engajamento</th>
                  <th style={thStyle}>Indicadores</th>
                  <th style={thStyle} />
                </tr>
              </thead>
              <tbody>
                {h.pessoas.map(p => (
                  <tr key={p.profileId}>
                    <td style={{ ...tdStyle, fontWeight: 600, color: 'var(--moni-text-primary)', minWidth: '160px' }}>
                      {p.nome}
                      {!p.membro && (
                        <div style={{ fontSize: '12px', fontWeight: 400, color: 'var(--moni-text-tertiary)' }}>
                          de outra área · só Indicadores
                        </div>
                      )}
                    </td>
                    <td style={tdStyle}><CelulaCategoria cat={p.sirene} semanas={h.semanas} /></td>
                    <td style={tdStyle}><CelulaCategoria cat={p.engajamento} semanas={h.semanas} /></td>
                    <td style={tdStyle}>
                      {p.indicadores.mes === null && p.indicadores.metas.length === 0 ? (
                        <span style={{ fontSize: '12px', color: 'var(--moni-text-tertiary)' }}>metas em outra área</span>
                      ) : (
                        <CelulaCategoria cat={p.indicadores} semanas={h.semanas} />
                      )}
                    </td>
                    <td style={{ ...tdStyle, textAlign: 'right', verticalAlign: 'middle' }}>
                      <button
                        type="button"
                        onClick={() => abrir(p.profileId)}
                        style={{
                          fontSize: '13px',
                          fontFamily: SANS,
                          fontWeight: 500,
                          background: 'var(--moni-navy-800)',
                          color: 'var(--moni-text-inverse)',
                          border: 'none',
                          borderRadius: 'var(--moni-radius-md)',
                          padding: '6px 14px',
                          minHeight: '44px',
                          cursor: 'pointer',
                          whiteSpace: 'nowrap',
                        }}
                      >
                        Ver histórico
                      </button>
                    </td>
                  </tr>
                ))}
                <tr>
                  <td style={{ ...tdStyle, fontWeight: 700, color: 'var(--moni-text-primary)', borderBottom: 'none' }}>
                    Média da área
                  </td>
                  <td style={{ ...tdStyle, borderBottom: 'none' }}><Nota valor={h.area.sirene} /></td>
                  <td style={{ ...tdStyle, borderBottom: 'none' }}><Nota valor={h.area.engajamento} /></td>
                  <td style={{ ...tdStyle, borderBottom: 'none' }}><Nota valor={h.area.indicadores} /></td>
                  <td style={{ ...tdStyle, borderBottom: 'none' }} />
                </tr>
              </tbody>
            </table>
          </div>
        )}
      </section>

      {semResp.length > 0 && (
        <div style={{
          padding: '12px 16px',
          borderRadius: 'var(--moni-radius-lg)',
          border: '0.5px solid var(--moni-status-attention-border)',
          background: 'var(--moni-status-attention-bg)',
          color: 'var(--moni-status-attention-text)',
          fontSize: '13px',
          fontFamily: SANS,
          lineHeight: 1.5,
        }}>
          <strong>
            {semResp.length} {semResp.length === 1 ? 'Meta Mãe sem responsável' : 'Metas Mães sem responsável'}:
          </strong>{' '}
          {semResp.join(', ')}. Fica fora da nota de Indicadores e é listada como não entregue no Fechamento.
        </div>
      )}
    </div>
  );
}

// ── Página ───────────────────────────────────────────────────────────────────
const AREA_TODA = 'area';

export default function HistoricoBoneDayPage() {
  const { mes, setMes, areaId, setAreaId, areas, historico, isLoading, error, semAcesso } = useHistoricoBoneDay();
  const [selecao, setSelecao] = useState<string>(AREA_TODA);
  const meses = useMemo(() => getMesesHistorico(), []);

  const pessoa = historico?.pessoas.find(p => p.profileId === selecao) ?? null;

  // Pessoa selecionada que não existe no novo resultado (troca de área ou de mês) → volta para a área
  useEffect(() => {
    if (historico && selecao !== AREA_TODA && !historico.pessoas.some(p => p.profileId === selecao)) {
      setSelecao(AREA_TODA);
    }
  }, [historico, selecao]);

  const rotulo = (texto: string) => (
    <span style={{ fontSize: '12px', fontFamily: SANS, color: 'var(--moni-text-tertiary)' }}>{texto}</span>
  );

  return (
    <div style={{ display: 'flex', flexDirection: 'column', minHeight: '100vh', background: 'var(--moni-surface-50)' }}>
      <BoneDayTabs />

      <div className="p-4 sm:p-6" style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
        {semAcesso ? (
          <div style={{ ...cardStyle, padding: '32px 20px', textAlign: 'center' }}>
            <p style={{ fontSize: '15px', fontFamily: SANS, fontWeight: 600, color: 'var(--moni-text-primary)', margin: 0 }}>
              Acesso restrito
            </p>
            <p style={{ ...textoApoio, fontSize: '13px', marginTop: '6px' }}>
              O Histórico do Boné Day está em validação e ainda não foi aberto para o seu usuário.
            </p>
          </div>
        ) : (
          <>
            {/* Título + filtros */}
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', gap: '16px' }}>
              <div>
                <h1 style={{
                  fontFamily: 'var(--moni-font-display)',
                  fontSize: '22px',
                  fontWeight: 700,
                  color: 'var(--moni-text-primary)',
                  margin: 0,
                }}>
                  Histórico do Boné Day
                </h1>
                <p style={{ fontSize: '13px', fontFamily: SANS, color: 'var(--moni-text-tertiary)', marginTop: '4px' }}>
                  Como cada nota do mês foi formada, semana a semana
                </p>
              </div>

              <div className="grid w-full grid-cols-1 gap-3 sm:flex sm:w-auto sm:flex-wrap sm:items-end">
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {rotulo('Área')}
                  <select
                    value={areaId ?? ''}
                    onChange={e => { setAreaId(e.target.value || null); setSelecao(AREA_TODA); }}
                    style={selectStyle}
                  >
                    {areas.length === 0 && <option value="">Carregando…</option>}
                    {areas.map(a => <option key={a.id} value={a.id}>{a.nome}</option>)}
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {rotulo('Pessoa')}
                  <select value={selecao} onChange={e => setSelecao(e.target.value)} style={selectStyle}>
                    <option value={AREA_TODA}>Área toda</option>
                    {(historico?.pessoas ?? []).map(p => (
                      <option key={p.profileId} value={p.profileId}>{p.nome}</option>
                    ))}
                  </select>
                </label>
                <label style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {rotulo('Mês')}
                  <select value={mes} onChange={e => setMes(e.target.value)} style={selectStyle}>
                    {meses.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                  </select>
                </label>
              </div>
            </div>

            {error && (
              <p style={{ fontSize: '12px', color: 'var(--moni-status-overdue-text)', fontFamily: SANS, margin: 0 }}>
                Erro: {error}
              </p>
            )}

            {isLoading ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  {[0, 1, 2].map(i => (
                    <div key={i} style={{ height: '84px', borderRadius: 'var(--moni-radius-lg)', background: 'var(--moni-surface-200)', animation: 'pulse 1.5s ease-in-out infinite' }} />
                  ))}
                </div>
                {[0, 1].map(i => (
                  <div key={i} style={{ height: '160px', borderRadius: 'var(--moni-radius-lg)', background: 'var(--moni-surface-200)', animation: 'pulse 1.5s ease-in-out infinite' }} />
                ))}
              </div>
            ) : historico ? (
              <>
                {pessoa && (
                  <button
                    type="button"
                    onClick={() => setSelecao(AREA_TODA)}
                    style={{
                      alignSelf: 'flex-start',
                      fontSize: '13px',
                      fontFamily: SANS,
                      background: 'transparent',
                      color: 'var(--moni-text-secondary)',
                      border: '0.5px solid var(--moni-border-default)',
                      borderRadius: 'var(--moni-radius-md)',
                      padding: '6px 14px',
                      minHeight: '44px',
                      cursor: 'pointer',
                    }}
                  >
                    ← Voltar para {historico.area.nome}
                  </button>
                )}

                {pessoa ? <VisaoPessoa p={pessoa} /> : <VisaoArea h={historico} abrir={setSelecao} />}

                <p style={textoApoio}>
                  Mesmos números do Fechamento Boné Day
                  {historico.atualizadoAte
                    ? ` · fotos diárias até ${fmtDia(historico.atualizadoAte)}/${historico.atualizadoAte.slice(0, 4)}`
                    : ''}
                  {' '}· o resultado continua mudando enquanto houver conclusões no mês.
                </p>
              </>
            ) : (
              !error && (
                <p style={{ ...textoApoio, fontSize: '13px', fontStyle: 'italic' }}>
                  Selecione uma área para ver o histórico.
                </p>
              )
            )}
          </>
        )}
      </div>
    </div>
  );
}
