'use client';

import { useCallback, useEffect, useState } from 'react';
import { ExternalLink, Loader2 } from 'lucide-react';
import {
  buscarDuplicadosPermuteiro,
  carregarLotePermuteiro,
  salvarLotePermuteiro,
  type PermuteiroLoteDetalhe,
} from '@/lib/actions/permuteiro-actions';
import {
  PERMUTEIRO_BASE_PATH,
  formatarCoordenadas,
  formatarNumeroPtBr,
  linkPipedrive,
  rotuloCanalPermuteiro,
  type PermuteiroDuplicado,
} from '@/lib/permuteiro/permuteiro';
import { PermuteiroDuplicadosAviso } from './PermuteiroDuplicadosAviso';
import {
  PERMUTEIRO_FORM_VAZIO,
  PermuteiroLoteCampos,
  permuteiroFormDeLote,
  permuteiroFormParaInput,
  type PermuteiroLoteForm,
} from './PermuteiroLoteCampos';

type Props = {
  cardId: string;
  podeEditar?: boolean;
  basePath?: string;
  onSalvo?: () => void;
};

const STATUS: Record<PermuteiroLoteDetalhe['status'], { rotulo: string; classe: string }> = {
  ativo: { rotulo: 'Ativo', classe: 'moni-tag-arquivado' },
  perdido: { rotulo: 'Perdido', classe: 'moni-tag-atrasado' },
  ganho: { rotulo: 'Opção assinada', classe: 'moni-tag-concluido' },
};

function dataHora(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });
}

function dataSimples(ymd: string | null): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(ymd ?? ''));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : '—';
}

function Campo({ rotulo, children }: { rotulo: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="text-[11px] font-medium" style={{ color: 'var(--moni-text-tertiary)' }}>
        {rotulo}
      </div>
      <div className="break-words text-xs" style={{ color: 'var(--moni-text-primary)' }}>
        {children}
      </div>
    </div>
  );
}

function LinkExterno({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 underline"
      style={{ color: 'var(--moni-text-primary)' }}
    >
      {children}
      <ExternalLink className="h-3 w-3 shrink-0" aria-hidden />
    </a>
  );
}

/** Seção "Dados do terreno" do card do Funil Permuteiro – Terrenos. */
export function DadosTerrenoPermuteiroPanel({
  cardId,
  podeEditar = false,
  basePath = PERMUTEIRO_BASE_PATH,
  onSalvo,
}: Props) {
  const [lote, setLote] = useState<PermuteiroLoteDetalhe | null>(null);
  const [duplicados, setDuplicados] = useState<PermuteiroDuplicado[]>([]);
  const [loading, setLoading] = useState(true);
  const [editando, setEditando] = useState(false);
  const [form, setForm] = useState<PermuteiroLoteForm>(PERMUTEIRO_FORM_VAZIO);
  const [saving, setSaving] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const recarregar = useCallback(async () => {
    setLoading(true);
    const l = await carregarLotePermuteiro(cardId);
    setLote(l);
    setLoading(false);
    if (!l) {
      setDuplicados([]);
      return;
    }
    setForm(permuteiroFormDeLote(l));
    setDuplicados(
      await buscarDuplicadosPermuteiro({
        lat: l.lat,
        lng: l.lng,
        condominioId: l.condominioId,
        quadraLote: l.quadraLote,
        excluirCardId: l.cardId,
      }),
    );
  }, [cardId]);

  useEffect(() => {
    void recarregar();
  }, [recarregar]);

  async function salvar() {
    setErro(null);
    const convertido = permuteiroFormParaInput(form);
    if (!convertido.ok) {
      setErro(convertido.error);
      return;
    }
    setSaving(true);
    const res = await salvarLotePermuteiro(cardId, convertido.input);
    setSaving(false);
    if (!res.ok) {
      setErro(res.error);
      return;
    }
    setEditando(false);
    await recarregar();
    onSalvo?.();
  }

  if (loading && !lote) {
    return (
      <p className="flex items-center gap-2 text-xs" style={{ color: 'var(--moni-text-tertiary)' }}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> Carregando…
      </p>
    );
  }
  if (!lote) {
    return (
      <p className="text-xs" style={{ color: 'var(--moni-text-tertiary)' }}>
        Este card não tem dados de terreno.
      </p>
    );
  }

  const status = STATUS[lote.status];
  const ehDuplicado = lote.idGrupo !== lote.idTerreno;
  const linkOrg = linkPipedrive(lote.pipedriveBaseUrl, 'organization', lote.pipedriveOrgId);
  const linkPessoa = linkPipedrive(lote.pipedriveBaseUrl, 'person', lote.pipedrivePersonId);
  const mapa = `https://www.google.com/maps?q=${lote.lat},${lote.lng}`;

  return (
    <div className="space-y-3" style={{ fontFamily: 'var(--moni-font-sans)' }}>
      <div className="grid grid-cols-2 gap-x-2 gap-y-2">
        <Campo rotulo="ID do terreno">
          <span className="font-semibold">#{lote.idTerreno}</span>
        </Campo>
        <Campo rotulo="ID do grupo">
          {ehDuplicado && lote.originalCardId ? (
            <a
              href={`${basePath}?card=${lote.originalCardId}`}
              className="underline"
              style={{ color: 'var(--moni-text-primary)' }}
              title="Abrir o terreno original"
            >
              #{lote.idGrupo} (duplicado)
            </a>
          ) : (
            <>#{lote.idGrupo}</>
          )}
        </Campo>
        <Campo rotulo="Etapa">{lote.fase ?? '—'}</Campo>
        <Campo rotulo="Status">
          <span className={status.classe}>{status.rotulo}</span>
        </Campo>
      </div>

      {lote.status === 'perdido' && lote.perda ? (
        <div
          className="space-y-2 p-2"
          style={{
            background: 'var(--moni-surface-50)',
            border: 'var(--moni-border-width) solid var(--moni-border-default)',
            borderRadius: 'var(--moni-radius-md)',
          }}
        >
          <Campo rotulo="Motivo da perda">{lote.perda.motivo ?? '—'}</Campo>
          <Campo rotulo="Descrição">
            <span className="whitespace-pre-wrap">{lote.perda.descricao ?? '—'}</span>
          </Campo>
          <div className="grid grid-cols-2 gap-x-2 gap-y-2">
            <Campo rotulo="Perdido em">{dataHora(lote.perda.em)}</Campo>
            <Campo rotulo="Por">{lote.perda.por ?? '—'}</Campo>
          </div>
          <Campo rotulo="Etapa em que estava">{lote.perda.fase ?? '—'}</Campo>
        </div>
      ) : null}

      {lote.faltas.length > 0 ? (
        <p
          className="px-2 py-1.5 text-xs"
          style={{
            color: 'var(--moni-text-primary)',
            background: 'var(--moni-kanban-credito-light)',
            border: 'var(--moni-border-width) solid var(--moni-gold-400)',
            borderRadius: 'var(--moni-radius-md)',
          }}
        >
          Card incompleto: falta {lote.faltas.join(', ')}.
        </p>
      ) : null}

      <PermuteiroDuplicadosAviso duplicados={duplicados} basePath={basePath} titulo="Possível duplicado de" />

      {editando ? (
        <div className="space-y-3">
          <PermuteiroLoteCampos
            form={form}
            onChange={(patch) => setForm((f) => ({ ...f, ...patch }))}
            disabled={saving}
            mostrarFeedbackCorretor
            idPrefix={`pmt-${cardId.slice(0, 8)}`}
            compacto
          />
          {erro ? (
            <p className="text-xs" role="alert" style={{ color: 'var(--moni-text-primary)' }}>
              {erro}
            </p>
          ) : null}
          <div className="flex flex-col gap-2 sm:flex-row">
            <button
              type="button"
              onClick={() => void salvar()}
              disabled={saving}
              className="flex-1 px-4 text-sm font-medium text-white disabled:opacity-50"
              style={{ background: 'var(--moni-navy-800)', borderRadius: 'var(--moni-radius-md)', minHeight: 44 }}
            >
              {saving ? 'Salvando…' : 'Salvar'}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditando(false);
                setErro(null);
                setForm(permuteiroFormDeLote(lote));
              }}
              disabled={saving}
              className="flex-1 px-4 text-sm font-medium"
              style={{
                color: 'var(--moni-text-secondary)',
                border: 'var(--moni-border-width) solid var(--moni-border-default)',
                borderRadius: 'var(--moni-radius-md)',
                minHeight: 44,
              }}
            >
              Cancelar
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-x-2 gap-y-2">
            <Campo rotulo="Cidade">{lote.cidade ?? lote.uf ?? '—'}</Campo>
            <Campo rotulo="Condomínio">{lote.condominio ?? '—'}</Campo>
            <Campo rotulo="Quadra / lote">{lote.quadraLote ?? '—'}</Campo>
            <Campo rotulo="Coordenadas">
              <LinkExterno href={mapa}>{formatarCoordenadas(lote.lat, lote.lng)}</LinkExterno>
            </Campo>
            <Campo rotulo="Área">{lote.areaM2 != null ? `${formatarNumeroPtBr(lote.areaM2)} m²` : '—'}</Campo>
            <Campo rotulo="Valor pedido">
              {lote.valorPedido != null ? `R$ ${formatarNumeroPtBr(lote.valorPedido)}` : '—'}
            </Campo>
            <Campo rotulo="Canal de aquisição">{rotuloCanalPermuteiro(lote.canal) || '—'}</Campo>
            <Campo rotulo="Feedback ao corretor em">{dataSimples(lote.feedbackCorretorEm)}</Campo>
          </div>
          <Campo rotulo="Franqueados vinculados">
            {lote.franqueados.length
              ? lote.franqueados.map((f) => (f.nome ? `${f.codigo} — ${f.nome}` : f.codigo)).join('; ')
              : '—'}
          </Campo>
          <Campo rotulo="Imobiliária">
            {lote.pipedriveOrgNome || lote.pipedriveOrgId ? (
              linkOrg ? (
                <LinkExterno href={linkOrg}>{lote.pipedriveOrgNome ?? `Pipedrive ${lote.pipedriveOrgId}`}</LinkExterno>
              ) : (
                [lote.pipedriveOrgNome, lote.pipedriveOrgId ? `Pipedrive ${lote.pipedriveOrgId}` : null]
                  .filter(Boolean)
                  .join(' · ')
              )
            ) : (
              '—'
            )}
          </Campo>
          <Campo rotulo="Corretor">
            {lote.pipedrivePersonNome || lote.pipedrivePersonId ? (
              linkPessoa ? (
                <LinkExterno href={linkPessoa}>
                  {lote.pipedrivePersonNome ?? `Pipedrive ${lote.pipedrivePersonId}`}
                </LinkExterno>
              ) : (
                [lote.pipedrivePersonNome, lote.pipedrivePersonId ? `Pipedrive ${lote.pipedrivePersonId}` : null]
                  .filter(Boolean)
                  .join(' · ')
              )
            ) : (
              '—'
            )}
          </Campo>
          <Campo rotulo="Pasta no Drive">
            {lote.driveUrl && /^https:\/\//i.test(lote.driveUrl) ? (
              <LinkExterno href={lote.driveUrl}>Abrir pasta</LinkExterno>
            ) : (
              '—'
            )}
          </Campo>
          <Campo rotulo="Observações">
            <span className="whitespace-pre-wrap">{lote.observacoes ?? '—'}</span>
          </Campo>
          <Campo rotulo="Criado">
            {dataHora(lote.criadoEm)}
            {lote.origem === 'api' ? ' · via API' : ''}
          </Campo>
          {podeEditar ? (
            <button
              type="button"
              onClick={() => setEditando(true)}
              className="w-full px-4 text-sm font-medium"
              style={{
                color: 'var(--moni-text-primary)',
                border: 'var(--moni-border-width) solid var(--moni-border-default)',
                borderRadius: 'var(--moni-radius-md)',
                minHeight: 44,
              }}
            >
              Editar dados do terreno
            </button>
          ) : null}
        </>
      )}
    </div>
  );
}
