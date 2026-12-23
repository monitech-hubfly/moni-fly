import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';
import { profileCacheRoleNeedsRefresh } from '@/lib/authz';
import { readFreshSessionUser } from '@/lib/supabase/session-from-cookies';
import { effectiveAccessRoleFromEmail } from '@/lib/seeded-staff-role';
import { seedEntryForEmail } from '@/lib/team-seed-signup';
import {
  defaultHubHomeForRole,
  isAdminOnlyPath,
  isAnonymousAllowedPath,
  isAuthFlowAccessPath,
  isSafePostLoginNextPath,
  isBcaPublicLeituraAccessPath,
  isCalculadoraPublicLeituraPath,
  isEmpreendimentoPublicoPath,
  isSimuladorPublicoPath,
  isAjudaPublicaPath,
  isExternalTokenAccessPath,
  isFrankAllowedPath,
  isTeamAllowedPath,
} from '@/lib/access-matrix';

/** Cookie de sessão Supabase — evita round-trip Auth em rotas públicas sem login. */
function hasSupabaseAuthCookie(request: NextRequest): boolean {
  return request.cookies.getAll().some((cookie) => cookie.name.includes('-auth-token'));
}

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  if (pathname === '/signup' || pathname.startsWith('/signup/')) {
    const url = new URL('/login', request.url);
    url.searchParams.set('tab', 'cadastro');
    return NextResponse.redirect(url);
  }

  if (
    isCalculadoraPublicLeituraPath(pathname) ||
    isSimuladorPublicoPath(pathname) ||
    isEmpreendimentoPublicoPath(pathname)
  ) {
    return NextResponse.next({ request });
  }

  // Rotas públicas sem cookie de sessão: não chama Supabase (reduz timeout no Edge).
  if (isAnonymousAllowedPath(pathname) && !hasSupabaseAuthCookie(request)) {
    return NextResponse.next({ request });
  }

  let response = NextResponse.next({ request });
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    return response;
  }

  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: { name: string; value: string; options?: Record<string, unknown> }[]) {
        cookiesToSet.forEach(({ name, value }) => {
          request.cookies.set(name, value);
        });
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options as Parameters<typeof response.cookies.set>[2]),
        );
      },
    },
  });

  // Sessão ainda válida: não espera o Auth. Renova só perto do vencimento.
  let user: { id: string; email?: string | null } | null = readFreshSessionUser(
    request.cookies.getAll(),
    supabaseUrl,
  );
  if (!user && hasSupabaseAuthCookie(request)) {
    const getUserWithTimeout = Promise.race([
      supabase.auth.getUser(),
      new Promise<{ data: { user: null } }>((resolve) =>
        setTimeout(() => resolve({ data: { user: null } }), 3000),
      ),
    ]);
    const { data } = await getUserWithTimeout;
    user = data.user;
  }

  // APIs: só renova cookies de sessão; autorização fica nos handlers / RLS.
  if (pathname.startsWith('/api')) {
    return response;
  }

  const isAuthPage = isAuthFlowAccessPath(pathname);
  const protectedPrefixes = [
    '/hub-funis',
    '/step-one',
    '/step-2',
    '/step-3',
    '/step-5',
    '/step-6',
    '/step-7',
    '/painel',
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
    '/funil-contratacoes',
    '/dashboard',
    '/operacoes',
    '/funil-stepone',
    '/funil-motor01',
    '/funil-showroom',
    '/funil-imob',
    '/funil-permuteiro',
    '/loteadores',
    '/funil-moni-inc',
    '/marketing',
    '/manutencoes',
    '/dashboard-novos-negocios',
    '/rede-franqueados',
    '/corretores',
    '/comunidade',
    '/repositorio',
    '/perfil',
    '/sirene',
    '/formularios',
    '/apresentacoes',
    '/universidade',
    '/casa0',
    '/casa1',
    '/admin/universidade',
  ];
  const matchesProtected = protectedPrefixes.some((p) => pathname.startsWith(p));
  const needsAuth = matchesProtected || isAdminOnlyPath(pathname);

  if (!user) {
    if (isAnonymousAllowedPath(pathname)) {
      return response;
    }
    const loginUrl = new URL('/login', request.url);
    const returnPath = `${pathname}${request.nextUrl.search}`;
    if (isSafePostLoginNextPath(returnPath)) {
      loginUrl.searchParams.set('next', returnPath);
    }
    return NextResponse.redirect(loginUrl);
  }

  // Try to read role from cache cookie first (avoids DB round-trip on every request)
  const PROFILE_CACHE_COOKIE = 'moni_profile_cache';
  const cachedProfile = request.cookies.get(PROFILE_CACHE_COOKIE)?.value;
  let profileRow: { role?: string | null; cargo?: string | null; full_name?: string | null } | null = null;
  let profileFromCache = false;

  if (cachedProfile) {
    try {
      profileRow = JSON.parse(cachedProfile) as { role?: string | null; cargo?: string | null };
      profileFromCache = true;
    } catch {
      profileRow = null;
    }
  }

  // pending/blocked no cookie pode estar velho (papel já promovido no banco).
  if (profileFromCache && profileCacheRoleNeedsRefresh(profileRow?.role)) {
    profileRow = null;
    profileFromCache = false;
    response.cookies.set(PROFILE_CACHE_COOKIE, '', {
      maxAge: 0,
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
    });
  }

  if (!profileRow) {
    const profileWithTimeout = await Promise.race([
      supabase.from('profiles').select('role, cargo, full_name').eq('id', user.id).maybeSingle(),
      new Promise<{ data: null }>((resolve) =>
        setTimeout(() => resolve({ data: null }), 3000),
      ),
    ]);
    const { data: profile } = profileWithTimeout;
    profileRow = profile as { role?: string | null; cargo?: string | null; full_name?: string | null } | null;
    if (profileRow && !profileCacheRoleNeedsRefresh(profileRow.role)) {
      response.cookies.set(PROFILE_CACHE_COOKIE, JSON.stringify(profileRow), {
        maxAge: 300,
        httpOnly: true,
        sameSite: 'lax',
        path: '/',
      });
    }
  }

  if (isAuthPage && user) {
    // /login precisa permanecer acessível para entrar ou trocar de conta.
    return response;
  }

  const rawProfileRole = String(profileRow?.role ?? '').trim().toLowerCase();
  const seeded = seedEntryForEmail(user.email);
  const isExplicitPending = rawProfileRole === 'pending' && !seeded;
  const accessRole = profileRow
    ? effectiveAccessRoleFromEmail(profileRow.role, user.email)
    : seeded
      ? effectiveAccessRoleFromEmail(null, user.email)
      : null;

  const sirenePath = pathname === '/sirene' || pathname.startsWith('/sirene/');
  if (sirenePath && !pathname.startsWith('/api')) {
    const bloqueioSirene = ['frank', 'franqueado', 'parceiro', 'fornecedor', 'cliente'];
    if (bloqueioSirene.includes(rawProfileRole)) {
      const dest = rawProfileRole === 'frank' || rawProfileRole === 'franqueado' ? '/portal-frank' : '/rede-franqueados';
      return NextResponse.redirect(new URL(dest, request.url));
    }
  }

  // Só cadastro explicitamente pending — perfil ausente/timeout NÃO vai para /leitura.
  if (isExplicitPending) {
    if (
      isExternalTokenAccessPath(pathname) ||
      isBcaPublicLeituraAccessPath(pathname) ||
      isAuthFlowAccessPath(pathname) ||
      isAjudaPublicaPath(pathname)
    ) {
      return response;
    }
    const url = new URL('/login', request.url);
    url.searchParams.set('status', 'pending');
    return NextResponse.redirect(url);
  }

  if (!profileRow || !accessRole) {
    return response;
  }

  if (accessRole === 'blocked') {
    if (pathname !== '/login') {
      const url = new URL('/login', request.url);
      url.searchParams.set('status', 'blocked');
      return NextResponse.redirect(url);
    }
    return response;
  }

  // Formulários externos por token: sem shell/matriz de papel (mesmo se houver sessão).
  if (isExternalTokenAccessPath(pathname)) {
    return response;
  }

  if (pathname === '/' && (accessRole === 'team' || accessRole === 'admin')) {
    return NextResponse.redirect(new URL(defaultHubHomeForRole(accessRole), request.url));
  }

  // Franqueado: apenas rotas sob /portal-frank (login/cadastro públicos tratados acima).
  if (accessRole === 'frank' && !pathname.startsWith('/api')) {
    if (!isFrankAllowedPath(pathname)) {
      return NextResponse.redirect(new URL('/portal-frank', request.url));
    }
  }

  // Team: gestão da Universidade em /admin/universidade; rotas de franqueado não usadas na sidebar.
  if (accessRole === 'team' && !pathname.startsWith('/api')) {
    if (pathname === '/universidade' || pathname.startsWith('/universidade/')) {
      return NextResponse.redirect(new URL('/admin/universidade', request.url));
    }
  }

  // Team: só Rede, Comunidade, Novos Negócios (painel/dashboard/tarefas), Perfil e home `/`.
  // APIs seguem validação nos handlers / RLS (não redirecionar JSON).
  if (accessRole === 'team' && !pathname.startsWith('/api')) {
    if (!isTeamAllowedPath(pathname)) {
      return NextResponse.redirect(new URL('/rede-franqueados', request.url));
    }
  }

  const isAdminOnly = isAdminOnlyPath(pathname);
  if (isAdminOnly && accessRole !== 'admin') {
    const dest = accessRole === 'frank' ? '/portal-frank' : '/rede-franqueados';
    return NextResponse.redirect(new URL(dest, request.url));
  }

  return response;
}
