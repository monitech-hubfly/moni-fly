import type { SupabaseClient } from '@supabase/supabase-js';
import {
  extrairNumeroFranquiaDoTitulo,
  parseCamposDoTituloCard,
} from '@/lib/kanban/card-sync-group';

export type DadosProcessoDoTituloCard = {
  numeroFranquia: string | null;
  nomeCondominio: string;
  cidade: string;
  quadra: string | null;
  lote: string | null;
};

/** Extrai FK, condomínio e possível cidade/praça a partir do título do card. */
export function extrairDadosProcessoDoTituloCard(titulo: string): DadosProcessoDoTituloCard {
  const t = titulo.trim();
  const campos = parseCamposDoTituloCard(t);
  const numeroFranquia = extrairNumeroFranquiaDoTitulo(t) || null;
  const parts = t.split(' - ').map((p) => p.trim()).filter(Boolean);

  let cidade = '';
  let nomeCondominio = campos.nomeCondominio?.trim() ?? '';

  // Formato NovoCardForm: "FK0001 - Praça/Cidade" (2 segmentos, sem quadra/lote)
  if (parts.length === 2 && /^FK\d+/i.test(parts[0] ?? '') && !campos.quadra && !campos.lote) {
    cidade = parts[1] ?? '';
    nomeCondominio = '';
  }

  return {
    numeroFranquia,
    nomeCondominio,
    cidade,
    quadra: campos.quadra?.trim() || null,
    lote: campos.lote?.trim() || null,
  };
}

export type CriarProcessoStepOneMinimoInput = {
  userId: string;
  titulo?: string;
  cidade?: string | null;
  estado?: string | null;
  nomeCondominio?: string | null;
  quadra?: string | null;
  lote?: string | null;
  numeroFranquia?: string | null;
  redeFranqueadoId?: string | null;
};

/** Insere registro mínimo em `processo_step_one`. */
export async function criarProcessoStepOneMinimo(
  db: SupabaseClient,
  input: CriarProcessoStepOneMinimoInput,
): Promise<{ ok: true; processoId: string } | { ok: false; error: string }> {
  const fromTitulo = input.titulo?.trim() ? extrairDadosProcessoDoTituloCard(input.titulo) : null;

  const cidade =
    (input.cidade?.trim() || fromTitulo?.cidade?.trim() || '').trim() || 'A definir';
  const estado = input.estado?.trim().toUpperCase().slice(0, 2) || null;
  const nomeCondominio =
    (input.nomeCondominio?.trim() || fromTitulo?.nomeCondominio?.trim() || '') || null;
  const quadra = input.quadra?.trim() || fromTitulo?.quadra || null;
  const lote = input.lote?.trim() || fromTitulo?.lote || null;
  const numeroFranquia =
    input.numeroFranquia?.trim() || fromTitulo?.numeroFranquia || null;
  const redeId = input.redeFranqueadoId?.trim() || null;
  const now = new Date().toISOString();

  const { data: novo, error: errInsert } = await db
    .from('processo_step_one')
    .insert({
      user_id: input.userId,
      cidade,
      estado,
      status: 'em_andamento',
      etapa_atual: 1,
      updated_at: now,
      nome_condominio: nomeCondominio,
      quadra_lote: [quadra, lote].filter(Boolean).join(' / ') || null,
      numero_franquia: numeroFranquia,
      origem_rede_franqueados_id: redeId,
    })
    .select('id')
    .single();

  if (errInsert || !novo?.id) {
    return { ok: false, error: errInsert?.message ?? 'Falha ao criar processo Step One.' };
  }

  return { ok: true, processoId: String((novo as { id: string }).id) };
}

/** Campos de negócio copiados ao criar processo dedicado a partir de outro (ex.: raiz da franquia). */
const NEGOCIO_COPY_FIELDS = [
  'tipo_aquisicao_terreno',
  'valor_terreno',
  'divida_terreno',
  'vgv_pretendido',
  'produto_modelo_casa',
  'custo_obra',
  'divida_obra',
  'link_pasta_drive',
  'link_bca',
  'link_gbox',
  'link_gbox_ozempic',
  'link_mapa_competidores',
  'link_acoplamento',
  'link_apresentacao_comite',
  'link_opcao_permuta',
  'link_contrato_permuta',
  'link_seguro_garantia',
  'link_moni_capital_seguro_garantia',
  'comentario_moni_capital_seguro_garantia',
  'link_moni_capital_gastos_aporte_inicial',
  'comentario_moni_capital_gastos_aporte_inicial',
  'anexo_opcao_permuta_path',
  'anexo_contrato_permuta_path',
  'anexo_seguro_garantia_path',
  'prazo_opcao_dias',
  'prazo_opcao_sla_tipo',
  'prazo_opcao_modo',
  'prazo_opcao_fase_id',
  'prazo_opcao_data',
  'prazo_instrumento_garantidor_dias',
  'prazo_instrumento_garantidor_sla_tipo',
  'prazo_instrumento_garantidor_modo',
  'prazo_instrumento_garantidor_fase_id',
  'prazo_instrumento_garantidor_data',
  'negociacao_linhas',
  'pct_compra_parcial_terreno',
  'valor_compra_parcial',
  'pct_vgv_terrenista',
  'm2_terreno',
  'm2_casa',
  'extrato_modelo_configurado',
  'data_aprovacao_comite',
  'obs_opcao',
  'data_ass_opcao_terreno',
  'obs_instrumento_garantidor',
  'data_ass_contrato_terreno',
  'valor_recompra',
  'book_empreendimento',
  'check_analise_credito',
  'topografia',
  'recuo_frontal_m',
  'recuo_fundo_m',
  'recuo_lateral_m',
  'casa_suites',
  'casa_banheiros',
  'casa_vagas_cobertas',
  'casa_area_m2',
  'mercado_compat_alta',
  'mercado_compat_media',
  'mercado_compat_baixa',
  'mercado_preco_medio',
  'mercado_valor_m2',
  'pos_melhores',
  'pos_similares',
  'pos_superiores',
  'topografia_manual',
  'recuo_frontal_manual',
  'recuo_fundo_manual',
  'recuo_lateral_manual',
  'casa_suites_manual',
  'casa_banheiros_manual',
  'casa_vagas_cobertas_manual',
  'casa_area_m2_manual',
  'mercado_compat_alta_manual',
  'mercado_compat_media_manual',
  'mercado_compat_baixa_manual',
  'mercado_preco_medio_manual',
  'mercado_valor_m2_manual',
  'pos_melhores_manual',
  'pos_similares_manual',
  'pos_superiores_manual',
] as const;

/** Copia campos preenchidos de negócio de um processo para outro (split dedicado). */
async function copiarCamposNegocioEntreProcessos(
  db: SupabaseClient,
  deProcessoId: string,
  paraProcessoId: string,
): Promise<void> {
  const deId = deProcessoId.trim();
  const paraId = paraProcessoId.trim();
  if (!deId || !paraId || deId === paraId) return;

  const { data: src } = await db
    .from('processo_step_one')
    .select(NEGOCIO_COPY_FIELDS.join(', '))
    .eq('id', deId)
    .maybeSingle();
  if (!src) return;

  const patch: Record<string, unknown> = {};
  for (const k of NEGOCIO_COPY_FIELDS) {
    const v = (src as unknown as Record<string, unknown>)[k];
    if (v == null || v === '') continue;
    if (Array.isArray(v) && v.length === 0) continue;
    patch[k] = v;
  }
  if (Object.keys(patch).length === 0) return;

  patch.updated_at = new Date().toISOString();
  await db.from('processo_step_one').update(patch as never).eq('id', paraId);
}

function isMissingProcessoStepOneColumnError(message: string): boolean {
  return /processo_step_one_id.*schema cache|could not find.*processo_step_one_id/i.test(message);
}

/** Vincula processo à linha da rede quando a coluna do card ainda não existe no DEV. */
async function vincularProcessoStepOneViaRede(
  db: SupabaseClient,
  redeFranqueadoId: string | undefined,
  processoId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const rid = String(redeFranqueadoId ?? '').trim();
  if (!rid) return { ok: false, error: 'rede_franqueado_id ausente.' };

  const { error: redeErr } = await db
    .from('rede_franqueados')
    .update({ processo_id: processoId })
    .eq('id', rid);
  if (redeErr) return { ok: false, error: redeErr.message };

  const { error: procErr } = await db
    .from('processo_step_one')
    .update({ origem_rede_franqueados_id: rid })
    .eq('id', processoId);
  if (procErr) return { ok: false, error: procErr.message };

  return { ok: true };
}

/** Vincula `processo_step_one_id` (e campos espelhados) ao card nativo. */
export async function vincularProcessoStepOneAoCard(
  db: SupabaseClient,
  cardId: string,
  processoId: string,
  extras?: {
    nomeCondominio?: string | null;
    quadra?: string | null;
    lote?: string | null;
    redeFranqueadoId?: string | null;
  },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const cid = cardId.trim();
  const pid = processoId.trim();
  if (!cid || !pid) return { ok: false, error: 'Card ou processo inválido.' };

  const patch: Record<string, unknown> = {
    processo_step_one_id: pid,
    updated_at: new Date().toISOString(),
  };
  if (extras?.nomeCondominio?.trim()) patch.nome_condominio = extras.nomeCondominio.trim();
  if (extras?.quadra?.trim()) patch.quadra = extras.quadra.trim();
  if (extras?.lote?.trim()) patch.lote = extras.lote.trim();

  const { error } = await db.from('kanban_cards').update(patch).eq('id', cid);
  if (!error) return { ok: true };

  if (!isMissingProcessoStepOneColumnError(error.message)) {
    return { ok: false, error: error.message };
  }

  const patchSemProcesso = { ...patch };
  delete patchSemProcesso.processo_step_one_id;
  if (Object.keys(patchSemProcesso).length > 1) {
    await db.from('kanban_cards').update(patchSemProcesso).eq('id', cid);
  }

  let redeId = String(extras?.redeFranqueadoId ?? '').trim();
  if (!redeId) {
    const { data: card } = await db
      .from('kanban_cards')
      .select('rede_franqueado_id')
      .eq('id', cid)
      .maybeSingle();
    redeId = String(
      (card as { rede_franqueado_id?: string | null } | null)?.rede_franqueado_id ?? '',
    ).trim();
  }

  const viaRede = await vincularProcessoStepOneViaRede(db, redeId, pid);
  if (viaRede.ok) return { ok: true };

  return { ok: false, error: error.message };
}

/** Cria processo mínimo e vincula ao card (idempotente se já houver `processo_step_one_id`). */
export async function criarEVincularProcessoStepOneAoCard(
  db: SupabaseClient,
  params: CriarProcessoStepOneMinimoInput & {
    cardId: string;
  },
): Promise<{ ok: true; processoId: string; created: boolean } | { ok: false; error: string }> {
  const cid = params.cardId.trim();
  if (!cid) return { ok: false, error: 'Card inválido.' };

  const { data: card, error: errSelect } = await db
    .from('kanban_cards')
    .select('processo_step_one_id, rede_franqueado_id')
    .eq('id', cid)
    .maybeSingle();

  let existente = '';
  if (!errSelect || !isMissingProcessoStepOneColumnError(errSelect.message)) {
    existente = String(
      (card as { processo_step_one_id?: string | null } | null)?.processo_step_one_id ?? '',
    ).trim();
  }

  if (existente) {
    return { ok: true, processoId: existente, created: false };
  }

  const criado = await criarProcessoStepOneMinimo(db, params);
  if (!criado.ok) return criado;

  const link = await vincularProcessoStepOneAoCard(db, cid, criado.processoId, {
    nomeCondominio: params.nomeCondominio,
    quadra: params.quadra,
    lote: params.lote,
    redeFranqueadoId: params.redeFranqueadoId,
  });
  if (!link.ok) {
    if (params.redeFranqueadoId?.trim()) {
      const viaRede = await vincularProcessoStepOneViaRede(db, params.redeFranqueadoId, criado.processoId);
      if (viaRede.ok) {
        return { ok: true, processoId: criado.processoId, created: true };
      }
    }
    return link;
  }

  return { ok: true, processoId: criado.processoId, created: true };
}

/**
 * Garante processo dedicado ao card (não reutiliza o processo raiz da franquia em `rede_franqueados.processo_id`).
 */
export async function garantirProcessoNegocioDedicadoAoCard(
  db: SupabaseClient,
  cardId: string,
  params: CriarProcessoStepOneMinimoInput & {
    processoIdAtual?: string | null;
    redeProcessoId?: string | null;
  },
): Promise<{ ok: true; processoId: string } | { ok: false; error: string }> {
  const cid = cardId.trim();
  if (!cid) return { ok: false, error: 'Card inválido.' };

  const { data: card, error: errCard } = await db
    .from('kanban_cards')
    .select('processo_step_one_id, rede_franqueado_id, titulo')
    .eq('id', cid)
    .maybeSingle();
  if (errCard) return { ok: false, error: errCard.message };

  const cardRow = card as {
    processo_step_one_id?: string | null;
    rede_franqueado_id?: string | null;
    titulo?: string | null;
  } | null;

  const cardPid = String(cardRow?.processo_step_one_id ?? '').trim();
  const redeId =
    String(params.redeFranqueadoId ?? '').trim() ||
    String(cardRow?.rede_franqueado_id ?? '').trim();

  let redeProcessoId = String(params.redeProcessoId ?? '').trim();
  if (!redeProcessoId && redeId) {
    const { data: rede } = await db
      .from('rede_franqueados')
      .select('processo_id')
      .eq('id', redeId)
      .maybeSingle();
    redeProcessoId = String((rede as { processo_id?: string | null } | null)?.processo_id ?? '').trim();
  }

  const processoIdAtual = String(params.processoIdAtual ?? cardPid ?? '').trim();
  const processoDedicado =
    processoIdAtual !== '' && (redeProcessoId === '' || processoIdAtual !== redeProcessoId);

  if (processoDedicado) {
    if (cardPid !== processoIdAtual) {
      const link = await vincularProcessoStepOneAoCard(db, cid, processoIdAtual, {
        redeFranqueadoId: redeId || null,
      });
      if (!link.ok) return link;
    }
    return { ok: true, processoId: processoIdAtual };
  }

  const criado = await criarProcessoStepOneMinimo(db, {
    ...params,
    userId: params.userId,
    titulo: params.titulo ?? cardRow?.titulo ?? undefined,
    redeFranqueadoId: redeId || null,
  });
  if (!criado.ok) return criado;

  const link = await vincularProcessoStepOneAoCard(db, cid, criado.processoId, {
    nomeCondominio: params.nomeCondominio,
    quadra: params.quadra,
    lote: params.lote,
    redeFranqueadoId: redeId || null,
  });
  if (!link.ok) return link;

  if (processoIdAtual) {
    await copiarCamposNegocioEntreProcessos(db, processoIdAtual, criado.processoId);
  }

  return { ok: true, processoId: criado.processoId };
}
