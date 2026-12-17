/**
 * Funções de scoring compartilhadas entre useMeuCarometro (browser),
 * carometro-status-snapshot (cron/API) e fechamento-scores (Fechamento Boné Day).
 * Mantê-las aqui garante paridade permanente entre as engines.
 */

/**
 * Retorna a última sexta-feira do mês (ciclo Boné Day).
 * @param ano  — 4 dígitos
 * @param mes  — 1-indexed (1=Jan … 12=Dez)
 */
export function ultimaSextaUtilDoMes(ano: number, mes: number): Date {
  const ultimo = new Date(ano, mes, 0); // day-0 trick: último dia do mês
  const dow = ultimo.getDay();           // 0=Dom … 5=Sex … 6=Sáb
  ultimo.setDate(ultimo.getDate() - (dow + 2) % 7); // recua até a sexta
  return ultimo;
}

/** Última sexta-feira do mês como "YYYY-MM-DD" (independente de fuso). */
export function ultimaSextaUtilDoMesStr(ano: number, mes: number): string {
  const d = ultimaSextaUtilDoMes(ano, mes);
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/**
 * Dia do Boné Day por mês ("YYYY-MM" → "YYYY-MM-DD").
 * Mês sem data cadastrada aqui usa a última sexta-feira do mês.
 */
const DATAS_BONE_DAY: Record<string, string> = {
  '2026-11': '2026-11-27',
  '2026-12': '2026-12-18',
};

/** Dia do Boné Day do mês como "YYYY-MM-DD" (limite de prazo das Metas Mães). */
export function dataBoneDay(ano: number, mes: number): string {
  const chave = `${ano}-${String(mes).padStart(2, '0')}`;
  return DATAS_BONE_DAY[chave] ?? ultimaSextaUtilDoMesStr(ano, mes);
}

const FORMATADOR_BRASILIA = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/**
 * Data civil em Brasília ("YYYY-MM-DD").
 * - String só com data ("YYYY-MM-DD") é devolvida como está (não tem horário para converter).
 * - Timestamp (string ISO ou Date) é convertido para o dia de Brasília, para que uma
 *   conclusão às 22h não seja contada como do dia seguinte (UTC).
 */
export function dataBrasilia(valor: Date | string = new Date()): string {
  let d: Date;
  if (typeof valor === 'string') {
    const s = valor.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
    d = new Date(s);
    if (Number.isNaN(d.getTime())) return s.slice(0, 10);
  } else {
    d = valor;
  }
  const partes = FORMATADOR_BRASILIA.formatToParts(d);
  const parte = (tipo: string) => partes.find(p => p.type === tipo)?.value ?? '';
  return `${parte('year')}-${parte('month')}-${parte('day')}`;
}

/** Diferença em dias entre duas datas "YYYY-MM-DD" (a − b). */
export function diasEntreDatas(a: string, b: string): number {
  const [ya, ma, da] = a.slice(0, 10).split('-').map(Number);
  const [yb, mb, db] = b.slice(0, 10).split('-').map(Number);
  return Math.round((Date.UTC(ya, ma - 1, da) - Date.UTC(yb, mb - 1, db)) / 86_400_000);
}

/** Pontuação por dias de atraso: ≤0 → 100, 1–6 → 75, 7–14 → 50, 15+ → 20. */
export function tierPorDias(dias: number): number {
  if (dias <= 0)  return 100;
  if (dias <= 6)  return 75;
  if (dias <= 14) return 50;
  return 20;
}

/**
 * Pontuação tier por dias de atraso em relação ao deadline.
 * - Concluído no prazo (dias ≤ 0): 100
 * - 1–6 dias de atraso: 75
 * - 7–14 dias de atraso: 50
 * - 15+ dias de atraso: 20
 *
 * @param concluidoEm  — string ISO "YYYY-MM-DD" ou "YYYY-MM-DDTHH:…"
 * @param deadline     — Date de referência (último momento válido)
 */
export function tierPorAtraso(concluidoEm: string, deadline: Date): number {
  const conc = new Date(concluidoEm.slice(0, 10) + 'T00:00:00');
  const dias = Math.floor((conc.getTime() - deadline.getTime()) / 86_400_000);
  return tierPorDias(dias);
}

/**
 * Pontuação tier para Engajamento (Metas Filhas).
 * Recebe data_fim da filha e concluidoEmData (coluna concluido_em_data).
 * Sem datas → considera no prazo (100).
 */
export function tierFilha(dataFim: string | null, concluidoEmData: string | null): number {
  if (!dataFim || !concluidoEmData) return 100;
  const prazo = new Date(dataFim + 'T00:00:00');
  const conc  = new Date(concluidoEmData.slice(0, 10) + 'T00:00:00');
  const dias  = Math.floor((conc.getTime() - prazo.getTime()) / 86_400_000);
  return tierPorDias(dias);
}

/**
 * Prazo de uma Meta Mãe para o IND, como "YYYY-MM-DD".
 * - Recorrente: dia do Boné Day do mês.
 * - Atingível-projeto: prazo que o responsável combinou ao assumir a meta
 *   (objetivo_responsaveis.data_fim); sem ele, a data_fim da meta.
 *   Nunca depois do dia do Boné Day.
 * - Sem nenhuma data: dia do Boné Day do mês.
 */
export function prazoMetaMae(
  tipo: string | null,
  dataFim: string | null,
  ano: number,
  mes: number, // 1-indexed
  dataFimResponsavel?: string | null,
): string {
  const maximo = dataBoneDay(ano, mes);
  const combinado = dataFimResponsavel || dataFim;
  if ((tipo ?? '').toLowerCase() === 'recorrente' || !combinado) return maximo;
  const fim = String(combinado).slice(0, 10);
  return fim > maximo ? maximo : fim;
}

export type AvaliacaoMetaMae = {
  /** Nota "real": concluída → tier; aberta → 100 no prazo, 0 depois. */
  score: number;
  /** Nota "se o Boné Day fechasse agora": concluída → tier; aberta → 0. */
  previa: number;
  prazo: string;
  concluida: boolean;
  /** Dia (Brasília) da conclusão, quando concluída com data. */
  concluidaEm: string | null;
  diasAtraso: number | null;
};

/**
 * Avaliação IND de uma Meta Mãe — regra única usada no Meu Carômetro, no snapshot
 * diário e no Fechamento Boné Day. Compara apenas datas (dia de Brasília).
 */
export function avaliarMetaMae(opts: {
  tipo: string | null;
  data_fim: string | null;
  /** Prazo combinado pelo responsável ao assumir a meta (objetivo_responsaveis.data_fim). */
  data_fim_responsavel?: string | null;
  status: string;
  concluido?: boolean | null;
  concluido_em: string | null;
  ano: number;
  mes: number; // 1-indexed
  hoje?: Date;
}): AvaliacaoMetaMae {
  const prazo = prazoMetaMae(opts.tipo, opts.data_fim, opts.ano, opts.mes, opts.data_fim_responsavel);
  const marcadaConcluida = opts.concluido === true || opts.status === 'concluido';

  if (marcadaConcluida && opts.concluido_em) {
    const concluidaEm = dataBrasilia(String(opts.concluido_em));
    const diasAtraso = diasEntreDatas(concluidaEm, prazo);
    const score = tierPorDias(diasAtraso);
    return { score, previa: score, prazo, concluida: true, concluidaEm, diasAtraso };
  }

  // Aberta (ou concluída sem data registrada): 100 enquanto no prazo; 0 depois.
  const hoje = dataBrasilia(opts.hoje ?? new Date());
  return {
    score: hoje <= prazo ? 100 : 0,
    previa: 0,
    prazo,
    concluida: false,
    concluidaEm: null,
    diasAtraso: null,
  };
}

/**
 * Score IND de uma Meta Mãe (nota "real").
 * - Concluída → tier por atraso (100/75/50/20)
 * - Aberta e ainda no prazo → 100
 * - Aberta e prazo vencido → 0
 */
export function scoreIndicadorMetaMae(opts: {
  tipo: string | null;
  data_fim: string | null;
  data_fim_responsavel?: string | null;
  status: string;
  concluido?: boolean | null;
  concluido_em: string | null;
  ano: number;
  mes: number; // 1-indexed
  hoje?: Date;
}): number {
  return avaliarMetaMae(opts).score;
}

// ── Sirene / Engajamento: resultado do ciclo ─────────────────────────────────

/** Nota de um dia ("YYYY-MM-DD") de uma pessoa. */
export type NotaDiaria = { data: string; valor: number | null };

/** Foto diária de uma pessoa, com o necessário para escolher uma por dia. */
export type FotoDiaria = NotaDiaria & { area_id?: string | null; criado_em?: string | null };

function diaDaSemanaUtc(data: string): number {
  return new Date(`${data.slice(0, 10)}T12:00:00Z`).getUTCDay(); // 0=Dom … 6=Sáb
}

/** Segunda-feira ("YYYY-MM-DD") da semana a que a data pertence. */
export function segundaDaSemana(data: string): string {
  const d = new Date(`${data.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}

/** Dia útil (segunda a sexta)? */
export function ehDiaUtil(data: string): boolean {
  const dow = diaDaSemanaUtc(data);
  return dow >= 1 && dow <= 5;
}

/**
 * Uma foto por dia para a pessoa. Havendo mais de uma foto no mesmo dia
 * (pessoa em duas áreas), prefere a gravada em `preferirAreaId`; senão, a mais recente.
 * Devolve as fotos escolhidas na ordem em que cada dia apareceu pela primeira vez.
 */
export function umaFotoPorDia<T extends { data: string; area_id?: string | null; criado_em?: string | null }>(
  fotos: T[],
  preferirAreaId: string | null,
): T[] {
  const escolhidas = new Map<string, T>();
  for (const f of fotos) {
    const dia = f.data.slice(0, 10);
    const atual = escolhidas.get(dia);
    if (!atual) {
      escolhidas.set(dia, f);
      continue;
    }
    const fDaArea = preferirAreaId !== null && f.area_id === preferirAreaId;
    const atualDaArea = preferirAreaId !== null && atual.area_id === preferirAreaId;
    if (fDaArea !== atualDaArea) {
      if (fDaArea) escolhidas.set(dia, f);
      continue;
    }
    if ((f.criado_em ?? '') > (atual.criado_em ?? '')) escolhidas.set(dia, f);
  }
  return [...escolhidas.values()];
}

/**
 * Uma nota por dia para a pessoa (ver `umaFotoPorDia` para a escolha da foto do dia).
 * Fotos sem nota são ignoradas.
 */
export function umaNotaPorDia(fotos: FotoDiaria[], preferirAreaId: string | null): NotaDiaria[] {
  const comNota = fotos.filter(f => typeof f.valor === 'number' && Number.isFinite(f.valor));
  return umaFotoPorDia(comNota, preferirAreaId).map(f => ({ data: f.data.slice(0, 10), valor: f.valor }));
}

/**
 * Resultado do ciclo (carinha "Resultado (Boné Day)") de Sirene ou Engajamento
 * de uma pessoa — mesma conta no Meu Carômetro e no Fechamento Boné Day:
 * - cada semana vale a média das notas dos dias de segunda a sexta;
 * - o ciclo vale a média das semanas.
 * Espera uma nota por dia (ver `umaNotaPorDia`). Sem nenhuma nota → null.
 */
export function resultadoCicloPorSemanas(dias: NotaDiaria[]): number | null {
  const porSemana = new Map<string, number[]>();
  for (const d of dias) {
    if (typeof d.valor !== 'number' || !Number.isFinite(d.valor)) continue;
    if (!ehDiaUtil(d.data)) continue;
    const semana = segundaDaSemana(d.data);
    if (!porSemana.has(semana)) porSemana.set(semana, []);
    porSemana.get(semana)!.push(Math.round(d.valor));
  }
  if (porSemana.size === 0) return null;
  const mediasSemanais: number[] = [];
  for (const notas of porSemana.values()) {
    mediasSemanais.push(Math.round(notas.reduce((a, b) => a + b, 0) / notas.length));
  }
  return Math.round(mediasSemanais.reduce((a, b) => a + b, 0) / mediasSemanais.length);
}
