'use client';

import type { ReactNode } from 'react';
import { CheckboxValorDigitado } from '@/components/kanban-shared/CheckboxValorDigitado';

export const inputNegocioSidebarClass = 'min-h-11 w-full bg-white px-2 text-xs outline-none';

export const inputNegocioSidebarStyle = {
  borderRadius: 'var(--moni-radius-md)',
  border: 'var(--moni-border-width) solid var(--moni-border-default)',
  color: 'var(--moni-text-primary)',
  fontFamily: 'var(--moni-font-sans)',
} as const;

export const moedaNegocioSidebarClass =
  'mt-1 flex min-h-11 items-center bg-white px-2 rounded-[var(--moni-radius-md)] border-[length:var(--moni-border-width)] border-solid border-[var(--moni-border-default)]';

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
      <div className="mt-1">{children}</div>
    </div>
  );
}
