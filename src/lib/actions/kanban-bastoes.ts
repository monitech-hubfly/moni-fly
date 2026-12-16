'use server';

import { revalidatePath } from 'next/cache';
import { KANBANS_COM_CHAMADO_JURIDICO, FASE_IDS, FASE_SLUGS, KANBAN_IDS } from '@/lib/constants/kanban-ids';
import { isFrankOrFranqueadoRole } from '@/lib/authz';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';
import {
  DESTINOS_ESTEIRA_MANUAL,
  destinosEsteiraManualParaKanban,
  deveExibirBotaoPreObraObraLoteadores,
  type DestinoEsteiraManualKey,
} from '@/lib/kanban/esteira-manual-destinos';
import { sincronizarTagAcoplamentoPaiDoFilho } from '@/lib/kanban/acoplamento-tag-pai';
import type { JuridicoPortfolioTagNome } from '@/lib/kanban/juridico-portfolio-tag';
import { garantirShadowKanbanCardLegadoPorId } from '@/lib/kanban/kanban-card-vinculos';
import { notificarTimeAcoplamentoNovoProjeto } from '@/lib/kanban/acoplamento-notificacoes';
import { registrarAvisoHomologacaoConcluida } from '@/lib/actions/fornecedores-rede';
import { inserirKanbanCardVinculo } from '@/lib/kanban/kanban-card-vinculos';
import {
  deveDispararBastaoAcoplamentoAutomatico,
  resolverCardPaiParaAcoplamento,
} from '@/lib/kanban/portfolio-paralelas';
import {
  reconciliarFranqueadoNoSyncGroup,
  resolverTituloCardKanban,
  sincronizarCamposCalculadoraBastaoFilho,
} from '@/lib/kanban/card-sync-group';
import { tipoKanbanHistoricoFromAcao } from '@/lib/kanban/kanban-historico-tipo';
import { resolveUsuarioNomeHistorico } from '@/lib/kanban/kanban-historico-actor';
import { executarBastaoJuridicoParaPortfolio } from '@/lib/kanban/juridico-portfolio-bastao-exec';
import { notificarConclusaoSolicitacaoComercial } from '@/lib/kanban/juridico-solicitacao-comercial-exec';
import { TIPO_NOTIFICACAO_SOLICITACAO_COMERCIAL } from '@/lib/kanban/juridico-solicitacao-comercial';

/** Verifica se já existe card filho no Funil Jurídico para o card pai. */
export async function existeChamadoJuridicoParaCard(cardPaiId: string): Promise<boolean> {
  const paiId = String(cardPaiId ?? '').trim();
  if (!paiId) return false;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return false;

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch {
    return false;
  }

  const { data: existente } = await db
    .from('kanban_cards')
    .select('id')
    .eq('origem_card_id', paiId)
    .eq('kanban_id', KANBAN_IDS.JURIDICO)
    .limit(1)
    .maybeSingle();

  return Boolean(existente?.id);
}

export type AbrirChamadoJuridicoResult =
  | { ok: true; cardFilhoId: string }
  | { ok: false; error: string; jaExiste?: boolean; cardFilhoId?: string };

export interface CriarCardFilhoParams {
  cardPaiId: string;
  kanbanDestinoId: string;
  faseDestinoSlug: string;
  titulo: string;
  projetoId: string | null;
  redeFranqueadoId: string | null;
  kanbanOrigemSlug: string;
  faseOrigemSlug: string;
  /** Bastão automático → Acoplamento / Jurídico: UUID do funil que disparou (migration 389). */
  origemKanbanId?: string | null;
  /** Funil Jurídico: origem do chamado (`portfolio` | `loteadores` | `comercial`). */
  juridicoOrigem?: 'portfolio' | 'loteadores' | 'comercial' | null;
  /** Funil Jurídico: tag da demanda. O tipo documental é a identidade do ciclo. */
  juridicoTagNome?: JuridicoPortfolioTagNome | null;
  /** Funil Jurídico: tipo documental do atendimento. Tem prioridade sobre a tag. */
  juridicoTipoContrato?: import('@/lib/kanban/juridico-tipo-documento').JuridicoTipoDocumento | null;
  /** Funil Crédito Obra: tranche da tag (1ª automática; 2ª–6ª cria card adicional). */
  creditoObraTranche?: 1 | 2 | 3 | 4 | 5 | 6;
}

export interface KanbanCardFilhoCriado {
  id: string;
  kanban_id: string;
  fase_id: string;
  titulo: string;
  origem_card_id: string | null;
  projeto_id: string | null;
  rede_franqueado_id: string | null;
  status: string;
  franqueado_id: string;
}

const CARD_FILHO_SELECT =
  'id, kanban_id, fase_id, titulo, origem_card_id, projeto_id, rede_franqueado_id, status, franqueado_id, arquivado';

type CamposSyncFilhoOperacoes = {
  processo_step_one_id?: string | null;
  projeto_id?: string | null;
  contrato_assinado_em?: string | null;
  opcao_assinada_em?: string | null;
  obra_iniciada_em?: string | null;
  obra_finalizada_em?: string | null;
};

/** Espelha processo e marcos do card Portfolio pai no filho de Operações. */
async function sincronizarFilhoOperacoesComPai(
  db: ReturnType<typeof createAdminClient>,
  cardPaiId: string,
  cardFilhoId: string,
): Promise<void> {
  const paiId = String(cardPaiId ?? '').trim();
  const filhoId = String(cardFilhoId ?? '').trim();
  if (!paiId || !filhoId) return;

  const { data: paiRow, error: errPai } = await db
    .from('kanban_cards')
    .select(
      'processo_step_one_id, projeto_id, contrato_assinado_em, opcao_assinada_em, obra_iniciada_em, obra_finalizada_em',
    )
    .eq('id', paiId)
    .maybeSingle();

  if (errPai || !paiRow) return;

  const pai = paiRow as CamposSyncFilhoOperacoes;
  const { data: filhoRow } = await db
    .from('kanban_cards')
    .select(
      'processo_step_one_id, projeto_id, contrato_assinado_em, opcao_assinada_em, obra_iniciada_em, obra_finalizada_em',
    )
    .eq('id', filhoId)
    .maybeSingle();

  const filho = (filhoRow ?? {}) as CamposSyncFilhoOperacoes;
  const patch: Record<string, string | null> = {};

  const procPai = String(pai.processo_step_one_id ?? '').trim();
  const procFilho = String(filho.processo_step_one_id ?? '').trim();
  if (procPai && procPai !== procFilho) patch.processo_step_one_id = procPai;

  const projPai = String(pai.projeto_id ?? '').trim();
  const projFilho = String(filho.projeto_id ?? '').trim();
  if (projPai && !projFilho) patch.projeto_id = projPai;

  for (const campo of [
    'contrato_assinado_em',
    'opcao_assinada_em',
    'obra_iniciada_em',
    'obra_finalizada_em',
  ] as const) {
    const valorPai = String(pai[campo] ?? '').trim();
    const valorFilho = String(filho[campo] ?? '').trim();
    if (valorPai && !valorFilho) patch[campo] = valorPai;
  }

  if (Object.keys(patch).length === 0) return;

  const { error: errUpd } = await db.from('kanban_cards').update(patch as never).eq('id', filhoId);
  if (errUpd) {
    console.error('[sincronizarFilhoOperacoesComPai]', errUpd.message);
  }
}

async function registrarAtividadeBastaoCardFilho(
  db: ReturnType<typeof createAdminClient>,
  cardFilhoId: string,
  tituloAtividade: string,
  descricao: string,
  criadoPor: string | null,
): Promise<void> {
  const { error: errAtiv } = await db.from('kanban_atividades').insert({
    card_id: cardFilhoId,
    titulo: tituloAtividade,
    descricao,
    tipo: 'atividade',
    status: 'concluida',
    prioridade: 'normal',
    ordem: 0,
    criado_por: criadoPor,
    origem: 'nativo',
    tema: 'bastao',
    times_ids: [],
  } as never);

  if (errAtiv) {
    console.error('[bastao] falha ao registrar atividade do card filho:', errAtiv.message);
  }
}

type CardFilhoExistenteRow = KanbanCardFilhoCriado & { arquivado?: boolean | null };

/** Busca filho por `origem_card_id` ou, se ausente, por `kanban_card_vinculos`. */
async function buscarCardFilhoExistente(
  db: ReturnType<typeof createAdminClient>,
  cardPaiId: string,
  kanbanDestinoId: string,
): Promise<CardFilhoExistenteRow | null> {
  const pai = String(cardPaiId ?? '').trim();
  const kid = String(kanbanDestinoId ?? '').trim();
  if (!pai || !kid) return null;

  const { data: porOrigem, error: errOrigem } = await db
    .from('kanban_cards')
    .select(CARD_FILHO_SELECT)
    .eq('origem_card_id', pai)
    .eq('kanban_id', kid)
    .limit(1)
    .maybeSingle();

  if (errOrigem) throw new Error(errOrigem.message);
  if (porOrigem?.id) return porOrigem as CardFilhoExistenteRow;

  const { data: vinculos, error: errVinc } = await db
    .from('kanban_card_vinculos')
    .select('card_origem_id, card_destino_id')
    .or(`card_origem_id.eq.${pai},card_destino_id.eq.${pai}`);

  if (errVinc) throw new Error(errVinc.message);

  const peerIds = new Set<string>();
  for (const row of vinculos ?? []) {
    const orig = String((row as { card_origem_id?: string | null }).card_origem_id ?? '').trim();
    const dest = String((row as { card_destino_id?: string | null }).card_destino_id ?? '').trim();
    if (orig === pai && dest && dest !== pai) peerIds.add(dest);
    else if (dest === pai && orig && orig !== pai) peerIds.add(orig);
  }

  if (peerIds.size === 0) return null;

  const { data: peers, error: errPeers } = await db
    .from('kanban_cards')
    .select(CARD_FILHO_SELECT)
    .in('id', [...peerIds])
    .eq('kanban_id', kid);

  if (errPeers) throw new Error(errPeers.message);

  const list = (peers ?? []) as CardFilhoExistenteRow[];
  if (list.length === 0) return null;

  const ativo = list.find((c) => !Boolean(c.arquivado));
  if (ativo) return ativo;

  return list[0] ?? null;
}

async function resolverCamposOrigemKanbanBastao(
  db: ReturnType<typeof createAdminClient>,
  origemKanbanId: string | null | undefined,
): Promise<{ origem_kanban_id: string | null; origem_kanban_nome: string | null }> {
  const kid = String(origemKanbanId ?? '').trim();
  if (!kid) {
    return { origem_kanban_id: null, origem_kanban_nome: null };
  }

  try {
    const { data: kb, error } = await db.from('kanbans').select('id, nome').eq('id', kid).maybeSingle();
    if (error || !kb?.id) {
      return { origem_kanban_id: null, origem_kanban_nome: null };
    }
    const nome = String((kb as { nome?: string | null }).nome ?? '').trim();
    return {
      origem_kanban_id: String(kb.id),
      origem_kanban_nome: nome || null,
    };
  } catch {
    return { origem_kanban_id: null, origem_kanban_nome: null };
  }
}

function juridicoOrigemPorKanbanPai(
  kanbanId: string | null | undefined,
): 'portfolio' | 'loteadores' | null {
  const kid = String(kanbanId ?? '').trim();
  if (kid === KANBAN_IDS.PORTFOLIO) return 'portfolio';
  if (kid === KANBAN_IDS.LOTEADORES) return 'loteadores';
  /**
   * Pré Obra e Obra não grava juridico_origem.
   * A origem real fica em origem_kanban_id / origem_kanban_nome.
   * "comercial" é a solicitação do Comercial (COF / Cto de Franquia), sem card pai no Hub Fly.
   */
  return null;
}

function destinoPrecisaOrigemKanbanId(kanbanDestinoId: string): boolean {
  return (
    kanbanDestinoId === KANBAN_IDS.ACOPLAMENTO || kanbanDestinoId === KANBAN_IDS.JURIDICO
  );
}

/**
 * Cria card filho no kanban de destino (bastão) com vínculo e atividade de auditoria.
 * Idempotente: se já existir filho ativo com `origem_card_id` = pai no mesmo kanban, retorna null.
 * Se existir filho arquivado, desarquiva e reposiciona na fase de destino.
 * Funil Jurídico não usa essa reabertura: ciclo novo é outro card, por pai + tipo documental.
 */
export async function criarCardFilho(
  params: CriarCardFilhoParams,
): Promise<KanbanCardFilhoCriado | null> {
  const cardPaiId = String(params.cardPaiId ?? '').trim();
  const kanbanDestinoId = String(params.kanbanDestinoId ?? '').trim();
  const faseDestinoSlug = String(params.faseDestinoSlug ?? '').trim();
  let titulo = String(params.titulo ?? '').trim();

  if (!cardPaiId || !kanbanDestinoId || !faseDestinoSlug || !titulo) {
    throw new Error('Parâmetros inválidos para criar card filho.');
  }

  let user: { id: string } | null = null;
  try {
    const supabase = await createClient();
    const got = await supabase.auth.getUser();
    user = got.data.user;
  } catch {
    user = null;
  }

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new Error(`Serviço indisponível: ${msg}`);
  }

  const ehJuridico = kanbanDestinoId === KANBAN_IDS.JURIDICO;
  let tipoJuridicoResolvido: import('@/lib/kanban/juridico-tipo-documento').JuridicoTipoDocumento | null =
    null;
  let tagJuridico: import('@/lib/kanban/juridico-portfolio-tag').JuridicoPortfolioTagNome | null = null;
  if (ehJuridico) {
    const { isJuridicoTipoDocumento, tagPortfolioPorTipoDocumento, tipoDocumentoPorTagJuridico } =
      await import('@/lib/kanban/juridico-tipo-documento');
    const { isJuridicoPortfolioTagNome } = await import('@/lib/kanban/juridico-portfolio-tag');
    tipoJuridicoResolvido = isJuridicoTipoDocumento(params.juridicoTipoContrato)
      ? params.juridicoTipoContrato
      : tipoDocumentoPorTagJuridico(params.juridicoTagNome);
    tagJuridico =
      (params.juridicoTagNome && isJuridicoPortfolioTagNome(params.juridicoTagNome)
        ? params.juridicoTagNome
        : null) ?? tagPortfolioPorTipoDocumento(tipoJuridicoResolvido);
    if (tipoJuridicoResolvido) {
      const { buscarAtendimentoJuridicoAberto } = await import(
        '@/lib/kanban/juridico-atendimento-ciclo'
      );
      const aberto = await buscarAtendimentoJuridicoAberto(db, cardPaiId, tipoJuridicoResolvido);
      if (aberto?.id) {
        if (tagJuridico) {
          try {
            const { aplicarTagJuridicoPortfolio } = await import('@/lib/kanban/juridico-portfolio-tag');
            await aplicarTagJuridicoPortfolio(db, aberto.id, tagJuridico, kanbanDestinoId);
          } catch (e) {
            console.error('[bastao] tag juridico atendimento aberto:', e);
          }
        }
        const { data: row } = await db
          .from('kanban_cards')
          .select(CARD_FILHO_SELECT)
          .eq('id', aberto.id)
          .maybeSingle();
        if (row?.id) return row as KanbanCardFilhoCriado;
      }
    }
  }

  const existente = ehJuridico
    ? null
    : kanbanDestinoId === KANBAN_IDS.CREDITO_OBRA &&
        params.creditoObraTranche != null &&
        params.creditoObraTranche > 1
      ? null
      : await buscarCardFilhoExistente(db, cardPaiId, kanbanDestinoId);

  if (existente?.id && !Boolean(existente.arquivado)) {
    if (kanbanDestinoId === KANBAN_IDS.OPERACOES) {
      await sincronizarFilhoOperacoesComPai(db, cardPaiId, String(existente.id));
    }
    return null;
  }

  const { data: fase, error: errFase } = await db
    .from('kanban_fases')
    .select('id')
    .eq('kanban_id', kanbanDestinoId)
    .eq('slug', faseDestinoSlug)
    .eq('ativo', true)
    .order('ordem', { ascending: true })
    .limit(1)
    .maybeSingle();

  if (errFase) throw new Error(errFase.message);
  if (!fase?.id) {
    throw new Error(
      `Fase "${faseDestinoSlug}" não encontrada no kanban de destino (${kanbanDestinoId}).`,
    );
  }

  const { data: cardPai, error: errPai } = await db
    .from('kanban_cards')
    .select(
      'id, franqueado_id, titulo, nome_condominio, quadra, lote, condominio_id, rede_franqueado_id, rede_loteador_id',
    )
    .eq('id', cardPaiId)
    .maybeSingle();

  if (errPai) throw new Error(errPai.message);
  if (!cardPai?.id) throw new Error('Card pai não encontrado.');

  const paiRow = cardPai as {
    id: string;
    franqueado_id?: string;
    titulo?: string | null;
    nome_condominio?: string | null;
    quadra?: string | null;
    lote?: string | null;
    condominio_id?: string | null;
    rede_franqueado_id?: string | null;
    rede_loteador_id?: string | null;
  };

  const redeFranqueadoId = params.redeFranqueadoId ?? paiRow.rede_franqueado_id ?? null;
  let redeLoteadorId = String(paiRow.rede_loteador_id ?? '').trim() || null;
  if (!redeLoteadorId) {
    const { resolverRedeLoteadorIdNaCadeia } = await import('@/lib/kanban/card-dados-laterais-pai');
    redeLoteadorId = await resolverRedeLoteadorIdNaCadeia(db, cardPaiId);
  }
  const nomeCondominio = paiRow.nome_condominio ?? null;
  const quadra = paiRow.quadra ?? null;
  const lote = paiRow.lote ?? null;
  const condominioId = paiRow.condominio_id ?? null;

  const tituloCalculado = await resolverTituloCardKanban(db, {
    rede_franqueado_id: redeFranqueadoId,
    nome_condominio: nomeCondominio,
    quadra,
    lote,
    titulo: String(paiRow.titulo ?? titulo).trim() || titulo,
  });
  if (tituloCalculado) titulo = tituloCalculado;

  const franqueadoId = String(paiRow.franqueado_id ?? '').trim();
  if (!franqueadoId) throw new Error('Card pai sem franqueado_id.');

  const faseId = String(fase.id);
  const criadoPor = user?.id ?? null;
  const origemLabel = `${params.kanbanOrigemSlug} / ${params.faseOrigemSlug}`;
  const destinoLabel = faseDestinoSlug;

  if (existente?.id && !ehJuridico) {
    const filhoId = String(existente.id);
    const reativarPayload: Record<string, unknown> = {
      fase_id: faseId,
      titulo,
      projeto_id: params.projetoId ?? null,
      rede_franqueado_id: redeFranqueadoId,
      nome_condominio: nomeCondominio,
      quadra,
      lote,
      condominio_id: condominioId,
      franqueado_id: franqueadoId,
      rede_loteador_id: redeLoteadorId,
      status: 'ativo',
      origem_card_id: cardPaiId,
      arquivado: false,
      arquivado_em: null,
      arquivado_por: null,
      motivo_arquivamento: null,
    };
    if (destinoPrecisaOrigemKanbanId(kanbanDestinoId) && params.origemKanbanId) {
      const origemKanban = await resolverCamposOrigemKanbanBastao(db, params.origemKanbanId);
      reativarPayload.origem_kanban_id = origemKanban.origem_kanban_id;
      reativarPayload.origem_kanban_nome = origemKanban.origem_kanban_nome;
    }
    if (kanbanDestinoId === KANBAN_IDS.JURIDICO && params.juridicoOrigem) {
      reativarPayload.juridico_origem = params.juridicoOrigem;
    }
    if (kanbanDestinoId === KANBAN_IDS.JURIDICO && params.juridicoTagNome) {
      const { tipoDocumentoPorTagJuridico } = await import('@/lib/kanban/juridico-tipo-documento');
      const tipoDoc = tipoDocumentoPorTagJuridico(params.juridicoTagNome);
      if (tipoDoc) reativarPayload.juridico_tipo_contrato = tipoDoc;
    }
    const { data: filhoReativado, error: errReativar } = await db
      .from('kanban_cards')
      .update(reativarPayload as never)
      .eq('id', filhoId)
      .select(CARD_FILHO_SELECT)
      .single();

    if (errReativar) throw new Error(errReativar.message);
    if (!filhoReativado?.id) throw new Error('Não foi possível reativar o card filho arquivado.');

    const healFranq = await reconciliarFranqueadoNoSyncGroup(db, cardPaiId);
    if (!healFranq.ok) throw new Error(healFranq.error);

    if (kanbanDestinoId === KANBAN_IDS.ACOPLAMENTO && faseDestinoSlug === 'modelagem_terreno') {
      void notificarTimeAcoplamentoNovoProjeto({
        cardFilhoId: filhoId,
        tituloCard: titulo,
        basePath: '/funil-acoplamento',
        excluirUserId: criadoPor,
      });
    }

    await registrarAtividadeBastaoCardFilho(
      db,
      filhoId,
      `Card reativado por bastão automático (${origemLabel} → ${destinoLabel})`,
      `Origem: card ${cardPaiId}. Card filho arquivado ${filhoId} desarquivado e reposicionado na fase ${faseDestinoSlug}.`,
      criadoPor,
    );

    const {
      aplicarResponsavelFasePadraoAoCard,
      aplicarResponsavelDaFasePadraoSeVazio,
      aplicarResponsaveisPadraoTodasFasesJuridico,
    } = await import('@/lib/kanban/responsavel-fase-checklist');
    if (kanbanDestinoId === KANBAN_IDS.JURIDICO) {
      await aplicarResponsaveisPadraoTodasFasesJuridico(db, filhoId, criadoPor);
    } else if (kanbanDestinoId !== KANBAN_IDS.HDM_MODELO_VIRTUAL) {
      await aplicarResponsavelFasePadraoAoCard(db, filhoId, faseId, kanbanDestinoId, criadoPor);
      await aplicarResponsavelDaFasePadraoSeVazio(db, filhoId, faseId, criadoPor);
    }

    const syncCalc = await sincronizarCamposCalculadoraBastaoFilho(db, cardPaiId, filhoId, {
      faseDestinoId: faseId,
      faseDestinoSlug: faseDestinoSlug,
      actorUserId: criadoPor,
    });
    if (!syncCalc.ok) throw new Error(syncCalc.error);

    if (kanbanDestinoId === KANBAN_IDS.CREDITO_OBRA) {
      const { aplicarTagTrancheCreditoObra } = await import('@/lib/kanban/credito-obra-tag-tranche');
      const tranche = params.creditoObraTranche ?? 1;
      await aplicarTagTrancheCreditoObra(db, filhoId, tranche, kanbanDestinoId);
    }

    if (kanbanDestinoId === KANBAN_IDS.JURIDICO && params.juridicoTagNome) {
      const { aplicarTagJuridicoPortfolio } = await import('@/lib/kanban/juridico-portfolio-tag');
      await aplicarTagJuridicoPortfolio(db, filhoId, params.juridicoTagNome, kanbanDestinoId);
    }

    return filhoReativado as KanbanCardFilhoCriado;
  }

  const insertPayload: Record<string, unknown> = {
    kanban_id: kanbanDestinoId,
    fase_id: faseId,
    titulo,
    origem_card_id: cardPaiId,
    projeto_id: params.projetoId ?? null,
    rede_franqueado_id: redeFranqueadoId,
    nome_condominio: nomeCondominio,
    quadra,
    lote,
    condominio_id: condominioId,
    franqueado_id: franqueadoId,
    rede_loteador_id: redeLoteadorId,
    status: 'ativo',
  };

  if (destinoPrecisaOrigemKanbanId(kanbanDestinoId) && params.origemKanbanId) {
    const origemKanban = await resolverCamposOrigemKanbanBastao(db, params.origemKanbanId);
    insertPayload.origem_kanban_id = origemKanban.origem_kanban_id;
    insertPayload.origem_kanban_nome = origemKanban.origem_kanban_nome;
  }

  if (kanbanDestinoId === KANBAN_IDS.JURIDICO) {
    insertPayload.juridico_bolinha_count = 1;
    if (params.juridicoOrigem) insertPayload.juridico_origem = params.juridicoOrigem;
    if (tipoJuridicoResolvido) insertPayload.juridico_tipo_contrato = tipoJuridicoResolvido;
  }

  const { data: filho, error: errInsert } = await db
    .from('kanban_cards')
    .insert(insertPayload as never)
    .select(CARD_FILHO_SELECT)
    .single();

  if (errInsert) throw new Error(errInsert.message);
  if (!filho?.id) throw new Error('Não foi possível criar o card filho.');

  const cardFilhoId = String(filho.id);

  const inserirVinculo = async (tipo: string) =>
    inserirKanbanCardVinculo(db, {
      cardOrigemId: cardPaiId,
      cardDestinoId: cardFilhoId,
      tipoVinculo: tipo,
      criadoPor,
    });

  let { error: errVinc } = await inserirVinculo('originou');
  if (errVinc?.code === '23514') {
    ({ error: errVinc } = await inserirVinculo('relacionado'));
  }
  if (errVinc && errVinc.code !== '23505') {
    throw new Error(errVinc.message);
  }

  const healFranq = await reconciliarFranqueadoNoSyncGroup(db, cardPaiId);
  if (!healFranq.ok) {
    console.error('[bastao] reconciliarFranqueadoNoSyncGroup:', healFranq.error);
  }

  if (kanbanDestinoId === KANBAN_IDS.ACOPLAMENTO && faseDestinoSlug === 'modelagem_terreno') {
    void notificarTimeAcoplamentoNovoProjeto({
      cardFilhoId,
      tituloCard: titulo,
      basePath: '/funil-acoplamento',
      excluirUserId: criadoPor,
    });
  }

  await registrarAtividadeBastaoCardFilho(
    db,
    cardFilhoId,
    `Card criado por bastão automático (${origemLabel} → ${destinoLabel})`,
    `Origem: card ${cardPaiId}. Destino: kanban ${kanbanDestinoId}, fase ${faseDestinoSlug}.`,
    criadoPor,
  );

  const {
    aplicarResponsavelFasePadraoAoCard,
    aplicarResponsavelDaFasePadraoSeVazio,
    aplicarResponsaveisPadraoTodasFasesJuridico,
  } = await import('@/lib/kanban/responsavel-fase-checklist');
  try {
    if (kanbanDestinoId === KANBAN_IDS.JURIDICO) {
      await aplicarResponsaveisPadraoTodasFasesJuridico(db, cardFilhoId, criadoPor);
    } else if (kanbanDestinoId !== KANBAN_IDS.HDM_MODELO_VIRTUAL) {
      await aplicarResponsavelFasePadraoAoCard(db, cardFilhoId, faseId, kanbanDestinoId, criadoPor);
      await aplicarResponsavelDaFasePadraoSeVazio(db, cardFilhoId, faseId, criadoPor);
    }
  } catch (e) {
    console.error('[bastao] responsavel fase padrao:', e);
  }

  const syncCalc = await sincronizarCamposCalculadoraBastaoFilho(db, cardPaiId, cardFilhoId, {
    faseDestinoId: faseId,
    faseDestinoSlug: faseDestinoSlug,
    actorUserId: criadoPor,
  });
  if (!syncCalc.ok) {
    console.error('[bastao] sync calculadora filho:', syncCalc.error);
  }

  if (kanbanDestinoId === KANBAN_IDS.CREDITO_OBRA) {
    try {
      const { aplicarTagTrancheCreditoObra } = await import('@/lib/kanban/credito-obra-tag-tranche');
      const tranche = params.creditoObraTranche ?? 1;
      await aplicarTagTrancheCreditoObra(db, cardFilhoId, tranche, kanbanDestinoId);
    } catch (e) {
      console.error('[bastao] tag tranche credito obra:', e);
    }
  }

  if (kanbanDestinoId === KANBAN_IDS.JURIDICO && tagJuridico) {
    try {
      const { aplicarTagJuridicoPortfolio } = await import('@/lib/kanban/juridico-portfolio-tag');
      await aplicarTagJuridicoPortfolio(db, cardFilhoId, tagJuridico, kanbanDestinoId);
    } catch (e) {
      console.error('[bastao] tag juridico portfolio:', e);
    }
  }

  return filho as KanbanCardFilhoCriado;
}

/**
 * Cria card no Funil Jurídico a partir de Portfolio / Loteadores / Operações (ação manual).
 */
export async function abrirChamadoJuridicoDoCard(
  cardPaiId: string,
  juridicoTipoContrato: string,
  basePath?: string,
): Promise<AbrirChamadoJuridicoResult> {
  const paiId = String(cardPaiId ?? '').trim();
  if (!paiId) return { ok: false, error: 'Card inválido.' };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Faça login para continuar.' };

  const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  if (isFrankOrFranqueadoRole((prof as { role?: string | null } | null)?.role)) {
    return { ok: false, error: 'Sem permissão para abrir chamado jurídico.' };
  }

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Serviço indisponível: ${msg}` };
  }

  const { data: paiRow, error: errPai } = await db
    .from('kanban_cards')
    .select('id, titulo, kanban_id, projeto_id, rede_franqueado_id, fase_id')
    .eq('id', paiId)
    .maybeSingle();

  if (errPai) return { ok: false, error: errPai.message };
  if (!paiRow?.id) return { ok: false, error: 'Card não encontrado.' };

  const pai = paiRow as {
    id: string;
    titulo?: string | null;
    kanban_id?: string | null;
    projeto_id?: string | null;
    rede_franqueado_id?: string | null;
    fase_id?: string | null;
  };

  const kanbanId = String(pai.kanban_id ?? '').trim();
  if (!(KANBANS_COM_CHAMADO_JURIDICO as readonly string[]).includes(kanbanId)) {
    return { ok: false, error: 'Este funil não permite abrir chamado jurídico manualmente.' };
  }

  const { isJuridicoTipoDocumento } = await import('@/lib/kanban/juridico-tipo-documento');
  if (!isJuridicoTipoDocumento(juridicoTipoContrato)) {
    return { ok: false, error: 'Informe o tipo documental antes de abrir o atendimento jurídico.' };
  }
  const { buscarAtendimentoJuridicoAberto, MSG_ATENDIMENTO_JURIDICO_EM_ANDAMENTO } = await import(
    '@/lib/kanban/juridico-atendimento-ciclo'
  );
  const aberto = await buscarAtendimentoJuridicoAberto(db, paiId, juridicoTipoContrato);
  if (aberto?.id) {
    return {
      ok: false,
      error: MSG_ATENDIMENTO_JURIDICO_EM_ANDAMENTO,
      jaExiste: true,
      cardFilhoId: aberto.id,
    };
  }

  const faseId = String(pai.fase_id ?? '').trim();
  let faseOrigemSlug = 'desconhecida';
  if (faseId) {
    const { data: faseRow } = await db.from('kanban_fases').select('slug').eq('id', faseId).maybeSingle();
    faseOrigemSlug = String((faseRow as { slug?: string | null } | null)?.slug ?? '').trim() || faseOrigemSlug;
  }

  try {
    const filho = await criarCardFilho({
      cardPaiId: paiId,
      kanbanDestinoId: KANBAN_IDS.JURIDICO,
      faseDestinoSlug: 'juridico_recebimento',
      titulo: String(pai.titulo ?? '').trim() || 'Chamado jurídico',
      projetoId: pai.projeto_id ?? null,
      redeFranqueadoId: pai.rede_franqueado_id ?? null,
      kanbanOrigemSlug: kanbanOrigemSlugPorId(kanbanId),
      faseOrigemSlug,
      origemKanbanId: kanbanId,
      juridicoOrigem: juridicoOrigemPorKanbanPai(kanbanId),
      juridicoTipoContrato,
    });

    if (!filho?.id) {
      return { ok: false, error: MSG_ATENDIMENTO_JURIDICO_EM_ANDAMENTO, jaExiste: true };
    }

    revalidatePath(basePath?.trim() || '/');
    revalidatePath('/funil-juridico');
    return { ok: true, cardFilhoId: String(filho.id) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}

const KANBAN_ID_TO_ORIGEM_SLUG: Record<string, string> = {
  [KANBAN_IDS.STEP_ONE]: 'step-one',
  [KANBAN_IDS.PORTFOLIO]: 'portfolio',
  [KANBAN_IDS.ACOPLAMENTO]: 'acoplamento',
  [KANBAN_IDS.CONTABILIDADE]: 'contabilidade',
  [KANBAN_IDS.CREDITO_OBRA]: 'credito',
  [KANBAN_IDS.LOTEADORES]: 'loteadores',
  [KANBAN_IDS.OPERACOES]: 'operacoes',
  [KANBAN_IDS.JURIDICO]: 'juridico',
  [KANBAN_IDS.MONI_CAPITAL]: 'moni-capital',
  [KANBAN_IDS.CONTRATACOES]: 'contratacoes',
  [KANBAN_IDS.HDM_PRODUTO]: 'hdm-produto',
  [KANBAN_IDS.HDM_MODELO_VIRTUAL]: 'hdm-modelo-virtual',
  [KANBAN_IDS.HDM_HOMOLOGACOES]: 'hdm-homologacoes',
  [KANBAN_IDS.PROJETO_LEGAL]: 'projeto-legal',
  [KANBAN_IDS.PROJETOS_LOCAIS]: 'projetos-locais',
  [KANBAN_IDS.PROJETOS_LEGAIS]: 'projetos-legais',
  [KANBAN_IDS.SHOWROOM]: 'showroom',
  [KANBAN_IDS.IMOB]: 'imob',
};

type BastaoDestino = {
  kanbanDestinoId: string;
  faseDestinoSlug: string;
  flag?: null;
  /** Tag aplicada no card filho do Funil Jurídico. */
  juridicoTagNome?: JuridicoPortfolioTagNome;
};

type CardPaiBastao = {
  id: string;
  titulo: string;
  projeto_id: string | null;
  rede_franqueado_id: string | null;
  kanban_id: string;
};

function kanbanOrigemSlugPorId(kanbanId: string): string {
  return KANBAN_ID_TO_ORIGEM_SLUG[kanbanId] ?? kanbanId;
}

async function checklistFaseObrigatoriaCompleto(cardId: string, faseId: string): Promise<boolean> {
  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch {
    return false;
  }

  const { data: itens, error: errItens } = await db
    .from('kanban_fase_checklist_itens')
    .select('id')
    .eq('fase_id', faseId)
    .eq('obrigatorio', true);

  if (errItens) return false;
  const obrigatorios = (itens ?? []) as { id: string }[];
  if (obrigatorios.length === 0) return true;

  const itemIds = obrigatorios.map((i) => i.id);
  const { data: respostas, error: errResp } = await db
    .from('kanban_fase_checklist_respostas')
    .select('item_id, valor')
    .eq('card_id', cardId)
    .in('item_id', itemIds);

  if (errResp) return false;

  const comValor = new Set<string>();
  for (const r of (respostas ?? []) as { item_id: string; valor: string | null }[]) {
    if (String(r.valor ?? '').trim()) comValor.add(r.item_id);
  }
  return itemIds.every((id) => comValor.has(id));
}

/** Ritual de encerramento: card Portfolio pai concluído após Operações entregue + checklist 100%. */
async function finalizarCardPortfolioRitualEncerramento(cardPaiId: string): Promise<void> {
  const paiId = String(cardPaiId ?? '').trim();
  if (!paiId) return;

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[ritualEncerramento] admin client:', e);
    return;
  }

  const { data: paiRow, error: errPai } = await db
    .from('kanban_cards')
    .select('id, kanban_id, concluido, arquivado, titulo, franqueado_id')
    .eq('id', paiId)
    .maybeSingle();

  if (errPai || !paiRow?.id) {
    if (errPai) console.error('[ritualEncerramento] card pai:', errPai.message);
    return;
  }

  const row = paiRow as {
    id: string;
    kanban_id?: string;
    concluido?: boolean | null;
    arquivado?: boolean | null;
    titulo?: string | null;
    franqueado_id?: string | null;
  };

  if (String(row.kanban_id ?? '') !== KANBAN_IDS.PORTFOLIO) return;
  if (Boolean(row.concluido) || Boolean(row.arquivado)) return;

  const now = new Date().toISOString();
  const { error: errUpd } = await db
    .from('kanban_cards')
    .update({
      concluido: true,
      concluido_em: now,
      concluido_por: null,
    } as never)
    .eq('id', paiId);

  if (errUpd) {
    console.error('[ritualEncerramento] update pai:', errUpd.message);
    return;
  }

  const titulo = String(row.titulo ?? '').trim() || 'Card';
  const usuarioId = String(row.franqueado_id ?? '').trim() || null;
  const usuarioNome = await resolveUsuarioNomeHistorico(db, usuarioId);
  const { error: errHist } = await db.from('kanban_historico').insert({
    card_id: paiId,
    usuario_id: usuarioId,
    usuario_nome: usuarioNome,
    acao: 'card_finalizado',
    tipo: tipoKanbanHistoricoFromAcao('card_finalizado'),
    detalhe: {
      tipo: 'ritual_encerramento_operacoes',
      descricao: `Ritual de encerramento: Operações entregue com checklist completo — Portfolio "${titulo}" finalizado.`,
    },
  } as never);

  if (errHist) {
    console.error('[ritualEncerramento] historico:', errHist.message);
  }

  revalidatePath('/portfolio');
  revalidatePath('/operacoes');
  revalidatePath('/');
}

async function executarRitualEncerramentoOperacoes(cardOperacoesId: string): Promise<void> {
  const cid = String(cardOperacoesId ?? '').trim();
  if (!cid) return;

  const completo = await checklistFaseObrigatoriaCompleto(cid, FASE_IDS.OPERACOES_ENTREGUE);
  if (!completo) return;

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[ritualEncerramento] admin client:', e);
    return;
  }

  const { data: filhoRow, error: errFilho } = await db
    .from('kanban_cards')
    .select('origem_card_id, kanban_id')
    .eq('id', cid)
    .maybeSingle();

  if (errFilho) {
    console.error('[ritualEncerramento] card operações:', errFilho.message);
    return;
  }

  const filho = filhoRow as { origem_card_id?: string | null; kanban_id?: string } | null;
  if (String(filho?.kanban_id ?? '') !== KANBAN_IDS.OPERACOES) return;

  const origemCardId = String(filho?.origem_card_id ?? '').trim();
  if (!origemCardId) return;

  await finalizarCardPortfolioRitualEncerramento(origemCardId);
}

async function dispararBastao(
  pai: CardPaiBastao,
  faseOrigemSlug: string,
  destino: BastaoDestino,
): Promise<void> {
  if (
    destino.kanbanDestinoId === KANBAN_IDS.ACOPLAMENTO &&
    !deveDispararBastaoAcoplamentoAutomatico(faseOrigemSlug, pai.kanban_id)
  ) {
    return;
  }

  try {
    const filho = await criarCardFilho({
      cardPaiId: pai.id,
      kanbanDestinoId: destino.kanbanDestinoId,
      faseDestinoSlug: destino.faseDestinoSlug,
      titulo: pai.titulo,
      projetoId: pai.projeto_id,
      redeFranqueadoId: pai.rede_franqueado_id,
      kanbanOrigemSlug: kanbanOrigemSlugPorId(pai.kanban_id),
      faseOrigemSlug,
      origemKanbanId: destinoPrecisaOrigemKanbanId(destino.kanbanDestinoId)
        ? pai.kanban_id
        : undefined,
      juridicoOrigem:
        destino.kanbanDestinoId === KANBAN_IDS.JURIDICO
          ? juridicoOrigemPorKanbanPai(pai.kanban_id)
          : undefined,
      juridicoTagNome: destino.juridicoTagNome,
    });
    if (
      filho?.id &&
      destino.kanbanDestinoId === KANBAN_IDS.ACOPLAMENTO &&
      destino.faseDestinoSlug
    ) {
      await sincronizarTagAcoplamentoPaiDoFilho(String(filho.id), destino.faseDestinoSlug);
    }
  } catch (e) {
    console.error('[executarBastoes] falha ao criar filho:', destino, e);
  }
}

/**
 * Fallback antigo: ao abrir o card ou salvar checklist em Assinaturas/Assinado,
 * criava o atendimento jurídico como se a entrada tivesse sido na fase Jurídico.
 * A criação passou a ocorrer só em `executarBastoes`, na entrada de
 * juridico_opcao, juridico_cto_precedentes, juridico_contrato ou juridico_termo_recompra.
 */
export async function garantirBastaoJuridicoPortfolio(_cardId: string): Promise<boolean> {
  return false;
}

/**
 * Garante card filho em Operações/planialtimetrico para cards Portfolio já em passagem_wayser.
 * Idempotente — repara cards que entraram na fase antes do bastão disparar.
 */
export async function garantirBastaoPassagemWayser(cardId: string): Promise<boolean> {
  const cid = String(cardId ?? '').trim();
  if (!cid) return false;

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[garantirBastaoPassagemWayser] admin client:', e);
    return false;
  }

  const { data: cardRow, error: errCard } = await db
    .from('kanban_cards')
    .select('id, kanban_id, fase_id, arquivado, concluido')
    .eq('id', cid)
    .maybeSingle();

  if (errCard || !cardRow?.id) return false;
  if (String(cardRow.kanban_id ?? '') !== KANBAN_IDS.PORTFOLIO) return false;
  if (Boolean((cardRow as { arquivado?: boolean | null }).arquivado)) return false;
  if (Boolean((cardRow as { concluido?: boolean | null }).concluido)) return false;

  const { data: faseRow } = await db
    .from('kanban_fases')
    .select('slug')
    .eq('id', String((cardRow as { fase_id?: string | null }).fase_id ?? ''))
    .maybeSingle();

  if (String((faseRow as { slug?: string | null } | null)?.slug ?? '') !== FASE_SLUGS.PASSAGEM_WAYSER) {
    return false;
  }

  const existente = await buscarCardFilhoExistente(db, cid, KANBAN_IDS.OPERACOES);
  if (existente?.id && !Boolean(existente.arquivado)) {
    const { data: fasePlan } = await db
      .from('kanban_fases')
      .select('id')
      .eq('kanban_id', KANBAN_IDS.OPERACOES)
      .eq('slug', 'planialtimetrico')
      .eq('ativo', true)
      .limit(1)
      .maybeSingle();
    const syncHeal = await sincronizarCamposCalculadoraBastaoFilho(db, cid, String(existente.id), {
      faseDestinoId: fasePlan?.id ? String(fasePlan.id) : undefined,
      faseDestinoSlug: 'planialtimetrico',
    });
    if (!syncHeal.ok) {
      console.error('[garantirBastaoPassagemWayser] sync calculadora filho existente:', syncHeal.error);
    }
    return false;
  }

  await executarBastoes(cid, FASE_SLUGS.PASSAGEM_WAYSER);

  const apos = await buscarCardFilhoExistente(db, cid, KANBAN_IDS.OPERACOES);
  if (apos?.id && !Boolean(apos.arquivado)) {
    revalidatePath('/portfolio');
    revalidatePath('/operacoes');
    revalidatePath('/');
    return true;
  }
  return false;
}

/**
 * Garante card filho em Operações/planialtimetrico para cards Loteadores já em Passagem para Waysers.
 * Idempotente — repara cards que entraram na fase antes do bastão disparar ou cujo filho sumiu.
 */
export async function garantirBastaoPassagemWaysersLoteadores(cardId: string): Promise<boolean> {
  const cid = String(cardId ?? '').trim();
  if (!cid) return false;

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[garantirBastaoPassagemWaysersLoteadores] admin client:', e);
    return false;
  }

  const { data: cardRow, error: errCard } = await db
    .from('kanban_cards')
    .select('id, kanban_id, fase_id, arquivado, concluido')
    .eq('id', cid)
    .maybeSingle();

  if (errCard || !cardRow?.id) return false;
  if (String(cardRow.kanban_id ?? '') !== KANBAN_IDS.LOTEADORES) return false;
  if (Boolean((cardRow as { arquivado?: boolean | null }).arquivado)) return false;
  if (Boolean((cardRow as { concluido?: boolean | null }).concluido)) return false;

  const { data: faseRow } = await db
    .from('kanban_fases')
    .select('slug')
    .eq('id', String((cardRow as { fase_id?: string | null }).fase_id ?? ''))
    .maybeSingle();

  if (String((faseRow as { slug?: string | null } | null)?.slug ?? '') !== FASE_SLUGS.PASSAGEM_WAYSERS_MONI_INC) {
    return false;
  }

  const existente = await buscarCardFilhoExistente(db, cid, KANBAN_IDS.OPERACOES);
  if (existente?.id && !Boolean(existente.arquivado)) {
    const { data: fasePlan } = await db
      .from('kanban_fases')
      .select('id')
      .eq('kanban_id', KANBAN_IDS.OPERACOES)
      .eq('slug', 'planialtimetrico')
      .eq('ativo', true)
      .limit(1)
      .maybeSingle();
    const syncHeal = await sincronizarCamposCalculadoraBastaoFilho(db, cid, String(existente.id), {
      faseDestinoId: fasePlan?.id ? String(fasePlan.id) : undefined,
      faseDestinoSlug: 'planialtimetrico',
    });
    if (!syncHeal.ok) {
      console.error(
        '[garantirBastaoPassagemWaysersLoteadores] sync calculadora filho existente:',
        syncHeal.error,
      );
    }
    return false;
  }

  await executarBastoes(cid, FASE_SLUGS.PASSAGEM_WAYSERS_MONI_INC);

  const apos = await buscarCardFilhoExistente(db, cid, KANBAN_IDS.OPERACOES);
  if (apos?.id && !Boolean(apos.arquivado)) {
    revalidatePath('/loteadores');
    revalidatePath('/funil-moni-inc');
    revalidatePath('/operacoes');
    revalidatePath('/');
    return true;
  }
  return false;
}

/**
 * Garante atendimento de Cto de Parceria no Jurídico para o card Loteadores
 * que já está em Jurídico Cto de Parceria. Idempotente — repara quem entrou
 * na fase antes do bastão existir.
 */
export async function garantirBastaoJuridicoCtoParceriaLoteadores(cardId: string): Promise<boolean> {
  const cid = String(cardId ?? '').trim();
  if (!cid) return false;

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[garantirBastaoJuridicoCtoParceriaLoteadores] admin client:', e);
    return false;
  }

  const { data: cardRow, error: errCard } = await db
    .from('kanban_cards')
    .select('id, kanban_id, fase_id, arquivado, concluido')
    .eq('id', cid)
    .maybeSingle();

  if (errCard || !cardRow?.id) return false;
  if (String(cardRow.kanban_id ?? '') !== KANBAN_IDS.LOTEADORES) return false;
  if (Boolean((cardRow as { arquivado?: boolean | null }).arquivado)) return false;
  if (Boolean((cardRow as { concluido?: boolean | null }).concluido)) return false;

  const { data: faseRow } = await db
    .from('kanban_fases')
    .select('slug')
    .eq('id', String((cardRow as { fase_id?: string | null }).fase_id ?? ''))
    .maybeSingle();

  if (String((faseRow as { slug?: string | null } | null)?.slug ?? '') !== FASE_SLUGS.LOTEADORES_CONTRATO_PARCERIA) {
    return false;
  }

  const { buscarAtendimentoJuridicoAberto } = await import('@/lib/kanban/juridico-atendimento-ciclo');
  const aberto = await buscarAtendimentoJuridicoAberto(db, cid, 'parceria');
  if (aberto?.id) return false;

  await executarBastoes(cid, FASE_SLUGS.LOTEADORES_CONTRATO_PARCERIA);

  const apos = await buscarAtendimentoJuridicoAberto(db, cid, 'parceria');
  if (apos?.id) {
    revalidatePath('/loteadores');
    revalidatePath('/funil-moni-inc');
    revalidatePath('/funil-juridico');
    revalidatePath('/juridico');
    revalidatePath('/');
    return true;
  }
  return false;
}

/**
 * Passagem IMOB: sempre abre card no Funil IMOB.
 * Se o loteador tem intenção de Showroom, abre também no Funil Showroom (fase Hipótese).
 * Idempotente: filho ativo no destino não é duplicado.
 */
export async function vincularLoteadorPassagemImob(params: {
  cardPaiId: string;
  intencaoShowroom: boolean;
  titulo: string;
  projetoId: string | null;
  redeFranqueadoId: string | null;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  const cardPaiId = String(params.cardPaiId ?? '').trim();
  const titulo = String(params.titulo ?? '').trim() || 'Loteador';
  if (!cardPaiId) return { ok: false, error: 'Card do loteador não encontrado.' };

  const base = {
    cardPaiId,
    titulo,
    projetoId: params.projetoId,
    redeFranqueadoId: params.redeFranqueadoId,
    kanbanOrigemSlug: 'loteadores',
    faseOrigemSlug: FASE_SLUGS.PASSAGEM_WAYSERS_MONI_INC,
    origemKanbanId: KANBAN_IDS.LOTEADORES,
  };

  try {
    await criarCardFilho({
      ...base,
      kanbanDestinoId: KANBAN_IDS.IMOB,
      faseDestinoSlug: FASE_SLUGS.IMOB_NOVO_LOTEADOR,
    });
    if (params.intencaoShowroom) {
      await criarCardFilho({
        ...base,
        kanbanDestinoId: KANBAN_IDS.SHOWROOM,
        faseDestinoSlug: FASE_SLUGS.SR_HIPOTESE,
      });
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : 'Não foi possível vincular o loteador.';
    return { ok: false, error: msg };
  }

  revalidatePath('/funil-imob');
  if (params.intencaoShowroom) revalidatePath('/funil-showroom');
  return { ok: true };
}

/**
 * Após mover card para `novaFaseSlug`, cria cards filhos nas esteiras de destino (idempotente).
 */
export async function executarBastoes(cardId: string, novaFaseSlug: string): Promise<void> {
  const slug = String(novaFaseSlug ?? '').trim();
  if (!slug) return;

  const cardPaiId = String(cardId ?? '').trim();
  if (!cardPaiId) return;

  if (
    slug !== FASE_SLUGS.OPERACOES_ENTREGUE &&
    slug !== FASE_SLUGS.HOMOLOG_CRIAR_PRODUTO_DATABASE &&
    slug !== FASE_SLUGS.ACOPLAMENTO &&
    slug !== FASE_SLUGS.LOTEADORES_ACOPLAMENTO &&
    slug !== FASE_SLUGS.LOTEADORES_ACOPLAMENTO_GBOX &&
    slug !== FASE_SLUGS.PORTFOLIO_JURIDICO_OPCAO &&
    slug !== FASE_SLUGS.PORTFOLIO_JURIDICO_CTO_PRECEDENTES &&
    slug !== FASE_SLUGS.PORTFOLIO_JURIDICO_CONTRATO &&
    slug !== FASE_SLUGS.PORTFOLIO_JURIDICO_TERMO_RECOMPRA &&
    slug !== FASE_SLUGS.LOTEADORES_CONTRATO_PARCERIA &&
    slug !== FASE_SLUGS.PASSAGEM_WAYSER &&
    slug !== FASE_SLUGS.PASSAGEM_WAYSERS_MONI_INC &&
    slug !== FASE_SLUGS.PROD_PUBLICADO &&
    slug !== FASE_SLUGS.APROVACAO_PREFEITURA &&
    slug !== FASE_SLUGS.PROJETO_LEGAL &&
    slug !== FASE_SLUGS.M1_PAGAMENTO_ENTRADA &&
    slug !== FASE_SLUGS.SR_ACOPLAMENTO &&
    slug !== FASE_SLUGS.SR_JURIDICO_CTO_SHOWROOM &&
    slug !== FASE_SLUGS.SR_JURIDICO_TERMO_RECOMPRA &&
    slug !== FASE_SLUGS.SR_PASSAGEM_WAYSER
  ) {
    return;
  }

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[executarBastoes] admin client:', e);
    return;
  }

  const { data: paiRow, error: errPai } = await db
    .from('kanban_cards')
    .select('id, titulo, projeto_id, rede_franqueado_id, kanban_id')
    .eq('id', cardPaiId)
    .maybeSingle();

  if (errPai) {
    console.error('[executarBastoes] card pai:', errPai.message);
    return;
  }
  if (!paiRow?.id) {
    console.error('[executarBastoes] card pai não encontrado:', cardPaiId);
    return;
  }

  const pai = paiRow as CardPaiBastao;
  const titulo = String(pai.titulo ?? '').trim() || 'Card';

  const BASTOES_DE_IDA: Partial<Record<string, BastaoDestino[]>> = {
    [FASE_SLUGS.ACOPLAMENTO]: [
      { kanbanDestinoId: KANBAN_IDS.ACOPLAMENTO, faseDestinoSlug: 'modelagem_terreno' },
    ],
    /** Funil Loteadores — Acoplamento (ordem 7) e Acoplamento + Gbox (ordem 12). */
    [FASE_SLUGS.LOTEADORES_ACOPLAMENTO]: [
      { kanbanDestinoId: KANBAN_IDS.ACOPLAMENTO, faseDestinoSlug: 'modelagem_terreno' },
    ],
    [FASE_SLUGS.LOTEADORES_ACOPLAMENTO_GBOX]: [
      { kanbanDestinoId: KANBAN_IDS.ACOPLAMENTO, faseDestinoSlug: 'modelagem_terreno' },
    ],
    /** Portfólio → Jurídico só na entrada da fase Jurídico. Assinaturas e Assinado não criam. */
    [FASE_SLUGS.PORTFOLIO_JURIDICO_OPCAO]: [
      {
        kanbanDestinoId: KANBAN_IDS.JURIDICO,
        faseDestinoSlug: FASE_SLUGS.JURIDICO_RECEBIMENTO,
        juridicoTagNome: 'Opção',
      },
    ],
    [FASE_SLUGS.PORTFOLIO_JURIDICO_CTO_PRECEDENTES]: [
      {
        kanbanDestinoId: KANBAN_IDS.JURIDICO,
        faseDestinoSlug: FASE_SLUGS.JURIDICO_RECEBIMENTO,
        juridicoTagNome: 'Cto c/ Precedentes',
      },
    ],
    [FASE_SLUGS.PORTFOLIO_JURIDICO_CONTRATO]: [
      {
        kanbanDestinoId: KANBAN_IDS.JURIDICO,
        faseDestinoSlug: FASE_SLUGS.JURIDICO_RECEBIMENTO,
        juridicoTagNome: 'Cto s/ Precedentes',
      },
    ],
    [FASE_SLUGS.PORTFOLIO_JURIDICO_TERMO_RECOMPRA]: [
      {
        kanbanDestinoId: KANBAN_IDS.JURIDICO,
        faseDestinoSlug: FASE_SLUGS.JURIDICO_RECEBIMENTO,
        juridicoTagNome: 'Termo Recompra',
      },
    ],
    /** Showroom → Jurídico. Não abre card a partir do Portfólio. */
    [FASE_SLUGS.SR_JURIDICO_CTO_SHOWROOM]: [
      {
        kanbanDestinoId: KANBAN_IDS.JURIDICO,
        faseDestinoSlug: FASE_SLUGS.JURIDICO_RECEBIMENTO,
        juridicoTagNome: 'Cto Showroom',
      },
    ],
    [FASE_SLUGS.SR_JURIDICO_TERMO_RECOMPRA]: [
      {
        kanbanDestinoId: KANBAN_IDS.JURIDICO,
        faseDestinoSlug: FASE_SLUGS.JURIDICO_RECEBIMENTO,
        juridicoTagNome: 'Termo Recompra Showroom',
      },
    ],
    [FASE_SLUGS.SR_ACOPLAMENTO]: [
      { kanbanDestinoId: KANBAN_IDS.ACOPLAMENTO, faseDestinoSlug: 'modelagem_terreno' },
    ],
    [FASE_SLUGS.SR_PASSAGEM_WAYSER]: [
      { kanbanDestinoId: KANBAN_IDS.OPERACOES, faseDestinoSlug: 'planialtimetrico' },
    ],
    /** Loteadores → Jurídico só na entrada de Jurídico Cto de Parceria. */
    [FASE_SLUGS.LOTEADORES_CONTRATO_PARCERIA]: [
      {
        kanbanDestinoId: KANBAN_IDS.JURIDICO,
        faseDestinoSlug: FASE_SLUGS.JURIDICO_RECEBIMENTO,
        juridicoTagNome: 'Cto de Parceria',
      },
    ],
    [FASE_SLUGS.PASSAGEM_WAYSER]: [
      { kanbanDestinoId: KANBAN_IDS.OPERACOES, faseDestinoSlug: 'planialtimetrico' },
    ],
    /** Funil Loteadores — Passagem IMOB → Pré Obra e Obra. */
    [FASE_SLUGS.PASSAGEM_WAYSERS_MONI_INC]: [
      { kanbanDestinoId: KANBAN_IDS.OPERACOES, faseDestinoSlug: 'planialtimetrico' },
    ],
    [FASE_SLUGS.PROD_PUBLICADO]: [
      {
        kanbanDestinoId: KANBAN_IDS.HDM_MODELO_VIRTUAL,
        faseDestinoSlug: FASE_SLUGS.MV_MODELAGEM_CASA,
      },
    ],
    /** Pré Obra e Obra → Projetos Locais só na entrada de Aprovação na Prefeitura. */
    [FASE_SLUGS.APROVACAO_PREFEITURA]: [
      {
        kanbanDestinoId: KANBAN_IDS.PROJETOS_LOCAIS,
        faseDestinoSlug: 'pl_000_novo_projeto',
        flag: null,
      },
    ],
    [FASE_SLUGS.PROJETO_LEGAL]: [
      {
        kanbanDestinoId: KANBAN_IDS.PROJETO_LEGAL,
        faseDestinoSlug: FASE_SLUGS.PL_NOVA_DEMANDA,
        flag: null,
      },
      {
        kanbanDestinoId: KANBAN_IDS.PROJETOS_LEGAIS,
        faseDestinoSlug: 'projetos_legais_protocolo',
        flag: null,
      },
    ],
    [FASE_SLUGS.M1_PAGAMENTO_ENTRADA]: [
      {
        kanbanDestinoId: KANBAN_IDS.PROJETO_LEGAL,
        faseDestinoSlug: FASE_SLUGS.PL_NOVA_DEMANDA,
        flag: null,
      },
      {
        kanbanDestinoId: KANBAN_IDS.CREDITO_OBRA,
        faseDestinoSlug: FASE_SLUGS.CO_NOVO_PROJETO,
      },
    ],
    // TODO: ao chegar em cor_convertido, futuramente disparar bastão para Funil Pré Obra e Obra
    // quando a integração de visibilidade por franqueado/loteador estiver implementada.
    // [FASE_SLUGS.COR_CONVERTIDO]: [{ kanbanDestinoId: KANBAN_IDS.OPERACOES, faseDestinoSlug: 'planialtimetrico' }],
  };

  if (slug === FASE_SLUGS.OPERACOES_ENTREGUE) {
    await executarRitualEncerramentoOperacoes(cardPaiId);
    return;
  }

  // Saída Homologações: aviso para Waysers / Produto / Modelo Virtual / Acoplamento
  if (
    slug === FASE_SLUGS.HOMOLOG_CRIAR_PRODUTO_DATABASE &&
    String(pai.kanban_id ?? '') === KANBAN_IDS.HDM_HOMOLOGACOES
  ) {
    await registrarAvisoHomologacaoConcluida({ cardId: cardPaiId });
  }

  const destinos = BASTOES_DE_IDA[slug];
  if (!destinos?.length) return;

  const paiComTitulo: CardPaiBastao = { ...pai, titulo };

  for (const destino of destinos) {
    if (
      destino.kanbanDestinoId === KANBAN_IDS.ACOPLAMENTO &&
      !deveDispararBastaoAcoplamentoAutomatico(slug, pai.kanban_id)
    ) {
      continue;
    }
    await dispararBastao(paiComTitulo, slug, destino);
  }
}

type BastaoRetornoFlagCol =
  | 'acoplamento_concluido'
  | 'credito_terreno_ok'
  | 'contabilidade_ok'
  | 'juridico_ok'
  | 'capital_ok'
  | 'projetos_locais_ok'
  | 'projetos_legais_ok';

const DESFECHO_FLAG_POR_FASE: Partial<Record<string, BastaoRetornoFlagCol>> = {
  [FASE_SLUGS.ACOPLAMENTO_APROVADO]: 'acoplamento_concluido',
  [FASE_SLUGS.ACOPLAMENTO_REPROVADO]: 'acoplamento_concluido',
  [FASE_SLUGS.CONTABILIDADE_CONCLUIDO]: 'contabilidade_ok',
  /** Funil Jurídico — bastão de volta na Fase 7 (Pós-Assinatura / Retroalimentação). */
  [FASE_SLUGS.JURIDICO_POS_ASSINATURA]: 'juridico_ok',
  /** @deprecated legado — preferir JURIDICO_POS_ASSINATURA */
  [FASE_SLUGS.JURIDICO_DEMANDA_CONCLUIDA]: 'juridico_ok',
  /** @deprecated legado */
  [FASE_SLUGS.JURIDICO_CONCLUIDO]: 'juridico_ok',
  [FASE_SLUGS.CAPITAL_CAPTACAO_FINALIZADA]: 'capital_ok',
  [FASE_SLUGS.CAPITAL_NAO_ELEGIVEL]: 'capital_ok',
  [FASE_SLUGS.PROJETOS_LOCAIS_CONCLUIDO]: 'projetos_locais_ok',
  [FASE_SLUGS.PROJETOS_LEGAIS_CONCLUIDO]: 'projetos_legais_ok',
};

const DESFECHO_ESTEIRA_LABEL: Record<string, string> = {
  [FASE_SLUGS.ACOPLAMENTO_APROVADO]: 'Acoplamento (aprovado)',
  [FASE_SLUGS.ACOPLAMENTO_REPROVADO]: 'Acoplamento (paralisado)',
  [FASE_SLUGS.CONTABILIDADE_CONCLUIDO]: 'Contabilidade',
  [FASE_SLUGS.JURIDICO_POS_ASSINATURA]: 'Jurídico',
  /** @deprecated legado */
  [FASE_SLUGS.JURIDICO_DEMANDA_CONCLUIDA]: 'Jurídico',
  /** @deprecated legado */
  [FASE_SLUGS.JURIDICO_CONCLUIDO]: 'Jurídico',
  [FASE_SLUGS.CAPITAL_CAPTACAO_FINALIZADA]: 'Divify (captação finalizada)',
  [FASE_SLUGS.CAPITAL_NAO_ELEGIVEL]: 'Divify (não elegível)',
  [FASE_SLUGS.PROJETOS_LOCAIS_CONCLUIDO]: 'Projetos Locais',
  [FASE_SLUGS.PROJETOS_LEGAIS_CONCLUIDO]: 'Projetos Legais',
};

/** Desfechos de esteira paralela que só marcam flag no pai — nunca movem fase do pai Operações. */
const DESFECHO_APENAS_FLAG_SEM_MOVER_PAI = new Set<string>([
  FASE_SLUGS.PROJETOS_LOCAIS_CONCLUIDO,
  FASE_SLUGS.PROJETOS_LEGAIS_CONCLUIDO,
  FASE_SLUGS.ACOPLAMENTO_APROVADO,
  FASE_SLUGS.ACOPLAMENTO_REPROVADO,
  FASE_SLUGS.CONTABILIDADE_CONCLUIDO,
  FASE_SLUGS.JURIDICO_POS_ASSINATURA,
  FASE_SLUGS.JURIDICO_DEMANDA_CONCLUIDA,
  FASE_SLUGS.JURIDICO_CONCLUIDO,
  FASE_SLUGS.CAPITAL_CAPTACAO_FINALIZADA,
  FASE_SLUGS.CAPITAL_NAO_ELEGIVEL,
]);

/**
 * Bastão de volta com movimento de fase: filho Projeto Legal → pai Operações.
 * Quando o filho entra em `pl_c_protocolo_andamento`, move o pai para `aprovacao_condominio`.
 * Não abre Projetos Locais — esse filho nasce só na entrada de `aprovacao_prefeitura`.
 */
async function executarBastaoDeVoltaMoverPaiPorFaseFilho(
  cardFilhoId: string,
  novaFaseSlug: string,
): Promise<void> {
  const slug = String(novaFaseSlug ?? '').trim();
  if (DESFECHO_APENAS_FLAG_SEM_MOVER_PAI.has(slug)) return;
  if (slug !== FASE_SLUGS.PL_C_PROTOCOLO_ANDAMENTO) return;

  const filhoId = String(cardFilhoId ?? '').trim();
  if (!filhoId) return;

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[executarBastaoDeVoltaMoverPai] admin client:', e);
    return;
  }

  const { data: filhoRow, error: errFilho } = await db
    .from('kanban_cards')
    .select('id, kanban_id, origem_card_id, fase_id')
    .eq('id', filhoId)
    .maybeSingle();

  if (errFilho) {
    console.error('[executarBastaoDeVoltaMoverPai] card filho:', errFilho.message);
    return;
  }
  if (!filhoRow?.id) return;
  const filhoKanbanId = String((filhoRow as { kanban_id?: string }).kanban_id ?? '').trim();
  if (filhoKanbanId === KANBAN_IDS.PROJETOS_LOCAIS || filhoKanbanId === KANBAN_IDS.PROJETOS_LEGAIS) {
    return;
  }
  if (filhoKanbanId !== KANBAN_IDS.PROJETO_LEGAL) {
    return;
  }

  const paiId = String(
    (filhoRow as { origem_card_id?: string | null }).origem_card_id ?? '',
  ).trim();
  if (!paiId) return;

  const { data: paiRow, error: errPai } = await db
    .from('kanban_cards')
    .select('id, kanban_id, fase_id')
    .eq('id', paiId)
    .maybeSingle();

  if (errPai) {
    console.error('[executarBastaoDeVoltaMoverPai] card pai:', errPai.message);
    return;
  }
  if (!paiRow?.id) return;
  if (String((paiRow as { kanban_id?: string }).kanban_id ?? '') !== KANBAN_IDS.OPERACOES) {
    return;
  }

  const fasePaiIdAtual = String((paiRow as { fase_id?: string }).fase_id ?? '').trim();

  const { data: faseDestino, error: errFaseDest } = await db
    .from('kanban_fases')
    .select('id, slug, ordem')
    .eq('kanban_id', KANBAN_IDS.OPERACOES)
    .eq('slug', FASE_SLUGS.APROVACAO_CONDOMINIO)
    .eq('ativo', true)
    .maybeSingle();

  if (errFaseDest) {
    console.error('[executarBastaoDeVoltaMoverPai] fase destino:', errFaseDest.message);
    return;
  }
  if (!faseDestino?.id) {
    console.error('[executarBastaoDeVoltaMoverPai] fase aprovacao_condominio não encontrada.');
    return;
  }

  const faseDestinoId = String(faseDestino.id);
  const ordemDestino = Number((faseDestino as { ordem?: number }).ordem ?? 0);

  if (fasePaiIdAtual === faseDestinoId) return;

  if (fasePaiIdAtual) {
    const { data: faseAtualPai } = await db
      .from('kanban_fases')
      .select('slug, ordem')
      .eq('id', fasePaiIdAtual)
      .maybeSingle();
    const ordemAtual = Number((faseAtualPai as { ordem?: number } | null)?.ordem ?? 0);
    const slugAtual = String((faseAtualPai as { slug?: string | null } | null)?.slug ?? '').trim();
    if (slugAtual === FASE_SLUGS.APROVACAO_CONDOMINIO) return;
    if (ordemAtual > 0 && ordemDestino > 0 && ordemAtual >= ordemDestino) return;
  }

  const { error: errUpd } = await db
    .from('kanban_cards')
    .update({ fase_id: faseDestinoId })
    .eq('id', paiId);

  if (errUpd) {
    console.error('[executarBastaoDeVoltaMoverPai] update pai:', errUpd.message);
    return;
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let usuarioNome: string | null = null;
  if (user?.id) {
    const { data: prof } = await db
      .from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .maybeSingle();
    usuarioNome = String((prof as { full_name?: string | null } | null)?.full_name ?? '').trim() || null;
  }

  const descricao =
    'Bastão de retorno: Projeto Legal em C: Protocolo em Andamento → Operações em Aprovação no Condomínio.';

  const { error: errHist } = await db.from('kanban_historico').insert({
    card_id: paiId,
    usuario_id: user?.id ?? null,
    usuario_nome: usuarioNome,
    acao: 'bastao_retorno',
    tipo: tipoKanbanHistoricoFromAcao('bastao_retorno'),
    detalhe: {
      tipo: 'bastao_retorno',
      descricao,
      fase_slug: slug,
      card_filho_id: filhoId,
      fase_pai_slug: FASE_SLUGS.APROVACAO_CONDOMINIO,
      esteira: 'Projeto Legal',
    },
  } as never);

  if (errHist) {
    console.error('[executarBastaoDeVoltaMoverPai] historico:', errHist.message);
  }

  revalidatePath('/operacoes');
  revalidatePath('/funil-projeto-legal');
}

type FilhoCreditoObraIdentidade = {
  origem_card_id?: string | null;
  projeto_id?: string | null;
  nome_condominio?: string | null;
  quadra?: string | null;
  lote?: string | null;
  franqueado_id?: string | null;
};

function textoId(valor: unknown): string {
  return String(valor ?? '').trim();
}

/** Card arquivado não é o Pré Obra visível no funil. */
async function idsOperacoesAtivos(
  db: ReturnType<typeof createAdminClient>,
  ids: Iterable<string>,
): Promise<string[]> {
  const lista = [...new Set([...ids].map(textoId).filter(Boolean))];
  if (lista.length === 0) return [];
  const { data } = await db
    .from('kanban_cards')
    .select('id')
    .in('id', lista)
    .eq('kanban_id', KANBAN_IDS.OPERACOES)
    .or('arquivado.eq.false,arquivado.is.null');
  return (data ?? [])
    .map((row) => textoId((row as { id?: string }).id))
    .filter(Boolean);
}

/**
 * Card ativo de Pré Obra e Obra do mesmo lote, quando o `origem_card_id`
 * aponta para um card arquivado (duplicata antiga).
 */
async function buscarOperacoesAtivoPorLote(
  db: ReturnType<typeof createAdminClient>,
  filho: FilhoCreditoObraIdentidade,
): Promise<string[]> {
  const nome = textoId(filho.nome_condominio);
  const quadra = textoId(filho.quadra);
  const lote = textoId(filho.lote);
  if (!nome || !quadra || !lote) return [];

  const { data, error } = await db
    .from('kanban_cards')
    .select('id, franqueado_id')
    .eq('kanban_id', KANBAN_IDS.OPERACOES)
    .eq('nome_condominio', nome)
    .eq('quadra', quadra)
    .eq('lote', lote)
    .or('arquivado.eq.false,arquivado.is.null');
  if (error) {
    console.error('[buscarOperacoesAtivoPorLote]', error.message);
    return [];
  }

  const rows = (data ?? []) as { id?: string; franqueado_id?: string | null }[];
  const franqueado = textoId(filho.franqueado_id);
  const preferidos = franqueado
    ? rows.filter((row) => {
        const franq = textoId(row.franqueado_id);
        return !franq || franq === franqueado;
      })
    : rows;
  const escolhidos = preferidos.length > 0 ? preferidos : rows;
  return escolhidos.map((row) => textoId(row.id)).filter(Boolean);
}

/**
 * Card de Pré Obra e Obra ligado ao filho de Crédito Obra.
 * Ignora card arquivado: se a origem estiver arquivada, cai no lote ativo
 * (condomínio + quadra + lote).
 */
async function resolverPaisOperacoesDoCredito(
  db: ReturnType<typeof createAdminClient>,
  filhoId: string,
  filho: FilhoCreditoObraIdentidade,
): Promise<string[]> {
  const ids = new Set<string>();
  const origem = textoId(filho.origem_card_id);
  const projeto = textoId(filho.projeto_id);

  if (origem) {
    const { data: origemRow } = await db
      .from('kanban_cards')
      .select('id, kanban_id')
      .eq('id', origem)
      .maybeSingle();
    if (textoId((origemRow as { kanban_id?: string } | null)?.kanban_id) === KANBAN_IDS.OPERACOES) {
      ids.add(origem);
    } else {
      const { data: irmaos } = await db
        .from('kanban_cards')
        .select('id')
        .eq('kanban_id', KANBAN_IDS.OPERACOES)
        .eq('origem_card_id', origem)
        .or('arquivado.eq.false,arquivado.is.null');
      for (const row of irmaos ?? []) {
        const id = textoId((row as { id?: string }).id);
        if (id) ids.add(id);
      }
    }
  }

  const { data: vinculos } = await db
    .from('kanban_card_vinculos')
    .select('card_origem_id, card_destino_id')
    .or(`card_origem_id.eq.${filhoId},card_destino_id.eq.${filhoId}`);
  const peers = new Set<string>();
  for (const row of vinculos ?? []) {
    const a = textoId((row as { card_origem_id?: string }).card_origem_id);
    const b = textoId((row as { card_destino_id?: string }).card_destino_id);
    if (a === filhoId && b) peers.add(b);
    if (b === filhoId && a) peers.add(a);
  }
  if (peers.size > 0) {
    const { data: opsVinculo } = await db
      .from('kanban_cards')
      .select('id')
      .in('id', [...peers])
      .eq('kanban_id', KANBAN_IDS.OPERACOES);
    for (const row of opsVinculo ?? []) {
      const id = textoId((row as { id?: string }).id);
      if (id) ids.add(id);
    }
  }

  if (projeto) {
    const { data: porProjeto } = await db
      .from('kanban_cards')
      .select('id')
      .eq('kanban_id', KANBAN_IDS.OPERACOES)
      .eq('projeto_id', projeto)
      .or('arquivado.eq.false,arquivado.is.null');
    for (const row of porProjeto ?? []) {
      const id = textoId((row as { id?: string }).id);
      if (id) ids.add(id);
    }
  }

  let ativos = await idsOperacoesAtivos(db, ids);
  if (ativos.length === 0) {
    try {
      const { listarKanbanCardIdsSyncGroup } = await import('@/lib/kanban/card-sync-group');
      const grupo = await listarKanbanCardIdsSyncGroup(db, filhoId);
      ativos = await idsOperacoesAtivos(db, grupo);
    } catch (e) {
      console.error('[resolverPaisOperacoesDoCredito] sync group:', e);
    }
  }
  if (ativos.length === 0) {
    ativos = await buscarOperacoesAtivoPorLote(db, filho);
  }
  return ativos;
}

async function registrarHistoricoBastaoCreditoObra(
  db: ReturnType<typeof createAdminClient>,
  paiId: string,
  filhoId: string,
  faseSlug: string,
  descricao: string,
  extra: Record<string, unknown>,
): Promise<void> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const usuarioNome = await resolveUsuarioNomeHistorico(db, user?.id ?? null);

  const { error } = await db.from('kanban_historico').insert({
    card_id: paiId,
    usuario_id: user?.id ?? null,
    usuario_nome: usuarioNome,
    acao: 'bastao_retorno',
    tipo: tipoKanbanHistoricoFromAcao('bastao_retorno'),
    detalhe: {
      tipo: 'bastao_retorno',
      descricao,
      fase_slug: faseSlug,
      card_filho_id: filhoId,
      esteira: 'Crédito Obra',
      ...extra,
    },
  } as never);

  if (error) {
    console.error('[registrarHistoricoBastaoCreditoObra]', error.message);
  }
}

async function posicaoFaseCreditoObra(
  db: ReturnType<typeof createAdminClient>,
  slug: string,
): Promise<{ atingiuFup: boolean; atingiuConcluidos: boolean }> {
  if (slug === FASE_SLUGS.CO_FOLLOWUP_CARTORIO) {
    return { atingiuFup: true, atingiuConcluidos: false };
  }
  if (slug === FASE_SLUGS.CO_SHAREPOINT_3A) {
    return { atingiuFup: true, atingiuConcluidos: true };
  }
  const { data, error } = await db
    .from('kanban_fases')
    .select('slug, ordem')
    .eq('kanban_id', KANBAN_IDS.CREDITO_OBRA)
    .eq('ativo', true)
    .in('slug', [slug, FASE_SLUGS.CO_FOLLOWUP_CARTORIO, FASE_SLUGS.CO_SHAREPOINT_3A]);
  if (error) {
    console.error('[posicaoFaseCreditoObra]', error.message);
    return { atingiuFup: false, atingiuConcluidos: false };
  }
  const ordemDe = (alvo: string) =>
    Number(
      (data ?? []).find((row) => String((row as { slug?: string }).slug ?? '') === alvo)?.ordem ?? 0,
    );
  const atual = ordemDe(slug);
  const fup = ordemDe(FASE_SLUGS.CO_FOLLOWUP_CARTORIO);
  const concluidos = ordemDe(FASE_SLUGS.CO_SHAREPOINT_3A);
  return {
    atingiuFup: atual > 0 && fup > 0 && atual >= fup,
    atingiuConcluidos: atual > 0 && concluidos > 0 && atual >= concluidos,
  };
}

/**
 * Crédito Obra → Pré Obra e Obra. Substitui o bastão `credito_obra_ok`.
 * Entrada em FUP Cartório (ou fase posterior) avança o pai ativo para Crédito Aprovado.
 * Entrada em Concluídos marca `credito_finalizado` no pai.
 */
async function executarBastaoCreditoObraParaOperacoes(
  cardFilhoId: string,
  novaFaseSlug: string,
): Promise<void> {
  const slug = String(novaFaseSlug ?? '').trim();
  const filhoId = String(cardFilhoId ?? '').trim();
  if (!filhoId || !slug) return;

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[executarBastaoCreditoObraParaOperacoes] admin client:', e);
    return;
  }

  const posicao = await posicaoFaseCreditoObra(db, slug);
  if (!posicao.atingiuFup && !posicao.atingiuConcluidos) return;

  const { data: filhoRow, error: errFilho } = await db
    .from('kanban_cards')
    .select('id, kanban_id, origem_card_id, projeto_id, nome_condominio, quadra, lote, franqueado_id')
    .eq('id', filhoId)
    .maybeSingle();

  if (errFilho) {
    console.error('[executarBastaoCreditoObraParaOperacoes] card filho:', errFilho.message);
    return;
  }
  if (!filhoRow?.id) return;
  if (String((filhoRow as { kanban_id?: string }).kanban_id ?? '') !== KANBAN_IDS.CREDITO_OBRA) {
    return;
  }

  const filho = filhoRow as FilhoCreditoObraIdentidade;
  const pais = await resolverPaisOperacoesDoCredito(db, filhoId, filho);
  if (pais.length === 0) {
    console.error('[executarBastaoCreditoObraParaOperacoes] card de Pré Obra e Obra não encontrado:', filhoId);
    return;
  }

  const origemAtual = textoId(filho.origem_card_id);
  if (pais.length === 1 && pais[0] !== origemAtual) {
    const { data: origemRow } = origemAtual
      ? await db
          .from('kanban_cards')
          .select('kanban_id, arquivado')
          .eq('id', origemAtual)
          .maybeSingle()
      : { data: null };
    const origemEhOpsArquivado =
      !origemAtual ||
      (textoId((origemRow as { kanban_id?: string } | null)?.kanban_id) === KANBAN_IDS.OPERACOES &&
        Boolean((origemRow as { arquivado?: boolean | null } | null)?.arquivado));
    if (origemEhOpsArquivado) {
      const { error: errOrigem } = await db
        .from('kanban_cards')
        .update({ origem_card_id: pais[0] } as never)
        .eq('id', filhoId);
      if (errOrigem) {
        console.error('[executarBastaoCreditoObraParaOperacoes] origem:', errOrigem.message);
      }
    }
  }

  if (posicao.atingiuConcluidos) {
    let marcou = false;
    for (const paiId of pais) {
      const { data: paiFlag } = await db
        .from('kanban_cards')
        .select('credito_finalizado')
        .eq('id', paiId)
        .maybeSingle();
      if ((paiFlag as { credito_finalizado?: boolean | null } | null)?.credito_finalizado === true) {
        continue;
      }
      const { error: errFlag } = await db
        .from('kanban_cards')
        .update({ credito_finalizado: true } as never)
        .eq('id', paiId);
      if (errFlag) {
        console.error('[executarBastaoCreditoObraParaOperacoes] flag:', errFlag.message);
        continue;
      }
      marcou = true;
      await registrarHistoricoBastaoCreditoObra(
        db,
        paiId,
        filhoId,
        slug,
        'Crédito Obra entrou em Concluídos → Pré Obra e Obra marcado como Crédito Finalizado.',
        { flag: 'credito_finalizado' },
      );
    }
    if (marcou) {
      revalidatePath('/operacoes');
      revalidatePath('/funil-credito-obra');
    }
  }

  if (!posicao.atingiuFup) return;

  const { data: faseDestino, error: errFaseDest } = await db
    .from('kanban_fases')
    .select('id, ordem')
    .eq('kanban_id', KANBAN_IDS.OPERACOES)
    .eq('slug', FASE_SLUGS.CREDITO_APROVADO)
    .eq('ativo', true)
    .maybeSingle();

  if (errFaseDest) {
    console.error('[executarBastaoCreditoObraParaOperacoes] fase destino:', errFaseDest.message);
    return;
  }
  if (!faseDestino?.id) {
    console.error('[executarBastaoCreditoObraParaOperacoes] fase credito_aprovado não encontrada.');
    return;
  }

  const faseDestinoId = String(faseDestino.id);
  const ordemDestino = Number((faseDestino as { ordem?: number }).ordem ?? 0);
  let moveu = false;

  for (const paiId of pais) {
    const { data: paiRow, error: errPai } = await db
      .from('kanban_cards')
      .select('id, fase_id')
      .eq('id', paiId)
      .maybeSingle();
    if (errPai || !paiRow?.id) {
      if (errPai) console.error('[executarBastaoCreditoObraParaOperacoes] card pai:', errPai.message);
      continue;
    }

    const fasePaiIdAtual = String((paiRow as { fase_id?: string }).fase_id ?? '').trim();
    if (fasePaiIdAtual === faseDestinoId) continue;

    if (fasePaiIdAtual) {
      const { data: faseAtualPai } = await db
        .from('kanban_fases')
        .select('slug, ordem')
        .eq('id', fasePaiIdAtual)
        .maybeSingle();
      const ordemAtual = Number((faseAtualPai as { ordem?: number } | null)?.ordem ?? 0);
      const slugAtual = String((faseAtualPai as { slug?: string | null } | null)?.slug ?? '').trim();
      if (slugAtual === FASE_SLUGS.CREDITO_APROVADO) continue;
      if (ordemAtual > 0 && ordemDestino > 0 && ordemAtual >= ordemDestino) continue;
    }

    const { error: errUpd } = await db
      .from('kanban_cards')
      .update({ fase_id: faseDestinoId })
      .eq('id', paiId);

    if (errUpd) {
      console.error('[executarBastaoCreditoObraParaOperacoes] update pai:', errUpd.message);
      continue;
    }

    moveu = true;
    await registrarHistoricoBastaoCreditoObra(
      db,
      paiId,
      filhoId,
      slug,
      'Crédito Obra entrou em FUP Cartório → Pré Obra e Obra em Crédito Aprovado.',
      { fase_pai_slug: FASE_SLUGS.CREDITO_APROVADO },
    );
  }

  if (moveu) {
    revalidatePath('/operacoes');
    revalidatePath('/funil-credito-obra');
  }
}

/** Cards de Crédito Obra que já estão em FUP Cartório (ou depois) puxam o Pré Obra ativo. */
export async function garantirPreObraCreditoAprovadoPendentes(): Promise<void> {
  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[garantirPreObraCreditoAprovadoPendentes] admin client:', e);
    return;
  }

  const { data: fases, error: errFases } = await db
    .from('kanban_fases')
    .select('id, slug, ordem')
    .eq('kanban_id', KANBAN_IDS.CREDITO_OBRA)
    .eq('ativo', true);
  if (errFases) {
    console.error('[garantirPreObraCreditoAprovadoPendentes] fases:', errFases.message);
    return;
  }

  const fup = (fases ?? []).find(
    (fase) => String((fase as { slug?: string }).slug ?? '') === FASE_SLUGS.CO_FOLLOWUP_CARTORIO,
  );
  const fupOrdem = Number((fup as { ordem?: number } | undefined)?.ordem ?? 0);
  if (!fup || fupOrdem <= 0) return;

  const faseIds = (fases ?? [])
    .filter((fase) => Number((fase as { ordem?: number }).ordem ?? 0) >= fupOrdem)
    .map((fase) => textoId((fase as { id?: string }).id))
    .filter(Boolean);
  if (faseIds.length === 0) return;

  const slugPorFase = new Map(
    (fases ?? []).map((fase) => [
      textoId((fase as { id?: string }).id),
      textoId((fase as { slug?: string }).slug),
    ]),
  );

  const { data: filhos, error: errFilhos } = await db
    .from('kanban_cards')
    .select('id, fase_id')
    .eq('kanban_id', KANBAN_IDS.CREDITO_OBRA)
    .in('fase_id', faseIds)
    .or('arquivado.eq.false,arquivado.is.null');
  if (errFilhos) {
    console.error('[garantirPreObraCreditoAprovadoPendentes] cards:', errFilhos.message);
    return;
  }

  for (const filho of filhos ?? []) {
    const id = textoId((filho as { id?: string }).id);
    const faseId = textoId((filho as { fase_id?: string }).fase_id);
    const slugFilho = slugPorFase.get(faseId) || FASE_SLUGS.CO_FOLLOWUP_CARTORIO;
    if (!id) continue;
    await executarBastaoCreditoObraParaOperacoes(id, slugFilho);
  }
}

export type ResultadoBastaoDeVolta = { ok: true } | { ok: false; error: string };

/**
 * Quando card filho entra em fase de desfecho, marca flag no card pai (`origem_card_id`).
 * Jurídico fases 5 e 7 também avançam o card de origem do Portfólio ou de Loteadores.
 * Solicitação Comercial não tem card pai: na fase 8 notifica quem abriu o formulário.
 * Se esse avanço falhar, o card jurídico volta para `faseAnteriorId`.
 */
export async function executarBastaoDeVolta(
  cardId: string,
  novaFaseSlug: string,
  opts?: { faseAnteriorId?: string | null; userId?: string | null },
): Promise<ResultadoBastaoDeVolta> {
  const slug = String(novaFaseSlug ?? '').trim();
  const cardFilhoId = String(cardId ?? '').trim();
  if (!cardFilhoId || !slug) return { ok: true };

  try {
    const { executarBastaoPortfolioOperacoes } = await import('@/lib/kanban/portfolio-operacoes-bastao');
    await executarBastaoPortfolioOperacoes({
      cardId: cardFilhoId,
      novaFaseSlug: slug,
      userId: opts?.userId ?? null,
    });
  } catch (e) {
    console.error('[executarBastaoDeVolta] portfolio/operacoes:', e);
  }

  // Projeto Legal → Operações (aprovacao_condominio). Não mexe no Portfólio.
  if (slug === FASE_SLUGS.PL_C_PROTOCOLO_ANDAMENTO) {
    await executarBastaoDeVoltaMoverPaiPorFaseFilho(cardFilhoId, slug);
  }

  // Crédito Obra → Pré Obra e Obra. Fases a partir de FUP Cartório (o slug exato
  // de FUP/Concluídos e qualquer `co_*` posterior, para não perder o salto).
  if (
    slug === FASE_SLUGS.CO_FOLLOWUP_CARTORIO ||
    slug === FASE_SLUGS.CO_SHAREPOINT_3A ||
    slug.startsWith('co_')
  ) {
    await executarBastaoCreditoObraParaOperacoes(cardFilhoId, slug);
  }

  if (slug === FASE_SLUGS.JURIDICO_ATENDIMENTOS_CONCLUIDOS) {
    const supabaseUser = await createClient();
    const conclusao = await notificarConclusaoSolicitacaoComercial({
      cardId: cardFilhoId,
      faseAnteriorId: opts?.faseAnteriorId ?? null,
      jaNotificou: async (userId) => {
        const { data, error } = await supabaseUser
          .from('sirene_notificacoes')
          .select('id')
          .eq('tipo', TIPO_NOTIFICACAO_SOLICITACAO_COMERCIAL)
          .eq('referencia_card_id', cardFilhoId)
          .eq('user_id', userId)
          .limit(1);
        if (error) throw new Error(error.message);
        return (data ?? []).length > 0;
      },
      inserirNotificacao: async (row) => {
        const { error } = await supabaseUser.from('sirene_notificacoes').insert(row as never);
        return error?.message ?? null;
      },
    });
    if (!conclusao.ok) return conclusao;
  }

  let pularHistoricoFlag = false;
  const momentoPortfolio = slug === FASE_SLUGS.JURIDICO_SUBIR_ASSINATURA || slug === FASE_SLUGS.JURIDICO_POS_ASSINATURA;
  const momentoShowroom =
    slug === FASE_SLUGS.JURIDICO_AGUARDANDO_ASSINATURAS || slug === FASE_SLUGS.JURIDICO_POS_ASSINATURA;
  if (momentoPortfolio || momentoShowroom) {
    const supabaseUser = await createClient();
    const gravarHistorico = async (row: Record<string, unknown>) => {
      const { error } = await supabaseUser.from('kanban_historico').insert(row as never);
      return error?.message ?? null;
    };
    const gravarNotificacao = async (row: Record<string, unknown>) => {
      const { error } = await supabaseUser.from('sirene_notificacoes').insert(row as never);
      return error?.message ?? null;
    };

    if (momentoPortfolio) {
      const portfolio = await executarBastaoJuridicoParaPortfolio({
        cardFilhoId,
        novaFaseSlug: slug,
        userId: opts?.userId ?? null,
        faseAnteriorFilhoId: opts?.faseAnteriorId ?? null,
        inserirHistorico: gravarHistorico,
        inserirNotificacao: gravarNotificacao,
      });
      if (!portfolio.ok) return portfolio;
      pularHistoricoFlag = portfolio.pularHistoricoFlag;
    }

    if (momentoShowroom) {
      const { executarBastaoJuridicoParaShowroom } = await import('@/lib/kanban/showroom-juridico-bastao-exec');
      const showroom = await executarBastaoJuridicoParaShowroom({
        cardFilhoId,
        novaFaseSlug: slug,
        userId: opts?.userId ?? null,
        faseAnteriorFilhoId: opts?.faseAnteriorId ?? null,
        inserirHistorico: gravarHistorico,
        inserirNotificacao: gravarNotificacao,
      });
      if (!showroom.ok) return showroom;
      pularHistoricoFlag = pularHistoricoFlag || showroom.pularHistoricoFlag;
    }
  }

  const flagCol = DESFECHO_FLAG_POR_FASE[slug];
  if (!flagCol) return { ok: true };

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[executarBastaoDeVolta] admin client:', e);
    return { ok: true };
  }

  const { data: filhoRow, error: errFilho } = await db
    .from('kanban_cards')
    .select('id, origem_card_id')
    .eq('id', cardFilhoId)
    .maybeSingle();

  if (errFilho) {
    console.error('[executarBastaoDeVolta] card filho:', errFilho.message);
    return { ok: true };
  }

  const origemCardId = String((filhoRow as { origem_card_id?: string | null } | null)?.origem_card_id ?? '').trim();
  if (!origemCardId) return { ok: true };

  const patch = { [flagCol]: true } as Partial<Record<BastaoRetornoFlagCol, boolean>>;

  const { error: errUpd } = await db.from('kanban_cards').update(patch).eq('id', origemCardId);
  if (errUpd) {
    console.error('[executarBastaoDeVolta] update pai:', errUpd.message);
    return { ok: true };
  }

  if (pularHistoricoFlag) return { ok: true };

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  let usuarioNome: string | null = null;
  if (user?.id) {
    const { data: prof } = await db
      .from('profiles')
      .select('full_name')
      .eq('id', user.id)
      .maybeSingle();
    usuarioNome = String((prof as { full_name?: string | null } | null)?.full_name ?? '').trim() || null;
  }

  const esteiraLabel = DESFECHO_ESTEIRA_LABEL[slug] ?? slug;
  const descricao = `Bastão de retorno: esteira ${esteiraLabel} concluída (fase ${slug}).`;

  const { error: errHist } = await db.from('kanban_historico').insert({
    card_id: origemCardId,
    usuario_id: user?.id ?? null,
    usuario_nome: usuarioNome,
    acao: 'bastao_retorno',
    tipo: tipoKanbanHistoricoFromAcao('bastao_retorno'),
    detalhe: {
      tipo: 'bastao_retorno',
      descricao,
      fase_slug: slug,
      flag: flagCol,
      card_filho_id: cardFilhoId,
      esteira: esteiraLabel,
    },
  } as never);

  if (errHist) {
    console.error('[executarBastaoDeVolta] historico:', errHist.message);
  }
  return { ok: true };
}

export type DispararEsteiraManualResult =
  | { ok: true; cardFilhoId: string; kanbanNome: string; jaExistia: boolean }
  | { ok: false; error: string; cardFilhoId?: string; jaExiste?: boolean };

/** Dispara card filho manualmente (mesma lógica do bastão automático). */
export async function dispararEsteiraManualDoCard(
  cardPaiId: string,
  destinoKey: string,
  basePath?: string,
  juridicoTipoContrato?: string | null,
): Promise<DispararEsteiraManualResult> {
  const paiId = String(cardPaiId ?? '').trim();
  const key = String(destinoKey ?? '').trim() as DestinoEsteiraManualKey;

  const destino = DESTINOS_ESTEIRA_MANUAL[key];
  if (!destino) return { ok: false, error: 'Destino inválido.' };

  if (key === 'acoplamento') {
    return {
      ok: false,
      error:
        'Use o botão «Abrir Funil Acoplamento» no painel de vínculos (lado esquerdo do card).',
    };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Faça login.' };

  const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  const role = String((prof as { role?: string | null } | null)?.role ?? '').toLowerCase();
  if (role !== 'admin' && role !== 'team') {
    return { ok: false, error: 'Sem permissão para disparar esteira.' };
  }

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Serviço indisponível: ${msg}` };
  }

  let { data: paiRow, error: errPai } = await db
    .from('kanban_cards')
    .select('id, titulo, kanban_id, projeto_id, rede_franqueado_id, fase_id')
    .eq('id', paiId)
    .maybeSingle();

  if (errPai) return { ok: false, error: errPai.message };

  if (!paiRow?.id) {
    const { data: vLeg, error: vErr } = await db
      .from('v_processo_como_kanban_cards')
      .select('id, kanban_id, fase_id, titulo, responsavel_id')
      .eq('id', paiId)
      .maybeSingle();

    if (vErr) return { ok: false, error: vErr.message };
    if (!vLeg?.id) return { ok: false, error: 'Card não encontrado.' };

    const kid = String((vLeg as { kanban_id?: string | null }).kanban_id ?? '').trim();
    const fid = String((vLeg as { fase_id?: string | null }).fase_id ?? '').trim();
    const franq = String((vLeg as { responsavel_id?: string | null }).responsavel_id ?? '').trim();
    if (!kid || !fid || !franq) {
      return { ok: false, error: 'Dados incompletos do processo (kanban/fase/franqueado).' };
    }

    const { data: shadowExists } = await db.from('kanban_cards').select('id').eq('id', paiId).maybeSingle();
    if (!shadowExists?.id) {
      const { error: insErr } = await db.from('kanban_cards').insert({
        id: paiId,
        kanban_id: kid,
        fase_id: fid,
        franqueado_id: franq,
        titulo: String((vLeg as { titulo?: string | null }).titulo ?? '').trim() || 'Sem título',
        status: 'ativo',
        concluido: false,
      } as never);
      if (insErr) return { ok: false, error: insErr.message };
    }

    const refetch = await db
      .from('kanban_cards')
      .select('id, titulo, kanban_id, projeto_id, rede_franqueado_id, fase_id')
      .eq('id', paiId)
      .maybeSingle();
    if (refetch.error) return { ok: false, error: refetch.error.message };
    paiRow = refetch.data;
    if (!paiRow?.id) return { ok: false, error: 'Card não encontrado.' };
  }

  const pai = paiRow as {
    id: string;
    titulo?: string | null;
    kanban_id?: string | null;
    projeto_id?: string | null;
    rede_franqueado_id?: string | null;
    fase_id?: string | null;
  };

  const kanbanId = String(pai.kanban_id ?? '').trim();
  let kanbanNomeEsteira = '';
  if (kanbanId) {
    const { data: kanbanRow } = await db.from('kanbans').select('nome').eq('id', kanbanId).maybeSingle();
    kanbanNomeEsteira = String((kanbanRow as { nome?: string | null } | null)?.nome ?? '').trim();
  }
  const permitidos = destinosEsteiraManualParaKanban(kanbanId, kanbanNomeEsteira, basePath);
  if (
    !permitidos.includes(key) &&
    !(
      key === 'pre_obra_obra' &&
      deveExibirBotaoPreObraObraLoteadores(kanbanId, kanbanNomeEsteira, basePath)
    )
  ) {
    return { ok: false, error: 'Este funil não permite disparar este destino.' };
  }

  let faseOrigemSlug = 'desconhecida';
  const faseId = String(pai.fase_id ?? '').trim();
  if (faseId) {
    const { data: faseRow } = await db.from('kanban_fases').select('slug').eq('id', faseId).maybeSingle();
    faseOrigemSlug = String((faseRow as { slug?: string | null } | null)?.slug ?? '').trim() || faseOrigemSlug;
  }

  const ehJuridico = destino.kanbanDestinoId === KANBAN_IDS.JURIDICO;
  let tipoJuridicoManual: import('@/lib/kanban/juridico-tipo-documento').JuridicoTipoDocumento | null =
    null;
  if (ehJuridico) {
    const { isJuridicoTipoDocumento } = await import('@/lib/kanban/juridico-tipo-documento');
    if (!isJuridicoTipoDocumento(juridicoTipoContrato)) {
      return { ok: false, error: 'Informe o tipo documental antes de abrir o atendimento jurídico.' };
    }
    tipoJuridicoManual = juridicoTipoContrato;
    const { buscarAtendimentoJuridicoAberto, MSG_ATENDIMENTO_JURIDICO_EM_ANDAMENTO } = await import(
      '@/lib/kanban/juridico-atendimento-ciclo'
    );
    const aberto = await buscarAtendimentoJuridicoAberto(db, paiId, tipoJuridicoManual);
    if (aberto?.id) {
      return {
        ok: false,
        error: MSG_ATENDIMENTO_JURIDICO_EM_ANDAMENTO,
        jaExiste: true,
        cardFilhoId: aberto.id,
      };
    }
  } else {
    const existente = await buscarCardFilhoExistente(db, paiId, destino.kanbanDestinoId);

    if (existente?.id && !Boolean(existente.arquivado)) {
      const { data: kb } = await db.from('kanbans').select('nome').eq('id', destino.kanbanDestinoId).maybeSingle();
      return {
        ok: true,
        cardFilhoId: String(existente.id),
        kanbanNome: String((kb as { nome?: string | null } | null)?.nome ?? destino.label),
        jaExistia: true,
      };
    }
  }

  try {
    const filho = await criarCardFilho({
      cardPaiId: paiId,
      kanbanDestinoId: destino.kanbanDestinoId,
      faseDestinoSlug: destino.faseDestinoSlug,
      titulo: String(pai.titulo ?? '').trim() || 'Card',
      projetoId: pai.projeto_id ?? null,
      redeFranqueadoId: pai.rede_franqueado_id ?? null,
      kanbanOrigemSlug: kanbanOrigemSlugPorId(kanbanId),
      faseOrigemSlug,
      origemKanbanId: destinoPrecisaOrigemKanbanId(destino.kanbanDestinoId)
        ? kanbanId
        : undefined,
      juridicoOrigem:
        destino.kanbanDestinoId === KANBAN_IDS.JURIDICO
          ? juridicoOrigemPorKanbanPai(kanbanId)
          : undefined,
      juridicoTipoContrato: tipoJuridicoManual,
      ...(destino.kanbanDestinoId === KANBAN_IDS.CREDITO_OBRA
        ? { creditoObraTranche: 1 as const }
        : {}),
    });

    if (!filho?.id) {
      return { ok: false, error: 'Não foi possível criar o card filho (pode já existir).' };
    }

    if (destino.kanbanDestinoId === KANBAN_IDS.ACOPLAMENTO) {
      await sincronizarTagAcoplamentoPaiDoFilho(String(filho.id), destino.faseDestinoSlug);
    }

    const { data: kb } = await db.from('kanbans').select('nome').eq('id', destino.kanbanDestinoId).maybeSingle();
    revalidatePath(basePath?.trim() || '/');
    revalidatePath('/');
    if (destino.kanbanDestinoId === KANBAN_IDS.PROJETO_LEGAL) {
      revalidatePath('/funil-projeto-legal');
    }
    if (destino.kanbanDestinoId === KANBAN_IDS.CREDITO_OBRA) {
      revalidatePath('/funil-credito-obra');
    }
    if (destino.kanbanDestinoId === KANBAN_IDS.OPERACOES) {
      revalidatePath('/operacoes');
    }
    if (destino.kanbanDestinoId === KANBAN_IDS.PORTFOLIO) {
      revalidatePath('/portfolio');
    }
    if (destino.kanbanDestinoId === KANBAN_IDS.JURIDICO) {
      revalidatePath('/funil-juridico');
    }

    return {
      ok: true,
      cardFilhoId: String(filho.id),
      kanbanNome: String((kb as { nome?: string | null } | null)?.nome ?? destino.label),
      jaExistia: false,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}

/** Abre ou cria o card filho no Funil Acoplamento (único caminho manual além da fase Portfólio Acoplamento). */
export async function abrirFunilAcoplamentoManualDoCard(
  cardId: string,
  basePath?: string,
): Promise<DispararEsteiraManualResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Faça login.' };

  const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  const role = String((prof as { role?: string | null } | null)?.role ?? '').toLowerCase();
  if (role !== 'admin' && role !== 'team') {
    return { ok: false, error: 'Sem permissão para abrir o Funil Acoplamento.' };
  }

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: `Serviço indisponível: ${msg}` };
  }

  const paiId = await resolverCardPaiParaAcoplamento(db, cardId);
  if (!paiId) {
    return {
      ok: false,
      error:
        'Card não pertence ao Funil Step One (Set Up), Funil Portfólio, Funil Loteadores ou Funil Pré Obra e Obra (nem é filho com origem nesses funis).',
    };
  }

  const shadowPai = await garantirShadowKanbanCardLegadoPorId(db, paiId);
  if (!shadowPai.ok) return { ok: false, error: shadowPai.error };

  const destino = DESTINOS_ESTEIRA_MANUAL.acoplamento;

  const { data: paiRow, error: errPai } = await db
    .from('kanban_cards')
    .select('id, titulo, kanban_id, projeto_id, rede_franqueado_id, fase_id')
    .eq('id', paiId)
    .maybeSingle();

  if (errPai) return { ok: false, error: errPai.message };
  if (!paiRow?.id) return { ok: false, error: 'Card pai não encontrado.' };

  const pai = paiRow as {
    id: string;
    titulo?: string | null;
    kanban_id?: string | null;
    projeto_id?: string | null;
    rede_franqueado_id?: string | null;
    fase_id?: string | null;
  };

  let faseOrigemSlug = 'desconhecida';
  const faseId = String(pai.fase_id ?? '').trim();
  if (faseId) {
    const { data: faseRow } = await db.from('kanban_fases').select('slug').eq('id', faseId).maybeSingle();
    faseOrigemSlug = String((faseRow as { slug?: string | null } | null)?.slug ?? '').trim() || faseOrigemSlug;
  }

  const existente = await buscarCardFilhoExistente(db, paiId, destino.kanbanDestinoId);

  if (existente?.id && !Boolean(existente.arquivado)) {
    const filhoId = String(existente.id);
    const { data: filhoFase } = await db
      .from('kanban_cards')
      .select('kanban_fases ( slug )')
      .eq('id', filhoId)
      .maybeSingle();
    const faseJoin = (filhoFase as { kanban_fases?: { slug?: string | null } | { slug?: string | null }[] | null } | null)
      ?.kanban_fases;
    const faseSlugExistente = Array.isArray(faseJoin)
      ? String(faseJoin[0]?.slug ?? '').trim()
      : String(faseJoin?.slug ?? '').trim();
    await sincronizarTagAcoplamentoPaiDoFilho(
      filhoId,
      faseSlugExistente || destino.faseDestinoSlug,
    );
    const healFranq = await reconciliarFranqueadoNoSyncGroup(db, paiId);
    if (!healFranq.ok) return { ok: false, error: healFranq.error };
    const { data: kb } = await db.from('kanbans').select('nome').eq('id', destino.kanbanDestinoId).maybeSingle();
    revalidatePath(basePath?.trim() || '/');
    revalidatePath('/');
    return {
      ok: true,
      cardFilhoId: filhoId,
      kanbanNome: String((kb as { nome?: string | null } | null)?.nome ?? destino.label),
      jaExistia: true,
    };
  }

  try {
    const filho = await criarCardFilho({
      cardPaiId: paiId,
      kanbanDestinoId: destino.kanbanDestinoId,
      faseDestinoSlug: destino.faseDestinoSlug,
      titulo: String(pai.titulo ?? '').trim() || 'Card',
      projetoId: pai.projeto_id ?? null,
      redeFranqueadoId: pai.rede_franqueado_id ?? null,
      kanbanOrigemSlug: kanbanOrigemSlugPorId(String(pai.kanban_id ?? '')),
      faseOrigemSlug,
      origemKanbanId: String(pai.kanban_id ?? '').trim() || undefined,
    });

    if (!filho?.id) {
      return { ok: false, error: 'Não foi possível criar o card filho (pode já existir).' };
    }

    await sincronizarTagAcoplamentoPaiDoFilho(String(filho.id), destino.faseDestinoSlug);

    const healFranq = await reconciliarFranqueadoNoSyncGroup(db, paiId);
    if (!healFranq.ok) return { ok: false, error: healFranq.error };

    const { data: kb } = await db.from('kanbans').select('nome').eq('id', destino.kanbanDestinoId).maybeSingle();
    revalidatePath(basePath?.trim() || '/');
    revalidatePath('/');

    return {
      ok: true,
      cardFilhoId: String(filho.id),
      kanbanNome: String((kb as { nome?: string | null } | null)?.nome ?? destino.label),
      jaExistia: false,
    };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}

/** Reativa filho arquivado no Funil Acoplamento quando o card pai já está na fase Acoplamento. */
export async function reativarFilhoAcoplamentoArquivadoSeNecessario(
  cardId: string,
  basePath?: string,
): Promise<
  | { ok: true; reativado: boolean; cardFilhoId?: string }
  | { ok: false; error: string }
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Faça login.' };

  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }

  const paiId = await resolverCardPaiParaAcoplamento(db, cardId);
  if (!paiId) return { ok: true, reativado: false };

  const existente = await buscarCardFilhoExistente(db, paiId, KANBAN_IDS.ACOPLAMENTO);
  if (!existente?.id || !Boolean(existente.arquivado)) {
    return {
      ok: true,
      reativado: false,
      cardFilhoId: existente?.id ? String(existente.id) : undefined,
    };
  }

  const { data: paiRow, error: errPai } = await db
    .from('kanban_cards')
    .select('id, titulo, kanban_id, projeto_id, rede_franqueado_id, fase_id')
    .eq('id', paiId)
    .maybeSingle();

  if (errPai) return { ok: false, error: errPai.message };
  if (!paiRow?.id) return { ok: true, reativado: false };

  const pai = paiRow as {
    id: string;
    titulo?: string | null;
    kanban_id?: string | null;
    projeto_id?: string | null;
    rede_franqueado_id?: string | null;
    fase_id?: string | null;
  };

  let faseOrigemSlug: string = FASE_SLUGS.ACOPLAMENTO;
  const faseId = String(pai.fase_id ?? '').trim();
  if (faseId) {
    const { data: faseRow } = await db.from('kanban_fases').select('slug').eq('id', faseId).maybeSingle();
    faseOrigemSlug =
      String((faseRow as { slug?: string | null } | null)?.slug ?? '').trim() || faseOrigemSlug;
  }

  const destino = DESTINOS_ESTEIRA_MANUAL.acoplamento;

  try {
    const filho = await criarCardFilho({
      cardPaiId: paiId,
      kanbanDestinoId: destino.kanbanDestinoId,
      faseDestinoSlug: destino.faseDestinoSlug,
      titulo: String(pai.titulo ?? '').trim() || 'Card',
      projetoId: pai.projeto_id ?? null,
      redeFranqueadoId: pai.rede_franqueado_id ?? null,
      kanbanOrigemSlug: kanbanOrigemSlugPorId(String(pai.kanban_id ?? '')),
      faseOrigemSlug,
      origemKanbanId: String(pai.kanban_id ?? '').trim() || undefined,
    });

    if (!filho?.id) return { ok: true, reativado: false };

    await sincronizarTagAcoplamentoPaiDoFilho(String(filho.id), destino.faseDestinoSlug);
    revalidatePath(basePath?.trim() || '/');
    revalidatePath('/');
    revalidatePath('/funil-acoplamento');

    return { ok: true, reativado: true, cardFilhoId: String(filho.id) };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, error: msg };
  }
}
