/**
 * Gestores das metas do Boné Day (Plano Boné Day e TO DO & Planning / Minhas Metas).
 *
 * Etapa 1: a regra vale só nas telas. A lista fica aqui no código; a trava no banco
 * e a lista em tabela ficam para a etapa 2 (a combinar com a Ingrid).
 *
 * Indicadores, Agenda Macro, Gantt e Comportamentos e Atividades não usam esta regra.
 */

/** profiles.id de quem pode abrir e gerir Meta Mãe e Meta Filha. */
const GESTORES_METAS_IDS: readonly string[] = [
  '2e69cb6d-8a06-4eed-bcbe-118e7883d8ac', // Fernanda Lobão
  '61f38c03-9e86-47c8-95fa-5cb64e371674', // Ingrid Hora
  '4f550de4-fb65-470c-aa00-9e59b62b3db7', // Danilo Nyitray
  'a1829c34-d00d-484d-9bac-24797cd20678', // Neil Hirano
  '4c57425e-79ef-44f9-a84e-1d47c1e618fa', // Murillo Morale
];

/**
 * No banco DEV, Danilo e Fernanda entram com um login de id diferente do de PROD.
 * Estes ids só valem quando o sistema aponta para o banco DEV; em PROD são ignorados.
 */
const GESTORES_METAS_IDS_SO_DEV: readonly string[] = [
  '23003ec1-b64f-47cc-baed-62c4c58035cb', // Danilo Nyitray (login DEV)
  '9ff81ba4-76fa-445d-bb39-6ac672b88f70', // Fernanda Lobão (login DEV)
];

const APONTA_PARA_DEV = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').includes('bgaadvfucnrkpimaszjv');

const GESTORES_ATIVOS: ReadonlySet<string> = new Set([
  ...GESTORES_METAS_IDS,
  ...(APONTA_PARA_DEV ? GESTORES_METAS_IDS_SO_DEV : []),
]);

/** Primeiro mês (YYYY-MM) em que a regra nova completa vale. */
export const MES_INICIO_REGRA_NOVA_METAS = '2027-01';

/** O usuário logado é gestor das metas do Boné Day? */
export function isGestorMetas(profileId: string | null | undefined): boolean {
  return Boolean(profileId) && GESTORES_ATIVOS.has(profileId as string);
}

/**
 * Metas de jan/2027 em diante seguem a regra nova completa: só gestor edita, arquiva,
 * reabre e define prazos; o usuário só conclui, comenta e registra blocker.
 * Meses anteriores seguem a regra antiga, exceto abrir meta e assumir (ver telas).
 */
export function regraNovaMetas(mes: string | null | undefined): boolean {
  return Boolean(mes) && (mes as string) >= MES_INICIO_REGRA_NOVA_METAS;
}
