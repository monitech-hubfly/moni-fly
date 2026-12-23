import { createHash, timingSafeEqual } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { resolveSupabaseServiceRoleKey } from '@/lib/supabase/admin';

/**
 * Base da API do Funil Permuteiro – Terrenos (`/api/permuteiro/*`).
 *
 * - Autenticação: header `X-API-Key`, comparado em tempo constante com `PERMUTEIRO_API_KEY`.
 *   A chave nunca é gravada em log nem devolvida em resposta.
 * - Limite: 60 chamadas por minuto (contadas em `permuteiro_api_log`, vale entre instâncias).
 * - Registro: cada chamada grava data, método, endpoint e resultado em `permuteiro_api_log`.
 * - Banco: service role, sempre restrito às tabelas e visões do Permuteiro.
 *
 * Variáveis de ambiente:
 *   PERMUTEIRO_API_KEY         chave do integrador (mínimo 32 caracteres)
 *   PERMUTEIRO_API_USER_EMAIL  usuário que assina os cards e comentários da API
 *   PIPEDRIVE_BASE_URL         https://<conta>.pipedrive.com (só para os links na tela)
 */

export const PERMUTEIRO_API_LIMITE_POR_MINUTO = 60;
const CHAVE_TAMANHO_MINIMO = 32;
const EMAIL_USUARIO_API_PADRAO = 'vinicius.melo@moni.casa';
/** Chamadas sem chave válida: registra só as primeiras de cada minuto (evita encher o log). */
const MAX_LOG_NAO_AUTORIZADO_POR_MINUTO = 20;

/**
 * Cliente service role da API, sempre lendo direto do banco.
 * O Next guarda em cache as chamadas `fetch` feitas em rotas (inclusive as do Supabase); numa API
 * isso devolveria lista de terrenos e busca de duplicados desatualizadas. Aqui o cache fica desligado.
 */
function criarClienteApi() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!url) throw new Error('NEXT_PUBLIC_SUPABASE_URL não está definida');
  return createClient(url, resolveSupabaseServiceRoleKey(), {
    auth: { autoRefreshToken: false, persistSession: false },
    global: {
      fetch: (input: RequestInfo | URL, init?: RequestInit) => fetch(input, { ...init, cache: 'no-store' }),
    },
  });
}

export type PermuteiroAdmin = ReturnType<typeof criarClienteApi>;

export type PermuteiroApiUsuario = { id: string; nome: string };

export type PermuteiroApiResultado = {
  status: number;
  body: unknown;
  /** Para o registro da chamada. */
  idTerreno?: number | null;
  idOrigem?: string | null;
  detalhe?: Record<string, unknown> | null;
  headers?: Record<string, string>;
};

export type PermuteiroApiContexto = {
  req: Request;
  url: URL;
  admin: PermuteiroAdmin;
  /** Usuário que assina o que a API grava (resolvido sob demanda). */
  usuarioApi: () => Promise<PermuteiroApiUsuario>;
};

export class PermuteiroApiErro extends Error {
  constructor(
    public status: number,
    public codigo: string,
    mensagem: string,
    public extra?: Record<string, unknown>,
  ) {
    super(mensagem);
  }
}

export function erroApi(status: number, codigo: string, mensagem: string, extra?: Record<string, unknown>) {
  return { status, body: { erro: codigo, mensagem, ...(extra ?? {}) } } satisfies PermuteiroApiResultado;
}

function digest(valor: string): Buffer {
  return createHash('sha256').update(valor, 'utf8').digest();
}

/** Compara a chave recebida com a configurada sem vazar tempo (nem o tamanho). */
function chaveConfere(recebida: string | null): 'ok' | 'invalida' | 'nao_configurada' {
  const esperada = String(process.env.PERMUTEIRO_API_KEY ?? '').trim();
  if (esperada.length < CHAVE_TAMANHO_MINIMO) return 'nao_configurada';
  const informada = String(recebida ?? '').trim();
  const iguais = timingSafeEqual(digest(informada), digest(esperada));
  return iguais && informada.length > 0 ? 'ok' : 'invalida';
}

let janelaNaoAutorizado = { minuto: 0, total: 0 };
function podeRegistrarNaoAutorizado(): boolean {
  const minuto = Math.floor(Date.now() / 60_000);
  if (janelaNaoAutorizado.minuto !== minuto) janelaNaoAutorizado = { minuto, total: 0 };
  janelaNaoAutorizado.total += 1;
  return janelaNaoAutorizado.total <= MAX_LOG_NAO_AUTORIZADO_POR_MINUTO;
}

async function registrar(
  admin: PermuteiroAdmin | null,
  dados: {
    metodo: string;
    endpoint: string;
    status: number;
    idTerreno?: number | null;
    idOrigem?: string | null;
    detalhe?: Record<string, unknown> | null;
  },
): Promise<void> {
  if (!admin) return;
  try {
    await admin.from('permuteiro_api_log').insert({
      metodo: dados.metodo,
      endpoint: dados.endpoint,
      status: dados.status,
      id_terreno: dados.idTerreno ?? null,
      id_origem: dados.idOrigem ? String(dados.idOrigem).slice(0, 200) : null,
      detalhe: dados.detalhe ?? null,
    });
  } catch {
    /* o registro nunca derruba a chamada */
  }
}

let usuarioApiCache: { email: string; usuario: PermuteiroApiUsuario } | null = null;

async function resolverUsuarioApi(admin: PermuteiroAdmin): Promise<PermuteiroApiUsuario> {
  const email = String(process.env.PERMUTEIRO_API_USER_EMAIL ?? '').trim().toLowerCase() || EMAIL_USUARIO_API_PADRAO;
  if (usuarioApiCache?.email === email) return usuarioApiCache.usuario;
  const { data } = await admin
    .from('profiles')
    .select('id, full_name, email, role')
    .ilike('email', email)
    .limit(1)
    .maybeSingle();
  const p = data as { id?: string; full_name?: string | null; email?: string | null; role?: string | null } | null;
  const role = String(p?.role ?? '').toLowerCase();
  if (!p?.id || !['admin', 'team', 'consultor', 'supervisor'].includes(role)) {
    throw new PermuteiroApiErro(
      503,
      'usuario_api_nao_configurado',
      'O usuário da API não está configurado neste ambiente (PERMUTEIRO_API_USER_EMAIL).',
    );
  }
  const usuario = { id: p.id, nome: String(p.full_name ?? '').trim() || String(p.email ?? email) };
  usuarioApiCache = { email, usuario };
  return usuario;
}

function responder(resultado: PermuteiroApiResultado): NextResponse {
  return NextResponse.json(resultado.body, {
    status: resultado.status,
    headers: { 'Cache-Control': 'no-store', ...(resultado.headers ?? {}) },
  });
}

/**
 * Envolve cada rota: chave → limite por minuto → handler → registro.
 * `endpoint` é o caminho "de catálogo" (ex.: `/api/permuteiro/lotes/{id_terreno}/comentarios`).
 */
export async function comApiPermuteiro(
  req: Request,
  endpoint: string,
  handler: (ctx: PermuteiroApiContexto) => Promise<PermuteiroApiResultado>,
): Promise<NextResponse> {
  const metodo = req.method.toUpperCase();
  let admin: PermuteiroAdmin | null = null;
  try {
    admin = criarClienteApi();
  } catch {
    admin = null;
  }

  const chave = chaveConfere(req.headers.get('x-api-key'));
  if (chave !== 'ok') {
    const resultado =
      chave === 'nao_configurada'
        ? erroApi(503, 'api_nao_configurada', 'A API do Permuteiro ainda não está configurada neste ambiente.')
        : erroApi(401, 'nao_autorizado', 'Chave de API ausente ou inválida (header X-API-Key).');
    if (podeRegistrarNaoAutorizado()) {
      await registrar(admin, { metodo, endpoint, status: resultado.status });
    }
    return responder(resultado);
  }

  if (!admin) {
    return responder(erroApi(503, 'banco_indisponivel', 'Banco de dados não configurado neste ambiente.'));
  }

  // Limite por minuto: conta as chamadas autenticadas já registradas (as barradas não contam).
  const desde = new Date(Date.now() - 60_000).toISOString();
  const { count } = await admin
    .from('permuteiro_api_log')
    .select('id', { count: 'exact', head: true })
    .gte('criado_em', desde)
    .not('status', 'in', '(401,429,503)');
  if ((count ?? 0) >= PERMUTEIRO_API_LIMITE_POR_MINUTO) {
    const resultado: PermuteiroApiResultado = {
      ...erroApi(
        429,
        'limite_excedido',
        `Limite de ${PERMUTEIRO_API_LIMITE_POR_MINUTO} chamadas por minuto. Tente de novo em instantes.`,
      ),
      headers: { 'Retry-After': '30' },
    };
    await registrar(admin, { metodo, endpoint, status: 429 });
    return responder(resultado);
  }

  const adminOk = admin;
  let resultado: PermuteiroApiResultado;
  try {
    resultado = await handler({
      req,
      url: new URL(req.url),
      admin: adminOk,
      usuarioApi: () => resolverUsuarioApi(adminOk),
    });
  } catch (e) {
    if (e instanceof PermuteiroApiErro) {
      resultado = { ...erroApi(e.status, e.codigo, e.message, e.extra), detalhe: { erro: e.codigo } };
    } else {
      console.error('[api/permuteiro] erro inesperado em', endpoint, e instanceof Error ? e.message : e);
      resultado = { ...erroApi(500, 'erro_interno', 'Erro inesperado. Tente de novo.'), detalhe: { erro: 'erro_interno' } };
    }
  }

  await registrar(adminOk, {
    metodo,
    endpoint,
    status: resultado.status,
    idTerreno: resultado.idTerreno,
    idOrigem: resultado.idOrigem,
    detalhe: resultado.detalhe,
  });
  return responder(resultado);
}

/** Corpo JSON do pedido. Corpo vazio, grande demais ou que não é um objeto → 400. */
export async function lerCorpoJson(req: Request, limiteBytes = 100_000): Promise<Record<string, unknown>> {
  let bruto = '';
  try {
    bruto = await req.text();
  } catch {
    throw new PermuteiroApiErro(400, 'corpo_invalido', 'Não foi possível ler o corpo do pedido.');
  }
  if (bruto.length > limiteBytes) throw new PermuteiroApiErro(413, 'corpo_grande', 'Corpo do pedido grande demais.');
  let json: unknown;
  try {
    json = JSON.parse(bruto);
  } catch {
    throw new PermuteiroApiErro(400, 'corpo_invalido', 'O corpo do pedido deve ser um JSON válido.');
  }
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new PermuteiroApiErro(400, 'corpo_invalido', 'O corpo do pedido deve ser um objeto JSON.');
  }
  return json as Record<string, unknown>;
}

/**
 * Erro do banco → resposta da API.
 * 22023 e P0001 são as validações de negócio das funções do Permuteiro (mensagem já em português).
 */
export function erroDoBanco(e: { code?: string; message?: string } | null | undefined): PermuteiroApiErro {
  const codigo = String(e?.code ?? '');
  const mensagem = String(e?.message ?? '').trim();
  if (codigo === '22023' || codigo === 'P0001') {
    return new PermuteiroApiErro(422, 'dados_invalidos', mensagem || 'Dados inválidos.');
  }
  if (codigo === '22P02' || codigo === '22003' || codigo === '23514') {
    return new PermuteiroApiErro(422, 'dados_invalidos', 'Um dos campos está em formato inválido.');
  }
  console.error('[api/permuteiro] erro do banco', codigo, mensagem);
  return new PermuteiroApiErro(500, 'erro_interno', 'Erro ao acessar o banco. Tente de novo.');
}

export function numeroDaQuery(valor: string | null): number | null {
  if (valor == null || valor.trim() === '') return null;
  const n = Number(valor.trim().replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

/** `limite` e `pagina` da query (padrão 500 por página, máximo 1000). */
export function paginacao(url: URL): { limite: number; de: number; ate: number; pagina: number } {
  const limite = Math.min(1000, Math.max(1, Math.trunc(numeroDaQuery(url.searchParams.get('limite')) ?? 500)));
  const pagina = Math.max(1, Math.trunc(numeroDaQuery(url.searchParams.get('pagina')) ?? 1));
  const de = (pagina - 1) * limite;
  return { limite, pagina, de, ate: de + limite - 1 };
}

export function idTerrenoDoCaminho(valor: string | undefined): number {
  const n = Number(String(valor ?? '').replace(/^#/, ''));
  if (!Number.isInteger(n) || n <= 0) {
    throw new PermuteiroApiErro(400, 'id_terreno_invalido', 'O ID do terreno deve ser um número inteiro positivo.');
  }
  return n;
}
