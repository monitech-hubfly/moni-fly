'use server';

import { revalidatePath } from 'next/cache';
import { KANBAN_IDS } from '@/lib/constants/kanban-ids';
import { createClient } from '@/lib/supabase/server';
import {
  PERMUTEIRO_BASE_PATH,
  camposFaltantesPermuteiro,
  coordenadaNoBrasil,
  normalizarBuscaPermuteiro,
  isPermuteiroCanal,
  type PermuteiroDuplicado,
} from '@/lib/permuteiro/permuteiro';

/**
 * Ações da tela do Funil Permuteiro – Terrenos.
 * Tudo roda com a sessão do usuário (RLS): franqueado não lê nem grava nada daqui.
 * Criação e "marcar como duplicado" usam as mesmas funções do banco que a API usa.
 */

type Supabase = Awaited<ReturnType<typeof createClient>>;
type Ok<T = object> = { ok: true } & T;
type Err = { ok: false; error: string };

const ROLES_TIME = ['admin', 'team', 'consultor', 'supervisor'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function sessaoTime(): Promise<
  { ok: true; supabase: Supabase; userId: string; role: string } | Err
> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { ok: false, error: 'Faça login para continuar.' };
  const { data: prof } = await supabase.from('profiles').select('role').eq('id', user.id).maybeSingle();
  const role = String((prof as { role?: string | null } | null)?.role ?? '').toLowerCase();
  if (!ROLES_TIME.includes(role)) return { ok: false, error: 'Este funil é só do time Casa Moní.' };
  return { ok: true, supabase, userId: user.id, role };
}

/** Mensagens do banco já vêm em português; só encurta as que são técnicas. */
function mensagemErro(e: { message?: string; code?: string } | null | undefined): string {
  const msg = String(e?.message ?? '').trim();
  if (e?.code === '42501' || /row-level security|permission denied/i.test(msg)) {
    return 'Sem permissão para esta ação neste funil.';
  }
  if (e?.code === '23505') return 'Já existe um registro igual.';
  if (e?.code === '23503') return 'Um dos itens escolhidos não existe mais. Recarregue a página e tente de novo.';
  return msg || 'Não foi possível concluir.';
}

export type PermuteiroMunicipio = { codigo_ibge: number; nome: string; nome_uf: string };
export type PermuteiroCondominio = { id: string; nome: string; nome_busca: string };
export type PermuteiroFranqueadoOpcao = { id: string; codigo: string; nome: string };

export async function listarMunicipiosPermuteiro(uf: string): Promise<PermuteiroMunicipio[]> {
  const sigla = String(uf ?? '').trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(sigla)) return [];
  const s = await sessaoTime();
  if (!s.ok) return [];
  const { data } = await s.supabase
    .from('municipios')
    .select('codigo_ibge, nome, nome_uf')
    .eq('uf', sigla)
    .order('nome')
    .limit(1000);
  return (data ?? []) as PermuteiroMunicipio[];
}

export async function listarCondominiosPermuteiro(codigoIbge: number): Promise<PermuteiroCondominio[]> {
  const cod = Number(codigoIbge);
  if (!Number.isInteger(cod) || cod <= 0) return [];
  const s = await sessaoTime();
  if (!s.ok) return [];
  const { data } = await s.supabase
    .from('permuteiro_condominios')
    .select('id, nome, nome_busca')
    .eq('codigo_ibge', cod)
    .order('nome')
    .limit(2000);
  return (data ?? []) as PermuteiroCondominio[];
}

/** "+ adicionar novo": cria o condomínio na cidade; se já existir um com o mesmo nome (sem acento/espaço), devolve ele. */
export async function criarCondominioPermuteiro(input: {
  nome: string;
  codigoIbge: number;
}): Promise<Ok<{ condominio: PermuteiroCondominio; jaExistia: boolean }> | Err> {
  const s = await sessaoTime();
  if (!s.ok) return s;
  const nome = String(input.nome ?? '').trim().replace(/\s+/g, ' ');
  const cod = Number(input.codigoIbge);
  if (!nome) return { ok: false, error: 'Digite o nome do condomínio.' };
  if (!Number.isInteger(cod) || cod <= 0) return { ok: false, error: 'Escolha a cidade antes de criar o condomínio.' };

  const { data: criado, error } = await s.supabase
    .from('permuteiro_condominios')
    .insert({ nome, codigo_ibge: cod, criado_por: s.userId })
    .select('id, nome, nome_busca')
    .maybeSingle();
  if (criado) return { ok: true, condominio: criado as PermuteiroCondominio, jaExistia: false };

  if (error?.code === '23505') {
    const lista = await listarCondominiosPermuteiro(cod);
    const alvo = normalizarBuscaPermuteiro(nome);
    const existente = lista.find((c) => c.nome_busca === alvo);
    if (existente) return { ok: true, condominio: existente, jaExistia: true };
  }
  if (error?.code === '23514') return { ok: false, error: 'Nome de condomínio inválido.' };
  return { ok: false, error: mensagemErro(error) };
}

export async function listarFranqueadosPermuteiro(): Promise<PermuteiroFranqueadoOpcao[]> {
  const s = await sessaoTime();
  if (!s.ok) return [];
  const { data } = await s.supabase
    .from('rede_franqueados')
    .select('id, n_franquia, nome_completo')
    .not('n_franquia', 'is', null)
    .order('n_franquia')
    .limit(2000);
  return ((data ?? []) as { id: string; n_franquia: string | null; nome_completo: string | null }[])
    .filter((r) => String(r.n_franquia ?? '').trim())
    .map((r) => ({
      id: r.id,
      codigo: String(r.n_franquia).trim(),
      nome: String(r.nome_completo ?? '').trim(),
    }));
}

export async function buscarDuplicadosPermuteiro(input: {
  lat?: number | null;
  lng?: number | null;
  condominioId?: string | null;
  quadraLote?: string | null;
  excluirCardId?: string | null;
}): Promise<PermuteiroDuplicado[]> {
  const s = await sessaoTime();
  if (!s.ok) return [];
  const temCoord = Number.isFinite(input.lat) && Number.isFinite(input.lng);
  const condominioId = UUID_RE.test(String(input.condominioId ?? '')) ? String(input.condominioId) : null;
  if (!temCoord && !condominioId) return [];
  const { data, error } = await s.supabase.rpc('permuteiro_buscar_duplicados', {
    p_lat: temCoord ? input.lat : null,
    p_lng: temCoord ? input.lng : null,
    p_raio_m: 20,
    p_condominio_id: condominioId,
    p_quadra_lote: String(input.quadraLote ?? '').trim() || null,
    p_excluir_card_id: UUID_RE.test(String(input.excluirCardId ?? '')) ? input.excluirCardId : null,
  });
  if (error) return [];
  return ((data ?? []) as PermuteiroDuplicado[]).map((d) => ({
    ...d,
    distancia_m: d.distancia_m == null ? null : Number(d.distancia_m),
  }));
}

export type PermuteiroLoteInput = {
  uf?: string | null;
  codigoIbge?: number | null;
  condominioId?: string | null;
  quadraLote?: string | null;
  lat: number | null;
  lng: number | null;
  areaM2?: number | null;
  valorPedido?: number | null;
  observacoes?: string | null;
  driveUrl?: string | null;
  canal?: string | null;
  pipedriveOrgId?: number | null;
  pipedriveOrgNome?: string | null;
  pipedrivePersonId?: number | null;
  pipedrivePersonNome?: string | null;
  franqueadosIds?: string[];
  feedbackCorretorEm?: string | null;
};

function texto(v: unknown): string | null {
  const s = String(v ?? '').trim();
  return s || null;
}

function inteiroPositivo(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : null;
}

function validarLote(input: PermuteiroLoteInput): Err | null {
  if (!Number.isFinite(input.lat) || !Number.isFinite(input.lng)) {
    return { ok: false, error: 'Informe as coordenadas do lote (latitude e longitude).' };
  }
  if (!coordenadaNoBrasil(Number(input.lat), Number(input.lng))) {
    return { ok: false, error: 'As coordenadas estão fora do Brasil. Confira latitude e longitude.' };
  }
  if (input.canal && !isPermuteiroCanal(input.canal)) return { ok: false, error: 'Canal de aquisição inválido.' };
  if (input.areaM2 != null && !(Number(input.areaM2) > 0)) return { ok: false, error: 'A área deve ser maior que zero.' };
  if (input.valorPedido != null && !(Number(input.valorPedido) > 0)) {
    return { ok: false, error: 'O valor deve ser maior que zero.' };
  }
  const drive = texto(input.driveUrl);
  if (drive && !/^https:\/\/\S+$/i.test(drive)) {
    return { ok: false, error: 'O link da pasta no Drive deve começar com https://' };
  }
  const feedback = texto(input.feedbackCorretorEm);
  if (feedback && !/^\d{4}-\d{2}-\d{2}$/.test(feedback)) return { ok: false, error: 'Data de feedback inválida.' };
  return null;
}

export type CriarLotePermuteiroResult =
  | Ok<{
      cardId: string;
      idTerreno: number;
      fase: string;
      faltas: string[];
      duplicados: PermuteiroDuplicado[];
    }>
  | Err;

/** Novo card pela tela. Incompleto nasce em "Falta de informação" (regra do banco, igual à API). */
export async function criarLotePermuteiro(input: PermuteiroLoteInput): Promise<CriarLotePermuteiroResult> {
  const s = await sessaoTime();
  if (!s.ok) return s;
  if (s.role !== 'admin' && s.role !== 'team') {
    return { ok: false, error: 'Apenas admin ou team podem criar card neste funil.' };
  }
  const invalido = validarLote(input);
  if (invalido) return invalido;

  const franqueados = (input.franqueadosIds ?? []).filter((id) => UUID_RE.test(id));
  const { data, error } = await s.supabase.rpc('permuteiro_criar_lote', {
    p_dados: {
      uf: texto(input.uf),
      codigo_ibge: inteiroPositivo(input.codigoIbge),
      condominio_id: UUID_RE.test(String(input.condominioId ?? '')) ? input.condominioId : null,
      quadra_lote: texto(input.quadraLote),
      lat: input.lat,
      lng: input.lng,
      area_m2: input.areaM2 ?? null,
      valor_pedido: input.valorPedido ?? null,
      observacoes: texto(input.observacoes),
      drive_url: texto(input.driveUrl),
      canal: texto(input.canal),
      pipedrive_org_id: inteiroPositivo(input.pipedriveOrgId),
      pipedrive_org_nome: texto(input.pipedriveOrgNome),
      pipedrive_person_id: inteiroPositivo(input.pipedrivePersonId),
      pipedrive_person_nome: texto(input.pipedrivePersonNome),
      franqueados_ids: franqueados,
    },
    p_usuario_id: null,
    p_origem: 'tela',
  });
  if (error) return { ok: false, error: mensagemErro(error) };

  const r = (data ?? {}) as {
    card_id?: string;
    id_terreno?: number;
    fase?: string;
    faltas?: string[];
    condominio_id?: string | null;
  };
  if (!r.card_id || r.id_terreno == null) return { ok: false, error: 'O card não foi criado.' };

  try {
    const { aplicarResponsavelFasePadraoAoCard } = await import('@/lib/kanban/responsavel-fase-checklist');
    const { data: card } = await s.supabase.from('kanban_cards').select('fase_id').eq('id', r.card_id).maybeSingle();
    const faseId = String((card as { fase_id?: string } | null)?.fase_id ?? '');
    if (faseId) {
      await aplicarResponsavelFasePadraoAoCard(s.supabase, r.card_id, faseId, KANBAN_IDS.PERMUTEIRO, s.userId);
    }
  } catch {
    /* responsável padrão é conveniência; o card já existe */
  }

  const duplicados = await buscarDuplicadosPermuteiro({
    lat: input.lat,
    lng: input.lng,
    condominioId: r.condominio_id ?? input.condominioId ?? null,
    quadraLote: input.quadraLote ?? null,
    excluirCardId: r.card_id,
  });

  revalidatePath(PERMUTEIRO_BASE_PATH);
  return {
    ok: true,
    cardId: r.card_id,
    idTerreno: r.id_terreno,
    fase: String(r.fase ?? ''),
    faltas: r.faltas ?? [],
    duplicados,
  };
}

export type PermuteiroLoteDetalhe = {
  cardId: string;
  idTerreno: number;
  idGrupo: number;
  /** Card do terreno original, quando este é duplicado. */
  originalCardId: string | null;
  uf: string | null;
  codigoIbge: number | null;
  cidade: string | null;
  condominioId: string | null;
  condominio: string | null;
  quadraLote: string | null;
  lat: number;
  lng: number;
  areaM2: number | null;
  valorPedido: number | null;
  observacoes: string | null;
  driveUrl: string | null;
  canal: string | null;
  pipedriveOrgId: number | null;
  pipedriveOrgNome: string | null;
  pipedrivePersonId: number | null;
  pipedrivePersonNome: string | null;
  feedbackCorretorEm: string | null;
  origem: string;
  criadoEm: string;
  franqueadosIds: string[];
  franqueados: PermuteiroFranqueadoOpcao[];
  /** O que falta para o card sair de "Falta de informação" (mesma regra do banco). */
  faltas: string[];
  fase: string | null;
  status: 'ativo' | 'perdido' | 'ganho';
  perda: { em: string | null; por: string | null; fase: string | null; motivo: string | null; descricao: string | null } | null;
  pipedriveBaseUrl: string | null;
};

function num(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Dados do terreno para a seção "Dados do terreno" do card. `null` quando o card não é deste funil. */
export async function carregarLotePermuteiro(cardId: string): Promise<PermuteiroLoteDetalhe | null> {
  const id = String(cardId ?? '').trim();
  if (!UUID_RE.test(id)) return null;
  const s = await sessaoTime();
  if (!s.ok) return null;

  const [{ data: lote }, { data: card }, { data: vinculos }] = await Promise.all([
    s.supabase.from('permuteiro_lotes').select('*').eq('card_id', id).maybeSingle(),
    s.supabase
      .from('kanban_cards')
      .select(
        'id, kanban_id, fase_id, resultado, motivo_perda_id, justificativa_perda, perdido_em, perdido_por, fase_perda_id',
      )
      .eq('id', id)
      .maybeSingle(),
    s.supabase.from('permuteiro_lote_franqueados').select('rede_franqueado_id').eq('card_id', id),
  ]);
  if (!lote || !card) return null;

  const l = lote as Record<string, unknown>;
  const c = card as {
    fase_id: string | null;
    resultado: string | null;
    motivo_perda_id: string | null;
    justificativa_perda: string | null;
    perdido_em: string | null;
    perdido_por: string | null;
    fase_perda_id: string | null;
  };
  const idTerreno = Number(l.id_terreno);
  const idGrupo = Number(l.id_grupo);
  const faseIds = [c.fase_id, c.fase_perda_id].filter((x): x is string => !!x);

  const franqueadosIds = ((vinculos ?? []) as { rede_franqueado_id: string }[]).map((v) => v.rede_franqueado_id);

  const [cidade, condominio, fases, motivo, autorPerda, original, franqueadosRede] = await Promise.all([
    l.codigo_ibge
      ? s.supabase.from('municipios').select('nome_uf').eq('codigo_ibge', l.codigo_ibge).maybeSingle()
      : Promise.resolve({ data: null }),
    l.condominio_id
      ? s.supabase.from('permuteiro_condominios').select('nome').eq('id', l.condominio_id).maybeSingle()
      : Promise.resolve({ data: null }),
    faseIds.length
      ? s.supabase.from('kanban_fases').select('id, nome').in('id', faseIds)
      : Promise.resolve({ data: [] }),
    c.motivo_perda_id
      ? s.supabase.from('kanban_motivos_perda').select('descricao').eq('id', c.motivo_perda_id).maybeSingle()
      : Promise.resolve({ data: null }),
    c.perdido_por
      ? s.supabase.from('profiles').select('full_name, email').eq('id', c.perdido_por).maybeSingle()
      : Promise.resolve({ data: null }),
    idGrupo !== idTerreno
      ? s.supabase.from('permuteiro_lotes').select('card_id').eq('id_terreno', idGrupo).maybeSingle()
      : Promise.resolve({ data: null }),
    franqueadosIds.length
      ? s.supabase.from('rede_franqueados').select('id, n_franquia, nome_completo').in('id', franqueadosIds)
      : Promise.resolve({ data: [] }),
  ]);

  const faltas = camposFaltantesPermuteiro({
    uf: texto(l.uf),
    codigoIbge: num(l.codigo_ibge),
    condominioId: texto(l.condominio_id),
    areaM2: num(l.area_m2),
    valorPedido: num(l.valor_pedido),
    canal: texto(l.canal),
    franqueados: franqueadosIds,
  });

  const nomeFase = (fid: string | null) =>
    ((fases.data ?? []) as { id: string; nome: string }[]).find((f) => f.id === fid)?.nome ?? null;
  const autor = autorPerda.data as { full_name?: string | null; email?: string | null } | null;
  const status = c.resultado === 'perda' ? 'perdido' : c.resultado === 'ganho' ? 'ganho' : 'ativo';

  return {
    cardId: id,
    idTerreno,
    idGrupo,
    originalCardId: String((original.data as { card_id?: string } | null)?.card_id ?? '') || null,
    uf: texto(l.uf),
    codigoIbge: num(l.codigo_ibge),
    cidade: texto((cidade.data as { nome_uf?: string } | null)?.nome_uf),
    condominioId: texto(l.condominio_id),
    condominio: texto((condominio.data as { nome?: string } | null)?.nome),
    quadraLote: texto(l.quadra_lote),
    lat: Number(l.lat),
    lng: Number(l.lng),
    areaM2: num(l.area_m2),
    valorPedido: num(l.valor_pedido),
    observacoes: texto(l.observacoes),
    driveUrl: texto(l.drive_url),
    canal: texto(l.canal),
    pipedriveOrgId: num(l.pipedrive_org_id),
    pipedriveOrgNome: texto(l.pipedrive_org_nome),
    pipedrivePersonId: num(l.pipedrive_person_id),
    pipedrivePersonNome: texto(l.pipedrive_person_nome),
    feedbackCorretorEm: texto(l.feedback_corretor_em),
    origem: String(l.origem ?? 'tela'),
    criadoEm: String(l.criado_em ?? ''),
    franqueadosIds,
    franqueados: (
      (franqueadosRede.data ?? []) as { id: string; n_franquia: string | null; nome_completo: string | null }[]
    )
      .map((r) => ({ id: r.id, codigo: String(r.n_franquia ?? '').trim(), nome: String(r.nome_completo ?? '').trim() }))
      .sort((a, b) => a.codigo.localeCompare(b.codigo)),
    faltas,
    fase: nomeFase(c.fase_id),
    status,
    perda:
      c.perdido_em || status === 'perdido'
        ? {
            em: c.perdido_em,
            por: texto(autor?.full_name) ?? texto(autor?.email),
            fase: nomeFase(c.fase_perda_id),
            motivo: texto((motivo.data as { descricao?: string } | null)?.descricao),
            descricao: texto(c.justificativa_perda),
          }
        : null,
    pipedriveBaseUrl: texto(process.env.PIPEDRIVE_BASE_URL),
  };
}

/** Salva os campos do terreno. O banco recalcula o título e grava cada mudança no histórico. */
export async function salvarLotePermuteiro(
  cardId: string,
  input: PermuteiroLoteInput,
): Promise<Ok | Err> {
  const id = String(cardId ?? '').trim();
  if (!UUID_RE.test(id)) return { ok: false, error: 'Card inválido.' };
  const s = await sessaoTime();
  if (!s.ok) return s;
  const invalido = validarLote(input);
  if (invalido) return invalido;

  const codigoIbge = inteiroPositivo(input.codigoIbge);
  const condominioId = UUID_RE.test(String(input.condominioId ?? '')) ? String(input.condominioId) : null;
  if (condominioId) {
    const { data: cond } = await s.supabase
      .from('permuteiro_condominios')
      .select('codigo_ibge')
      .eq('id', condominioId)
      .maybeSingle();
    const codCond = Number((cond as { codigo_ibge?: number } | null)?.codigo_ibge ?? 0);
    if (!codCond) return { ok: false, error: 'Condomínio não encontrado.' };
    if (!codigoIbge || codCond !== codigoIbge) {
      return { ok: false, error: 'O condomínio escolhido é de outra cidade.' };
    }
  }

  const { data: atualizado, error } = await s.supabase
    .from('permuteiro_lotes')
    .update({
      uf: codigoIbge ? undefined : texto(input.uf)?.toUpperCase() ?? null,
      codigo_ibge: codigoIbge,
      condominio_id: condominioId,
      quadra_lote: texto(input.quadraLote),
      lat: input.lat,
      lng: input.lng,
      area_m2: input.areaM2 ?? null,
      valor_pedido: input.valorPedido ?? null,
      observacoes: texto(input.observacoes),
      drive_url: texto(input.driveUrl),
      canal: texto(input.canal),
      pipedrive_org_id: inteiroPositivo(input.pipedriveOrgId),
      pipedrive_org_nome: texto(input.pipedriveOrgNome),
      pipedrive_person_id: inteiroPositivo(input.pipedrivePersonId),
      pipedrive_person_nome: texto(input.pipedrivePersonNome),
      feedback_corretor_em: texto(input.feedbackCorretorEm),
    })
    .eq('card_id', id)
    .select('card_id');
  if (error) return { ok: false, error: mensagemErro(error) };
  if (!atualizado?.length) return { ok: false, error: 'Sem permissão para editar este terreno.' };

  if (input.franqueadosIds) {
    const desejados = new Set(input.franqueadosIds.filter((f) => UUID_RE.test(f)));
    const { data: atuais } = await s.supabase
      .from('permuteiro_lote_franqueados')
      .select('rede_franqueado_id')
      .eq('card_id', id);
    const existentes = new Set(((atuais ?? []) as { rede_franqueado_id: string }[]).map((a) => a.rede_franqueado_id));
    const incluir = [...desejados].filter((f) => !existentes.has(f));
    const remover = [...existentes].filter((f) => !desejados.has(f));
    if (incluir.length) {
      const { error: e1 } = await s.supabase
        .from('permuteiro_lote_franqueados')
        .insert(incluir.map((f) => ({ card_id: id, rede_franqueado_id: f })));
      if (e1) return { ok: false, error: mensagemErro(e1) };
    }
    if (remover.length) {
      const { error: e2 } = await s.supabase
        .from('permuteiro_lote_franqueados')
        .delete()
        .eq('card_id', id)
        .in('rede_franqueado_id', remover);
      if (e2) return { ok: false, error: mensagemErro(e2) };
    }
  }

  revalidatePath(PERMUTEIRO_BASE_PATH);
  return { ok: true };
}

/**
 * Reativa um terreno perdido (ou desarquiva um arquivado): volta para a etapa em que estava.
 * Roda com a sessão do usuário para o histórico registrar quem reativou.
 * Data, autor e etapa da última perda continuam guardados no card.
 */
export async function reativarCardPermuteiro(cardId: string): Promise<Ok | Err> {
  const id = String(cardId ?? '').trim();
  if (!UUID_RE.test(id)) return { ok: false, error: 'Card inválido.' };
  const s = await sessaoTime();
  if (!s.ok) return s;

  const { data: card } = await s.supabase
    .from('kanban_cards')
    .select('resultado')
    .eq('id', id)
    .eq('kanban_id', KANBAN_IDS.PERMUTEIRO)
    .maybeSingle();
  if (!card) return { ok: false, error: 'Card não encontrado neste funil.' };
  const ganho = (card as { resultado?: string | null }).resultado === 'ganho';

  const { data: atualizado, error } = await s.supabase
    .from('kanban_cards')
    .update({
      arquivado: false,
      arquivado_em: null,
      arquivado_por: null,
      motivo_arquivamento: null,
      resultado: ganho ? 'ganho' : null,
      motivo_perda_id: null,
      justificativa_perda: null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', id)
    .eq('kanban_id', KANBAN_IDS.PERMUTEIRO)
    .select('id');
  if (error) return { ok: false, error: mensagemErro(error) };
  if (!atualizado?.length) return { ok: false, error: 'Sem permissão para reativar este card.' };

  revalidatePath(PERMUTEIRO_BASE_PATH);
  return { ok: true };
}

/** Menu do card: "Marcar como duplicado de #ID". */
export async function marcarDuplicadoPermuteiro(input: {
  cardId: string;
  idTerrenoOriginal: number;
}): Promise<Ok<{ idGrupo: number; originalPerdido: boolean }> | Err> {
  const id = String(input.cardId ?? '').trim();
  const original = Number(input.idTerrenoOriginal);
  if (!UUID_RE.test(id)) return { ok: false, error: 'Card inválido.' };
  if (!Number.isInteger(original) || original <= 0) return { ok: false, error: 'Informe o ID do terreno original.' };
  const s = await sessaoTime();
  if (!s.ok) return s;

  const { data, error } = await s.supabase.rpc('permuteiro_marcar_duplicado', {
    p_card_id: id,
    p_id_terreno_original: original,
    p_usuario_id: null,
  });
  if (error) return { ok: false, error: mensagemErro(error) };
  const r = (data ?? {}) as { id_grupo?: number; original_perdido?: boolean };

  revalidatePath(PERMUTEIRO_BASE_PATH);
  return { ok: true, idGrupo: Number(r.id_grupo ?? original), originalPerdido: r.original_perdido === true };
}
