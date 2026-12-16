import { adicionarDiasUteis, calcularDiasUteis, calcularStatusSLA } from '@/lib/dias-uteis';
import { KANBAN_IDS } from '@/lib/constants/kanban-ids';
import { createAdminClient } from '@/lib/supabase/admin';

const TIPO_SLA_VENCIDO = 'sla_vencido';
const JANELA_DEDUPE_HORAS = 24;

const UUID_RESPONSAVEL =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

type CardSlaRow = {
  id: string;
  titulo: string | null;
  franqueado_id: string | null;
  kanban_id: string | null;
  entered_fase_at: string | null;
  created_at: string;
  fase_id: string;
  kanban_fases: { nome?: string | null; sla_dias?: number | null } | { nome?: string | null; sla_dias?: number | null }[] | null;
};

function diasUteisAtraso(enteredAt: Date, slaDias: number): number {
  const hoje = new Date();
  hoje.setHours(0, 0, 0, 0);
  const entrou = new Date(enteredAt);
  entrou.setHours(0, 0, 0, 0);
  const vencimento = adicionarDiasUteis(entrou, slaDias);
  vencimento.setHours(0, 0, 0, 0);
  if (vencimento >= hoje) return 0;
  return calcularDiasUteis(vencimento, hoje);
}

async function jaNotificadoNasUltimas24h(
  db: ReturnType<typeof createAdminClient>,
  cardId: string,
  userId: string,
): Promise<boolean> {
  const desde = new Date(Date.now() - JANELA_DEDUPE_HORAS * 60 * 60 * 1000).toISOString();
  const { data } = await db
    .from('sirene_notificacoes')
    .select('id')
    .eq('user_id', userId)
    .eq('tipo', TIPO_SLA_VENCIDO)
    .eq('referencia_card_id', cardId)
    .gte('created_at', desde)
    .limit(1)
    .maybeSingle();
  return Boolean(data?.id);
}

async function carregarSlaNotificadosRecentes(
  db: ReturnType<typeof createAdminClient>,
  cardIds: string[],
): Promise<Set<string> | null> {
  const ids = [...new Set(cardIds.map((id) => id.trim()).filter(Boolean))];
  if (ids.length === 0) return new Set();
  const desde = new Date(Date.now() - JANELA_DEDUPE_HORAS * 60 * 60 * 1000).toISOString();
  const seen = new Set<string>();
  const pageSize = 1000;
  for (let from = 0; from < 20000; from += pageSize) {
    const { data, error } = await db
      .from('sirene_notificacoes')
      .select('user_id, referencia_card_id')
      .eq('tipo', TIPO_SLA_VENCIDO)
      .in('referencia_card_id', ids)
      .gte('created_at', desde)
      .range(from, from + pageSize - 1);
    if (error) return null;
    const rows = data ?? [];
    for (const row of rows) {
      const uid = String((row as { user_id?: string }).user_id ?? '').trim();
      const cardId = String((row as { referencia_card_id?: string }).referencia_card_id ?? '').trim();
      if (uid && cardId) seen.add(`${uid}|${cardId}`);
    }
    if (rows.length < pageSize) break;
  }
  return seen;
}

/**
 * No Funil Modelo Virtual, o aviso vai para quem está no item responsavel_fase
 * da fase atual. Sem escolha, cai no criador do card (franqueado_id).
 */
async function responsaveisFaseModeloVirtual(
  db: ReturnType<typeof createAdminClient>,
  pares: { cardId: string; faseId: string }[],
): Promise<Map<string, string>> {
  const porCard = new Map<string, string>();
  const faseIds = [...new Set(pares.map((p) => p.faseId).filter(Boolean))];
  const cardIds = [...new Set(pares.map((p) => p.cardId).filter(Boolean))];
  if (faseIds.length === 0 || cardIds.length === 0) return porCard;

  const { data: itens, error: errItens } = await db
    .from('kanban_fase_checklist_itens')
    .select('id, fase_id')
    .in('fase_id', faseIds)
    .eq('campo_slug', 'responsavel_fase');
  if (errItens) {
    console.error('[sla-alertas] itens responsavel_fase:', errItens.message);
    return porCard;
  }

  const itemPorFase = new Map<string, string>();
  for (const item of itens ?? []) {
    const faseId = String((item as { fase_id?: string }).fase_id ?? '').trim();
    const itemId = String((item as { id?: string }).id ?? '').trim();
    if (faseId && itemId) itemPorFase.set(faseId, itemId);
  }
  const itemIds = [...itemPorFase.values()];
  if (itemIds.length === 0) return porCard;

  const { data: respostas, error: errResp } = await db
    .from('kanban_fase_checklist_respostas')
    .select('card_id, item_id, valor')
    .in('card_id', cardIds)
    .in('item_id', itemIds);
  if (errResp) {
    console.error('[sla-alertas] respostas responsavel_fase:', errResp.message);
    return porCard;
  }

  const valorPorPar = new Map<string, string>();
  for (const row of respostas ?? []) {
    const cardId = String((row as { card_id?: string }).card_id ?? '').trim();
    const itemId = String((row as { item_id?: string }).item_id ?? '').trim();
    const valor = String((row as { valor?: string | null }).valor ?? '').trim();
    if (cardId && itemId) valorPorPar.set(`${cardId}|${itemId}`, valor);
  }

  for (const par of pares) {
    const itemId = itemPorFase.get(par.faseId);
    if (!itemId) continue;
    const valor = valorPorPar.get(`${par.cardId}|${itemId}`) ?? '';
    if (UUID_RESPONSAVEL.test(valor)) porCard.set(par.cardId, valor);
  }
  return porCard;
}

/**
 * Notifica quando o SLA da fase atual está vencido.
 * Nos demais funis o destinatário é o franqueado_id do card.
 * No Funil Modelo Virtual, é o responsável da fase atual, se houver.
 * Deduplica por card + usuário + tipo nas últimas 24h.
 * Grava em sirene_notificacoes (não envia e-mail).
 */
export async function notificarCardsComSlaVencido(): Promise<void> {
  let db: ReturnType<typeof createAdminClient>;
  try {
    db = createAdminClient();
  } catch (e) {
    console.error('[sla-alertas] admin client:', e);
    return;
  }

  const { data: cards, error } = await db
    .from('kanban_cards')
    .select(
      'id, titulo, franqueado_id, kanban_id, entered_fase_at, created_at, fase_id, kanban_fases ( nome, sla_dias )',
    )
    .eq('status', 'ativo')
    .eq('arquivado', false)
    .not('entered_fase_at', 'is', null);

  if (error) {
    console.error('[sla-alertas] listagem cards:', error.message);
    return;
  }

  const atrasados: Array<{ row: CardSlaRow; faseNome: string; diasAtraso: number }> = [];
  for (const raw of cards ?? []) {
    const row = raw as CardSlaRow;
    const faseNode = Array.isArray(row.kanban_fases) ? row.kanban_fases[0] : row.kanban_fases;
    const slaDias = faseNode?.sla_dias;
    if (slaDias == null || slaDias <= 0) continue;

    const enteredIso = row.entered_fase_at ?? row.created_at;
    const enteredAt = new Date(enteredIso);
    if (Number.isNaN(enteredAt.getTime())) continue;

    const sla = calcularStatusSLA(enteredAt, slaDias);
    if (sla.status !== 'atrasado') continue;

    atrasados.push({
      row,
      faseNome: String(faseNode?.nome ?? 'fase atual').trim(),
      diasAtraso: diasUteisAtraso(enteredAt, slaDias),
    });
  }

  const paresModeloVirtual = atrasados
    .filter((item) => String(item.row.kanban_id ?? '').trim() === KANBAN_IDS.HDM_MODELO_VIRTUAL)
    .map((item) => ({ cardId: String(item.row.id), faseId: String(item.row.fase_id ?? '') }));
  const responsavelPorCardMv = await responsaveisFaseModeloVirtual(db, paresModeloVirtual);

  const pendentes: Array<{ row: CardSlaRow; faseNome: string; diasAtraso: number; responsavelId: string }> = [];
  for (const item of atrasados) {
    const criadorId = String(item.row.franqueado_id ?? '').trim();
    const ehModeloVirtual = String(item.row.kanban_id ?? '').trim() === KANBAN_IDS.HDM_MODELO_VIRTUAL;
    const responsavelFase = ehModeloVirtual ? (responsavelPorCardMv.get(String(item.row.id)) ?? '') : '';
    const responsavelId = responsavelFase || criadorId;
    if (!responsavelId) continue;
    pendentes.push({ ...item, responsavelId });
  }

  const jaNotificados = await carregarSlaNotificadosRecentes(
    db,
    pendentes.map((p) => p.row.id),
  );

  for (const item of pendentes) {
    const { row, responsavelId } = item;
    const chave = `${responsavelId}|${row.id}`;
    const duplicada = jaNotificados
      ? jaNotificados.has(chave)
      : await jaNotificadoNasUltimas24h(db, row.id, responsavelId);
    if (duplicada) continue;

    const tituloCard = String(row.titulo ?? 'Sem título').trim() || 'Sem título';
    const texto = `Card ${tituloCard} está ${item.diasAtraso} dias úteis atrasado na fase ${item.faseNome}`;

    const { error: insErr } = await db.from('sirene_notificacoes').insert({
      user_id: responsavelId,
      chamado_id: null,
      tipo: TIPO_SLA_VENCIDO,
      titulo: 'SLA vencido',
      mensagem: texto,
      texto,
      referencia_card_id: row.id,
    } as never);

    if (insErr) {
      console.error('[sla-alertas] insert notificação:', insErr.message, row.id);
    } else {
      jaNotificados?.add(chave);
    }
  }
}
