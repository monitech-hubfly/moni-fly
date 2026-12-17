'use client';

import { memo, useEffect, useMemo, useState } from 'react';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { createClient } from '@/lib/supabase/client';
import { podeVerHistoricoBoneDay } from '@/lib/carometro/historico-acesso';

const TABS = [
  { href: '/carometro/pre-bone-day',                          label: 'Plano Boné Day' },
  { href: '/carometro/dashboard-geral',                       label: 'Dashboard Geral' },
  { href: '/carometro/fechamento-bone-day',                   label: 'Fechamento Boné Day' },
  { href: '/carometro/fechamento-bone-day-por-indicadores',   label: 'Fechamento por Indicadores' },
] as const;

/** Aba em validação: só aparece para quem está na lista de acesso (historico-acesso.ts). */
const TAB_HISTORICO = { href: '/carometro/historico-bone-day', label: 'Histórico' } as const;

function BoneDayTabsInner() {
  const pathname = usePathname();
  const supabase = useMemo(() => createClient(), []);
  const [verHistorico, setVerHistorico] = useState(false);

  useEffect(() => {
    let ativo = true;
    void supabase.auth.getUser().then(({ data }) => {
      if (ativo) setVerHistorico(podeVerHistoricoBoneDay(data.user?.id));
    });
    return () => { ativo = false; };
  }, [supabase]);

  const tabs = verHistorico ? [...TABS, TAB_HISTORICO] : TABS;

  return (
    <div className="border-b border-gray-200 bg-white sticky top-0 z-20">
      <div className="flex items-center gap-0 px-2 overflow-x-auto">
        {tabs.map(t => (
          <Link key={t.href} href={t.href}
            className={`border-b-2 px-4 py-3 text-sm font-medium whitespace-nowrap transition-colors ${
              pathname === t.href
                ? 'border-blue-500 text-gray-900'
                : 'border-transparent text-gray-500 hover:text-gray-800'
            }`}>
            {t.label}
          </Link>
        ))}
      </div>
    </div>
  );
}
export const BoneDayTabs = memo(BoneDayTabsInner);
