import type { SupabaseClient } from '@supabase/supabase-js';
import { isoWeek } from '@/utils/periodos';
import { scoreIndicadorMetaMae } from '@/lib/carometro/scoring-utils';

/**
 * Cálculo único de IND / ENG / SIR do Fechamento Boné Day, por área.
 * Usado pela rota /api/carometro/fechamento-scores (as duas telas de fechamento consomem a rota).
 *
 * Regra vigente (mês >= 2026-11):
 * - Pessoas da área = vínculos ativos em area_pessoas.
 * - ENG e SIR: média das "fotos" semanais (última foto de cada semana) das pessoas da área.
 *   São notas da pessoa: vale a foto dela mesmo que gravada em outra área.
 * - IND: estado final das Metas Mães do mês (média por pessoa → média da área).
 *   Pessoa da área sem nenhuma Meta Mãe no mês (em área alguma) entra como 0%.
 *   Meta Mãe sem responsável fica fora da média e vira alerta.
 *
 * Meses anteriores (< 2026-11): cálculo original, pelas fotos gravadas na área
 * (IND = média semanal de indicadores.media).
 */

export const MES_INICIO_REGRA_METAS = '2026-11';

/** Meses com dados incompletos no início: IND considera só a partir desta semana ISO. */
const INDICADORES_SEMANA_MIN: Record<string, number> = { '2026-08': 34 };

export type ScoresFechamentoArea = {
  indicadores: number | null;
  engajamento: number | null;
  sirene: number | null;
  /** Metas Mães do mês sem responsável (fora da média do IND). */
  metasSemResponsavel: number;
  /** Área sem nenhuma pessoa ativa cadastrada (ENG e SIR sem dados). */
  semMembros: boolean;
  /** Observação sobre o cálculo, quando houver. */
  nota: string | null;
};

type FotoRow = {
  area_id: string;
  profile_id: string;
  data: string;
  criado_em: string | null;
  sir: unknown;
  eng: unknown;
  ind: unknown;
};

type MetaRow = {
  id: string;
  area_id: string;
  status: string;
  tipo: string | null;
  data_fim: string | null;
  concluido_em_data: string | null;
};

type RespRow = {
  objetivo_id: string;
  profile_id: string;
  concluido: boolean | null;
  concluido_em: string | null;
};

type MembroRow = { area_id: string; profile_id: string };

function notaNumerica(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? Math.round(valor) : null;
}

function media(valores: number[]): number | null {
  if (valores.length === 0) return null;
  return Math.round(valores.reduce((a, b) => a + b, 0) / valores.length);
}

function semanaDaData(data: string): number {
  return isoWeek(new Date(`${data}T12:00:00`)) as number;
}

function ultimoDiaDoMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  const dia = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${mes}-${String(dia).padStart(2, '0')}`;
}

/**
 * Lê todas as fotos do mês em páginas. O PostgREST corta respostas grandes
 * (limite padrão de 1000 linhas), então avança até vir uma página vazia.
 */
async function carregarFotosDoMes(db: SupabaseClient, mes: string): Promise<FotoRow[]> {
  const primeiroDia = `${mes}-01`;
  const ultimoDia = ultimoDiaDoMes(mes);
  const todas: FotoRow[] = [];
  const TAMANHO_PAGINA = 1000;
  for (let from = 0; from < 100_000; ) {
    const { data, error } = await db
      .from('carometro_status_diario')
      .select('area_id, profile_id, data, criado_em, sir:sirene->score, eng:engajamento->score, ind:indicadores->media')
      .gte('data', primeiroDia)
      .lte('data', ultimoDia)
      .order('data', { ascending: true })
      .order('profile_id', { ascending: true })
      .order('area_id', { ascending: true })
      .range(from, from + TAMANHO_PAGINA - 1);
    if (error) throw new Error(`carometro_status_diario: ${error.message}`);
    const rows = (data ?? []) as unknown as FotoRow[];
    if (rows.length === 0) break;
    todas.push(...rows);
    from += rows.length;
  }
  return todas;
}

async function carregarResponsaveis(db: SupabaseClient, metaIds: string[]): Promise<RespRow[]> {
  const todos: RespRow[] = [];
  const LOTE = 100;
  for (let i = 0; i < metaIds.length; i += LOTE) {
    const { data, error } = await db
      .from('objetivo_responsaveis')
      .select('objetivo_id, profile_id, concluido, concluido_em')
      .in('objetivo_id', metaIds.slice(i, i + LOTE));
    if (error) throw new Error(`objetivo_responsaveis: ${error.message}`);
    todos.push(...((data ?? []) as RespRow[]));
  }
  return todos;
}

/** Uma foto por pessoa por semana (a mais recente da semana). */
function fotosSemanais(fotos: FotoRow[], preferirAreaId: string | null): FotoRow[] {
  const escolhidas = new Map<string, FotoRow>();
  for (const f of fotos) {
    const chave = `${f.profile_id}|${semanaDaData(f.data)}`;
    const atual = escolhidas.get(chave);
    if (!atual) {
      escolhidas.set(chave, f);
      continue;
    }
    if (f.data > atual.data) {
      escolhidas.set(chave, f);
      continue;
    }
    if (f.data < atual.data) continue;
    // Mesma data: prefere a foto gravada na própria área; senão, a mais recente.
    const fDaArea = preferirAreaId !== null && f.area_id === preferirAreaId;
    const atualDaArea = preferirAreaId !== null && atual.area_id === preferirAreaId;
    if (fDaArea !== atualDaArea) {
      if (fDaArea) escolhidas.set(chave, f);
      continue;
    }
    if ((f.criado_em ?? '') > (atual.criado_em ?? '')) escolhidas.set(chave, f);
  }
  return [...escolhidas.values()];
}

// ── Cálculo original (meses < 2026-11) ───────────────────────────────────────
function calcularAreaLegado(fotosDaArea: FotoRow[], mes: string): ScoresFechamentoArea {
  if (fotosDaArea.length === 0) {
    return { indicadores: null, engajamento: null, sirene: null, metasSemResponsavel: 0, semMembros: false, nota: null };
  }
  const semanais = fotosSemanais(fotosDaArea, null);
  const semanaMin = INDICADORES_SEMANA_MIN[mes] ?? null;
  const semanaisInd = semanaMin !== null ? semanais.filter(f => semanaDaData(f.data) >= semanaMin) : semanais;

  return {
    indicadores: media(semanaisInd.map(f => notaNumerica(f.ind)).filter((v): v is number => v !== null)),
    engajamento: media(semanais.map(f => notaNumerica(f.eng)).filter((v): v is number => v !== null)),
    sirene: media(semanais.map(f => notaNumerica(f.sir)).filter((v): v is number => v !== null)),
    metasSemResponsavel: 0,
    semMembros: false,
    nota:
      semanaMin !== null
        ? `Indicadores iniciaram na S${semanaMin - 1}, considerado apenas S${semanaMin} em diante para a métrica`
        : null,
  };
}

// ── Cálculo vigente (meses >= 2026-11) ───────────────────────────────────────
function calcularAreaVigente(opts: {
  areaId: string;
  mes: string;
  membros: string[];
  fotosPorPessoa: Map<string, FotoRow[]>;
  metasDaArea: MetaRow[];
  respPorMeta: Map<string, RespRow[]>;
  pessoasComMetaNoMes: Set<string>;
}): ScoresFechamentoArea {
  const { areaId, mes, membros, fotosPorPessoa, metasDaArea, respPorMeta, pessoasComMetaNoMes } = opts;
  const [ano, mesNum] = mes.split('-').map(Number);

  // ENG / SIR — fotos semanais das pessoas ativas da área
  const semanais: FotoRow[] = [];
  for (const profileId of membros) {
    semanais.push(...fotosSemanais(fotosPorPessoa.get(profileId) ?? [], areaId));
  }
  const engajamento = media(semanais.map(f => notaNumerica(f.eng)).filter((v): v is number => v !== null));
  const sirene = media(semanais.map(f => notaNumerica(f.sir)).filter((v): v is number => v !== null));

  // IND — estado final das Metas Mães do mês
  const scoresPorPessoa = new Map<string, number[]>();
  let metasSemResponsavel = 0;
  for (const meta of metasDaArea) {
    const resps = respPorMeta.get(meta.id) ?? [];
    if (resps.length === 0) {
      metasSemResponsavel += 1;
      continue;
    }
    for (const resp of resps) {
      const score = scoreIndicadorMetaMae({
        tipo: meta.tipo,
        data_fim: meta.data_fim,
        status: meta.status,
        concluido: resp.concluido,
        concluido_em: resp.concluido_em ?? meta.concluido_em_data,
        ano,
        mes: mesNum,
      });
      if (!scoresPorPessoa.has(resp.profile_id)) scoresPorPessoa.set(resp.profile_id, []);
      scoresPorPessoa.get(resp.profile_id)!.push(score);
    }
  }

  const indPessoas: number[] = [];
  for (const scores of scoresPorPessoa.values()) {
    const m = media(scores);
    if (m !== null) indPessoas.push(m);
  }
  // Pessoa ativa da área que não assumiu nenhuma Meta Mãe no mês (em área alguma) → 0%
  for (const profileId of membros) {
    if (!scoresPorPessoa.has(profileId) && !pessoasComMetaNoMes.has(profileId)) indPessoas.push(0);
  }

  return {
    indicadores: media(indPessoas),
    engajamento,
    sirene,
    metasSemResponsavel,
    semMembros: membros.length === 0,
    nota: null,
  };
}

/**
 * Scores de fechamento do mês para todas as áreas (ou só `areaId`, quando informado).
 * `db` deve enxergar todos os registros (service role) — o resultado é agregado por área.
 */
export async function calcularScoresFechamento(
  db: SupabaseClient,
  mes: string,
  areaId?: string | null,
): Promise<Record<string, ScoresFechamentoArea>> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error('mes inválido (use YYYY-MM)');

  const { data: areasData, error: areasErr } = await db.from('areas').select('id');
  if (areasErr) throw new Error(`areas: ${areasErr.message}`);
  const areaIds = ((areasData ?? []) as { id: string }[])
    .map(a => a.id)
    .filter(id => !areaId || id === areaId);

  const fotos = await carregarFotosDoMes(db, mes);
  const resultado: Record<string, ScoresFechamentoArea> = {};

  if (mes < MES_INICIO_REGRA_METAS) {
    const fotosPorArea = new Map<string, FotoRow[]>();
    for (const f of fotos) {
      if (!fotosPorArea.has(f.area_id)) fotosPorArea.set(f.area_id, []);
      fotosPorArea.get(f.area_id)!.push(f);
    }
    for (const id of areaIds) resultado[id] = calcularAreaLegado(fotosPorArea.get(id) ?? [], mes);
    return resultado;
  }

  const [membrosRes, metasRes] = await Promise.all([
    db.from('area_pessoas').select('area_id, profile_id').eq('ativo', true).not('profile_id', 'is', null),
    db
      .from('objetivos')
      .select('id, area_id, status, tipo, data_fim, concluido_em_data')
      .eq('mes', mes)
      .in('status', ['ativo', 'concluido', 'relancada'])
      .is('objetivo_pai_id', null),
  ]);
  if (membrosRes.error) throw new Error(`area_pessoas: ${membrosRes.error.message}`);
  if (metasRes.error) throw new Error(`objetivos: ${metasRes.error.message}`);

  const metas = (metasRes.data ?? []) as MetaRow[];
  const responsaveis = await carregarResponsaveis(db, metas.map(m => m.id));

  const membrosPorArea = new Map<string, Set<string>>();
  for (const m of (membrosRes.data ?? []) as MembroRow[]) {
    if (!membrosPorArea.has(m.area_id)) membrosPorArea.set(m.area_id, new Set());
    membrosPorArea.get(m.area_id)!.add(m.profile_id);
  }

  const fotosPorPessoa = new Map<string, FotoRow[]>();
  for (const f of fotos) {
    if (!fotosPorPessoa.has(f.profile_id)) fotosPorPessoa.set(f.profile_id, []);
    fotosPorPessoa.get(f.profile_id)!.push(f);
  }

  const metasPorArea = new Map<string, MetaRow[]>();
  for (const m of metas) {
    if (!metasPorArea.has(m.area_id)) metasPorArea.set(m.area_id, []);
    metasPorArea.get(m.area_id)!.push(m);
  }

  const respPorMeta = new Map<string, RespRow[]>();
  const pessoasComMetaNoMes = new Set<string>();
  for (const r of responsaveis) {
    if (!respPorMeta.has(r.objetivo_id)) respPorMeta.set(r.objetivo_id, []);
    respPorMeta.get(r.objetivo_id)!.push(r);
    pessoasComMetaNoMes.add(r.profile_id);
  }

  for (const id of areaIds) {
    resultado[id] = calcularAreaVigente({
      areaId: id,
      mes,
      membros: [...(membrosPorArea.get(id) ?? [])],
      fotosPorPessoa,
      metasDaArea: metasPorArea.get(id) ?? [],
      respPorMeta,
      pessoasComMetaNoMes,
    });
  }
  return resultado;
}
