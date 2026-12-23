import { normalizeAccessRole, type AccessRole } from '@/lib/authz';
import { isFunilPath } from '@/lib/funil-paths';
import { PRE_BATALHA_PUBLIC_LEITURA_PATH } from '@/lib/pre-batalha-secoes';

/**
 * Rotas permitidas ao papel `team` (matriz: Rede, Comunidade, Novos Negócios + dashboard/tarefas, Perfil, Sirene).
 * Demais seções (Steps, Catálogo, Crédito interno, etc.) ficam só para `admin`.
 */
export const TEAM_ALLOWED_PATH_PREFIXES: readonly string[] = [
  '/hub-funis',
  '/dashboard',
  '/rede-franqueados',
  '/corretores',
  '/comunidade',
  '/treinamento-bca',
  '/pre-batalha',
  '/repositorio',
  '/painel-novos-negocios',
  '/portfolio',
  '/funil-acoplamento',
  '/funil-juridico',
  '/funil-moni-capital',
  '/funil-funding',
  '/funil-produto',
  '/funil-modelo-virtual',
  '/funil-homologacoes',
  '/funil-projeto-legal',
  '/projetos-locais',
  '/projetos-legais',
  '/funil-projetos-locais',
  '/operacoes',
  '/funil-stepone',
  '/loteadores',
  '/funil-moni-inc',
  '/dashboard-novos-negocios',
  '/perfil',
  '/alertas',
  '/sirene',
  '/formularios',
  '/apresentacoes',
  '/universidade',
  '/admin/universidade',
  '/ajuda',
  '/carometro',
  '/marketing',
  '/manutencoes',
  '/venda-casas-loteadores',
  '/venda-casas-franks',
  '/funil-motor01',
  '/funil-showroom',
  '/funil-imob',
  '/funil-permuteiro',
] as const;

export function isTeamAllowedPath(pathname: string): boolean {
  if (pathname === '/') return true;
  if (isFunilPath(pathname)) return true;
  return TEAM_ALLOWED_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/**
 * Rotas do franqueado: portal + funis de Novos Negócios (RLS limita cards/processos ao próprio usuário).
 * Fora daqui: Rede/Comunidade/Sirene matriz, Contabilidade/Crédito e demais `ADMIN_ONLY_PATH_PREFIXES`.
 */
export const FRANK_ALLOWED_PATH_PREFIXES: readonly string[] = [
  '/hub-funis',
  '/dashboard',
  '/portal-frank',
  '/treinamento-bca',
  '/pre-batalha',
  '/painel-novos-negocios',
  '/portfolio',
  '/operacoes',
  '/funil-acoplamento',
  '/funil-stepone',
  '/loteadores',
  '/funil-moni-inc',
  '/dashboard-novos-negocios',
  '/perfil',
  '/universidade',
  '/ajuda',
  '/casa0',
  '/casa1',
  '/minhas-empresas',
  '/alertas',
] as const;

/**
 * Fora da matriz Frank: bloqueia estes caminhos mesmo que coincidam com regra ampla; middleware redireciona a frank/franqueado para /portal-frank.
 */
/** Rotas fora do escopo Frank (não inclui funis — ver `isFunilPath`). */
export const FRANK_FORBIDDEN_PATH_PREFIXES: readonly string[] = [
  '/meus-processos',
  '/iniciar-processo',
  '/pre-obra',
  '/saude-unidade',
  '/unidade-franquia',
  '/catalogo-produtos-moni',
  '/obra-ways',
  '/funil-juridico',
] as const;

/** Detalhe de uma linha da rede (`/rede-franqueados/:id`): a página restringe à própria franquia. */
export function isFrankRedeFranqueadoDetalhePath(pathname: string): boolean {
  return /^\/rede-franqueados\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(\/|$|\?)/i.test(
    pathname,
  );
}

export function isFrankAllowedPath(pathname: string): boolean {
  if (FRANK_FORBIDDEN_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) {
    return false;
  }
  if (isFunilPath(pathname)) return true;
  if (FRANK_ALLOWED_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return true;
  if (isFrankRedeFranqueadoDetalhePath(pathname)) return true;
  return false;
}

/**
 * Matriz de rotas exclusivas de administrador.
 * O papel `team` não acessa — nem por URL direta (middleware). Franqueado (`frank`) usa `/portal-frank/*`
 * e os prefixos em `FRANK_ALLOWED_PATH_PREFIXES` (funis novos negócios + dashboard + perfil).
 */
export const ADMIN_ONLY_PATH_PREFIXES: readonly string[] = [
  '/admin',
  '/financeiro',
  '/juridico',
  '/processo-seletivo-candidatos',
  '/credito-terreno',
  '/credito-checklist',
  '/credito-obra',
  '/credito-abertura-conta',
  '/due-diligence-frank',
  '/due-diligence-empresas',
] as const;

export function isAdminOnlyPath(pathname: string): boolean {
  if (pathname === '/admin/universidade' || pathname.startsWith('/admin/universidade/')) {
    return false;
  }
  return ADMIN_ONLY_PATH_PREFIXES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

/** Link público compartilhável do manual BCA (modo leitura, sem Hub). */
export const BCA_PUBLIC_LEITURA_PATH = '/treinamento-bca/leitura' as const;

/** Página pública do manual BCA — sem sidebar, header ou dados do Hub Fly. */
export function isBcaPublicLeituraPagePath(pathname: string): boolean {
  return pathname === BCA_PUBLIC_LEITURA_PATH || pathname.startsWith(`${BCA_PUBLIC_LEITURA_PATH}/`);
}

/** Página pública do guia Pré Batalha — sem sidebar, header ou dados do Hub Fly. */
export function isPreBatalhaPublicLeituraPagePath(pathname: string): boolean {
  return (
    pathname === PRE_BATALHA_PUBLIC_LEITURA_PATH ||
    pathname.startsWith(`${PRE_BATALHA_PUBLIC_LEITURA_PATH}/`)
  );
}

/** Páginas públicas de guias em modo leitura (sem Hub). */
export function isPublicGuiaLeituraPagePath(pathname: string): boolean {
  return isBcaPublicLeituraPagePath(pathname) || isPreBatalhaPublicLeituraPagePath(pathname);
}

export function isCalculadoraPublicLeituraPath(pathname: string): boolean {
  return /^\/calculadora\/[^/]+\/leitura\/?$/.test(pathname);
}

/** Página pública do corretor — QR /simulador/[token], sem login. */
export function isSimuladorPublicoPath(pathname: string): boolean {
  return pathname === '/simulador' || pathname.startsWith('/simulador/');
}

/** Jornada pública do empreendimento. Abre logado ou não; não cai na Rede. */
export function isEmpreendimentoPublicoPath(pathname: string): boolean {
  return pathname === '/empreendimento' || pathname.startsWith('/empreendimento/');
}

/**
 * Conteúdo do portal acessível sem login: guias em leitura + iframe do embed + calculadora pública.
 */
export function isBcaPublicLeituraAccessPath(pathname: string): boolean {
  if (isPublicGuiaLeituraPagePath(pathname)) return true;
  if (isCalculadoraPublicLeituraPath(pathname)) return true;
  if (isSimuladorPublicoPath(pathname)) return true;
  return pathname === '/embed' || pathname.startsWith('/embed/');
}

/** Login, convite e recuperação de senha (não é navegação no portal). */
export function isAuthFlowAccessPath(pathname: string): boolean {
  return (
    pathname === '/login' ||
    pathname === '/aceitar-convite' ||
    pathname === '/esqueci-senha' ||
    pathname === '/redefinir-senha'
  );
}

const HUB_HOME_PATH = '/hub-funis';

function normalizeInternalPathname(raw: string): string {
  const noHash = String(raw ?? '').trim().split('#')[0] ?? '';
  const noQuery = noHash.split('?')[0] ?? noHash;
  const lower = noQuery.toLowerCase();
  if (lower.length > 1 && lower.endsWith('/')) return lower.slice(0, -1);
  return lower;
}

/** Páginas públicas de leitura — nunca usar como destino após login. */
function isPublicLeituraPostLoginPath(pathname: string): boolean {
  if (isBcaPublicLeituraAccessPath(pathname)) return true;
  if (pathname === '/carta-fianca/leitura' || pathname.startsWith('/carta-fianca/leitura/')) return true;
  if (pathname === '/moni-capital/leitura' || pathname.startsWith('/moni-capital/leitura/')) return true;
  return false;
}

/** `next` pós-login: só caminhos internos do Hub; nunca a página pública de leitura. */
export function isSafePostLoginNextPath(raw: string | null | undefined): boolean {
  const path = String(raw ?? '').trim();
  if (!path.startsWith('/') || path.startsWith('//')) return false;
  const pathname = normalizeInternalPathname(path);
  if (!pathname.startsWith('/') || pathname.startsWith('//')) return false;
  if (isPublicLeituraPostLoginPath(pathname)) return false;
  if (isAuthFlowAccessPath(pathname)) return false;
  if (isPortalFrankAuthAccessPath(pathname)) return false;
  return true;
}

export function defaultHubHomeForRole(role: AccessRole): string {
  if (role === 'frank') return '/portal-frank';
  if (role === 'admin' || role === 'team') return HUB_HOME_PATH;
  return '/rede-franqueados';
}

/** Destino após login/cadastro no Hub — nunca `/treinamento-bca/leitura`. */
export function resolvePostLoginPath(role: AccessRole, nextPath?: string | null): string {
  if (role === 'pending') return '/login?status=pending';
  if (role === 'blocked') return '/login?status=blocked';
  if (isSafePostLoginNextPath(nextPath)) return String(nextPath).trim();
  return defaultHubHomeForRole(role);
}

export function isPortalFrankAuthAccessPath(pathname: string): boolean {
  return (
    pathname === '/portal-frank/login' ||
    pathname.startsWith('/portal-frank/login/') ||
    pathname === '/portal-frank/cadastro' ||
    pathname.startsWith('/portal-frank/cadastro/')
  );
}

/** Links externos com token (candidato, formulários) — fora do escopo BCA, mas sem sessão. */
export function isExternalTokenAccessPath(pathname: string): boolean {
  return (
    pathname.startsWith('/f/') ||
    pathname.startsWith('/api/formularios/') ||
    pathname.startsWith('/formulario-candidato/') ||
    pathname.startsWith('/formulario-corretor/') ||
    pathname.startsWith('/loteador/') ||
    pathname.startsWith('/cadastro/corretor') ||
    pathname.startsWith('/public/forms/') ||
    pathname.startsWith('/api/public/') ||
    pathname.startsWith('/api/candidato/') ||
    pathname === '/api/accept-invite' ||
    pathname.startsWith('/api/webhooks/') ||
    pathname === '/rsvp' ||
    pathname.startsWith('/rsvp/')
  );
}

/** Central de Ajuda pública, sem login. */
export function isAjudaPublicaPath(pathname: string): boolean {
  return pathname === '/ajuda' || pathname.startsWith('/ajuda/');
}

/** Sem sessão Supabase: só BCA público, auth, portal Frank (login) e links tokenizados. */
export function isAnonymousAllowedPath(pathname: string): boolean {
  return (
    isBcaPublicLeituraAccessPath(pathname) ||
    isAuthFlowAccessPath(pathname) ||
    isPortalFrankAuthAccessPath(pathname) ||
    isExternalTokenAccessPath(pathname) ||
    isEmpreendimentoPublicoPath(pathname) ||
    isAjudaPublicaPath(pathname)
  );
}

/** Considera legados: consultor/supervisor contam como admin. */
export function roleMayAccessPath(pathname: string, role: string | null | undefined): boolean {
  const r: AccessRole = normalizeAccessRole(role);
  if (r === 'pending') return isBcaPublicLeituraAccessPath(pathname);
  if (r === 'admin') return true;
  if (r === 'team') return isTeamAllowedPath(pathname);
  if (r === 'frank') return isFrankAllowedPath(pathname);
  return false;
}