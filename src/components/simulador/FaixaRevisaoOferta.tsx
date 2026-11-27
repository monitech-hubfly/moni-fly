import { linhasMotivoRevisao } from '@/lib/simulador/revisao-oferta';

const faixaStyle = {
  background: 'var(--moni-status-attention-bg)',
  color: 'var(--moni-status-attention-text)',
  border: 'var(--moni-border-width) solid var(--moni-status-attention-border)',
  borderRadius: 'var(--moni-radius-md)',
  fontFamily: 'var(--moni-font-sans)',
} as const;

export function FaixaRevisaoOferta({
  motivo,
  modo,
  onEditar,
}: {
  motivo: string | null;
  modo: 'leitura' | 'edicao';
  onEditar?: () => void;
}) {
  const linhas = linhasMotivoRevisao(motivo);
  return (
    <div className="flex flex-col gap-2 px-3 py-3" role="status" style={faixaStyle}>
      <p className="text-sm">Esta oferta precisa de revisão e não aparece na jornada do cliente.</p>
      {linhas.map((linha) => (
        <p key={linha} className="text-sm">
          {linha}
        </p>
      ))}
      {modo === 'leitura' ? (
        <>
          <p className="text-sm">Clique em Editar, ajuste os valores confirmados e salve.</p>
          <button
            type="button"
            onClick={onEditar}
            className="inline-flex min-h-[44px] items-center self-start px-3 text-sm font-medium underline"
            style={{ color: 'inherit', fontFamily: 'var(--moni-font-sans)' }}
          >
            Editar oferta
          </button>
        </>
      ) : (
        <p className="text-sm">Ajuste os valores confirmados e clique em Salvar alterações.</p>
      )}
    </div>
  );
}
