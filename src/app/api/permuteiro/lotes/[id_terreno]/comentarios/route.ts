import {
  PermuteiroApiErro,
  comApiPermuteiro,
  erroDoBanco,
  idTerrenoDoCaminho,
  lerCorpoJson,
} from '@/lib/permuteiro/permuteiro-api';
import { buscarLotePorIdTerreno, urlDoCardPermuteiro } from '@/lib/permuteiro/permuteiro-api-dados';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const TAMANHO_MAXIMO = 10_000;

/** Texto puro → conteúdo do comentário (sem HTML de quem chamou; quebras de linha preservadas). */
function textoParaConteudo(texto: string): string {
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\r\n?/g, '\n')
    .replace(/\n/g, '<br>');
}

/**
 * POST /api/permuteiro/lotes/{id_terreno}/comentarios — acrescenta um comentário no card.
 * Corpo: { "texto": "..." }. O comentário aparece na tela como "<usuário da API> (via API)".
 */
export async function POST(req: Request, { params }: { params: { id_terreno: string } }) {
  return comApiPermuteiro(
    req,
    '/api/permuteiro/lotes/{id_terreno}/comentarios',
    async ({ admin, usuarioApi }) => {
      const idTerreno = idTerrenoDoCaminho(params.id_terreno);
      const corpo = await lerCorpoJson(req);
      const bruto = corpo.texto ?? corpo.comentario ?? corpo.conteudo;
      if (typeof bruto !== 'string' || !bruto.trim()) {
        throw new PermuteiroApiErro(422, 'dados_invalidos', 'Informe o campo "texto" com o comentário.');
      }
      const texto = bruto.trim();
      if (texto.length > TAMANHO_MAXIMO) {
        throw new PermuteiroApiErro(422, 'dados_invalidos', `O comentário passa de ${TAMANHO_MAXIMO} caracteres.`);
      }

      const lote = await buscarLotePorIdTerreno(admin, idTerreno);
      const usuario = await usuarioApi();
      const { data: card } = await admin.from('kanban_cards').select('fase_id').eq('id', lote.card_id).maybeSingle();

      const { data, error } = await admin
        .from('kanban_card_comentarios')
        .insert({
          card_id: lote.card_id,
          fase_id: (card as { fase_id?: string | null } | null)?.fase_id ?? null,
          autor_id: usuario.id,
          autor_nome: `${usuario.nome} (via API)`,
          conteudo: textoParaConteudo(texto),
        })
        .select('id, created_at')
        .maybeSingle();
      if (error) throw erroDoBanco(error);
      const c = (data ?? {}) as { id?: string; created_at?: string };

      return {
        status: 201,
        body: {
          comentario_id: c.id ?? null,
          criado_em: c.created_at ?? null,
          id_terreno: idTerreno,
          card_id: lote.card_id,
          url: urlDoCardPermuteiro(lote.card_id),
        },
        idTerreno,
        detalhe: { caracteres: texto.length },
      };
    },
  );
}
