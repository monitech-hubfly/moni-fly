'use client';

import { useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X } from 'lucide-react';
import {
  PERMUTEIRO_FORM_VAZIO,
  PermuteiroLoteCampos,
  permuteiroFormParaInput,
  type PermuteiroLoteForm,
} from '@/components/permuteiro/PermuteiroLoteCampos';
import { PermuteiroDuplicadosAviso } from '@/components/permuteiro/PermuteiroDuplicadosAviso';
import { buscarDuplicadosPermuteiro, criarLotePermuteiro } from '@/lib/actions/permuteiro-actions';
import {
  PERMUTEIRO_BASE_PATH,
  camposFaltantesPermuteiro,
  coordenadaNoBrasil,
  montarTituloPermuteiro,
  parseCoordenadas,
  parseNumeroPtBr,
  type PermuteiroDuplicado,
} from '@/lib/permuteiro/permuteiro';

export function NovoCardPermuteiroModal({
  basePath = PERMUTEIRO_BASE_PATH,
  onClose,
}: {
  basePath?: string;
  onClose: () => void;
}) {
  const router = useRouter();
  const [form, setForm] = useState<PermuteiroLoteForm>(PERMUTEIRO_FORM_VAZIO);
  const [condominioNome, setCondominioNome] = useState('');
  const [duplicados, setDuplicados] = useState<PermuteiroDuplicado[]>([]);
  const [erro, setErro] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const coord = useMemo(() => parseCoordenadas(form.coordenadas), [form.coordenadas]);
  const coordValida = !!coord && coordenadaNoBrasil(coord.lat, coord.lng);
  const area = parseNumeroPtBr(form.area);
  const valor = parseNumeroPtBr(form.valor);

  const faltas = useMemo(
    () =>
      camposFaltantesPermuteiro({
        uf: form.uf,
        codigoIbge: form.codigoIbge ? Number(form.codigoIbge) : null,
        condominioId: form.condominioId,
        areaM2: area,
        valorPedido: valor,
        canal: form.canal,
        franqueados: form.franqueadosIds,
      }),
    [form.uf, form.codigoIbge, form.condominioId, area, valor, form.canal, form.franqueadosIds],
  );

  // Possíveis duplicados: até 20 m das coordenadas ou mesmo condomínio + mesma quadra/lote.
  useEffect(() => {
    const temCoord = coordValida && coord;
    const temQuadra = form.condominioId && form.quadraLote.trim();
    if (!temCoord && !temQuadra) {
      setDuplicados([]);
      return;
    }
    let cancelado = false;
    const t = setTimeout(() => {
      void buscarDuplicadosPermuteiro({
        lat: temCoord ? coord.lat : null,
        lng: temCoord ? coord.lng : null,
        condominioId: form.condominioId || null,
        quadraLote: form.quadraLote,
      }).then((lista) => {
        if (!cancelado) setDuplicados(lista);
      });
    }, 500);
    return () => {
      cancelado = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- coord deriva de form.coordenadas
  }, [form.coordenadas, form.condominioId, form.quadraLote]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErro(null);
    const convertido = permuteiroFormParaInput(form);
    if (!convertido.ok) {
      setErro(convertido.error);
      return;
    }
    setLoading(true);
    const res = await criarLotePermuteiro(convertido.input);
    setLoading(false);
    if (!res.ok) {
      setErro(res.error);
      return;
    }
    onClose();
    router.push(`${basePath}?card=${res.cardId}`);
    router.refresh();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center">
      <button type="button" aria-label="Fechar" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div
        className="relative z-10 max-h-[92vh] w-full overflow-y-auto p-5 sm:max-w-2xl"
        style={{
          background: 'var(--moni-surface-0)',
          borderRadius: 'var(--moni-radius-lg)',
          border: 'var(--moni-border-width) solid var(--moni-border-default)',
          boxShadow: 'var(--moni-shadow-card)',
        }}
      >
        <div className="mb-5 flex items-start justify-between gap-3">
          <div>
            <h2 className="text-xl" style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-display)' }}>
              Novo terreno
            </h2>
            <p className="mt-1 text-sm" style={{ color: 'var(--moni-text-secondary)' }}>
              Só as coordenadas são obrigatórias. Com tudo preenchido, o card nasce em Novas indicações.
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
          <PermuteiroLoteCampos
            form={form}
            onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
            disabled={loading}
            onCondominioNome={setCondominioNome}
            idPrefix="pmt-novo"
          />

          <PermuteiroDuplicadosAviso duplicados={duplicados} basePath={basePath} />

          {coordValida && faltas.length > 0 ? (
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
              Vai nascer em <strong>Falta de informação</strong>: falta {faltas.join(', ')}.
            </p>
          ) : null}

          {erro ? (
            <p className="text-sm" role="alert" style={{ color: 'var(--moni-text-primary)' }}>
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
              {montarTituloPermuteiro({
                condominio: condominioNome,
                quadraLote: form.quadraLote,
                areaM2: area,
                valorPedido: valor,
              })}
            </p>
          </div>

          <div className="flex flex-col gap-3 pt-2 sm:flex-row">
            <button
              type="submit"
              disabled={loading || !coordValida}
              className="flex-1 px-6 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
              style={{ background: 'var(--moni-navy-800)', borderRadius: 'var(--moni-radius-md)', minHeight: 44 }}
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
