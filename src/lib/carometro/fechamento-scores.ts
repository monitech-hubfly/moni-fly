import type { SupabaseClient } from '@supabase/supabase-js';
import { isoWeek } from '@/utils/periodos';
import { avaliarMetaMae, resultadoCicloPorSemanas, umaNotaPorDia } from '@/lib/carometro/scoring-utils';

/**
 * Cálculo único de IND / ENG / SIR do Fechamento Boné Day, por área.
 * Usado pela rota /api/carometro/fechamento-scores (as duas telas de fechamento consomem a rota).
 *
 * Regra vigente (mês >= 2026-11):
 * - Pessoas da área = vínculos ativos em area_pessoas.
 * - ENG e SIR: média do "Resultado (Boné Day)" de cada pessoa da área — a mesma conta
 *   do Meu Carômetro: a semana vale a média dos dias de segunda a sexta e o mês vale
 *   a média das semanas. São notas da pessoa: vale a foto dela mesmo que gravada em outra área.
 * - IND: Metas Mães do mês como se o Boné Day fechasse agora (média por pessoa → média da área).
 *   Concluída → nota por atraso (100/75/50/20); aberta → 0%.
 *   Prazo = o que o responsável combinou ao assumir, limitado ao dia do Boné Day.
 *   Pessoa da área sem nenhuma Meta Mãe no mês (em área alguma) entra como 0%.
 *   Meta Mãe sem responsável fica fora da média, vira alerta e é listada como não entregue.
 *
 * Meses anteriores (< 2026-11): cálculo original, pelas fotos gravadas na área
 * (IND = média semanal de indicadores.media).
 *
 * Fechamento único (ver CICLOS_FECHAMENTO_UNICO): meses apresentados juntos em um só Boné Day.
 * A nota do ciclo é uma conta só sobre o período, pela regra vigente:
 * - ENG e SIR: média de todas as semanas do período, por pessoa → média da área.
 * - IND: todas as Metas Mães dos meses do ciclo, cada uma julgada pelo prazo do próprio mês
 *   (média por pessoa → média da área). Meta relançada conta nos dois meses, como já conta
 *   em cada um deles. Só entra como 0% quem não assumiu Meta Mãe em nenhum mês do ciclo.
 * As notas de cada mês não mudam e são devolvidas junto, para referência.
 */

export const MES_INICIO_REGRA_METAS = '2026-11';

/** Meses apresentados juntos em um único fechamento do Boné Day. */
export type CicloFechamento = {
  /** Identificador usado no seletor de mês e na rota (`?ciclo=`). */
  id: string;
  /** Meses do ciclo ("YYYY-MM"), em ordem. Todos na regra vigente. */
  meses: readonly string[];
  label: string;
};

export const CICLOS_FECHAMENTO_UNICO: readonly CicloFechamento[] = [
  // Dezembro curto: novembro e dezembro de 2026 fechados juntos
  {
    id: '2026-11_2026-12',
    meses: ['2026-11', '2026-12'],
    label: 'Novembro + Dezembro de 2026 (fechamento único)',
  },
];

export function cicloFechamentoPorId(id: string): CicloFechamento | null {
  return CICLOS_FECHAMENTO_UNICO.find(c => c.id === id) ?? null;
}

/**
 * Metas Mães que não entram em nenhum relatório do Boné Day (nota e listas).
 * Continuam normalmente no TO DO & Planning / Meu Carômetro de quem as assumiu.
 */
export const METAS_FORA_DO_BONE_DAY: ReadonlySet<string> = new Set([
  // GP Fixers — "Contratação engenheiro de Fundações" (substituição): nov e dez/2026
  '8e82b33b-014d-4527-a6dc-fc612dd43809',
  'dda92f71-8989-48c2-b286-fda15d0aeb8d',
]);

/** Meses com dados incompletos no início: IND considera só a partir desta semana ISO. */
const INDICADORES_SEMANA_MIN: Record<string, number> = { '2026-08': 34 };

export type ScoresFechamentoArea = {
  indicadores: number | null;
  engajamento: number | null;
  sirene: number | null;
  /** Metas Mães do mês sem responsável (fora da média do IND). */
  metasSemResponsavel: number;
  /** Ids dessas metas — as telas as listam como não entregues. */
  metasSemResponsavelIds: string[];
  /** Área sem nenhuma pessoa ativa cadastrada (ENG e SIR sem dados). */
  semMembros: boolean;
  /** Observação sobre o cálculo, quando houver. */
  nota: string | null;
};

/** Nota de uma pessoa dentro de uma área — as parcelas que formam a nota da área. */
export type ScoresFechamentoPessoa = {
  profile_id: string;
  /** Pessoa ativa da área. ENG e SIR só contam para quem é da área. */
  membro: boolean;
  sirene: number | null;
  engajamento: number | null;
  /** null = não entra na média de IND desta área (as Metas Mães dela estão em outra área). */
  indicadores: number | null;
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
  /** Prazo combinado pelo responsável ao assumir a meta. */
  data_fim: string | null;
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
      .select('objetivo_id, profile_id, concluido, concluido_em, data_fim')
      .in('objetivo_id', metaIds.slice(i, i + LOTE));
    if (error) throw new Error(`objetivo_responsaveis: ${error.message}`);
    todos.push(...((data ?? []) as RespRow[]));
  }
  return todos;
}

/** Uma foto por pessoa por semana (a mais recente da semana). Usada só no cálculo original. */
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
    return {
      indicadores: null,
      engajamento: null,
      sirene: null,
      metasSemResponsavel: 0,
      metasSemResponsavelIds: [],
      semMembros: false,
      nota: null,
    };
  }
  const semanais = fotosSemanais(fotosDaArea, null);
  const semanaMin = INDICADORES_SEMANA_MIN[mes] ?? null;
  const semanaisInd = semanaMin !== null ? semanais.filter(f => semanaDaData(f.data) >= semanaMin) : semanais;

  return {
    indicadores: media(semanaisInd.map(f => notaNumerica(f.ind)).filter((v): v is number => v !== null)),
    engajamento: media(semanais.map(f => notaNumerica(f.eng)).filter((v): v is number => v !== null)),
    sirene: media(semanais.map(f => notaNumerica(f.sir)).filter((v): v is number => v !== null)),
    metasSemResponsavel: 0,
    metasSemResponsavelIds: [],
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
  membros: string[];
  /** Fotos do período, por pessoa. */
  fotosPorPessoa: Map<string, FotoRow[]>;
  /** Metas Mães da área em cada mês do período — cada uma é julgada pelo prazo do próprio mês. */
  metasPorMes: { mes: string; metas: MetaRow[] }[];
  respPorMeta: Map<string, RespRow[]>;
  /** Quem assumiu alguma Meta Mãe no período (em qualquer área). */
  pessoasComMetaNoMes: Set<string>;
}): { area: ScoresFechamentoArea; pessoas: ScoresFechamentoPessoa[] } {
  const { areaId, membros, fotosPorPessoa, metasPorMes, respPorMeta, pessoasComMetaNoMes } = opts;

  // Parcelas por pessoa (o Histórico do Boné Day mostra de onde vem a nota da área)
  const porPessoa = new Map<string, ScoresFechamentoPessoa>();

  // ENG / SIR — "Resultado (Boné Day)" de cada pessoa ativa da área (mesma conta do
  // Meu Carômetro: semana = média de segunda a sexta; mês = média das semanas) → média da área
  const engPessoas: number[] = [];
  const sirPessoas: number[] = [];
  for (const profileId of membros) {
    const fotosDaPessoa = fotosPorPessoa.get(profileId) ?? [];
    const base = (f: FotoRow) => ({ data: f.data, area_id: f.area_id, criado_em: f.criado_em });
    const eng = resultadoCicloPorSemanas(
      umaNotaPorDia(fotosDaPessoa.map(f => ({ ...base(f), valor: notaNumerica(f.eng) })), areaId),
    );
    const sir = resultadoCicloPorSemanas(
      umaNotaPorDia(fotosDaPessoa.map(f => ({ ...base(f), valor: notaNumerica(f.sir) })), areaId),
    );
    if (eng !== null) engPessoas.push(eng);
    if (sir !== null) sirPessoas.push(sir);
    porPessoa.set(profileId, {
      profile_id: profileId,
      membro: true,
      sirene: sir,
      engajamento: eng,
      indicadores: null,
    });
  }
  const engajamento = media(engPessoas);
  const sirene = media(sirPessoas);

  // IND — Metas Mães do mês como se o Boné Day fechasse agora (aberta = 0%)
  const scoresPorPessoa = new Map<string, number[]>();
  const metasSemResponsavelIds: string[] = [];
  for (const { mes, metas } of metasPorMes) {
    const [ano, mesNum] = mes.split('-').map(Number);
    for (const meta of metas) {
      const resps = respPorMeta.get(meta.id) ?? [];
      if (resps.length === 0) {
        metasSemResponsavelIds.push(meta.id);
        continue;
      }
      for (const resp of resps) {
        const score = avaliarMetaMae({
          tipo: meta.tipo,
          data_fim: meta.data_fim,
          data_fim_responsavel: resp.data_fim,
          status: meta.status,
          concluido: resp.concluido,
          concluido_em: resp.concluido_em ?? meta.concluido_em_data,
          ano,
          mes: mesNum,
        }).previa;
        if (!scoresPorPessoa.has(resp.profile_id)) scoresPorPessoa.set(resp.profile_id, []);
        scoresPorPessoa.get(resp.profile_id)!.push(score);
      }
    }
  }

  const indPessoas: number[] = [];
  for (const [profileId, scores] of scoresPorPessoa) {
    const m = media(scores);
    if (m === null) continue;
    indPessoas.push(m);
    const pessoa = porPessoa.get(profileId);
    if (pessoa) pessoa.indicadores = m;
    else {
      // Responsável por Meta Mãe da área sem ser pessoa ativa dela: conta só no IND
      porPessoa.set(profileId, {
        profile_id: profileId,
        membro: false,
        sirene: null,
        engajamento: null,
        indicadores: m,
      });
    }
  }
  // Pessoa ativa da área que não assumiu nenhuma Meta Mãe no mês (em área alguma) → 0%
  for (const profileId of membros) {
    if (!scoresPorPessoa.has(profileId) && !pessoasComMetaNoMes.has(profileId)) {
      indPessoas.push(0);
      const pessoa = porPessoa.get(profileId);
      if (pessoa) pessoa.indicadores = 0;
    }
  }

  return {
    area: {
      indicadores: media(indPessoas),
      engajamento,
      sirene,
      metasSemResponsavel: metasSemResponsavelIds.length,
      metasSemResponsavelIds,
      semMembros: membros.length === 0,
      nota: null,
    },
    pessoas: [...porPessoa.values()],
  };
}

/** Dados do mês já agrupados para o cálculo vigente (uma leitura serve a todas as áreas). */
type BaseVigente = {
  membrosPorArea: Map<string, Set<string>>;
  fotosPorPessoa: Map<string, FotoRow[]>;
  metasPorArea: Map<string, MetaRow[]>;
  respPorMeta: Map<string, RespRow[]>;
  pessoasComMetaNoMes: Set<string>;
};

async function carregarBaseVigente(db: SupabaseClient, mes: string, fotos: FotoRow[]): Promise<BaseVigente> {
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

  const metas = ((metasRes.data ?? []) as MetaRow[]).filter(m => !METAS_FORA_DO_BONE_DAY.has(m.id));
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

  return { membrosPorArea, fotosPorPessoa, metasPorArea, respPorMeta, pessoasComMetaNoMes };
}

function calcularAreaDaBase(base: BaseVigente, mes: string, areaId: string) {
  return calcularAreaVigente({
    areaId,
    membros: [...(base.membrosPorArea.get(areaId) ?? [])],
    fotosPorPessoa: base.fotosPorPessoa,
    metasPorMes: [{ mes, metas: base.metasPorArea.get(areaId) ?? [] }],
    respPorMeta: base.respPorMeta,
    pessoasComMetaNoMes: base.pessoasComMetaNoMes,
  });
}

async function carregarAreaIds(db: SupabaseClient, areaId?: string | null): Promise<string[]> {
  const { data: areasData, error: areasErr } = await db.from('areas').select('id');
  if (areasErr) throw new Error(`areas: ${areasErr.message}`);
  return ((areasData ?? []) as { id: string }[]).map(a => a.id).filter(id => !areaId || id === areaId);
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

  const areaIds = await carregarAreaIds(db, areaId);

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

  const base = await carregarBaseVigente(db, mes, fotos);
  for (const id of areaIds) resultado[id] = calcularAreaDaBase(base, mes, id).area;
  return resultado;
}

export type ScoresFechamentoCiclo = {
  /** Nota do ciclo por área (uma conta só sobre todos os meses). */
  ciclo: Record<string, ScoresFechamentoArea>;
  /** Nota de cada mês por área — a mesma de `calcularScoresFechamento`. */
  porMes: Record<string, Record<string, ScoresFechamentoArea>>;
};

/**
 * Scores de um fechamento único (vários meses apresentados juntos), para todas as áreas
 * (ou só `areaId`). Ver a regra no topo do arquivo. Só vale para meses na regra vigente.
 * `db` deve enxergar todos os registros (service role) — o resultado é agregado por área.
 */
export async function calcularScoresFechamentoCiclo(
  db: SupabaseClient,
  meses: readonly string[],
  areaId?: string | null,
): Promise<ScoresFechamentoCiclo> {
  if (meses.length < 2) throw new Error('ciclo precisa de ao menos dois meses');
  for (const mes of meses) {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error('mes inválido (use YYYY-MM)');
    if (mes < MES_INICIO_REGRA_METAS) {
      throw new Error(`Fechamento único disponível a partir de ${MES_INICIO_REGRA_METAS}`);
    }
  }

  const areaIds = await carregarAreaIds(db, areaId);
  const bases = await Promise.all(
    meses.map(async mes => carregarBaseVigente(db, mes, await carregarFotosDoMes(db, mes))),
  );

  // Período inteiro: fotos, responsáveis e quem assumiu meta, somando os meses
  const fotosPorPessoa = new Map<string, FotoRow[]>();
  const respPorMeta = new Map<string, RespRow[]>();
  const pessoasComMeta = new Set<string>();
  for (const base of bases) {
    for (const [profileId, fotos] of base.fotosPorPessoa) {
      if (!fotosPorPessoa.has(profileId)) fotosPorPessoa.set(profileId, []);
      fotosPorPessoa.get(profileId)!.push(...fotos);
    }
    for (const [metaId, resps] of base.respPorMeta) respPorMeta.set(metaId, resps);
    for (const profileId of base.pessoasComMetaNoMes) pessoasComMeta.add(profileId);
  }
  // Pessoas ativas da área: é o cadastro de hoje, igual em todos os meses
  const membrosPorArea = bases[0].membrosPorArea;

  const ciclo: Record<string, ScoresFechamentoArea> = {};
  const porMes: Record<string, Record<string, ScoresFechamentoArea>> = {};
  meses.forEach((mes, i) => {
    porMes[mes] = {};
    for (const id of areaIds) porMes[mes][id] = calcularAreaDaBase(bases[i], mes, id).area;
  });
  for (const id of areaIds) {
    ciclo[id] = calcularAreaVigente({
      areaId: id,
      membros: [...(membrosPorArea.get(id) ?? [])],
      fotosPorPessoa,
      metasPorMes: meses.map((mes, i) => ({ mes, metas: bases[i].metasPorArea.get(id) ?? [] })),
      respPorMeta,
      pessoasComMetaNoMes: pessoasComMeta,
    }).area;
  }
  return { ciclo, porMes };
}

/**
 * Nota de uma área no mês junto com a nota de cada pessoa que a forma — mesmo cálculo
 * de `calcularScoresFechamento` (regra vigente, mês >= 2026-11).
 * Usado pelo Histórico do Boné Day; traz notas individuais, então só deve ser exposto
 * a quem pode vê-las.
 */
export async function calcularScoresFechamentoPorPessoa(
  db: SupabaseClient,
  mes: string,
  areaId: string,
): Promise<{ area: ScoresFechamentoArea; pessoas: ScoresFechamentoPessoa[] }> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error('mes inválido (use YYYY-MM)');
  if (mes < MES_INICIO_REGRA_METAS) {
    throw new Error(`Notas por pessoa disponíveis a partir de ${MES_INICIO_REGRA_METAS}`);
  }
  const fotos = await carregarFotosDoMes(db, mes);
  const base = await carregarBaseVigente(db, mes, fotos);
  return calcularAreaDaBase(base, mes, areaId);
}
