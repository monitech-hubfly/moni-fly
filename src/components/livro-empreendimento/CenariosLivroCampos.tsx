'use client';

import { CheckboxValorDigitado } from '@/components/kanban-shared/CheckboxValorDigitado';
import type { CenariosLivroForm, TrioTexto } from '@/lib/livro-empreendimento/cenarios-livro';

const COLUNAS = ['Planta', 'Target', 'Liquidação'] as const;

const LINHAS: { chave: 'venda' | 'metro' | 'mes'; rotulo: string; exemplos: TrioTexto }[] = [
  { chave: 'venda', rotulo: 'Venda bruta', exemplos: ['R$ 11.500.000', 'R$ 7.500.000', 'R$ 6.500.000'] },
  { chave: 'metro', rotulo: 'R$/m² – área de vendas', exemplos: ['26.744', '17.442', '15.116'] },
  { chave: 'mes', rotulo: 'Mês de venda', exemplos: ['mês 9', 'mês 5', 'mês 12'] },
];

const inputStyle = {
  minHeight: 44,
  borderRadius: 'var(--moni-radius-md)',
  border: 'var(--moni-border-width) solid var(--moni-border-default)',
  fontFamily: 'var(--moni-font-sans)',
  color: 'var(--moni-text-primary)',
} as const;

type Props = {
  draft: CenariosLivroForm;
  disabled?: boolean;
  onChange: (proximo: CenariosLivroForm) => void;
};

export function CenariosLivroCampos({ draft, disabled = false, onChange }: Props) {
  function editar(chave: 'venda' | 'metro' | 'mes', indice: number, valor: string) {
    const trio = [...draft[chave]] as TrioTexto;
    trio[indice] = valor;
    onChange({ ...draft, [chave]: trio });
  }

  return (
    <div
      className="sm:col-span-2 space-y-3 p-3"
      style={{
        borderRadius: 'var(--moni-radius-lg)',
        border: 'var(--moni-border-width) solid var(--moni-border-default)',
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm font-medium" style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-display)' }}>
          Cenários de venda
        </p>
        <CheckboxValorDigitado
          checked={draft.manual}
          disabled={disabled}
          onChange={(marcado) => onChange({ ...draft, manual: marcado })}
        />
      </div>
      <div className="hidden grid-cols-[minmax(8rem,1.2fr)_repeat(3,1fr)] gap-2 sm:grid">
        <span />
        {COLUNAS.map((coluna) => (
          <span key={coluna} className="text-[11px] font-medium" style={{ color: 'var(--moni-text-tertiary)' }}>
            {coluna}
          </span>
        ))}
      </div>
      {LINHAS.map((linha) => (
        <div key={linha.chave} className="grid grid-cols-1 gap-2 sm:grid-cols-[minmax(8rem,1.2fr)_repeat(3,1fr)]">
          <span className="text-[11px] font-medium sm:pt-3" style={{ color: 'var(--moni-text-secondary)' }}>
            {linha.rotulo}
          </span>
          {COLUNAS.map((coluna, indice) => (
            <label key={coluna} className="block">
              <span className="text-[11px] font-medium sm:hidden" style={{ color: 'var(--moni-text-tertiary)' }}>
                {coluna}
              </span>
              <input
                type="text"
                value={draft[linha.chave][indice]}
                disabled={disabled}
                placeholder={linha.exemplos[indice]}
                onChange={(evento) => editar(linha.chave, indice, evento.target.value)}
                className="mt-1 w-full bg-white px-3 text-sm outline-none"
                style={inputStyle}
              />
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}
