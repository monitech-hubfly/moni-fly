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
 * - Recorrente: última sexta-feira do mês.
 * - Atingível-projeto: data_fim, nunca depois da última sexta-feira do mês.
 * - Sem data_fim: última sexta-feira do mês.
 */
export function prazoMetaMae(
  tipo: string | null,
  dataFim: string | null,
  ano: number,
  mes: number, // 1-indexed
): string {
  const maximo = ultimaSextaUtilDoMesStr(ano, mes);
  if ((tipo ?? '').toLowerCase() === 'recorrente' || !dataFim) return maximo;
  const fim = String(dataFim).slice(0, 10);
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
  status: string;
  concluido?: boolean | null;
  concluido_em: string | null;
  ano: number;
  mes: number; // 1-indexed
  hoje?: Date;
}): AvaliacaoMetaMae {
  const prazo = prazoMetaMae(opts.tipo, opts.data_fim, opts.ano, opts.mes);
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
  status: string;
  concluido?: boolean | null;
  concluido_em: string | null;
  ano: number;
  mes: number; // 1-indexed
  hoje?: Date;
}): number {
  return avaliarMetaMae(opts).score;
}
