'use client';

type Props = {
  checked: boolean;
  onChange: (marcado: boolean) => void;
  disabled?: boolean;
};

/** Liga o valor digitado. Desmarcado, a apresentação segue a leitura automática. */
export function CheckboxValorDigitado({ checked, onChange, disabled = false }: Props) {
  return (
    <span
      className="inline-flex min-h-11 shrink-0 cursor-pointer items-center gap-1.5 text-[11px] font-medium"
      style={{ color: 'var(--moni-text-tertiary)', fontFamily: 'var(--moni-font-sans)' }}
    >
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(evento) => onChange(evento.target.checked)}
        aria-label="Usar o valor digitado"
        className="h-4 w-4 accent-[var(--moni-navy-800)]"
      />
      Digitado
    </span>
  );
}
