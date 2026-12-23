import { KANBAN_IDS } from '@/lib/constants/kanban-ids';

/** Seções do modal do card que um funil pode ocultar. Só visual: os dados continuam no banco. */
export type SecaoModalCard =
  | 'cronologia'
  | 'franqueado'
  | 'novoNegocio'
  | 'simulacoesImob'
  | 'dadosEmpresas'
  | 'preObra'
  | 'credito'
  | 'calculadora'
  | 'relacionamentos'
  | 'tags'
  | 'comentarios'
  | 'checklistLivre'
  | 'responsavelDaFase'
  | 'formularios'
  | 'corretores'
  | 'gerarLink';

const SECOES_OCULTAS_MODELO_VIRTUAL: ReadonlySet<SecaoModalCard> = new Set([
  'cronologia',
  'franqueado',
  'novoNegocio',
  'simulacoesImob',
  'dadosEmpresas',
  'preObra',
  'credito',
  'calculadora',
  'relacionamentos',
  'tags',
  'comentarios',
  'checklistLivre',
  'responsavelDaFase',
  'formularios',
  'corretores',
  'gerarLink',
]);

/**
 * Funil Permuteiro – Terrenos: o card é um terreno, com a seção própria "Dados do terreno".
 * Saem os painéis que falam de franqueado dono do card, obra, crédito e simulações de casa.
 */
const SECOES_OCULTAS_PERMUTEIRO: ReadonlySet<SecaoModalCard> = new Set([
  'franqueado',
  'novoNegocio',
  'simulacoesImob',
  'dadosEmpresas',
  'preObra',
  'credito',
  'calculadora',
  'corretores',
  'gerarLink',
]);

const SECOES_OCULTAS_POR_KANBAN: Readonly<Record<string, ReadonlySet<SecaoModalCard>>> = {
  [KANBAN_IDS.HDM_MODELO_VIRTUAL]: SECOES_OCULTAS_MODELO_VIRTUAL,
  [KANBAN_IDS.PERMUTEIRO]: SECOES_OCULTAS_PERMUTEIRO,
};

/** True quando o funil do card não deve mostrar esta seção no modal. */
export function kanbanOcultaSecaoModal(
  kanbanId: string | null | undefined,
  secao: SecaoModalCard,
): boolean {
  const kid = String(kanbanId ?? '').trim();
  return SECOES_OCULTAS_POR_KANBAN[kid]?.has(secao) ?? false;
}
