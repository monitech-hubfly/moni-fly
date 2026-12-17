'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import { SearchableSelect } from '@/components/SearchableSelect';
import { KANBAN_IDS } from '@/lib/constants/kanban-ids';
import { IMOB_PRODUTOS_MODELO } from '@/lib/kanban/imob-simulacoes-card';
import { AVISO_MODELO_VIRTUAL_CARD_ATIVO } from '@/lib/kanban/modelo-virtual-novo-card';
import { createClient } from '@/lib/supabase/client';
import { criarCardModeloVirtual } from '@/lib/actions/card-actions';

const OPCOES_MODELO = IMOB_PRODUTOS_MODELO.map((nome) => ({ value: nome, label: nome }));

export function NovoCardModeloVirtualModal({
  basePath = '/funil-modelo-virtual',
  onClose,
}: {
  basePath?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [modelo, setModelo] = useState('');
  const [avisoDuplicado, setAvisoDuplicado] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const escolhido = modelo.trim();
    if (!escolhido) {
      setAvisoDuplicado(null);
      return;
    }

    let cancelado = false;
    void (async () => {
      const supabase = createClient();
      const { data, error } = await supabase
        .from('kanban_cards')
        .select('id')
        .eq('kanban_id', KANBAN_IDS.HDM_MODELO_VIRTUAL)
        .eq('titulo', escolhido)
        .eq('status', 'ativo')
        .not('arquivado', 'eq', true)
        .not('concluido', 'eq', true)
        .limit(1);
      if (cancelado) return;
      if (error) {
        setAvisoDuplicado(null);
        return;
      }
      setAvisoDuplicado((data ?? []).length > 0 ? AVISO_MODELO_VIRTUAL_CARD_ATIVO : null);
    })();

    return () => {
      cancelado = true;
    };
  }, [modelo]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const escolhido = modelo.trim();
    if (!escolhido) {
      setErro('Escolha o modelo da casa.');
      return;
    }

    setLoading(true);
    const res = await criarCardModeloVirtual({ modelo: escolhido, basePath });
    setLoading(false);
    if (!res.ok) {
      setErro(res.error);
      return;
    }
    onClose();
    router.refresh();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button
        type="button"
        aria-label="Fechar"
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      <div
        className="relative z-10 max-h-[92vh] w-full overflow-y-auto p-5 sm:max-w-lg"
        style={{
          background: 'var(--moni-surface-0)',
          borderRadius: 'var(--moni-radius-lg)',
          border: 'var(--moni-border-width) solid var(--moni-border-default)',
          boxShadow: 'var(--moni-shadow-card)',
        }}
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2
              className="text-xl"
              style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-display)' }}
            >
              Novo Card
            </h2>
            <p className="mt-1 text-sm" style={{ color: 'var(--moni-text-secondary)' }}>
              O card nasce em Modelagem Casa.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fechar"
            className="inline-flex h-11 w-11 items-center justify-center"
            style={{ color: 'var(--moni-text-secondary)' }}
          >
            <X className="h-5 w-5" aria-hidden />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label
              htmlFor="modelo-casa"
              className="block text-sm font-medium"
              style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' }}
            >
              Modelo da casa <span style={{ color: 'var(--moni-text-secondary)' }}>*</span>
            </label>
            <SearchableSelect
              id="modelo-casa"
              value={modelo}
              onChange={setModelo}
              options={OPCOES_MODELO}
              emptyOption={null}
              placeholder="Selecione o modelo"
              searchPlaceholder="Buscar modelo"
              disabled={loading}
              size="md"
              className="mt-1"
              aria-label="Modelo da casa"
              triggerClassName="w-full px-4 py-2 text-sm border-[0.5px] border-[var(--moni-border-default)] rounded-[var(--moni-radius-md)]"
            />
          </div>

          {avisoDuplicado ? (
            <p
              className="px-3 py-2 text-sm"
              style={{
                color: 'var(--moni-text-primary)',
                background: 'var(--moni-kanban-credito-light)',
                border: 'var(--moni-border-width) solid var(--moni-gold-400)',
                borderRadius: 'var(--moni-radius-md)',
                fontFamily: 'var(--moni-font-sans)',
              }}
            >
              {avisoDuplicado}
            </p>
          ) : null}

          {erro ? (
            <p className="text-sm" style={{ color: 'var(--moni-text-primary)' }}>
              {erro}
            </p>
          ) : null}

          <div
            className="p-4"
            style={{
              background: 'var(--moni-surface-50)',
              border: 'var(--moni-border-width) solid var(--moni-border-default)',
              borderRadius: 'var(--moni-radius-lg)',
            }}
          >
            <p
              className="mb-2 text-xs font-medium"
              style={{ color: 'var(--moni-text-secondary)', fontFamily: 'var(--moni-font-sans)' }}
            >
              PREVIEW DO TÍTULO
            </p>
            <p
              className="text-sm font-semibold"
              style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' }}
            >
              {modelo || 'Selecione o modelo acima'}
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <button
              type="submit"
              disabled={loading || !modelo}
              className="flex-1 px-6 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
              style={{
                background: 'var(--moni-navy-800)',
                borderRadius: 'var(--moni-radius-md)',
                minHeight: 44,
              }}
            >
              {loading ? 'Criando...' : 'Criar Card'}
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="flex-1 px-6 text-sm font-medium"
              style={{
                background: 'transparent',
                color: 'var(--moni-text-secondary)',
                border: 'var(--moni-border-width) solid var(--moni-border-default)',
                borderRadius: 'var(--moni-radius-md)',
                minHeight: 44,
              }}
            >
              Cancelar
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
