'use client';

import { createPortal } from 'react-dom';
import { useEffect, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Archive, ArrowLeft, ArrowRight, Copy, MoreHorizontal, RotateCcw, TrendingDown, TrendingUp } from 'lucide-react';
import {
  arquivarCard,
  desarquivarCard,
  moverCardParaFase,
  registrarConfirmacaoFaseLoteadores,
  registrarPerda,
  registrarGanho,
  buscarMotivosPerda,
} from '@/lib/actions/card-actions';
import { marcarDuplicadoPermuteiro, reativarCardPermuteiro } from '@/lib/actions/permuteiro-actions';
import { KANBAN_IDS } from '@/lib/constants/kanban-ids';
import {
  MOTIVOS_ARQUIVAMENTO_CATEGORIAS,
  MOTIVO_ARQUIVAMENTO_OBS_MAX,
  MOTIVO_ARQUIVAMENTO_OBS_MIN,
  formatMotivoArquivamento,
  isMotivoArquivamentoOutro,
} from '@/lib/kanban/motivos-arquivamento';
import {
  deveConfirmarSaidaFaseLoteadores,
  loteadoresAssinouTituloPorSlug,
  loteadoresConfirmacaoTitulo,
  type LoteadoresConfirmacaoFaseTipo,
} from '@/lib/kanban/loteadores-confirmacao-fase';
import {
  isErroGateJustificativaSla,
  justificativaSlaObrigatoria,
} from '@/lib/kanban/kanban-sla-justificativa';
import { obterJustificativaSlaFase, cardPrecisaJustificativaSlaQuebrado } from '@/lib/actions/kanban-sla-justificativa';
import { KanbanSlaJustificativaModal } from './KanbanSlaJustificativaModal';
import { LoteadoresIntencaoShowroomModal } from './LoteadoresIntencaoShowroomModal';
import {
  devePerguntarIntencaoShowroomPassagem,
  ERRO_INTENCAO_SHOWROOM_PASSAGEM_IMOB,
} from '@/lib/kanban/loteadores-passagem-waysers';

const PERDA_GANHO_ENABLED = true;

type FaseOpcao = { id: string; nome: string; ordem: number; slug?: string | null };

type Props = {
  cardId: string;
  origem?: 'legado' | 'nativo';
  basePath: string;
  kanbanNome?: string;
  kanbanId?: string;
  /** Slug da fase atual do card (para pop-up Assinou?). */
  faseAtualSlug?: string | null;
  /** Nome da fase atual (modal de justificativa de SLA). */
  faseAtualNome?: string | null;
  /** Id da fase atual (carregar/salvar justificativa de SLA). */
  faseAtualId?: string | null;
  /** Ordem da fase atual — usada para listar anteriores/futuras. */
  faseAtualOrdem?: number | null;
  /** Todas as fases ativas do funil (ordenadas). */
  fasesFunil?: FaseOpcao[];
  /** Próxima fase ativa do funil (por `ordem`). `null` quando o card já está na última fase. */
  proximaFase: FaseOpcao | null;
  cardArquivado?: boolean;
  cardResultado?: 'perda' | 'ganho' | null;
};

type Vista = 'menu' | 'arquivar' | 'perda' | 'ganho' | 'avancar' | 'voltar' | 'duplicado';

const LARGURA_MENU = 220;

export function KanbanCardMenu({
  cardId,
  origem = 'nativo',
  basePath,
  kanbanNome,
  kanbanId,
  faseAtualSlug = null,
  faseAtualNome = null,
  faseAtualId = null,
  faseAtualOrdem = null,
  fasesFunil = [],
  proximaFase,
  cardArquivado = false,
  cardResultado = null,
}: Props) {
  const router = useRouter();
  const [aberto, setAberto] = useState(false);
  const [vista, setVista] = useState<Vista>('menu');
  const [categoria, setCategoria] = useState('');
  const [observacaoOutro, setObservacaoOutro] = useState('');
  const [motivosPerda, setMotivosPerda] = useState<{ id: string; descricao: string }[]>([]);
  const [motivoSelecionado, setMotivoSelecionado] = useState('');
  const [justificativaPerda, setJustificativaPerda] = useState('');
  const [justificativaGanho, setJustificativaGanho] = useState('');
  const [idTerrenoOriginal, setIdTerrenoOriginal] = useState('');
  /** Funil Permuteiro – Terrenos: motivos próprios, descrição obrigatória, ganho pela fase, duplicados. */
  const isPermuteiro = kanbanId === KANBAN_IDS.PERMUTEIRO;
  const [erro, setErro] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const [assinouPendente, setAssinouPendente] = useState<{
    tipo: LoteadoresConfirmacaoFaseTipo;
    titulo: string;
    destino: FaseOpcao;
    justificativaSla?: string;
  } | null>(null);
  const [intencaoShowroomPendente, setIntencaoShowroomPendente] = useState<{
    destino: FaseOpcao;
    justificativaSla?: string;
  } | null>(null);
  const [slaPendente, setSlaPendente] = useState<{
    destino: FaseOpcao;
    faseOrigemNome: string;
    justificativaExistente: string | null;
    obrigatoria: boolean;
  } | null>(null);
  const [slaDraft, setSlaDraft] = useState('');
  const [salvandoSla, setSalvandoSla] = useState(false);
  const btnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const ordemAtual = faseAtualOrdem ?? null;
  const fasesFuturas =
    ordemAtual == null
      ? proximaFase
        ? [proximaFase]
        : []
      : [...fasesFunil]
          .filter((f) => f.ordem > ordemAtual)
          .sort((a, b) => a.ordem - b.ordem);
  const fasesAnteriores =
    ordemAtual == null
      ? []
      : [...fasesFunil]
          .filter((f) => f.ordem < ordemAtual)
          .sort((a, b) => b.ordem - a.ordem);

  const reposicionar = () => {
    const rect = btnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const left = Math.max(8, Math.min(rect.right - LARGURA_MENU, window.innerWidth - LARGURA_MENU - 8));
    setPos({ top: rect.bottom + 6, left });
  };

  useEffect(() => {
    if (!aberto) return;
    reposicionar();
    const onDown = (e: MouseEvent) => {
      if (
        menuRef.current && !menuRef.current.contains(e.target as Node) &&
        btnRef.current && !btnRef.current.contains(e.target as Node)
      ) {
        setAberto(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAberto(false);
    };
    const onReflow = () => reposicionar();
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', onReflow);
    window.addEventListener('scroll', onReflow, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', onReflow);
      window.removeEventListener('scroll', onReflow, true);
    };
  }, [aberto]);

  function toggle(e: React.MouseEvent) {
    e.stopPropagation();
    e.preventDefault();
    if (aberto) {
      setAberto(false);
      return;
    }
    setVista('menu');
    setCategoria('');
    setObservacaoOutro('');
    setMotivoSelecionado('');
    setJustificativaPerda('');
    setJustificativaGanho('');
    setIdTerrenoOriginal('');
    setErro(null);
    setAssinouPendente(null);
    reposicionar();
    setAberto(true);
  }

  function executarMoverPara(
    destino: FaseOpcao,
    justificativaSla?: string,
    intencaoShowroom?: boolean,
  ) {
    if (
      intencaoShowroom === undefined &&
      origem !== 'legado' &&
      devePerguntarIntencaoShowroomPassagem({
        kanbanId,
        faseOrigemSlug: faseAtualSlug,
        faseDestinoSlug: destino.slug,
      })
    ) {
      setIntencaoShowroomPendente({ destino, justificativaSla });
      setAberto(false);
      return;
    }
    setErro(null);
    startTransition(async () => {
      const res = await moverCardParaFase({
        cardId,
        novaFaseId: destino.id,
        basePath,
        kanbanNome,
        justificativaSlaQuebra: justificativaSla,
        intencaoShowroom,
        skipRevalidate: true,
      });
      if (!res.ok) {
        if (isErroGateJustificativaSla(res.error) && faseAtualId) {
          const resJust = await obterJustificativaSlaFase(cardId, faseAtualId);
          const justificativaExistente = resJust.ok ? resJust.justificativa : null;
          setSlaDraft('');
          setSlaPendente({
            destino,
            faseOrigemNome: String(faseAtualNome ?? '').trim() || String(faseAtualSlug ?? '').trim() || 'atual',
            justificativaExistente,
            obrigatoria: justificativaSlaObrigatoria(justificativaExistente),
          });
          return;
        }
        if (res.error === ERRO_INTENCAO_SHOWROOM_PASSAGEM_IMOB) {
          setIntencaoShowroomPendente({ destino, justificativaSla });
          return;
        }
        window.alert(res.error ?? 'Não foi possível mover o card de fase.');
        return;
      }
      setAssinouPendente(null);
      setSlaPendente(null);
      setAberto(false);
      // Refresh do board sem bloquear o fechamento do menu.
      startTransition(() => {
        router.refresh();
      });
    });
  }

  function handleEscolherDestino(destino: FaseOpcao, direcao: 'avancar' | 'voltar') {
    if (direcao === 'avancar') {
      startTransition(async () => {
        if (faseAtualId) {
          try {
            const precisa = await cardPrecisaJustificativaSlaQuebrado(cardId, destino.id);
            if (precisa) {
              const resJust = await obterJustificativaSlaFase(cardId, faseAtualId);
              const justificativaExistente = resJust.ok ? resJust.justificativa : null;
              setSlaDraft('');
              setSlaPendente({
                destino,
                faseOrigemNome:
                  String(faseAtualNome ?? '').trim() ||
                  String(faseAtualSlug ?? '').trim() ||
                  'atual',
                justificativaExistente,
                obrigatoria: justificativaSlaObrigatoria(justificativaExistente),
              });
              return;
            }
          } catch {
            /* segue para Assinou?/move — recovery no erro do gate */
          }
        }
        const tipo = deveConfirmarSaidaFaseLoteadores({
          kanbanId,
          faseSlug: faseAtualSlug,
          origemCard: origem,
          direcao: 'avancar',
        });
        if (tipo) {
          setAssinouPendente({
            tipo,
            titulo:
              loteadoresAssinouTituloPorSlug(faseAtualSlug) ?? loteadoresConfirmacaoTitulo(tipo),
            destino,
          });
          return;
        }
        executarMoverPara(destino);
      });
      return;
    }
    executarMoverPara(destino);
  }

  function confirmarAssinou(confirmou: boolean) {
    if (!confirmou) {
      setAssinouPendente(null);
      return;
    }
    if (!assinouPendente) return;
    const destino = assinouPendente.destino;
    const justificativaSla = assinouPendente.justificativaSla;
    startTransition(async () => {
      const reg = await registrarConfirmacaoFaseLoteadores({
        cardId,
        tipo: assinouPendente.tipo,
        basePath,
      });
      if (!reg.ok) {
        window.alert(reg.error ?? 'Não foi possível registrar a confirmação.');
        return;
      }
      executarMoverPara(destino, justificativaSla);
    });
  }

  function confirmarJustificativaSlaMenu() {
    if (!slaPendente) return;
    const complemento = slaDraft.trim();
    if (slaPendente.obrigatoria && !complemento) {
      window.alert('Informe a justificativa da quebra de SLA.');
      return;
    }
    const textoFinal = slaPendente.obrigatoria
      ? complemento
      : complemento
        ? [slaPendente.justificativaExistente, complemento].filter(Boolean).join('\n\n')
        : undefined;
    const destino = slaPendente.destino;
    setSlaPendente(null);
    setSlaDraft('');

    const tipo = deveConfirmarSaidaFaseLoteadores({
      kanbanId,
      faseSlug: faseAtualSlug,
      origemCard: origem,
      direcao: 'avancar',
    });
    if (tipo) {
      setAssinouPendente({
        tipo,
        titulo:
          loteadoresAssinouTituloPorSlug(faseAtualSlug) ?? loteadoresConfirmacaoTitulo(tipo),
        destino,
        justificativaSla: textoFinal,
      });
      return;
    }
    setSalvandoSla(true);
    try {
      executarMoverPara(destino, textoFinal);
    } finally {
      setSalvandoSla(false);
    }
  }

  function handleArquivar() {
    setErro(null);
    const cat = categoria.trim();
    if (!cat) {
      setErro('Selecione o motivo do arquivamento.');
      return;
    }
    const motivo = formatMotivoArquivamento(cat, observacaoOutro);
    if (isMotivoArquivamentoOutro(cat)) {
      const obs = observacaoOutro.trim();
      if (obs.length < MOTIVO_ARQUIVAMENTO_OBS_MIN || obs.length > MOTIVO_ARQUIVAMENTO_OBS_MAX) {
        setErro(`Para "Outro", descreva o motivo (${MOTIVO_ARQUIVAMENTO_OBS_MIN}–${MOTIVO_ARQUIVAMENTO_OBS_MAX} caracteres).`);
        return;
      }
    }
    startTransition(async () => {
      const res = await arquivarCard({ cardId, motivo, basePath, origem });
      if (!res.ok) {
        setErro(res.error ?? 'Não foi possível arquivar o card.');
        return;
      }
      setAberto(false);
      router.refresh();
    });
  }

  async function abrirPerda() {
    setErro(null);
    setVista('perda');
    if (motivosPerda.length === 0) {
      const m = await buscarMotivosPerda(kanbanId);
      setMotivosPerda(m);
    }
  }

  function handlePerda() {
    setErro(null);
    if (!motivoSelecionado) { setErro('Selecione o motivo da perda.'); return; }
    if (isPermuteiro && !justificativaPerda.trim()) { setErro('Descreva a perda.'); return; }
    startTransition(async () => {
      const res = await registrarPerda({
        cardId,
        motivoId: motivoSelecionado,
        justificativa: justificativaPerda || null,
        basePath,
        kanbanNome,
      });
      if (!res.ok) { setErro(res.error ?? 'Erro ao registrar perda.'); return; }
      setAberto(false);
      router.refresh();
    });
  }

  function handleGanho() {
    setErro(null);
    startTransition(async () => {
      const res = await registrarGanho({
        cardId,
        justificativa: justificativaGanho || null,
        basePath,
        kanbanNome,
      });
      if (!res.ok) { setErro(res.error ?? 'Erro ao registrar ganho.'); return; }
      setAberto(false);
      router.refresh();
    });
  }

  function handleDesarquivar() {
    setErro(null);
    // Permuteiro: reativar devolve o card à etapa em que estava e registra quem reativou.
    if (isPermuteiro) {
      if (!window.confirm('Reativar este terreno? Ele volta para a etapa em que estava.')) return;
      startTransition(async () => {
        const res = await reativarCardPermuteiro(cardId);
        if (!res.ok) { window.alert(res.error); return; }
        setAberto(false);
        router.refresh();
      });
      return;
    }
    if (!window.confirm('Desarquivar este card? Ele voltará a aparecer no kanban.')) return;
    startTransition(async () => {
      const res = await desarquivarCard({ cardId, basePath, origem });
      if (!res.ok) { setErro(res.error ?? 'Não foi possível desarquivar o card.'); return; }
      setAberto(false);
      router.refresh();
    });
  }

  function handleDuplicado() {
    setErro(null);
    const original = Number(idTerrenoOriginal.replace(/\D/g, ''));
    if (!Number.isInteger(original) || original <= 0) {
      setErro('Informe o ID do terreno original.');
      return;
    }
    startTransition(async () => {
      const res = await marcarDuplicadoPermuteiro({ cardId, idTerrenoOriginal: original });
      if (!res.ok) { setErro(res.error); return; }
      setAberto(false);
      router.refresh();
    });
  }

  const cardPerdaArquivada = cardArquivado && cardResultado === 'perda';

  const dropdown = aberto && pos ? (
    <div
      ref={menuRef}
      role="menu"
      style={{ position: 'fixed', top: pos.top, left: pos.left, zIndex: 9999, width: LARGURA_MENU }}
      className="moni-kanban-card-menu"
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
    >
      {vista === 'menu' && (
        <>
          {cardArquivado ? (
            <button
              type="button"
              role="menuitem"
              className="moni-kanban-card-menu-item"
              style={{ color: 'var(--moni-status-ok-text)' }}
              disabled={pending}
              onClick={handleDesarquivar}
            >
              <RotateCcw className="h-4 w-4 shrink-0" aria-hidden />
              <span>{cardPerdaArquivada ? 'Reativar' : 'Desarquivar'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                role="menuitem"
                className="moni-kanban-card-menu-item"
                disabled={fasesAnteriores.length === 0 || pending}
                title={
                  fasesAnteriores.length > 0
                    ? 'Escolher fase anterior'
                    : 'Já está na primeira fase'
                }
                onClick={() => {
                  setErro(null);
                  setVista('voltar');
                }}
              >
                <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden />
                <span>Voltar fase</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="moni-kanban-card-menu-item"
                disabled={fasesFuturas.length === 0 || pending}
                title={
                  fasesFuturas.length > 0
                    ? 'Escolher fase futura'
                    : 'Já está na última fase'
                }
                onClick={() => {
                  setErro(null);
                  setVista('avancar');
                }}
              >
                <ArrowRight className="h-4 w-4 shrink-0" aria-hidden />
                <span>Avançar fase</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="moni-kanban-card-menu-item moni-kanban-card-menu-item--danger"
                disabled={pending}
                onClick={() => { setErro(null); setVista('arquivar'); }}
              >
                <Archive className="h-4 w-4 shrink-0" aria-hidden />
                <span>Arquivar</span>
              </button>
              {PERDA_GANHO_ENABLED && (
                <>
                  <button
                    type="button"
                    role="menuitem"
                    className="moni-kanban-card-menu-item moni-kanban-card-menu-item--danger"
                    disabled={pending}
                    onClick={() => { setErro(null); void abrirPerda(); }}
                  >
                    <TrendingDown className="h-4 w-4 shrink-0" aria-hidden />
                    <span>Perda</span>
                  </button>
                  {isPermuteiro ? (
                    /* Permuteiro: o ganho é a chegada em "Opção assinada"; aqui entra o duplicado. */
                    <button
                      type="button"
                      role="menuitem"
                      className="moni-kanban-card-menu-item"
                      disabled={pending || cardResultado === 'ganho'}
                      title={cardResultado === 'ganho' ? 'Terreno com opção assinada' : undefined}
                      onClick={() => { setErro(null); setVista('duplicado'); }}
                    >
                      <Copy className="h-4 w-4 shrink-0" aria-hidden />
                      <span>Marcar como duplicado</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      role="menuitem"
                      className="moni-kanban-card-menu-item"
                      style={{ color: 'var(--moni-status-ok-text)' }}
                      disabled={pending}
                      onClick={() => { setErro(null); setVista('ganho'); }}
                    >
                      <TrendingUp className="h-4 w-4 shrink-0" aria-hidden />
                      <span>Ganho</span>
                    </button>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}

      {(vista === 'avancar' || vista === 'voltar') && (
        <div className="moni-kanban-card-menu-arquivar">
          <p className="moni-kanban-card-menu-label">
            {vista === 'avancar' ? 'Fase futura' : 'Fase anterior'}
          </p>
          <div className="max-h-52 space-y-1 overflow-y-auto">
            {(vista === 'avancar' ? fasesFuturas : fasesAnteriores).map((fase) => (
              <button
                key={fase.id}
                type="button"
                role="menuitem"
                className="moni-kanban-card-menu-item"
                disabled={pending}
                onClick={() =>
                  handleEscolherDestino(fase, vista === 'avancar' ? 'avancar' : 'voltar')
                }
                title={fase.nome}
              >
                <span className="min-w-0 flex-1 truncate text-left">{fase.nome}</span>
              </button>
            ))}
          </div>
          <div className="moni-kanban-card-menu-actions">
            <button
              type="button"
              className="moni-kanban-card-menu-btn moni-kanban-card-menu-btn--ghost"
              disabled={pending}
              onClick={() => {
                setVista('menu');
                setErro(null);
              }}
            >
              Voltar
            </button>
          </div>
        </div>
      )}

      {vista === 'arquivar' && (
        <div className="moni-kanban-card-menu-arquivar">
          <p className="moni-kanban-card-menu-label">Motivo do arquivamento</p>
          <select
            className="moni-kanban-card-menu-select"
            value={categoria}
            onChange={(e) => { setCategoria(e.target.value); setErro(null); }}
          >
            <option value="">Selecione…</option>
            {MOTIVOS_ARQUIVAMENTO_CATEGORIAS.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
          {isMotivoArquivamentoOutro(categoria) ? (
            <textarea
              className="moni-kanban-card-menu-textarea"
              value={observacaoOutro}
              onChange={(e) => setObservacaoOutro(e.target.value)}
              placeholder="Descreva o motivo…"
              rows={2}
              maxLength={MOTIVO_ARQUIVAMENTO_OBS_MAX}
            />
          ) : null}
          {erro ? <p className="moni-kanban-card-menu-erro">{erro}</p> : null}
          <div className="moni-kanban-card-menu-actions">
            <button
              type="button"
              className="moni-kanban-card-menu-btn moni-kanban-card-menu-btn--ghost"
              disabled={pending}
              onClick={() => { setVista('menu'); setErro(null); }}
            >
              Voltar
            </button>
            <button
              type="button"
              className="moni-kanban-card-menu-btn moni-kanban-card-menu-btn--danger"
              disabled={pending}
              onClick={handleArquivar}
            >
              {pending ? 'Arquivando…' : 'Arquivar'}
            </button>
          </div>
        </div>
      )}

      {vista === 'perda' && (
        <div className="moni-kanban-card-menu-arquivar">
          <p className="moni-kanban-card-menu-label">Motivo da perda</p>
          <select
            className="moni-kanban-card-menu-select"
            value={motivoSelecionado}
            onChange={(e) => { setMotivoSelecionado(e.target.value); setErro(null); }}
          >
            <option value="">Selecione…</option>
            {motivosPerda.map((m) => (
              <option key={m.id} value={m.id}>{m.descricao}</option>
            ))}
          </select>
          <textarea
            className="moni-kanban-card-menu-textarea"
            value={justificativaPerda}
            onChange={(e) => setJustificativaPerda(e.target.value)}
            placeholder={isPermuteiro ? 'Descreva a perda (obrigatório)…' : 'Justificativa adicional (opcional)…'}
            rows={2}
          />
          {erro && <p className="moni-kanban-card-menu-erro">{erro}</p>}
          <div className="moni-kanban-card-menu-actions">
            <button
              type="button"
              className="moni-kanban-card-menu-btn moni-kanban-card-menu-btn--ghost"
              disabled={pending}
              onClick={() => { setVista('menu'); setErro(null); }}
            >
              Voltar
            </button>
            <button
              type="button"
              className="moni-kanban-card-menu-btn moni-kanban-card-menu-btn--danger"
              disabled={pending}
              onClick={handlePerda}
            >
              {pending ? 'Registrando…' : 'Confirmar perda'}
            </button>
          </div>
        </div>
      )}

      {vista === 'duplicado' && (
        <div className="moni-kanban-card-menu-arquivar">
          <p className="moni-kanban-card-menu-label">Duplicado de qual terreno?</p>
          <input
            type="text"
            inputMode="numeric"
            className="moni-kanban-card-menu-select"
            value={idTerrenoOriginal}
            onChange={(e) => { setIdTerrenoOriginal(e.target.value.replace(/\D/g, '')); setErro(null); }}
            placeholder="ID do terreno original (ex.: 42)"
            aria-label="ID do terreno original"
            autoFocus
          />
          <p className="text-xs" style={{ color: 'var(--moni-text-tertiary)' }}>
            Este card vai para perda como duplicado e passa a apontar para o original.
          </p>
          {erro && <p className="moni-kanban-card-menu-erro">{erro}</p>}
          <div className="moni-kanban-card-menu-actions">
            <button
              type="button"
              className="moni-kanban-card-menu-btn moni-kanban-card-menu-btn--ghost"
              disabled={pending}
              onClick={() => { setVista('menu'); setErro(null); }}
            >
              Voltar
            </button>
            <button
              type="button"
              className="moni-kanban-card-menu-btn moni-kanban-card-menu-btn--danger"
              disabled={pending}
              onClick={handleDuplicado}
            >
              {pending ? 'Marcando…' : 'Marcar duplicado'}
            </button>
          </div>
        </div>
      )}

      {vista === 'ganho' && (
        <div className="moni-kanban-card-menu-arquivar">
          <p className="moni-kanban-card-menu-label">Registrar ganho</p>
          <textarea
            className="moni-kanban-card-menu-textarea"
            value={justificativaGanho}
            onChange={(e) => setJustificativaGanho(e.target.value)}
            placeholder="Justificativa (opcional)…"
            rows={3}
          />
          {erro && <p className="moni-kanban-card-menu-erro">{erro}</p>}
          <div className="moni-kanban-card-menu-actions">
            <button
              type="button"
              className="moni-kanban-card-menu-btn moni-kanban-card-menu-btn--ghost"
              disabled={pending}
              onClick={() => { setVista('menu'); setErro(null); }}
            >
              Voltar
            </button>
            <button
              type="button"
              className="moni-kanban-card-menu-btn"
              style={{ background: 'var(--moni-status-ok-bg)', color: 'var(--moni-status-ok-text)' }}
              disabled={pending}
              onClick={handleGanho}
            >
              {pending ? 'Registrando…' : 'Confirmar ganho'}
            </button>
          </div>
        </div>
      )}
    </div>
  ) : null;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={toggle}
        onMouseDown={(e) => e.stopPropagation()}
        className="moni-kanban-card-footer-menu"
        aria-label="Ações do card"
        aria-haspopup="menu"
        aria-expanded={aberto}
      >
        <MoreHorizontal className="h-4 w-4" aria-hidden />
      </button>
      {typeof document !== 'undefined' && dropdown ? createPortal(dropdown, document.body) : null}
      {assinouPendente && typeof document !== 'undefined'
        ? createPortal(
            <div className="fixed inset-0 z-[230] flex items-center justify-center bg-black/50 p-4">
              <div
                className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
                role="dialog"
                aria-modal="true"
                style={{
                  borderRadius: 'var(--moni-radius-lg)',
                  border: 'var(--moni-border-width) solid var(--moni-border-default)',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                <h3
                  className="text-base font-semibold"
                  style={{ fontFamily: 'var(--moni-font-display)', color: 'var(--moni-text-primary)' }}
                >
                  {assinouPendente.titulo}
                </h3>
                <p className="mt-3 text-sm" style={{ color: 'var(--moni-text-secondary)' }}>
                  Confirme se o documento foi assinado para avançar de fase.
                </p>
                <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => confirmarAssinou(false)}
                    className="min-h-[44px] rounded-lg px-4 py-2 text-sm font-medium"
                    style={{
                      borderRadius: 'var(--moni-radius-md)',
                      border: 'var(--moni-border-width) solid var(--moni-border-default)',
                      color: 'var(--moni-text-secondary)',
                    }}
                  >
                    Não
                  </button>
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() => confirmarAssinou(true)}
                    className="min-h-[44px] rounded-lg px-4 py-2 text-sm font-medium text-white"
                    style={{
                      borderRadius: 'var(--moni-radius-md)',
                      background: 'var(--moni-navy-800)',
                    }}
                  >
                    {pending ? 'Salvando…' : 'Sim'}
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
      {slaPendente && typeof document !== 'undefined'
        ? createPortal(
            <KanbanSlaJustificativaModal
              open
              faseOrigemNome={slaPendente.faseOrigemNome}
              faseDestinoNome={slaPendente.destino.nome}
              justificativaExistente={slaPendente.justificativaExistente}
              obrigatoria={slaPendente.obrigatoria}
              draft={slaDraft}
              onDraftChange={setSlaDraft}
              salvando={pending || salvandoSla}
              onCancel={() => {
                setSlaPendente(null);
                setSlaDraft('');
              }}
              onConfirm={confirmarJustificativaSlaMenu}
            />,
            document.body,
          )
        : null}
      {intencaoShowroomPendente && typeof document !== 'undefined'
        ? createPortal(
            <LoteadoresIntencaoShowroomModal
              open
              salvando={pending}
              onCancelar={() => setIntencaoShowroomPendente(null)}
              onResponder={(intencaoShowroom) => {
                const pendente = intencaoShowroomPendente;
                if (!pendente) return;
                setIntencaoShowroomPendente(null);
                executarMoverPara(pendente.destino, pendente.justificativaSla, intencaoShowroom);
              }}
            />,
            document.body,
          )
        : null}
    </>
  );
}
