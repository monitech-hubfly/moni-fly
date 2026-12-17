/**
 * Quem pode abrir o Histórico do Boné Day (notas individuais, dia a dia).
 *
 * Fase de validação: só os perfis listados aqui. A rota /api/carometro/historico-bone-day
 * recusa os demais e a aba "Histórico" só aparece para quem está na lista.
 * Para abrir a mais pessoas, incluir o profiles.id (uuid) abaixo.
 */
const PERFIS_COM_ACESSO: ReadonlySet<string> = new Set([
  '4f550de4-fb65-470c-aa00-9e59b62b3db7', // Danilo Nyitray
]);

export function podeVerHistoricoBoneDay(profileId: string | null | undefined): boolean {
  return !!profileId && PERFIS_COM_ACESSO.has(profileId);
}
