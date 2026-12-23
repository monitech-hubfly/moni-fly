/**
 * Kanban **Funil Permuteiro – Terrenos** (`kanbans.nome`) — IMOB.
 * Compra de terrenos para os franqueados, da indicação do lote até a opção assinada.
 * Esteira: Novas indicações → Falta de informação → Triagem → Primeiro contato → Proposta enviada →
 * Negociação → Aceite da proposta → Checkpoint com o franqueado → Opção de compra e venda →
 * Opção assinada (ganho).
 * Só o time interno vê (middleware + RLS). Dados do terreno em `permuteiro_lotes` (migration 705).
 */
import { renderKanbanDatabasePage } from '@/components/kanban-shared/renderKanbanDatabasePage';
import { requireFunisInternosNegocioAccess } from '@/lib/guards/kanban-funil-access';
import { PERMUTEIRO_BASE_PATH, PERMUTEIRO_KANBAN_NOME } from '@/lib/permuteiro/permuteiro';

export const dynamic = 'force-dynamic';

export default async function FunilPermuteiroPage({
  searchParams,
}: {
  searchParams: { [key: string]: string | string[] | undefined };
}) {
  await requireFunisInternosNegocioAccess();

  return renderKanbanDatabasePage(searchParams, {
    kanbanNomeDb: PERMUTEIRO_KANBAN_NOME,
    kanbanNomeDisplay: PERMUTEIRO_KANBAN_NOME,
    basePath: PERMUTEIRO_BASE_PATH,
    pageTitle: 'Permuteiro – Terrenos',
    tabsVariant: 'portfolio',
    columnAccent: 'var(--moni-kanban-corretores)',
    novoCardApenasStaff: true,
  });
}
