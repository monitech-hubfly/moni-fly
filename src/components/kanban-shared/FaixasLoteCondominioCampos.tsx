'use client';

import { CheckboxValorDigitado } from '@/components/kanban-shared/CheckboxValorDigitado';
import type { FaixasLoteDraft } from '@/lib/condominios-faixas-lote';

type CampoTexto = Exclude<keyof FaixasLoteDraft, 'faixas_lote_manual'>;

const FAIXAS: { titulo: string; area: CampoTexto; preco: CampoTexto; areaPh: string; precoPh: string }[] = [
  { titulo: 'Médios', area: 'faixa_medios_area', preco: 'faixa_medios_preco', areaPh: '≈ 450–500 m²', precoPh: 'R$ 890 mil–1,1 mi' },
  { titulo: 'Grandes', area: 'faixa_grandes_area', preco: 'faixa_grandes_preco', areaPh: '≈ 550–650 m²', precoPh: 'R$ 1,0 mi–1,35 mi' },
  { titulo: 'Extra grandes', area: 'faixa_extra_area', preco: 'faixa_extra_preco', areaPh: '≈ 800–950 m²', precoPh: 'R$ 1,2 mi–1,6 mi+' },
];

const inputStyle = {
  minHeight: 44,
  borderRadius: 'var(--moni-radius-md)',
  border: 'var(--moni-border-width) solid var(--moni-border-default)',
  fontFamily: 'var(--moni-font-sans)',
} as const;

type Props = {
  draft: FaixasLoteDraft;
  onChange: (patch: Partial<FaixasLoteDraft>) => void;
  disabled?: boolean;
};

export function FaixasLoteCondominioCampos({ draft, onChange, disabled = false }: Props) {
  return (
    <div className="col-span-2 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] font-medium" style={{ color: 'var(--moni-text-secondary)', fontFamily: 'var(--moni-font-sans)' }}>
          Faixas de lote
        </p>
        <CheckboxValorDigitado
          checked={draft.faixas_lote_manual}
          disabled={disabled}
          onChange={(marcado) => onChange({ faixas_lote_manual: marcado })}
        />
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {FAIXAS.map((faixa) => (
          <div
            key={faixa.titulo}
            className="space-y-2 p-3"
            style={{
              borderRadius: 'var(--moni-radius-lg)',
              border: 'var(--moni-border-width) solid var(--moni-border-default)',
            }}
          >
            <p className="text-sm font-medium" style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-display)' }}>
              {faixa.titulo}
            </p>
            <label className="block">
              <span className="text-[11px] font-medium" style={{ color: 'var(--moni-text-tertiary)' }}>Metragem</span>
              <input
                type="text"
                value={String(draft[faixa.area] ?? '')}
                disabled={disabled}
                placeholder={faixa.areaPh}
                onChange={(evento) => onChange({ [faixa.area]: evento.target.value } as Partial<FaixasLoteDraft>)}
                className="mt-1 w-full bg-white px-3 text-sm outline-none"
                style={{ ...inputStyle, color: 'var(--moni-text-primary)' }}
              />
            </label>
            <label className="block">
              <span className="text-[11px] font-medium" style={{ color: 'var(--moni-text-tertiary)' }}>Valor de referência</span>
              <input
                type="text"
                value={String(draft[faixa.preco] ?? '')}
                disabled={disabled}
                placeholder={faixa.precoPh}
                onChange={(evento) => onChange({ [faixa.preco]: evento.target.value } as Partial<FaixasLoteDraft>)}
                className="mt-1 w-full bg-white px-3 text-sm outline-none"
                style={{ ...inputStyle, color: 'var(--moni-text-primary)' }}
              />
            </label>
          </div>
        ))}
      </div>
    </div>
  );
}
