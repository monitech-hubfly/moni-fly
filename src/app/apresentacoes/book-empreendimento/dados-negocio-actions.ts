'use server';

import { salvarDadosNegocioKanban } from '@/lib/actions/card-actions';
import { normalizeAccessRole } from '@/lib/authz';
import { MSG_PERCENTUAL_NEGOCIO, percentualNegocioForaDaFaixa } from '@/lib/dashboard-novos-negocios/parseMoney';
import { isKanbanIdInterno } from '@/lib/kanban/filtrar-kanbans-internos';
import { fetchFasesNegocioPrazoOpcoes } from '@/lib/kanban/fetch-kanban-fases';
import {
  fetchKanbanCardModalDetalhes,
  type ProcessoModalNegocioPreObra,
  type ProcessoNegocioUpdatePayload,
} from '@/lib/kanban/kanban-card-modal-detalhes';
import type { FaseNegocioPrazoOpcao } from '@/lib/kanban/dados-negocio-prazo';
import {
  listarKanbanCardIdsSyncGroup,
  propagarCamposProcesso,
  type ProcessoCamposSync,
} from '@/lib/kanban/card-sync-group';
import {
  checklistLinhasFromNegocioPayload,
  chaveNegocioChecklist,
} from '@/lib/kanban/negocio-checklist-sync';
import {
  chaveNegocioLivro,
  type ChaveNegocioLivro,
} from '@/lib/livro-empreendimento/payload-negocio-livro';
import {
  cenariosLivroFromRow,
  cenariosLivroPatch,
  cenariosLivroVazios,
  type CenariosLivroForm,
} from '@/lib/livro-empreendimento/cenarios-livro';
import { createAdminClient } from '@/lib/supabase/admin';
import { createClient } from '@/lib/supabase/server';

export type FunilLivroOpcao = { id: string; nome: string };

export type CardFunilLivro = {
  id: string;
  titulo: string;
  nome_condominio: string | null;
  quadra: string | null;
  lote: string | null;
  arquivado: boolean;
};

export type DadosNegocioLivro = {
  processo: ProcessoModalNegocioPreObra | null;
  fases: FaseNegocioPrazoOpcao[];
  cenarios: CenariosLivroForm;
};

const COLUNAS_CENARIOS_LIVRO = [
  'cen_venda_planta',
  'cen_venda_target',
  'cen_venda_liquidacao',
  'cen_metro_planta',
  'cen_metro_target',
  'cen_metro_liquidacao',
  'cen_mes_planta',
  'cen_mes_target',
  'cen_mes_liquidacao',
  'cenarios_manual',
].join(', ');

function colunaCenariosAusente(error: { code?: string; message?: string } | null): boolean {
  if (!error) return false;
  return error.code === '42703'
    || error.code === 'PGRST204'
    || /does not exist|schema cache/i.test(error.message ?? '');
}

async function exigirStaff() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false as const, error: 'Faça login.' };
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  const role = normalizeAccessRole((profile as { role?: string } | null)?.role);
  if (role !== 'admin' && role !== 'team') {
    return { ok: false as const, error: 'Sem permissão para consultar os dados do negócio.' };
  }
  return { ok: true as const, supabase, userId: user.id };
}

function mensagemFalha(falha: unknown, fallback: string): string {
  return falha instanceof Error && falha.message ? falha.message : fallback;
}

export async function listarCardsDoFunilLivro(
  kanbanId: string,
): Promise<{ ok: true; cards: CardFunilLivro[] } | { ok: false; error: string }> {
  try {
    return await listarCardsDoFunilLivroInterno(kanbanId);
  } catch (falha) {
    console.error('[listarCardsDoFunilLivro]', falha);
    return { ok: false, error: mensagemFalha(falha, 'Não foi possível carregar os cards do funil.') };
  }
}

async function listarCardsDoFunilLivroInterno(
  kanbanId: string,
): Promise<{ ok: true; cards: CardFunilLivro[] } | { ok: false; error: string }> {
  const gate = await exigirStaff();
  if (!gate.ok) return gate;

  const id = String(kanbanId ?? '').trim();
  if (!id || isKanbanIdInterno(id)) return { ok: false, error: 'Funil inválido.' };

  const { data, error } = await gate.supabase
    .from('kanban_cards')
    .select('id, titulo, nome_condominio, quadra, lote, arquivado')
    .eq('kanban_id', id)
    .order('titulo', { ascending: true });

  if (error) return { ok: false, error: error.message };

  const cards: CardFunilLivro[] = (data ?? []).map((row) => {
    const r = row as {
      id: string;
      titulo?: string | null;
      nome_condominio?: string | null;
      quadra?: string | null;
      lote?: string | null;
      arquivado?: boolean | null;
    };
    return {
      id: String(r.id),
      titulo: String(r.titulo ?? '').trim(),
      nome_condominio: String(r.nome_condominio ?? '').trim() || null,
      quadra: String(r.quadra ?? '').trim() || null,
      lote: String(r.lote ?? '').trim() || null,
      arquivado: r.arquivado === true,
    };
  });

  return { ok: true, cards };
}

export async function carregarDadosNegocioLivro(
  cardId: string,
): Promise<{ ok: true; dados: DadosNegocioLivro } | { ok: false; error: string }> {
  try {
    return await carregarDadosNegocioLivroInterno(cardId);
  } catch (falha) {
    console.error('[carregarDadosNegocioLivro]', falha);
    return { ok: false, error: mensagemFalha(falha, 'Não foi possível carregar os dados do negócio.') };
  }
}

async function carregarDadosNegocioLivroInterno(
  cardId: string,
): Promise<{ ok: true; dados: DadosNegocioLivro } | { ok: false; error: string }> {
  const gate = await exigirStaff();
  if (!gate.ok) return gate;

  const id = String(cardId ?? '').trim();
  if (!id) return { ok: false, error: 'Card inválido.' };

  const { data: card, error } = await gate.supabase
    .from('kanban_cards')
    .select('id, titulo, rede_franqueado_id, projeto_id, processo_step_one_id')
    .eq('id', id)
    .maybeSingle();

  if (error) return { ok: false, error: error.message };
  if (!card) return { ok: false, error: 'Card não encontrado.' };

  const row = card as {
    id: string;
    titulo?: string | null;
    rede_franqueado_id?: string | null;
    projeto_id?: string | null;
    processo_step_one_id?: string | null;
  };

  const [detalhes, fases] = await Promise.all([
    fetchKanbanCardModalDetalhes(gate.supabase, {
      origem: 'nativo',
      cardId: row.id,
      cardTitulo: String(row.titulo ?? ''),
      redeFranqueadoId: row.rede_franqueado_id ?? null,
      cardProjetoId: row.projeto_id ?? null,
      cardProcessoStepOneId: row.processo_step_one_id ?? null,
    }),
    fetchFasesNegocioPrazoOpcoes(gate.supabase),
  ]);

  const processoId = String(detalhes.processo?.id ?? '').trim();
  let cenarios = cenariosLivroVazios();
  if (processoId) {
    const { data: cenRow, error: cenErr } = await gate.supabase
      .from('processo_step_one')
      .select(COLUNAS_CENARIOS_LIVRO)
      .eq('id', processoId)
      .maybeSingle();
    if (cenErr && !colunaCenariosAusente(cenErr)) return { ok: false, error: cenErr.message };
    if (!cenErr && cenRow) cenarios = cenariosLivroFromRow(cenRow as unknown as Record<string, unknown>);
  }

  const dados = JSON.parse(JSON.stringify({
    processo: detalhes.processo,
    fases: fases ?? [],
    cenarios,
  })) as DadosNegocioLivro;
  return { ok: true, dados };
}

async function gravarCenariosLivro(
  admin: ReturnType<typeof createAdminClient>,
  cardId: string,
  processoId: string,
  cenarios: CenariosLivroForm,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cardIds = await listarKanbanCardIdsSyncGroup(admin, cardId);
  const { data: cards, error: cardsErr } = await admin
    .from('kanban_cards')
    .select('processo_step_one_id')
    .in('id', cardIds);
  if (cardsErr) return { ok: false, error: cardsErr.message };
  const ids = [...new Set([
    processoId,
    ...(cards ?? []).map((row) => String((row as { processo_step_one_id?: string | null }).processo_step_one_id ?? '').trim()),
  ].filter(Boolean))];
  const { error } = await admin.from('processo_step_one').update(cenariosLivroPatch(cenarios)).in('id', ids);
  if (error && colunaCenariosAusente(error)) {
    return { ok: false, error: 'Os cenários de venda ainda não existem neste banco.' };
  }
  if (error) return { ok: false, error: error.message };
  return { ok: true };
}

function textoSync(valor: unknown): string | null {
  if (valor == null) return null;
  const texto = String(valor).trim();
  return texto === '' ? null : texto;
}

export async function salvarDadosNegocioDoLivro(input: {
  cardId: string;
  payload: ProcessoNegocioUpdatePayload;
  alterados: string[];
  cenarios?: CenariosLivroForm;
}): Promise<{ ok: true } | { ok: false; error: string }> {
  try {
    const gate = await exigirStaff();
    if (!gate.ok) return gate;

    const cardId = String(input.cardId ?? '').trim();
    if (!cardId) return { ok: false, error: 'Card inválido.' };

    const payload = input.payload ?? {};
    if (
      percentualNegocioForaDaFaixa(payload.pct_compra_parcial_terreno) ||
      percentualNegocioForaDaFaixa(payload.pct_vgv_terrenista)
    ) {
      return { ok: false, error: MSG_PERCENTUAL_NEGOCIO };
    }

    const alterados = [
      ...new Set(
        (Array.isArray(input.alterados) ? input.alterados : [])
          .map((chave) => chaveNegocioLivro(String(chave ?? '')))
          .filter((chave): chave is ChaveNegocioLivro => chave != null),
      ),
    ];

    const salvo = await salvarDadosNegocioKanban({
      cardId,
      processoId: '',
      payload,
      basePath: '/apresentacoes/book-empreendimento',
    });
    if (!salvo.ok) return salvo;

    const { data: cardRow, error: cardErr } = await gate.supabase
      .from('kanban_cards')
      .select('processo_step_one_id')
      .eq('id', cardId)
      .maybeSingle();
    if (cardErr) return { ok: false, error: cardErr.message };
    const processoId = String(
      (cardRow as { processo_step_one_id?: string | null } | null)?.processo_step_one_id ?? '',
    ).trim();
    if (!processoId) return { ok: false, error: 'O card ficou sem processo após salvar.' };

    const admin = createAdminClient();
    if (input.cenarios) {
      const cenariosSalvos = await gravarCenariosLivro(admin, cardId, processoId, input.cenarios);
      if (!cenariosSalvos.ok) return cenariosSalvos;
    }

    if (alterados.length === 0) return { ok: true };

    const procPatch = {} as ProcessoCamposSync;
    const payloadRec = payload as Record<string, unknown>;
    for (const chave of alterados) {
      procPatch[chave] = textoSync(payloadRec[chave]);
    }

    let sync = await propagarCamposProcesso(admin, cardId, processoId, procPatch, {
      actorUserId: gate.userId,
    });
    if (!sync.ok && procPatch.valor_compra_parcial !== undefined && colunaCenariosAusente({ message: sync.error })) {
      delete procPatch.valor_compra_parcial;
      sync = Object.keys(procPatch).length === 0
        ? { ok: true }
        : await propagarCamposProcesso(admin, cardId, processoId, procPatch, {
            actorUserId: gate.userId,
          });
    }
    if (!sync.ok) return sync;

    const alteradoSet = new Set(alterados);
    const linhas = checklistLinhasFromNegocioPayload(payload).filter((linha) => {
      const campo = linha.chave.startsWith('negocio:') ? linha.chave.slice('negocio:'.length) : '';
      return alteradoSet.has(campo as ChaveNegocioLivro);
    });
    for (const chave of alterados) {
      const checklist = chaveNegocioChecklist(chave);
      if (!linhas.some((linha) => linha.chave === checklist)) {
        linhas.push({ chave: checklist, valor: null });
      }
    }

    const cardIds = await listarKanbanCardIdsSyncGroup(admin, cardId);
    if (linhas.length > 0 && cardIds.length > 0) {
      const agora = new Date().toISOString();
      const rows = cardIds.flatMap((id) =>
        linhas.map((linha) => ({
          card_id: id,
          chave: linha.chave,
          valor: linha.valor,
          atualizado_por: gate.userId,
          atualizado_em: agora,
        })),
      );
      const { error: espelhoErr } = await admin
        .from('kanban_card_checklist_compartilhado')
        .upsert(rows, { onConflict: 'card_id,chave' });
      if (espelhoErr) return { ok: false, error: espelhoErr.message };
    }

    return { ok: true };
  } catch (falha) {
    console.error('[salvarDadosNegocioDoLivro]', falha);
    return { ok: false, error: mensagemFalha(falha, 'Não foi possível salvar os dados do negócio.') };
  }
}
