import { KANBAN_IDS } from '@/lib/constants/kanban-ids';
import { aplicarResponsavelFasePadraoAoCard } from '@/lib/kanban/responsavel-fase-checklist';
import { isPermuteiroCanal } from '@/lib/permuteiro/permuteiro';
import {
  PermuteiroApiErro,
  comApiPermuteiro,
  erroDoBanco,
  lerCorpoJson,
  numeroDaQuery,
  paginacao,
} from '@/lib/permuteiro/permuteiro-api';
import {
  buscarDuplicadosApi,
  resolverCidadeApi,
  urlDoCardPermuteiro,
} from '@/lib/permuteiro/permuteiro-api-dados';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const ENDPOINT = '/api/permuteiro/lotes';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function invalido(mensagem: string): PermuteiroApiErro {
  return new PermuteiroApiErro(422, 'dados_invalidos', mensagem);
}

function textoOpcional(corpo: Record<string, unknown>, chave: string, max: number): string | null {
  const v = corpo[chave];
  if (v == null) return null;
  if (typeof v !== 'string' && typeof v !== 'number') throw invalido(`O campo "${chave}" deve ser texto.`);
  const s = String(v).trim();
  if (s.length > max) throw invalido(`O campo "${chave}" passa de ${max} caracteres.`);
  return s || null;
}

function numeroOpcional(corpo: Record<string, unknown>, chave: string): number | null {
  const v = corpo[chave];
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : typeof v === 'string' ? Number(v.trim()) : NaN;
  if (!Number.isFinite(n)) throw invalido(`O campo "${chave}" deve ser um número.`);
  return n;
}

function inteiroOpcional(corpo: Record<string, unknown>, chave: string): number | null {
  const n = numeroOpcional(corpo, chave);
  if (n == null) return null;
  if (!Number.isInteger(n) || n <= 0) throw invalido(`O campo "${chave}" deve ser um número inteiro positivo.`);
  return n;
}

function listaDeTextos(corpo: Record<string, unknown>, chave: string): string[] {
  const v = corpo[chave];
  if (v == null) return [];
  if (!Array.isArray(v) || v.some((x) => typeof x !== 'string')) {
    throw invalido(`O campo "${chave}" deve ser uma lista de textos.`);
  }
  if (v.length > 50) throw invalido(`O campo "${chave}" aceita no máximo 50 itens.`);
  return [...new Set((v as string[]).map((x) => x.trim()).filter(Boolean))];
}

/**
 * POST /api/permuteiro/lotes — cria o card do terreno.
 * 201 criado · 200 se o `id_origem` já existia · 422 dado inválido · 401 sem chave.
 * Card incompleto (tudo menos lat/lng) nasce em "Falta de informação".
 */
export async function POST(req: Request) {
  return comApiPermuteiro(req, ENDPOINT, async ({ admin, usuarioApi }) => {
    const corpo = await lerCorpoJson(req);

    const lat = numeroOpcional(corpo, 'lat');
    const lng = numeroOpcional(corpo, 'lng');
    if (lat == null || lng == null) throw invalido('Os campos "lat" e "lng" são obrigatórios.');

    const canal = textoOpcional(corpo, 'canal', 40);
    if (canal && !isPermuteiroCanal(canal)) {
      throw invalido('Canal inválido. Use: franqueado, corretor_imobiliaria, prospeccao_moni ou direto_dono.');
    }
    const driveUrl = textoOpcional(corpo, 'drive_url', 500);
    if (driveUrl && !/^https:\/\/\S+$/i.test(driveUrl)) throw invalido('O campo "drive_url" deve começar com https://');
    const condominioId = textoOpcional(corpo, 'condominio_id', 36);
    if (condominioId && !UUID_RE.test(condominioId)) throw invalido('O campo "condominio_id" é inválido.');
    const franqueadosIds = listaDeTextos(corpo, 'franqueados_ids');
    if (franqueadosIds.some((f) => !UUID_RE.test(f))) throw invalido('O campo "franqueados_ids" tem um id inválido.');
    const idOrigem = textoOpcional(corpo, 'id_origem', 200);

    const dados = {
      uf: textoOpcional(corpo, 'uf', 2),
      cidade: textoOpcional(corpo, 'cidade', 120),
      codigo_ibge: inteiroOpcional(corpo, 'codigo_ibge'),
      condominio: textoOpcional(corpo, 'condominio', 160) ?? textoOpcional(corpo, 'condominio_nome', 160),
      condominio_id: condominioId,
      quadra_lote: textoOpcional(corpo, 'quadra_lote', 80),
      lat,
      lng,
      area_m2: numeroOpcional(corpo, 'area_m2'),
      valor_pedido: numeroOpcional(corpo, 'valor_pedido'),
      observacoes: textoOpcional(corpo, 'observacoes', 4000),
      drive_url: driveUrl,
      canal,
      pipedrive_org_id: inteiroOpcional(corpo, 'pipedrive_org_id'),
      pipedrive_org_nome: textoOpcional(corpo, 'pipedrive_org_nome', 200),
      pipedrive_person_id: inteiroOpcional(corpo, 'pipedrive_person_id'),
      pipedrive_person_nome: textoOpcional(corpo, 'pipedrive_person_nome', 200),
      franqueados: listaDeTextos(corpo, 'franqueados'),
      franqueados_ids: franqueadosIds,
      id_origem: idOrigem,
    };

    const usuario = await usuarioApi();
    const { data, error } = await admin.rpc('permuteiro_criar_lote', {
      p_dados: dados,
      p_usuario_id: usuario.id,
      p_origem: 'api',
    });
    if (error) throw erroDoBanco(error);

    const r = (data ?? {}) as {
      ja_existia?: boolean;
      card_id?: string;
      id_terreno?: number;
      titulo?: string;
      fase?: string;
      fase_slug?: string;
      faltas?: string[];
      condominio_criado?: boolean;
    };
    if (!r.card_id || r.id_terreno == null) {
      throw new PermuteiroApiErro(500, 'erro_interno', 'O card não foi criado.');
    }
    const jaExistia = r.ja_existia === true;

    const { data: lote } = await admin
      .from('permuteiro_lotes')
      .select('lat, lng, condominio_id, quadra_lote')
      .eq('card_id', r.card_id)
      .maybeSingle();
    const l = (lote ?? {}) as { lat?: number; lng?: number; condominio_id?: string | null; quadra_lote?: string | null };

    if (!jaExistia) {
      try {
        const { data: card } = await admin.from('kanban_cards').select('fase_id').eq('id', r.card_id).maybeSingle();
        const faseId = String((card as { fase_id?: string } | null)?.fase_id ?? '');
        if (faseId) {
          await aplicarResponsavelFasePadraoAoCard(admin, r.card_id, faseId, KANBAN_IDS.PERMUTEIRO, usuario.id);
        }
      } catch {
        /* responsável padrão é conveniência; o card já existe */
      }
    }

    const possiveisDuplicados = await buscarDuplicadosApi(admin, {
      lat: l.lat ?? lat,
      lng: l.lng ?? lng,
      condominioId: l.condominio_id ?? null,
      quadraLote: l.quadra_lote ?? null,
      excluirCardId: r.card_id,
    });

    return {
      status: jaExistia ? 200 : 201,
      body: {
        id_terreno: r.id_terreno,
        card_id: r.card_id,
        titulo: r.titulo ?? null,
        fase: r.fase ?? null,
        fase_slug: r.fase_slug ?? null,
        faltas: r.faltas ?? [],
        url: urlDoCardPermuteiro(r.card_id),
        condominio_criado: r.condominio_criado === true,
        ja_existia: jaExistia,
        possiveis_duplicados: possiveisDuplicados,
      },
      idTerreno: r.id_terreno,
      idOrigem,
      detalhe: {
        ja_existia: jaExistia,
        fase: r.fase_slug ?? null,
        condominio_criado: r.condominio_criado === true,
        possiveis_duplicados: possiveisDuplicados.length,
      },
    };
  });
}

/**
 * GET /api/permuteiro/lotes — leitura para o mapa e relatórios (uma linha por terreno).
 * Filtros: status (ativo|perdido|ganho), fase (slug), uf, cidade ("Campinas, SP"), codigo_ibge,
 * condominio_id, id_grupo, canal, atualizado_desde (ISO), bbox (lng_min,lat_min,lng_max,lat_max).
 * Paginação: limite (padrão 500, máx. 1000) e pagina.
 */
export async function GET(req: Request) {
  return comApiPermuteiro(req, ENDPOINT, async ({ admin, url }) => {
    const q = url.searchParams;
    const { limite, pagina, de, ate } = paginacao(url);

    let consulta = admin.from('vw_permuteiro_lotes').select('*', { count: 'exact' });

    const status = q.get('status')?.trim();
    if (status) {
      if (!['ativo', 'perdido', 'ganho'].includes(status)) {
        throw new PermuteiroApiErro(400, 'filtro_invalido', 'status deve ser ativo, perdido ou ganho.');
      }
      consulta = consulta.eq('status', status);
    }
    const fase = q.get('fase')?.trim();
    if (fase) consulta = consulta.eq('fase_slug', fase);
    const uf = q.get('uf')?.trim().toUpperCase();
    if (uf) consulta = consulta.eq('uf', uf);
    const cidade = q.get('cidade')?.trim();
    if (cidade) consulta = consulta.eq('codigo_ibge', await resolverCidadeApi(admin, cidade));
    const codigoIbge = numeroDaQuery(q.get('codigo_ibge'));
    if (codigoIbge != null) consulta = consulta.eq('codigo_ibge', Math.trunc(codigoIbge));
    const condominioId = q.get('condominio_id')?.trim();
    if (condominioId) {
      if (!UUID_RE.test(condominioId)) throw new PermuteiroApiErro(400, 'filtro_invalido', 'condominio_id inválido.');
      consulta = consulta.eq('condominio_id', condominioId);
    }
    const idGrupo = numeroDaQuery(q.get('id_grupo'));
    if (idGrupo != null) consulta = consulta.eq('id_grupo', Math.trunc(idGrupo));
    const canal = q.get('canal')?.trim();
    if (canal) consulta = consulta.eq('canal', canal);
    const desde = q.get('atualizado_desde')?.trim();
    if (desde) {
      const d = new Date(desde);
      if (Number.isNaN(d.getTime())) {
        throw new PermuteiroApiErro(400, 'filtro_invalido', 'atualizado_desde deve ser uma data ISO.');
      }
      consulta = consulta.gte('atualizado_em', d.toISOString());
    }
    const bbox = q.get('bbox')?.trim();
    if (bbox) {
      const p = bbox.split(',').map((x) => Number(x.trim()));
      if (p.length !== 4 || p.some((x) => !Number.isFinite(x))) {
        throw new PermuteiroApiErro(400, 'filtro_invalido', 'bbox deve ser lng_min,lat_min,lng_max,lat_max.');
      }
      consulta = consulta.gte('lng', p[0]).gte('lat', p[1]).lte('lng', p[2]).lte('lat', p[3]);
    }

    const { data, error, count } = await consulta.order('id_terreno', { ascending: true }).range(de, ate);
    if (error) throw erroDoBanco(error);

    const lotes = ((data ?? []) as Record<string, unknown>[]).map((l) => ({
      ...l,
      url: urlDoCardPermuteiro(String(l.card_id)),
    }));
    return {
      status: 200,
      body: { total: count ?? lotes.length, pagina, limite, lotes },
      detalhe: { linhas: lotes.length },
    };
  });
}
