'use client';

import type { ReactNode } from 'react';
import { CheckboxValorDigitado } from '@/components/kanban-shared/CheckboxValorDigitado';

/** Mesma altura de Tipo de negociação e Valor do Terreno na coluna do card. */
export const inputNegocioSidebarClass =
  'box-border h-[26px] w-full rounded-lg border border-stone-200 bg-white px-2 py-0 text-xs leading-4 text-stone-800 outline-none';

export const moedaNegocioSidebarClass =
  'mt-0.5 box-border flex h-[26px] items-center rounded-lg border border-stone-200 bg-white px-2 py-0';

export const selectNegocioSidebarClass = '!box-border !h-[26px] !min-h-0 !py-0 !text-xs !leading-4';

/** Agrupa campos da coluna estreita do card para o rótulo não colidir com o checkbox. */
export function GrupoNegocioSidebar({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <div
      className="space-y-2 p-2"
      style={{
        borderRadius: 'var(--moni-radius-md)',
        border: 'var(--moni-border-width) solid var(--moni-border-default)',
      }}
    >
      <p
        className="text-[11px] font-medium"
        style={{ color: 'var(--moni-text-tertiary)', fontFamily: 'var(--moni-font-sans)' }}
      >
        {titulo}
      </p>
      {children}
    </div>
  );
}

type CampoProps = {
  label: string;
  checked?: boolean;
  onDigitado?: (marcado: boolean) => void;
  /** Empilha o checkbox sob o rótulo. Cabe em colunas estreitas. */
  empilhar?: boolean;
  children: ReactNode;
};

export function CampoNegocioSidebar({ label, checked, onDigitado, empilhar = false, children }: CampoProps) {
  const checkbox = onDigitado ? (
    <CheckboxValorDigitado compact checked={checked === true} onChange={onDigitado} />
  ) : null;

  return (
    <div className="min-w-0">
      {empilhar ? (
        <div className="space-y-0.5">
          <span
            className="block text-[11px] font-medium leading-4"
            style={{ color: 'var(--moni-text-secondary)', fontFamily: 'var(--moni-font-sans)' }}
          >
            {label}
          </span>
          {checkbox}
        </div>
      ) : (
        <div className="flex min-h-6 items-center justify-between gap-2">
          <span
            className="min-w-0 text-[11px] font-medium leading-4"
            style={{ color: 'var(--moni-text-secondary)', fontFamily: 'var(--moni-font-sans)' }}
          >
            {label}
          </span>
          {checkbox}
        </div>
      )}
      <div className="mt-0.5">{children}</div>
    </div>
  );
}
