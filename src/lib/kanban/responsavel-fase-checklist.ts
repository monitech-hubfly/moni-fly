import type { SupabaseClient } from '@supabase/supabase-js';
import type { KanbanCardBrief } from '@/components/kanban-shared/types';
import { KANBAN_IDS } from '@/lib/constants/kanban-ids';
import { listarKanbanCardIdsSyncGroup } from '@/lib/kanban/card-sync-group';
import {
  tipoResponsavelDaFasePorSlug,
  type TipoResponsavelDaFasePadrao,
} from '@/lib/kanban/responsavel-da-fase-padrao-por-slug';

/** Slug estável do campo «Responsável do card» (painel lateral direito). */
export const CAMPO_SLUG_RESPONSAVEL_FASE = 'responsavel_fase';

/** Painel lateral direito — responsável pelo card na fase atual. */
export const RESPONSAVEL_FASE_CHECKLIST_LABEL = 'Responsável do card';

/** Painel esquerdo (Dados do Franqueado) — profile de quem criou o card. */
export const CRIADOR_DO_CARD_LABEL = 'Criador do Card';

/** Labels anteriores — reconhecidas ao resolver itens legados. */
export const RESPONSAVEL_FASE_CHECKLIST_LABELS_LEGADO = [
  'Criador do Card',
  'Responsável da fase',
] as const;

/** Novo label + legado — lookups `.in('label', ...)`. */
export const RESPONSAVEL_FASE_CHECKLIST_LABELS_TODOS = [
  RESPONSAVEL_FASE_CHECKLIST_LABEL,
  ...RESPONSAVEL_FASE_CHECKLIST_LABELS_LEGADO,
] as const;

/** Painel lateral: quem executa a fase (Franqueado, Loteador ou Moní). */
export const RESPONSAVEL_DA_FASE_CHECKLIST_LABEL = 'Responsável da fase';

export const CAMPO_SLUG_RESPONSAVEL_DA_FASE = 'responsavel_da_fase';

/** Legado migration 403 — campo tipo duplicado; preferir responsavel_da_fase. */
export const CAMPO_SLUG_RESPONSAVEL_DA_FASE_TIPO = 'responsavel_da_fase_tipo';
export const CAMPO_SLUG_RESPONSAVEL_DA_FASE_USUARIO = 'responsavel_da_fase_usuario';

export const RESPONSAVEL_DA_FASE_TIPO_FRANQUEADO = 'Franqueado';
export const RESPONSAVEL_DA_FASE_TIPO_LOTEADOR = 'Loteador';
export const RESPONSAVEL_DA_FASE_TIPO_MONI = 'Moní';

export const OPCOES_RESPONSAVEL_DA_FASE = [
  RESPONSAVEL_DA_FASE_TIPO_FRANQUEADO,
  RESPONSAVEL_DA_FASE_TIPO_LOTEADOR,
  RESPONSAVEL_DA_FASE_TIPO_MONI,
] as const;

export type ValorResponsavelDaFaseLista = (typeof OPCOES_RESPONSAVEL_DA_FASE)[number];

export function isValorResponsavelDaFaseLista(
  valor: string | null | undefined,
): valor is ValorResponsavelDaFaseLista {
  const v = String(valor ?? '').trim();
  return (OPCOES_RESPONSAVEL_DA_FASE as readonly string[]).includes(v);
}

export function labelResponsavelDaFasePorTipo(tipo: TipoResponsavelDaFasePadrao): ValorResponsavelDaFaseLista {
  return tipo === 'moni' ? RESPONSAVEL_DA_FASE_TIPO_MONI : RESPONSAVEL_DA_FASE_TIPO_FRANQUEADO;
}

/** Slugs legados de responsável (Loteadores) — lidos ao propagar da fase anterior. */
export const CAMPOS_SLUG_RESPONSAVEL_FASE_LEGADO = [
  CAMPO_SLUG_RESPONSAVEL_FASE,
  'responsavel_contato',
  'responsavel_revisao',
] as const;

export function isKanbanFunilStepOneId(kanbanId: string | null | undefined): boolean {
  return String(kanbanId ?? '').trim() === KANBAN_IDS.STEP_ONE;
}

export function isKanbanFunilLoteadoresId(kanbanId: string | null | undefined): boolean {
  return String(kanbanId ?? '').trim() === KANBAN_IDS.LOTEADORES;
}

/** Responsável legado do Funil Loteadores (antes de Helenna Luz). */
export const EMAIL_RESPONSAVEL_LOTEADORES_ANTIGO = 'kim@moni.casa';

/** E-mail do responsável padrão por funil (exceto Step One — usa franqueado da rede). */
export const EMAIL_RESPONSAVEL_PADRAO_POR_KANBAN: Partial<Record<string, string>> = {
  [KANBAN_IDS.PORTFOLIO]: 'renata.silva@moni.casa',
  [KANBAN_IDS.SHOWROOM]: 'vinicius.melo@moni.casa',
  [KANBAN_IDS.OPERACOES]: 'larissa.lima@moni.casa',
  [KANBAN_IDS.ACOPLAMENTO]: 'elisabete.nucci@moni.casa',
  [KANBAN_IDS.PROJETO_LEGAL]: 'elisabete.nucci@moni.casa',
  [KANBAN_IDS.PROJETOS_LOCAIS]: 'larissa.lima@moni.casa',
  [KANBAN_IDS.MONI_CAPITAL]: 'kim@moni.casa',
  [KANBAN_IDS.FUNDING]: 'diogo.chagas@moni.casa',
  [KANBAN_IDS.CREDITO_OBRA]: 'kim@moni.casa',
  [KANBAN_IDS.CONTABILIDADE]: 'kim@moni.casa',
  [KANBAN_IDS.JURIDICO]: 'isabela.correa@moni.casa',
  [KANBAN_IDS.LOTEADORES]: 'helenna.luz@moni.casa',
  [KANBAN_IDS.IMOB]: 'vinicius.melo@moni.casa',
  [KANBAN_IDS.PERMUTEIRO]: 'vinicius.melo@moni.casa',
  [KANBAN_IDS.CONTRATACOES]: 'renata.silva@moni.casa',
  [KANBAN_IDS.HDM_PRODUTO]: 'elisabete.nucci@moni.casa',
  [KANBAN_IDS.HDM_HOMOLOGACOES]: 'karoline.galdino@moni.casa',
  [KANBAN_IDS.PROJETOS_LEGAIS]: 'larissa.lima@moni.casa',
  [KANBAN_IDS.MARKETING_GRAVACAO]: 'rafael.abreu@moni.casa',
  [KANBAN_IDS.MARKETING_PROGRAMACAO]: 'rafael.abreu@moni.casa',
  [KANBAN_IDS.MARKETING_INC_TO_FLY]: 'rafael.abreu@moni.casa',
  [KANBAN_IDS.MONI_CARE]: 'larissa.lima@moni.casa',
  // Step One: responsável do card = franqueado da rede (não owner Moní fixo).
};

/** E-mail do responsável padrão por slug de fase (prioridade sobre o mapa por kanban).
 * String vazia = sem responsável padrão (não herda o owner do funil). */
export const EMAIL_RESPONSAVEL_PADRAO_POR_FASE_SLUG: Partial<Record<string, string>> = {
  novo_acoplamento: 'elisabete.nucci@moni.casa',
  alteracoes_acoplamento: 'elisabete.nucci@moni.casa',
  /** Gravação — Caixa de Entrada: não preencher */
  mkt_grav_caixa_entrada: '',
  mkt_grav_planejamento: 'rafael.abreu@moni.casa',
  mkt_grav_in_loco: 'joao.paulo@moni.casa',
  mkt_grav_decupagem: 'joao.paulo@moni.casa', // Organização
  mkt_grav_edicao: 'joao.paulo@moni.casa',
  mkt_grav_aprovacao: 'rafael.abreu@moni.casa',
  mkt_grav_revisao: 'joao.paulo@moni.casa',
  mkt_grav_videos_concluidos: 'rafael.abreu@moni.casa',
  /** Portfólio depois de Convertidos — Renata Bendassi, sem herdar a fase anterior. */
  atualizacao_material: 'renata.silva@moni.casa',
  material_em_atualizacao: 'renata.silva@moni.casa',
  comite_alvara: 'renata.silva@moni.casa',
  revisoes_comite_alvara: 'renata.silva@moni.casa',
  demais_comites_alvara: 'renata.silva@moni.casa',
  enviar_termo_recompra: 'renata.silva@moni.casa',
  juridico_termo_recompra: 'renata.silva@moni.casa',
  assinaturas_termo_recompra: 'renata.silva@moni.casa',
  termo_recompra_assinado: 'renata.silva@moni.casa',
  portfolio_concluidos: 'renata.silva@moni.casa',
};

/** Nestas fases o responsável do card é o e-mail do slug, não o da fase anterior. */
const SLUGS_RESPONSAVEL_CARD_FIXO = new Set<string>([
  'atualizacao_material',
  'material_em_atualizacao',
  'comite_alvara',
  'revisoes_comite_alvara',
  'demais_comites_alvara',
  'enviar_termo_recompra',
  'juridico_termo_recompra',
  'assinaturas_termo_recompra',
  'termo_recompra_assinado',
  'portfolio_concluidos',
]);

/** Fallback Moní quando o funil não tem e-mail mapeado. */
const MONI_EMAIL_FALLBACK = 'renata.silva@moni.casa';

const profileIdPorEmailCache = new Map<string, string | null>();

async function buscarProfileIdPorEmail(
  supabase: SupabaseClient,
  email: string,
  opts?: { excluirStaff?: boolean },
): Promise<string | null> {
  const key = email.trim().toLowerCase();
  if (!key) return null;
  const cacheKey = opts?.excluirStaff ? `${key}:no-staff` : key;
  if (profileIdPorEmailCache.has(cacheKey)) {
    return profileIdPorEmailCache.get(cacheKey) ?? null;
  }

  const { data: rows } = await supabase
    .from('profiles')
    .select('id, role, email')
    .ilike('email', email.trim())
    .limit(10);

  const lista = (rows ?? []) as { id: string; role?: string | null }[];
  let escolhido: string | null = null;
  if (opts?.excluirStaff) {
    const franq = lista.find((p) => isFranqueadoProfileRole(p.role));
    const naoStaff = lista.find((p) => !isStaffProfileRole(p.role));
    escolhido = valorResponsavelValido(franq?.id ?? naoStaff?.id);
  } else {
    escolhido = valorResponsavelValido(lista[0]?.id);
  }

  profileIdPorEmailCache.set(cacheKey, escolhido);
  return escolhido;
}

async function buscarIdsCorrecaoResponsavelLoteadores(
  supabase: SupabaseClient,
): Promise<{ thaisId: string | null; helennaId: string | null }> {
  const [thaisId, helennaId] = await Promise.all([
    buscarProfileIdPorEmail(supabase, EMAIL_RESPONSAVEL_LOTEADORES_ANTIGO),
    resolverResponsavelPadraoPorKanban(supabase, KANBAN_IDS.LOTEADORES),
  ]);
  return { thaisId, helennaId };
}

/** Substitui Thais Kim (legado) por Helenna Luz no Funil Loteadores. */
export async function substituirThaisPorHelennaSeLoteadores(
  supabase: SupabaseClient,
  kanbanId: string | null | undefined,
  userId: string | null | undefined,
): Promise<string | null> {
  const uid = valorResponsavelValido(userId);
  if (!uid || !isKanbanFunilLoteadoresId(kanbanId)) return uid;
  const { thaisId, helennaId } = await buscarIdsCorrecaoResponsavelLoteadores(supabase);
  if (!thaisId || !helennaId || uid !== thaisId) return uid;
  return helennaId;
}

async function isProfileIdStaff(
  supabase: SupabaseClient,
  profileId: string | null | undefined,
): Promise<boolean> {
  const uid = valorResponsavelValido(profileId);
  if (!uid || !isValorUsuarioUuid(uid)) return false;
  const { data: prof } = await supabase.from('profiles').select('role').eq('id', uid).maybeSingle();
  return isStaffProfileRole((prof as { role?: string | null } | null)?.role);
}

/** Nome do franqueado em `rede_franqueados` vinculado ao card Step One. */
export async function buscarNomeFranqueadoRedeStepOne(
  supabase: SupabaseClient,
  cardId: string,
): Promise<string | null> {
  const cid = cardId.trim();
  if (!cid) return null;

  const { data: card } = await supabase
    .from('kanban_cards')
    .select('rede_franqueado_id, processo_step_one_id')
    .eq('id', cid)
    .maybeSingle();

  let redeId = String((card as { rede_franqueado_id?: string | null } | null)?.rede_franqueado_id ?? '').trim();
  if (!redeId) {
    const procId = String(
      (card as { processo_step_one_id?: string | null } | null)?.processo_step_one_id ?? cid,
    ).trim();
    const { data: proc } = await supabase
      .from('processo_step_one')
      .select('origem_rede_franqueados_id')
      .eq('id', procId)
      .maybeSingle();
    redeId = String(
      (proc as { origem_rede_franqueados_id?: string | null } | null)?.origem_rede_franqueados_id ?? '',
    ).trim();
  }
  if (!redeId) return null;

  const { data: rede } = await supabase
    .from('rede_franqueados')
    .select('nome_completo')
    .eq('id', redeId)
    .maybeSingle();
  return valorResponsavelValido((rede as { nome_completo?: string | null } | null)?.nome_completo);
}

/** Responsável padrão do time para funis com owner fixo (Portfólio, Acoplamento, etc.). */
export async function resolverResponsavelPadraoPorKanban(
  supabase: SupabaseClient,
  kanbanId: string,
): Promise<string | null> {
  const kid = String(kanbanId ?? '').trim();
  if (!kid || isKanbanFunilStepOneId(kid)) return null;
  const email = EMAIL_RESPONSAVEL_PADRAO_POR_KANBAN[kid];
  if (!email) return null;
  return buscarProfileIdPorEmail(supabase, email);
}

/** Responsável padrão: slug da fase (se mapeado) → fallback por kanban. */
export async function resolverResponsavelPadraoPorFase(
  supabase: SupabaseClient,
  kanbanId: string,
  faseSlug: string | null | undefined,
): Promise<string | null> {
  const slug = String(faseSlug ?? '').trim();
  if (slug && Object.prototype.hasOwnProperty.call(EMAIL_RESPONSAVEL_PADRAO_POR_FASE_SLUG, slug)) {
    const email = EMAIL_RESPONSAVEL_PADRAO_POR_FASE_SLUG[slug];
    if (!email?.trim()) return null;
    return buscarProfileIdPorEmail(supabase, email);
  }
  return resolverResponsavelPadraoPorKanban(supabase, kanbanId);
}

const STAFF_PROFILE_ROLES = new Set(['admin', 'team', 'consultor', 'supervisor']);
const FRANQUEADO_PROFILE_ROLES = new Set(['frank', 'franqueado']);

function isStaffProfileRole(role: string | null | undefined): boolean {
  return STAFF_PROFILE_ROLES.has(String(role ?? '').trim());
}

function isFranqueadoProfileRole(role: string | null | undefined): boolean {
  return FRANQUEADO_PROFILE_ROLES.has(String(role ?? '').trim());
}

async function buscarProfileIdSeFranqueado(
  supabase: SupabaseClient,
  userId: string | null | undefined,
): Promise<string | null> {
  const uid = valorResponsavelValido(userId);
  if (!uid) return null;
  const { data: prof } = await supabase.from('profiles').select('id, role').eq('id', uid).maybeSingle();
  if (!prof?.id) return null;
  const role = String((prof as { role?: string | null }).role ?? '').trim();
  if (isStaffProfileRole(role)) return null;
  if (isFranqueadoProfileRole(role)) return String(prof.id);
  return null;
}

type RedeFranqueadoProfileRow = {
  id: string;
  nome_completo?: string | null;
  email_frank?: string | null;
  processo_id?: string | null;
};

function escolherProfileIdPorNomeCandidatos(
  candidatos: { id: string; role?: string | null }[],
): string | null {
  const preferido = candidatos.find((p) => isFranqueadoProfileRole(p.role));
  const escolhido = preferido ?? candidatos.find((p) => !isStaffProfileRole(p.role));
  return valorResponsavelValido(escolhido?.id);
}

/** Resolve profiles de franqueado por `rede_franqueado_id` em lote (evita N+1 no pipeline). */
export async function buscarProfilesFranqueadoPorRedeIdsBatch(
  supabase: SupabaseClient,
  redeIds: string[],
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  const uniq = [...new Set(redeIds.map((r) => r.trim()).filter(Boolean))];
  for (const rid of uniq) out.set(rid, null);
  if (uniq.length === 0) return out;

  const { data: profRows } = await supabase
    .from('profiles')
    .select('id, role, rede_franqueado_id')
    .in('rede_franqueado_id', uniq)
    .in('role', [...FRANQUEADO_PROFILE_ROLES]);

  const unresolved = new Set(uniq);
  for (const p of profRows ?? []) {
    const rid = String((p as { rede_franqueado_id?: string | null }).rede_franqueado_id ?? '').trim();
    const uid = valorResponsavelValido((p as { id?: string }).id);
    if (rid && uid && unresolved.has(rid)) {
      out.set(rid, uid);
      unresolved.delete(rid);
    }
  }
  if (unresolved.size === 0) return out;

  const { data: redeRows } = await supabase
    .from('rede_franqueados')
    .select('id, nome_completo, email_frank, processo_id')
    .in('id', [...unresolved]);

  const redeById = new Map<string, RedeFranqueadoProfileRow>();
  for (const r of redeRows ?? []) {
    const rid = String((r as RedeFranqueadoProfileRow).id ?? '').trim();
    if (rid) redeById.set(rid, r as RedeFranqueadoProfileRow);
  }

  const emailsUnicos = new Map<string, string[]>();
  for (const rid of unresolved) {
    const emailFrank = String(redeById.get(rid)?.email_frank ?? '').trim();
    if (!emailFrank) continue;
    const key = emailFrank.toLowerCase();
    const list = emailsUnicos.get(key) ?? [];
    list.push(rid);
    emailsUnicos.set(key, list);
  }
  if (emailsUnicos.size > 0) {
    const orEmail = [...emailsUnicos.keys()]
      .map((e) => `email.ilike.${e.replace(/,/g, '')}`)
      .join(',');
    const { data: profsEmail } = await supabase
      .from('profiles')
      .select('id, role, email')
      .or(orEmail)
      .limit(emailsUnicos.size * 10);
    for (const p of profsEmail ?? []) {
      const emailKey = String((p as { email?: string | null }).email ?? '')
        .trim()
        .toLowerCase();
      const rids = emailsUnicos.get(emailKey);
      if (!rids?.length) continue;
      const lista = [p as { id: string; role?: string | null }];
      const franq = lista.find((row) => isFranqueadoProfileRole(row.role));
      const naoStaff = lista.find((row) => !isStaffProfileRole(row.role));
      const uid = valorResponsavelValido(franq?.id ?? naoStaff?.id ?? lista[0]?.id);
      if (!uid) continue;
      for (const rid of rids) {
        if (!unresolved.has(rid)) continue;
        out.set(rid, uid);
        unresolved.delete(rid);
      }
    }
  }
  if (unresolved.size === 0) return out;

  const nomesPorRid = new Map<string, string>();
  for (const rid of unresolved) {
    const nome = String(redeById.get(rid)?.nome_completo ?? '').trim();
    if (nome) nomesPorRid.set(rid, nome);
  }
  const nomesUnicos = [...new Set(nomesPorRid.values())];
  if (nomesUnicos.length > 0) {
    const orNomes = nomesUnicos.map((n) => `full_name.ilike.${n.replace(/,/g, '')}`).join(',');
    const { data: profsNome } = await supabase
      .from('profiles')
      .select('id, role, full_name')
      .or(orNomes)
      .limit(nomesUnicos.length * 5);
    const candidatosPorNome = new Map<string, { id: string; role?: string | null }[]>();
    for (const p of profsNome ?? []) {
      const nome = String((p as { full_name?: string | null }).full_name ?? '')
        .trim()
        .toLowerCase();
      if (!nome) continue;
      const list = candidatosPorNome.get(nome) ?? [];
      list.push(p as { id: string; role?: string | null });
      candidatosPorNome.set(nome, list);
    }
    for (const [rid, nomeCompleto] of nomesPorRid) {
      if (!unresolved.has(rid)) continue;
      let candidatos = candidatosPorNome.get(nomeCompleto.toLowerCase()) ?? [];
      if (candidatos.length === 0) {
        const primeiroNome = nomeCompleto.split(/\s+/)[0] ?? '';
        if (primeiroNome.length >= 3) {
          candidatos = (profsNome ?? []).filter((p) =>
            String((p as { full_name?: string | null }).full_name ?? '')
              .toLowerCase()
              .includes(primeiroNome.toLowerCase()),
          ) as { id: string; role?: string | null }[];
        }
      }
      const uidNome = escolherProfileIdPorNomeCandidatos(candidatos);
      if (uidNome) {
        out.set(rid, uidNome);
        unresolved.delete(rid);
      }
    }
  }
  if (unresolved.size === 0) return out;

  const procIds = [
    ...new Set(
      [...unresolved]
        .map((rid) => String(redeById.get(rid)?.processo_id ?? '').trim())
        .filter(Boolean),
    ),
  ];
  if (procIds.length > 0) {
    const { data: procs } = await supabase
      .from('processo_step_one')
      .select('id, user_id')
      .in('id', procIds);
    const procUserById = new Map<string, string>();
    const userIds = new Set<string>();
    for (const proc of procs ?? []) {
      const pid = String((proc as { id?: string }).id ?? '').trim();
      const uid = valorResponsavelValido((proc as { user_id?: string | null }).user_id);
      if (pid && uid) {
        procUserById.set(pid, uid);
        userIds.add(uid);
      }
    }
    const profileSeFranqueado = new Map<string, string | null>();
    if (userIds.size > 0) {
      const { data: profs } = await supabase
        .from('profiles')
        .select('id, role')
        .in('id', [...userIds]);
      for (const p of profs ?? []) {
        const id = String((p as { id?: string }).id ?? '').trim();
        if (!id) continue;
        const role = String((p as { role?: string | null }).role ?? '').trim();
        if (isStaffProfileRole(role)) profileSeFranqueado.set(id, null);
        else if (isFranqueadoProfileRole(role)) profileSeFranqueado.set(id, id);
        else profileSeFranqueado.set(id, id);
      }
    }
    for (const rid of [...unresolved]) {
      const procId = String(redeById.get(rid)?.processo_id ?? '').trim();
      if (!procId) continue;
      const userId = procUserById.get(procId);
      const uidProc = userId ? (profileSeFranqueado.get(userId) ?? null) : null;
      if (uidProc) {
        out.set(rid, uidProc);
        unresolved.delete(rid);
      }
    }
  }

  return out;
}

export async function buscarProfileFranqueadoPorRedeId(
  supabase: SupabaseClient,
  redeId: string,
): Promise<string | null> {
  const rid = redeId.trim();
  if (!rid) return null;
  const batch = await buscarProfilesFranqueadoPorRedeIdsBatch(supabase, [rid]);
  return batch.get(rid) ?? null;
}

/**
 * Funil Step One: responsável = usuário do franqueado (rede / processo).
 * Não usa `kanban_cards.franqueado_id` — esse campo guarda quem criou o card.
 */
export async function buscarFranqueadoIdResponsavelStepOne(
  supabase: SupabaseClient,
  cardId: string,
): Promise<string | null> {
  const cid = cardId.trim();
  if (!cid) return null;

  const { data: card } = await supabase
    .from('kanban_cards')
    .select('kanban_id, rede_franqueado_id, processo_step_one_id, franqueado_id')
    .eq('id', cid)
    .maybeSingle();
  if (!card) return null;

  const kanbanId = String((card as { kanban_id?: string | null }).kanban_id ?? '').trim();
  if (!isKanbanFunilStepOneId(kanbanId)) return null;

  const cardCreatorId = String((card as { franqueado_id?: string | null }).franqueado_id ?? '').trim();

  const redeId = String((card as { rede_franqueado_id?: string | null }).rede_franqueado_id ?? '').trim();
  if (redeId) {
    const uidRede = await buscarProfileFranqueadoPorRedeId(supabase, redeId);
    if (uidRede && uidRede !== cardCreatorId) return uidRede;
  }

  const procId = String(
    (card as { processo_step_one_id?: string | null }).processo_step_one_id ?? cid,
  ).trim();
  const { data: proc } = await supabase
    .from('processo_step_one')
    .select('user_id, origem_rede_franqueados_id')
    .eq('id', procId)
    .maybeSingle();

  const origemRedeId = String(
    (proc as { origem_rede_franqueados_id?: string | null } | null)?.origem_rede_franqueados_id ?? '',
  ).trim();
  if (origemRedeId && origemRedeId !== redeId) {
    const uidOrigem = await buscarProfileFranqueadoPorRedeId(supabase, origemRedeId);
    if (uidOrigem) return uidOrigem;
  }

  const userFromProc = await buscarProfileIdSeFranqueado(
    supabase,
    (proc as { user_id?: string | null } | null)?.user_id,
  );
  if (userFromProc) return userFromProc;

  return null;
}

/** Step One: grava responsável da fase = franqueado da rede (sobrescreve valor incorreto). */
export async function sincronizarResponsavelFaseStepOne(
  supabase: SupabaseClient,
  cardId: string,
  faseId: string,
  preenchidoPor?: string | null,
): Promise<string | null> {
  const cid = cardId.trim();
  const fid = faseId.trim();
  if (!cid || !fid) return null;

  const { data: cardRow } = await supabase
    .from('kanban_cards')
    .select('franqueado_id')
    .eq('id', cid)
    .maybeSingle();
  const cardCreatorId = String((cardRow as { franqueado_id?: string | null } | null)?.franqueado_id ?? '').trim();

  const franqueadoId = await buscarFranqueadoIdResponsavelStepOne(supabase, cid);
  const itemId = await buscarItemIdResponsavelFaseEdicao(supabase, fid);
  if (!itemId) return franqueadoId;

  const { data: respAtual } = await supabase
    .from('kanban_fase_checklist_respostas')
    .select('valor')
    .eq('card_id', cid)
    .eq('item_id', itemId)
    .maybeSingle();

  const valorRaw = valorResponsavelValido((respAtual as { valor?: string | null } | null)?.valor);
  const valorAtual = valorRaw && isValorUsuarioUuid(valorRaw) ? valorRaw : null;
  const valorIncorreto =
    Boolean(valorRaw) &&
    (!isValorUsuarioUuid(valorRaw) ||
      valorRaw === cardCreatorId ||
      (await isProfileIdStaff(supabase, valorRaw)));

  if (franqueadoId) {
    if (valorAtual === franqueadoId) return franqueadoId;
    if (valorAtual && !valorIncorreto) return valorAtual;
    await supabase.from('kanban_fase_checklist_respostas').upsert(
      {
        item_id: itemId,
        card_id: cid,
        valor: franqueadoId,
        preenchido_por: preenchidoPor ?? null,
        preenchido_em: new Date().toISOString(),
      },
      { onConflict: 'item_id,card_id' },
    );
    return franqueadoId;
  }

  if (valorIncorreto) {
    await supabase
      .from('kanban_fase_checklist_respostas')
      .delete()
      .eq('card_id', cid)
      .eq('item_id', itemId);
  }

  return null;
}

/** Loteadores: corrige responsável legado (Thais Kim) e persiste Helenna Luz. */
export async function sincronizarResponsavelFaseLoteadores(
  supabase: SupabaseClient,
  cardId: string,
  faseId: string,
  kanbanId: string | null | undefined,
  preenchidoPor?: string | null,
): Promise<string | null> {
  if (!isKanbanFunilLoteadoresId(kanbanId)) return null;

  const cid = cardId.trim();
  const fid = faseId.trim();
  if (!cid || !fid) return null;

  const itemId = await buscarItemIdResponsavelFaseEdicao(supabase, fid);
  if (!itemId) return null;

  const { data: respAtual } = await supabase
    .from('kanban_fase_checklist_respostas')
    .select('valor')
    .eq('card_id', cid)
    .eq('item_id', itemId)
    .maybeSingle();

  const valorAtual = valorResponsavelValido((respAtual as { valor?: string | null } | null)?.valor);
  const corrigido = await substituirThaisPorHelennaSeLoteadores(supabase, kanbanId, valorAtual);
  if (!corrigido) return valorAtual;
  if (corrigido === valorAtual) return valorAtual;

  await supabase.from('kanban_fase_checklist_respostas').upsert(
    {
      item_id: itemId,
      card_id: cid,
      valor: corrigido,
      preenchido_por: preenchidoPor ?? null,
      preenchido_em: new Date().toISOString(),
    },
    { onConflict: 'item_id,card_id' },
  );
  return corrigido;
}

type FaseOrdemRow = { id: string; ordem: number; slug?: string | null };

type ChecklistItemResponsavelRow = {
  id: string;
  fase_id?: string | null;
  campo_slug?: string | null;
  label?: string | null;
  tipo?: string | null;
};

function normalizarLabelResponsavelFase(label: string | null | undefined): boolean {
  const t = String(label ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  return (
    t === 'criador do card' || t === 'responsavel do card' || t === 'responsavel da fase'
  );
}

function normalizarLabelResponsavelDaFase(label: string | null | undefined): boolean {
  const t = String(label ?? '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
  return t === 'responsavel da fase';
}

/** Itens do checklist só exibidos no painel lateral (responsável da fase). */
export function isChecklistItemResponsavelDaFaseSidebar(item: ChecklistItemResponsavelRow): boolean {
  const slug = String(item.campo_slug ?? '').trim();
  if (slug === CAMPO_SLUG_RESPONSAVEL_DA_FASE) return true;
  if (slug === CAMPO_SLUG_RESPONSAVEL_DA_FASE_TIPO) return true;
  if (slug === CAMPO_SLUG_RESPONSAVEL_DA_FASE_USUARIO) return true;
  return (
    item.tipo === 'select' &&
    normalizarLabelResponsavelDaFase(item.label) &&
    slug !== CAMPO_SLUG_RESPONSAVEL_FASE
  );
}

/** Item de checklist que representa o criador do card (slug, label ou legado). */
export function isChecklistItemResponsavelFase(item: ChecklistItemResponsavelRow): boolean {
  if (isChecklistItemResponsavelDaFaseSidebar(item)) return false;
  const slug = String(item.campo_slug ?? '').trim();
  if ((CAMPOS_SLUG_RESPONSAVEL_FASE_LEGADO as readonly string[]).includes(slug as (typeof CAMPOS_SLUG_RESPONSAVEL_FASE_LEGADO)[number])) {
    return true;
  }
  if (normalizarLabelResponsavelFase(item.label)) return true;
  const label = String(item.label ?? '').trim().toLowerCase();
  return (
    item.tipo === 'usuario' &&
    slug === CAMPO_SLUG_RESPONSAVEL_FASE &&
    (label.includes('respons') || label.includes('criador')) &&
    (label.includes('card') || label.includes('fase') || label.includes('criador'))
  );
}

export function escolherItemResponsavelFaseCanonico(rows: ChecklistItemResponsavelRow[]): string | null {
  if (rows.length === 0) return null;
  const bySlug = rows.find((r) => String(r.campo_slug ?? '').trim() === CAMPO_SLUG_RESPONSAVEL_FASE);
  if (bySlug?.id) return String(bySlug.id);
  const byLabel = rows.find((r) => normalizarLabelResponsavelFase(r.label));
  if (byLabel?.id) return String(byLabel.id);
  return String(rows[0]?.id ?? '').trim() || null;
}

/** Resolve o item editável de responsável da fase (sidebar / upsert). */
export async function buscarItemIdResponsavelFaseEdicao(
  supabase: SupabaseClient,
  faseId: string,
): Promise<string | null> {
  const fid = faseId.trim();
  if (!fid) return null;

  const { data: rowsSlug } = await supabase
    .from('kanban_fase_checklist_itens')
    .select('id, campo_slug, label, tipo')
    .eq('fase_id', fid)
    .in('campo_slug', [...CAMPOS_SLUG_RESPONSAVEL_FASE_LEGADO]);

  let rows = (rowsSlug ?? []) as ChecklistItemResponsavelRow[];
  if (rows.length === 0) {
    const { data: rowsLabel } = await supabase
      .from('kanban_fase_checklist_itens')
      .select('id, campo_slug, label, tipo')
      .eq('fase_id', fid)
      .in('label', [...RESPONSAVEL_FASE_CHECKLIST_LABELS_TODOS]);
    rows = (rowsLabel ?? []) as ChecklistItemResponsavelRow[];
  }
  if (rows.length === 0) {
    const { data: rowsUsuario } = await supabase
      .from('kanban_fase_checklist_itens')
      .select('id, campo_slug, label, tipo')
      .eq('fase_id', fid)
      .eq('tipo', 'usuario');
    rows = ((rowsUsuario ?? []) as ChecklistItemResponsavelRow[]).filter(isChecklistItemResponsavelFase);
  }

  return escolherItemResponsavelFaseCanonico(rows);
}

function escolherItemResponsavelDaFaseCanonico(rows: ChecklistItemResponsavelRow[]): string | null {
  if (rows.length === 0) return null;
  const bySlugSelect = rows.find(
    (r) =>
      String(r.campo_slug ?? '').trim() === CAMPO_SLUG_RESPONSAVEL_DA_FASE &&
      String(r.tipo ?? '').trim() === 'select',
  );
  if (bySlugSelect?.id) return String(bySlugSelect.id);
  const bySlug = rows.find((r) => String(r.campo_slug ?? '').trim() === CAMPO_SLUG_RESPONSAVEL_DA_FASE);
  if (bySlug?.id) return String(bySlug.id);
  const byLegacyTipo = rows.find(
    (r) => String(r.campo_slug ?? '').trim() === CAMPO_SLUG_RESPONSAVEL_DA_FASE_TIPO,
  );
  if (byLegacyTipo?.id) return String(byLegacyTipo.id);
  const byLabel = rows.find((r) => normalizarLabelResponsavelDaFase(r.label));
  if (byLabel?.id) return String(byLabel.id);
  return String(rows[0]?.id ?? '').trim() || null;
}

/** Resolve o item editável de «Responsável da fase» (sidebar / upsert). */
export async function buscarItemIdResponsavelDaFaseEdicao(
  supabase: SupabaseClient,
  faseId: string,
): Promise<string | null> {
  const fid = faseId.trim();
  if (!fid) return null;

  const { data: rowsSlug } = await supabase
    .from('kanban_fase_checklist_itens')
    .select('id, campo_slug, label, tipo')
    .eq('fase_id', fid)
    .in('campo_slug', [
      CAMPO_SLUG_RESPONSAVEL_DA_FASE,
      CAMPO_SLUG_RESPONSAVEL_DA_FASE_TIPO,
      CAMPO_SLUG_RESPONSAVEL_DA_FASE_USUARIO,
    ]);

  let rows = (rowsSlug ?? []) as ChecklistItemResponsavelRow[];
  if (rows.length === 0) {
    const { data: rowsLabel } = await supabase
      .from('kanban_fase_checklist_itens')
      .select('id, campo_slug, label, tipo')
      .eq('fase_id', fid)
      .eq('label', RESPONSAVEL_DA_FASE_CHECKLIST_LABEL);
    rows = ((rowsLabel ?? []) as ChecklistItemResponsavelRow[]).filter(
      (r) => !isChecklistItemResponsavelFase(r),
    );
  }
  if (rows.length === 0) {
    const { data: rowsSelect } = await supabase
      .from('kanban_fase_checklist_itens')
      .select('id, campo_slug, label, tipo')
      .eq('fase_id', fid)
      .eq('tipo', 'select');
    rows = ((rowsSelect ?? []) as ChecklistItemResponsavelRow[]).filter(isChecklistItemResponsavelDaFaseSidebar);
  }

  return escolherItemResponsavelDaFaseCanonico(rows);
}

/** Preenche «Responsável da fase» conforme slug (Moní / Franqueado / Loteador) se ainda vazio. */
export async function aplicarResponsavelDaFasePadraoSeVazio(
  supabase: SupabaseClient,
  cardId: string,
  faseId: string,
  preenchidoPor?: string | null,
): Promise<string | null> {
  const cid = cardId.trim();
  const fid = faseId.trim();
  if (!cid || !fid) return null;

  const { data: faseRow } = await supabase
    .from('kanban_fases')
    .select('slug, kanban_id')
    .eq('id', fid)
    .maybeSingle();
  if (!faseRow) return null;

  const slug = String((faseRow as { slug?: string | null }).slug ?? '').trim();
  const kanbanIdFase = String((faseRow as { kanban_id?: string | null }).kanban_id ?? '').trim();
  if (kanbanIdFase === KANBAN_IDS.HDM_MODELO_VIRTUAL) return null;
  const tipo = tipoResponsavelDaFasePorSlug(slug);
  if (!tipo) return null;

  const itemId = await buscarItemIdResponsavelDaFaseEdicao(supabase, fid);
  if (!itemId) return null;

  const { data: respAtual } = await supabase
    .from('kanban_fase_checklist_respostas')
    .select('valor')
    .eq('card_id', cid)
    .eq('item_id', itemId)
    .maybeSingle();
  const valorAtual = (respAtual as { valor?: string | null } | null)?.valor;
  if (isValorResponsavelDaFaseLista(valorAtual)) return null;

  const valorPadrao = labelResponsavelDaFasePorTipo(tipo);

  await supabase.from('kanban_fase_checklist_respostas').upsert(
    {
      item_id: itemId,
      card_id: cid,
      valor: valorPadrao,
      preenchido_por: preenchidoPor ?? null,
      preenchido_em: new Date().toISOString(),
    },
    { onConflict: 'item_id,card_id' },
  );

  return valorPadrao;
}

/** Ao entrar em nova fase: aplica padrão Moní/Franqueado do slug. */
export async function propagarResponsavelDaFaseAoEntrarFase(
  supabase: SupabaseClient,
  cardId: string,
  novaFaseId: string,
  preenchidoPor?: string | null,
): Promise<void> {
  await aplicarResponsavelDaFasePadraoSeVazio(supabase, cardId, novaFaseId, preenchidoPor);
}

/**
 * Funil Jurídico: preenche responsável do card (Isabela) e da fase (Moní)
 * em todas as fases ativas — não só na fase atual.
 */
export async function aplicarResponsaveisPadraoTodasFasesJuridico(
  supabase: SupabaseClient,
  cardId: string,
  preenchidoPor?: string | null,
): Promise<void> {
  const cid = cardId.trim();
  if (!cid) return;
  const kid = KANBAN_IDS.JURIDICO;

  const { data: fases } = await supabase
    .from('kanban_fases')
    .select('id')
    .eq('kanban_id', kid)
    .eq('ativo', true);

  await Promise.all(
    (fases ?? []).map(async (fase) => {
      const fid = String((fase as { id?: string }).id ?? '').trim();
      if (!fid) return;
      await Promise.all([
        aplicarResponsavelFasePadraoAoCard(supabase, cid, fid, kid, preenchidoPor),
        aplicarResponsavelDaFasePadraoSeVazio(supabase, cid, fid, preenchidoPor),
      ]);
    }),
  );
}

/** Valores salvos de «Responsável da fase» por fase (batch — calculadora). */
export async function buscarResponsavelDaFaseSalvoPorFases(
  supabase: SupabaseClient,
  cardId: string,
  faseIds: string[],
): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const cid = cardId.trim();
  const fids = [...new Set(faseIds.map((f) => f.trim()).filter(Boolean))];
  if (!cid || fids.length === 0) return out;

  const { data: itensRaw } = await supabase
    .from('kanban_fase_checklist_itens')
    .select('id, fase_id, campo_slug, label, tipo')
    .in('fase_id', fids)
    .in('campo_slug', [
      CAMPO_SLUG_RESPONSAVEL_DA_FASE,
      CAMPO_SLUG_RESPONSAVEL_DA_FASE_TIPO,
      CAMPO_SLUG_RESPONSAVEL_DA_FASE_USUARIO,
    ]);

  const itemPorFase = new Map<string, string>();
  for (const fid of fids) {
    const rows = ((itensRaw ?? []) as ChecklistItemResponsavelRow[]).filter(
      (r) => String(r.fase_id ?? '').trim() === fid,
    );
    const itemId = escolherItemResponsavelDaFaseCanonico(rows);
    if (itemId) itemPorFase.set(fid, itemId);
  }

  const itemIds = [...itemPorFase.values()];
  if (itemIds.length === 0) return out;

  const { data: respostas } = await supabase
    .from('kanban_fase_checklist_respostas')
    .select('item_id, valor')
    .eq('card_id', cid)
    .in('item_id', itemIds);

  const valorPorItem = new Map<string, string>();
  for (const row of respostas ?? []) {
    const iid = String((row as { item_id?: string }).item_id ?? '').trim();
    const valor = String((row as { valor?: string | null }).valor ?? '').trim();
    if (iid && valor) valorPorItem.set(iid, valor);
  }

  for (const [fid, iid] of itemPorFase) {
    const valor = valorPorItem.get(iid);
    if (isValorResponsavelDaFaseLista(valor)) out.set(fid, valor);
  }

  return out;
}

/** Mescla «Responsável da fase» de todos os cards kanban do grupo de sync (calculadora unificada). */
export async function buscarResponsavelDaFaseSalvoPorFasesSyncGroup(
  supabase: SupabaseClient,
  cardId: string,
  faseIds: string[],
): Promise<Map<string, string>> {
  const kanbanCardIds = await listarKanbanCardIdsSyncGroup(supabase, cardId);
  if (kanbanCardIds.length <= 1) {
    return buscarResponsavelDaFaseSalvoPorFases(supabase, cardId, faseIds);
  }

  const merged = new Map<string, string>();
  for (const cid of kanbanCardIds) {
    const parcial = await buscarResponsavelDaFaseSalvoPorFases(supabase, cid, faseIds);
    for (const [fid, valor] of parcial) {
      if (!merged.has(fid)) merged.set(fid, valor);
    }
  }
  return merged;
}

function valorResponsavelValido(valor: string | null | undefined): string | null {
  const v = String(valor ?? '').trim();
  return v || null;
}

const VALOR_USUARIO_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValorUsuarioUuid(valor: string | null | undefined): boolean {
  return VALOR_USUARIO_UUID_RE.test(String(valor ?? '').trim());
}

/** Converte valor legado (nome/e-mail) do checklist em UUID de profile. */
export async function resolverProfileIdPorValorChecklistUsuario(
  supabase: SupabaseClient,
  valor: string | null | undefined,
): Promise<string | null> {
  const raw = valorResponsavelValido(valor);
  if (!raw) return null;
  if (isValorUsuarioUuid(raw)) return raw;

  if (raw.includes('@')) {
    return buscarProfileIdPorEmail(supabase, raw);
  }

  const { data: rows } = await supabase
    .from('profiles')
    .select('id, full_name')
    .ilike('full_name', raw)
    .limit(5);

  const lista = (rows ?? []) as { id: string; full_name?: string | null }[];
  const exact = lista.find(
    (p) =>
      String(p.full_name ?? '')
        .trim()
        .localeCompare(raw, 'pt-BR', { sensitivity: 'accent' }) === 0,
  );
  return valorResponsavelValido(exact?.id ?? lista[0]?.id);
}

/**
 * Valor de responsável da fase imediatamente anterior (por ordem do kanban).
 * Na 1ª fase, usa o owner padrão do funil (ou franqueado da rede no Step One).
 */
export async function buscarValorResponsavelFaseAnterior(
  supabase: SupabaseClient,
  cardId: string,
  faseIdAtual: string,
): Promise<string | null> {
  const cid = cardId.trim();
  const fid = faseIdAtual.trim();
  if (!cid || !fid) return null;

  const { data: faseAtual } = await supabase
    .from('kanban_fases')
    .select('id, kanban_id, ordem, slug')
    .eq('id', fid)
    .maybeSingle();
  if (!faseAtual?.id) return null;

  const kanbanId = String((faseAtual as { kanban_id?: string }).kanban_id ?? '').trim();
  const faseSlugAtual = String((faseAtual as { slug?: string | null }).slug ?? '').trim();
  const ordemAtual = Number((faseAtual as { ordem?: number }).ordem ?? 0);
  if (!kanbanId) return null;

  if (isKanbanFunilStepOneId(kanbanId)) {
    return buscarFranqueadoIdResponsavelStepOne(supabase, cid);
  }

  const { data: fases } = await supabase
    .from('kanban_fases')
    .select('id, ordem, slug')
    .eq('kanban_id', kanbanId)
    .eq('ativo', true)
    .order('ordem', { ascending: true });

  const lista = (fases ?? []) as FaseOrdemRow[];
  const anteriores = lista.filter((f) => f.ordem < ordemAtual).sort((a, b) => b.ordem - a.ordem);
  if (anteriores.length === 0) {
    return resolverResponsavelPadraoPorFase(supabase, kanbanId, faseSlugAtual);
  }

  const faseIds = anteriores.map((f) => f.id);
  const { data: itens } = await supabase
    .from('kanban_fase_checklist_itens')
    .select('id, fase_id')
    .in('fase_id', faseIds)
    .in('campo_slug', [...CAMPOS_SLUG_RESPONSAVEL_FASE_LEGADO]);

  const itensPorFase = new Map<string, string[]>();
  const itemIds: string[] = [];
  for (const row of itens ?? []) {
    const itemId = String((row as { id?: string }).id ?? '').trim();
    const faseId = String((row as { fase_id?: string }).fase_id ?? '').trim();
    if (!itemId || !faseId) continue;
    const listaFase = itensPorFase.get(faseId) ?? [];
    listaFase.push(itemId);
    itensPorFase.set(faseId, listaFase);
    itemIds.push(itemId);
  }

  const valorPorItem = new Map<string, string>();
  if (itemIds.length > 0) {
    const { data: respostas } = await supabase
      .from('kanban_fase_checklist_respostas')
      .select('item_id, valor')
      .eq('card_id', cid)
      .in('item_id', itemIds);
    for (const row of respostas ?? []) {
      const itemId = String((row as { item_id?: string }).item_id ?? '').trim();
      const valor = valorResponsavelValido((row as { valor?: string | null }).valor);
      if (itemId && valor) valorPorItem.set(itemId, valor);
    }
  }

  for (const fase of anteriores) {
    for (const itemId of itensPorFase.get(fase.id) ?? []) {
      const valor = valorPorItem.get(itemId);
      if (!valor) continue;
      return substituirThaisPorHelennaSeLoteadores(supabase, kanbanId, valor);
    }
  }

  return resolverResponsavelPadraoPorFase(supabase, kanbanId, faseSlugAtual);
}

/** Funil Projeto Legal: o responsável do card é a Elisabete — o To Do lê `responsavel_id`. */
async function espelharResponsavelCardProjetoLegal(
  supabase: SupabaseClient,
  cardId: string,
  kanbanId: string,
  userId: string | null,
): Promise<void> {
  if (String(kanbanId ?? '').trim() !== KANBAN_IDS.PROJETO_LEGAL) return;
  const uid = String(userId ?? '').trim();
  if (!isValorUsuarioUuid(uid)) return;
  await supabase.from('kanban_cards').update({ responsavel_id: uid }).eq('id', cardId);
}

/** Grava o responsável padrão do funil na fase atual (somente se ainda vazio). */
export async function aplicarResponsavelFasePadraoAoCard(
  supabase: SupabaseClient,
  cardId: string,
  faseId: string,
  kanbanId: string,
  preenchidoPor?: string | null,
): Promise<void> {
  const cid = cardId.trim();
  const fid = faseId.trim();
  const kid = String(kanbanId ?? '').trim();
  if (!cid || !fid || !kid) return;
  if (kid === KANBAN_IDS.HDM_MODELO_VIRTUAL) return;

  const itemId = await buscarItemIdResponsavelFaseEdicao(supabase, fid);
  if (!itemId) return;

  if (isKanbanFunilStepOneId(kid)) {
    await sincronizarResponsavelFaseStepOne(supabase, cid, fid, preenchidoPor);
    return;
  }

  const { data: faseRow } = await supabase
    .from('kanban_fases')
    .select('slug')
    .eq('id', fid)
    .maybeSingle();
  const faseSlug = String((faseRow as { slug?: string | null } | null)?.slug ?? '').trim();

  const { data: respAtual } = await supabase
    .from('kanban_fase_checklist_respostas')
    .select('valor')
    .eq('card_id', cid)
    .eq('item_id', itemId)
    .maybeSingle();
  const valorJaDefinido = valorResponsavelValido((respAtual as { valor?: string | null } | null)?.valor);
  if (valorJaDefinido) {
    await espelharResponsavelCardProjetoLegal(supabase, cid, kid, valorJaDefinido);
    return;
  }

  const userId = await resolverResponsavelPadraoPorFase(supabase, kid, faseSlug);
  if (!userId) return;

  await supabase.from('kanban_fase_checklist_respostas').upsert(
    {
      item_id: itemId,
      card_id: cid,
      valor: userId,
      preenchido_por: preenchidoPor ?? null,
      preenchido_em: new Date().toISOString(),
    },
    { onConflict: 'item_id,card_id' },
  );
  await espelharResponsavelCardProjetoLegal(supabase, cid, kid, userId);
}

/** Preenche o campo responsavel_fase da nova fase a partir da fase anterior (se ainda vazio). */
export async function propagarResponsavelFaseAoEntrarFase(
  supabase: SupabaseClient,
  cardId: string,
  novaFaseId: string,
  preenchidoPor?: string | null,
): Promise<void> {
  const cid = cardId.trim();
  const fid = novaFaseId.trim();
  if (!cid || !fid) return;

  const { data: itemDestino } = await supabase
    .from('kanban_fase_checklist_itens')
    .select('id')
    .eq('fase_id', fid)
    .eq('campo_slug', CAMPO_SLUG_RESPONSAVEL_FASE)
    .maybeSingle();

  let itemId = String((itemDestino as { id?: string } | null)?.id ?? '').trim();
  if (!itemId) {
    itemId = (await buscarItemIdResponsavelFaseEdicao(supabase, fid)) ?? '';
  }
  if (!itemId) return;

  const { data: faseRow } = await supabase
    .from('kanban_fases')
    .select('kanban_id, slug')
    .eq('id', fid)
    .maybeSingle();
  const faseTyped = faseRow as { kanban_id?: string | null; slug?: string | null } | null;
  const kanbanId = String(faseTyped?.kanban_id ?? '').trim();
  const faseSlug = String(faseTyped?.slug ?? '').trim();
  if (kanbanId === KANBAN_IDS.HDM_MODELO_VIRTUAL) return;
  const stepOne = isKanbanFunilStepOneId(kanbanId);

  const { data: respAtual } = await supabase
    .from('kanban_fase_checklist_respostas')
    .select('valor')
    .eq('card_id', cid)
    .eq('item_id', itemId)
    .maybeSingle();

  let valorDestino: string | null = null;
  if (stepOne) {
    valorDestino = await sincronizarResponsavelFaseStepOne(supabase, cid, fid, preenchidoPor);
    return;
  } else {
    const valorAtualValido = valorResponsavelValido((respAtual as { valor?: string | null } | null)?.valor);
    const responsavelFixo = SLUGS_RESPONSAVEL_CARD_FIXO.has(faseSlug);
    if (responsavelFixo && kanbanId) {
      valorDestino = await resolverResponsavelPadraoPorFase(supabase, kanbanId, faseSlug);
    }
    if (!valorDestino && valorAtualValido) {
      await espelharResponsavelCardProjetoLegal(supabase, cid, kanbanId, valorAtualValido);
      return;
    }
    if (!valorDestino) {
      valorDestino = await buscarValorResponsavelFaseAnterior(supabase, cid, fid);
      if (!valorDestino && kanbanId) {
        valorDestino = await resolverResponsavelPadraoPorFase(supabase, kanbanId, faseSlug);
      }
    }
  }

  if (!valorDestino) return;

  const valorAtual = valorResponsavelValido((respAtual as { valor?: string | null } | null)?.valor);
  if (valorAtual === valorDestino) return;

  await supabase.from('kanban_fase_checklist_respostas').upsert(
    {
      item_id: itemId,
      card_id: cid,
      valor: valorDestino,
      preenchido_por: preenchidoPor ?? null,
      preenchido_em: new Date().toISOString(),
    },
    { onConflict: 'item_id,card_id' },
  );
  await espelharResponsavelCardProjetoLegal(supabase, cid, kanbanId, valorDestino);
}

function resolverItemResponsavelPorFase(
  rows: { id: string; fase_id: string; campo_slug: string }[],
): Map<string, string> {
  const map = new Map<string, string>();
  for (const row of rows) {
    const faseId = String(row.fase_id ?? '').trim();
    const itemId = String(row.id ?? '').trim();
    if (!faseId || !itemId) continue;
    if (row.campo_slug === CAMPO_SLUG_RESPONSAVEL_FASE) {
      map.set(faseId, itemId);
    } else if (!map.has(faseId)) {
      map.set(faseId, itemId);
    }
  }
  return map;
}

type StepOneCardDbRow = {
  id: string;
  rede_franqueado_id?: string | null;
  processo_step_one_id?: string | null;
  franqueado_id?: string | null;
};

type StepOneProcessoRow = {
  user_id?: string | null;
  origem_rede_franqueados_id?: string | null;
};

export type EnrichResponsavelFaseOpts = {
  stepOneNomeRedePorCardId?: Map<string, string>;
  stepOneProfilePorRedeId?: Map<string, string | null>;
};

function resolveStepOneFranqueadoIdBatch(
  cardId: string,
  stepOneRowsById: Map<string, StepOneCardDbRow>,
  procById: Map<string, StepOneProcessoRow>,
  profilePorRede: Map<string, string | null>,
  profileSeFranqueado: Map<string, string | null>,
): string | null {
  const row = stepOneRowsById.get(cardId);
  if (!row) return null;

  const creatorId = String(row.franqueado_id ?? '').trim();
  let redeId = String(row.rede_franqueado_id ?? '').trim();
  if (!redeId) {
    const procId = String(row.processo_step_one_id ?? cardId).trim();
    redeId = String(procById.get(procId)?.origem_rede_franqueados_id ?? '').trim();
  }

  if (redeId) {
    const uidRede = profilePorRede.get(redeId) ?? null;
    if (uidRede && uidRede !== creatorId) return uidRede;
  }

  const procId = String(row.processo_step_one_id ?? cardId).trim();
  const proc = procById.get(procId);
  const origemRedeId = String(proc?.origem_rede_franqueados_id ?? '').trim();
  if (origemRedeId && origemRedeId !== redeId) {
    const uidOrigem = profilePorRede.get(origemRedeId) ?? null;
    if (uidOrigem) return uidOrigem;
  }

  const userFromProc = valorResponsavelValido(proc?.user_id);
  if (userFromProc) return profileSeFranqueado.get(userFromProc) ?? null;

  return null;
}

async function enriquecerStepOneCardsBatch(
  supabase: SupabaseClient,
  cards: KanbanCardBrief[],
  stepOneCardIds: string[],
  itemPorFase: Map<string, string>,
  respPorCardItem: Map<string, string>,
  userIdPorCard: Map<string, string>,
  nomeRedePorCard: Map<string, string>,
  opts?: EnrichResponsavelFaseOpts,
): Promise<void> {
  if (stepOneCardIds.length === 0) return;

  const cardById = new Map(cards.map((c) => [c.id, c]));
  const stepOneRowsById = new Map<string, StepOneCardDbRow>();

  const { data: stepOneRows } = await supabase
    .from('kanban_cards')
    .select('id, kanban_id, rede_franqueado_id, processo_step_one_id, franqueado_id')
    .in('id', stepOneCardIds);

  for (const row of stepOneRows ?? []) {
    const id = String((row as StepOneCardDbRow).id ?? '').trim();
    if (id) stepOneRowsById.set(id, row as StepOneCardDbRow);
  }

  const procIds = new Set<string>();
  for (const sid of stepOneCardIds) {
    const row = stepOneRowsById.get(sid);
    if (!row) continue;
    const procId = String(row.processo_step_one_id ?? sid).trim();
    if (procId) procIds.add(procId);
  }

  const procById = new Map<string, StepOneProcessoRow>();
  if (procIds.size > 0) {
    const { data: procs } = await supabase
      .from('processo_step_one')
      .select('id, user_id, origem_rede_franqueados_id')
      .in('id', [...procIds]);
    for (const p of procs ?? []) {
      const pid = String((p as { id?: string }).id ?? '').trim();
      if (pid) procById.set(pid, p as StepOneProcessoRow);
    }
  }

  const redeIdsNeeded = new Set<string>();
  for (const sid of stepOneCardIds) {
    const row = stepOneRowsById.get(sid);
    if (!row) continue;
    let redeId = String(row.rede_franqueado_id ?? '').trim();
    if (!redeId) {
      const procId = String(row.processo_step_one_id ?? sid).trim();
      redeId = String(procById.get(procId)?.origem_rede_franqueados_id ?? '').trim();
    }
    if (redeId) redeIdsNeeded.add(redeId);
    const procId = String(row.processo_step_one_id ?? sid).trim();
    const origem = String(procById.get(procId)?.origem_rede_franqueados_id ?? '').trim();
    if (origem) redeIdsNeeded.add(origem);
  }

  const profilePorRede = opts?.stepOneProfilePorRedeId ?? new Map<string, string | null>();
  const redeIdsMissingProfile = [...redeIdsNeeded].filter((rid) => !profilePorRede.has(rid));
  if (redeIdsMissingProfile.length > 0) {
    const batchProfiles = await buscarProfilesFranqueadoPorRedeIdsBatch(supabase, redeIdsMissingProfile);
    for (const [rid, uid] of batchProfiles) profilePorRede.set(rid, uid);
  }

  const nomeRedePorRedeId = new Map<string, string>();
  if (redeIdsNeeded.size > 0) {
    const { data: redes } = await supabase
      .from('rede_franqueados')
      .select('id, nome_completo')
      .in('id', [...redeIdsNeeded]);
    for (const r of redes ?? []) {
      const rid = String((r as { id?: string }).id ?? '').trim();
      const nome = valorResponsavelValido((r as { nome_completo?: string | null }).nome_completo);
      if (rid && nome) nomeRedePorRedeId.set(rid, nome);
    }
  }

  const procUserIds = new Set<string>();
  for (const proc of procById.values()) {
    const uid = valorResponsavelValido(proc.user_id);
    if (uid) procUserIds.add(uid);
  }
  const profileSeFranqueado = new Map<string, string | null>();
  if (procUserIds.size > 0) {
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, role')
      .in('id', [...procUserIds]);
    for (const p of profs ?? []) {
      const id = String((p as { id?: string }).id ?? '').trim();
      if (!id) continue;
      const role = String((p as { role?: string | null }).role ?? '').trim();
      if (isStaffProfileRole(role)) profileSeFranqueado.set(id, null);
      else profileSeFranqueado.set(id, id);
    }
  }

  const checklistUidsToCheck = new Set<string>();
  for (const sid of stepOneCardIds) {
    const card = cardById.get(sid);
    if (!card) continue;
    const itemId = itemPorFase.get(String(card.fase_id ?? '').trim());
    const uidChecklist = itemId ? respPorCardItem.get(`${sid}:${itemId}`) : null;
    const uidChecklistValido =
      uidChecklist && isValorUsuarioUuid(uidChecklist) ? uidChecklist : null;
    const row = stepOneRowsById.get(sid);
    const creatorId = String(row?.franqueado_id ?? card.franqueado_id ?? '').trim();
    const canonical = resolveStepOneFranqueadoIdBatch(
      sid,
      stepOneRowsById,
      procById,
      profilePorRede,
      profileSeFranqueado,
    );
    if (!canonical && uidChecklistValido && uidChecklistValido !== creatorId) {
      checklistUidsToCheck.add(uidChecklistValido);
    }
  }

  const staffPorProfileId = new Map<string, boolean>();
  if (checklistUidsToCheck.size > 0) {
    const { data: profs } = await supabase
      .from('profiles')
      .select('id, role')
      .in('id', [...checklistUidsToCheck]);
    for (const p of profs ?? []) {
      const id = String((p as { id?: string }).id ?? '').trim();
      if (id) staffPorProfileId.set(id, isStaffProfileRole((p as { role?: string | null }).role));
    }
  }

  for (const sid of stepOneCardIds) {
    const card = cardById.get(sid);
    if (!card) continue;
    const itemId = itemPorFase.get(String(card.fase_id ?? '').trim());
    const uidChecklist = itemId ? respPorCardItem.get(`${sid}:${itemId}`) : null;
    const uidChecklistValido =
      uidChecklist && isValorUsuarioUuid(uidChecklist) ? uidChecklist : null;
    const row = stepOneRowsById.get(sid);
    const creatorId = String(row?.franqueado_id ?? card.franqueado_id ?? '').trim();

    let uidFinal = resolveStepOneFranqueadoIdBatch(
      sid,
      stepOneRowsById,
      procById,
      profilePorRede,
      profileSeFranqueado,
    );
    if (!uidFinal && uidChecklistValido && uidChecklistValido !== creatorId) {
      if (!staffPorProfileId.get(uidChecklistValido)) uidFinal = uidChecklistValido;
    }
    if (uidFinal) userIdPorCard.set(sid, uidFinal);

    const nomeFromOpts = opts?.stepOneNomeRedePorCardId?.get(sid);
    if (nomeFromOpts) {
      nomeRedePorCard.set(sid, nomeFromOpts);
      continue;
    }
    let redeId = String(row?.rede_franqueado_id ?? '').trim();
    if (!redeId && row) {
      const procId = String(row.processo_step_one_id ?? sid).trim();
      redeId = String(procById.get(procId)?.origem_rede_franqueados_id ?? '').trim();
    }
    const nomeRede = redeId ? nomeRedePorRedeId.get(redeId) : null;
    if (nomeRede) nomeRedePorCard.set(sid, nomeRede);
  }
}

function resolverValorResponsavelCardComHistorico(
  cardId: string,
  faseIdAtual: string,
  faseOrdemPorId: Map<string, number>,
  itemPorFase: Map<string, string>,
  respPorCardItem: Map<string, string>,
): string | null {
  const itemIdAtual = itemPorFase.get(faseIdAtual);
  if (itemIdAtual) {
    const atual = respPorCardItem.get(`${cardId}:${itemIdAtual}`);
    if (atual) return atual;
  }

  // Criador do card pode ter sido gravado em fase posterior — usa o mais avançado no funil.
  let melhorOrdem = -1;
  let melhorValor: string | null = null;
  for (const [fid, itemId] of itemPorFase) {
    const v = respPorCardItem.get(`${cardId}:${itemId}`);
    if (!v) continue;
    const ordem = faseOrdemPorId.get(fid) ?? -1;
    if (ordem > melhorOrdem) {
      melhorOrdem = ordem;
      melhorValor = v;
    }
  }
  if (melhorValor) return melhorValor;

  const ordemAtual = faseOrdemPorId.get(faseIdAtual);
  if (ordemAtual == null) {
    return itemIdAtual ? respPorCardItem.get(`${cardId}:${itemIdAtual}`) ?? null : null;
  }

  const fasesDesc = [...faseOrdemPorId.entries()]
    .filter(([, ordem]) => ordem <= ordemAtual)
    .sort((a, b) => b[1] - a[1]);

  for (const [fid] of fasesDesc) {
    const itemId = itemPorFase.get(fid);
    if (!itemId) continue;
    const v = respPorCardItem.get(`${cardId}:${itemId}`);
    if (v) return v;
  }
  return null;
}

function aplicarResponsavelEnriquecidoNoCard(
  card: KanbanCardBrief,
  valor: string | null | undefined,
  nomeRede: string | null | undefined,
  nomePorUserId: Map<string, string>,
): KanbanCardBrief {
  const raw = valorResponsavelValido(valor);
  const rede = valorResponsavelValido(nomeRede);
  if (!raw && !rede) return card;

  if (raw && isValorUsuarioUuid(raw)) {
    return {
      ...card,
      responsavel_fase_id: raw,
      responsavel_fase_nome: nomePorUserId.get(raw) ?? rede ?? null,
    };
  }

  return {
    ...card,
    responsavel_fase_id: null,
    responsavel_fase_nome: raw ?? rede ?? null,
  };
}

/** Enriquece cards do board com responsável da fase atual (para avatar no card fechado). */
export async function enrichCardsComResponsavelFase(
  supabase: SupabaseClient,
  cards: KanbanCardBrief[],
  opts?: EnrichResponsavelFaseOpts,
): Promise<KanbanCardBrief[]> {
  if (cards.length === 0) return cards;

  const kanbanIds = [...new Set(cards.map((c) => String(c.kanban_id ?? '').trim()).filter(Boolean))];
  if (kanbanIds.length === 0) return cards;

  const { data: fasesRows } = await supabase
    .from('kanban_fases')
    .select('id, kanban_id, ordem, slug')
    .in('kanban_id', kanbanIds)
    .eq('ativo', true);

  const faseOrdemPorId = new Map<string, number>();
  const faseSlugPorId = new Map<string, string>();
  const allFaseIds: string[] = [];
  for (const row of fasesRows ?? []) {
    const fid = String((row as { id?: string }).id ?? '').trim();
    if (!fid) continue;
    allFaseIds.push(fid);
    faseOrdemPorId.set(fid, Number((row as { ordem?: number }).ordem ?? 0));
    faseSlugPorId.set(fid, String((row as { slug?: string | null }).slug ?? '').trim());
  }
  if (allFaseIds.length === 0) return cards;

  const { data: itens } = await supabase
    .from('kanban_fase_checklist_itens')
    .select('id, fase_id, campo_slug')
    .in('fase_id', allFaseIds)
    .in('campo_slug', [...CAMPOS_SLUG_RESPONSAVEL_FASE_LEGADO]);

  const itemPorFase = resolverItemResponsavelPorFase(
    (itens ?? []) as { id: string; fase_id: string; campo_slug: string }[],
  );
  const itemIds = [...new Set([...itemPorFase.values()])];
  if (itemIds.length === 0) return cards;

  const cardIds = cards.map((c) => c.id);
  const { data: respostas } = await supabase
    .from('kanban_fase_checklist_respostas')
    .select('card_id, item_id, valor')
    .in('card_id', cardIds)
    .in('item_id', itemIds);

  const respPorCardItem = new Map<string, string>();
  for (const row of respostas ?? []) {
    const cid = String((row as { card_id?: string }).card_id ?? '').trim();
    const iid = String((row as { item_id?: string }).item_id ?? '').trim();
    const v = valorResponsavelValido((row as { valor?: string | null }).valor);
    if (cid && iid && v) respPorCardItem.set(`${cid}:${iid}`, v);
  }

  const valorPorCard = new Map<string, string>();
  const nomeRedePorCard = new Map<string, string>();
  const stepOneCardIds: string[] = [];
  const outrosSemResposta: { cardId: string; kanbanId: string; faseSlug: string }[] = [];

  for (const card of cards) {
    if (isKanbanFunilStepOneId(card.kanban_id)) {
      stepOneCardIds.push(card.id);
      continue;
    }
    const faseId = String(card.fase_id ?? '').trim();
    const valor = resolverValorResponsavelCardComHistorico(
      card.id,
      faseId,
      faseOrdemPorId,
      itemPorFase,
      respPorCardItem,
    );
    if (valor) {
      valorPorCard.set(card.id, valor);
      continue;
    }
    const kid = String(card.kanban_id ?? '').trim();
    if (kid) {
      outrosSemResposta.push({
        cardId: card.id,
        kanbanId: kid,
        faseSlug: faseSlugPorId.get(faseId) ?? '',
      });
    }
  }

  if (outrosSemResposta.length > 0) {
    const padroes = await Promise.all(
      outrosSemResposta.map(async ({ cardId, kanbanId, faseSlug }) => {
        const uid = await resolverResponsavelPadraoPorFase(supabase, kanbanId, faseSlug);
        return [cardId, uid] as const;
      }),
    );
    for (const [cardId, uid] of padroes) {
      if (uid) valorPorCard.set(cardId, uid);
    }
  }

  if (kanbanIds.includes(KANBAN_IDS.LOTEADORES)) {
    const { thaisId, helennaId } = await buscarIdsCorrecaoResponsavelLoteadores(supabase);
    if (thaisId && helennaId) {
      for (const card of cards) {
        if (!isKanbanFunilLoteadoresId(card.kanban_id)) continue;
        const uid = valorPorCard.get(card.id);
        if (uid === thaisId) valorPorCard.set(card.id, helennaId);
      }
    }
  }

  await enriquecerStepOneCardsBatch(
    supabase,
    cards,
    stepOneCardIds,
    itemPorFase,
    respPorCardItem,
    valorPorCard,
    nomeRedePorCard,
    opts,
  );

  if (valorPorCard.size === 0 && nomeRedePorCard.size === 0) return cards;

  const userIds = [...new Set([...valorPorCard.values()].filter(isValorUsuarioUuid))];
  const nomePorUserId = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles } = await supabase.from('profiles').select('id, full_name').in('id', userIds);
    for (const p of profiles ?? []) {
      const id = String((p as { id?: string }).id ?? '').trim();
      const nome = String((p as { full_name?: string | null }).full_name ?? '').trim();
      if (id) nomePorUserId.set(id, nome || id.slice(0, 8));
    }
  }

  return cards.map((c) =>
    aplicarResponsavelEnriquecidoNoCard(c, valorPorCard.get(c.id), nomeRedePorCard.get(c.id), nomePorUserId),
  );
}
