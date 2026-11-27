'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react';
import { KanbanCardModalMoedaField } from './KanbanCardModalMoedaField';
import {
  criarImobSimulacaoEmpreendimento,
  excluirImobSimulacaoEmpreendimento,
  salvarImobCardModelo,
  salvarImobSimulacaoEmpreendimento,
  salvarValorBaseCasa,
  uploadImobImagemOferta,
  uploadImobImagemPrincipal,
  urlAssinadaImobAnexo,
} from '@/lib/actions/imob-simulacoes-card';
import { carregarImobSimulacoesCard } from '@/lib/kanban/carregar-imob-simulacoes-card';
import { existeSimuladorTemplateDoCard } from '@/lib/loteamento-simulador-template';
import {
  ajustarOfertasSelecionadasParaMinimos,
  excluirOfertaSimulacao,
} from '@/lib/actions/loteamento-simulador-template';
import {
  aplicarOfertasMarcadasNoCliente,
  simuladorTemplateMarcadoNoCliente,
  subscribeSimuladorCardUi,
} from '@/lib/simulador/simulador-card-ui-state';
import {
  empreendimentoIdDaOferta,
  idsEmpreendimentoImobDoCard,
  resultadoPrecisaRevisao,
  textoFaixaRevisaoCard,
  textoListaRevisaoResumo,
  type ResumoRecalculoOfertas,
} from '@/lib/simulador/revisao-oferta';
import { createClient } from '@/lib/supabase/client';
import {
  IMOB_STATUS_IMOVEL,
  emptyImobCardModeloDraft,
  formatImobMoedaExibicao,
  labelStatusImovel,
  opcoesProdutoModeloComValorAtual,
  type ImobCardEmpreendimentoDraft,
  type ImobCardModeloDraft,
  type ImobMoneyKey,
} from '@/lib/kanban/imob-simulacoes-card';

type OfertaImobLink = { id: string; nome: string; revisaoMotivo: string | null };

type Prefetch = {
  cardId: string;
  itens: ImobCardEmpreendimentoDraft[];
  modelo: ImobCardModeloDraft;
  error: string | null;
  templateSalvo?: boolean;
};

type Props = {
  cardId: string;
  podeEditar: boolean;
  prefetch?: Prefetch | null;
  esperarPrefetch?: boolean;
  /** Valor legado em processo_step_one — preservado se não estiver na lista. */
  legadoProdutoModeloCasa?: string;
  /** Funil Loteadores: botões de template e oferta da Helena. */
  mostrarTemplate?: boolean;
};

const btnDarkCls =
  'inline-flex min-h-[44px] w-full items-center justify-center rounded-md px-3 py-1.5 text-xs font-medium sm:min-h-0';
const btnDarkStyle = {
  background: 'var(--moni-navy-800)',
  color: 'var(--moni-text-inverse, #fff)',
} as const;
const btnOutlineCls =
  'inline-flex min-h-[44px] w-full items-center justify-center rounded-md px-3 py-1.5 text-xs font-medium sm:min-h-0';
const btnOutlineStyle = {
  border: '0.5px solid var(--moni-border-default)',
  background: 'var(--moni-surface-0)',
  color: 'var(--moni-text-secondary)',
} as const;

const inputCls =
  'mt-0.5 min-h-[44px] w-full rounded-md px-2 py-1 text-xs sm:min-h-0';
const inputStyle = {
  border: '0.5px solid var(--moni-border-default)',
  background: 'var(--moni-surface-0)',
  color: 'var(--moni-text-primary)',
} as const;
const labelCls = 'text-[10px] font-medium uppercase tracking-wide';
const labelStyle = { color: 'var(--moni-text-tertiary)' } as const;

function patchDraft(
  setItens: (fn: (prev: ImobCardEmpreendimentoDraft[]) => ImobCardEmpreendimentoDraft[]) => void,
  id: string,
  key: keyof ImobCardEmpreendimentoDraft,
  value: string,
) {
  setItens((prev) => prev.map((it) => (it.id === id ? { ...it, [key]: value } : it)));
}

function CampoTexto({
  label,
  value,
  podeEditar,
  onChange,
  placeholder,
  multiline,
}: {
  label: string;
  value: string;
  podeEditar: boolean;
  onChange: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
}) {
  return (
    <label className="block">
      <span className={labelCls} style={labelStyle}>
        {label}
      </span>
      {podeEditar ? (
        multiline ? (
          <textarea
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            rows={4}
            className={`${inputCls} resize-y`}
            style={inputStyle}
          />
        ) : (
          <input
            type="text"
            value={value}
            onChange={(e) => onChange(e.target.value)}
            placeholder={placeholder}
            className={inputCls}
            style={inputStyle}
          />
        )
      ) : (
        <div className="mt-0.5 whitespace-pre-wrap text-xs" style={{ color: 'var(--moni-text-primary)' }}>
          {value.trim() || '—'}
        </div>
      )}
    </label>
  );
}

function moedaPtBrParaNumero(raw: string): number | null {
  const t = String(raw ?? '').trim();
  if (!t) return null;
  const n = Number(
    t.replace(/r\$\s*/gi, '').replace(/\s/g, '').replace(/\./g, '').replace(',', '.'),
  );
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) / 100;
}

function CampoMoeda({
  label,
  value,
  podeEditar,
  onChange,
  onBlur,
}: {
  label: string;
  value: string;
  podeEditar: boolean;
  onChange: (v: string) => void;
  onBlur?: (value: string) => void;
}) {
  return (
    <label className="block">
      <span className={labelCls} style={labelStyle}>
        {label}
      </span>
      {podeEditar ? (
        <div
          className="mt-0.5 rounded-md"
          style={{ border: '0.5px solid var(--moni-border-default)' }}
        >
          <KanbanCardModalMoedaField
            value={value}
            onChange={onChange}
            onBlur={onBlur}
            className="flex min-h-[44px] items-center px-2 py-1 sm:min-h-0"
          />
        </div>
      ) : (
        <div className="mt-0.5 text-xs" style={{ color: 'var(--moni-text-primary)' }}>
          {formatImobMoedaExibicao(value)}
        </div>
      )}
    </label>
  );
}

function AnexoImagem({
  label,
  path,
  nome,
  podeEditar,
  uploading,
  onUpload,
  erroLocal,
}: {
  label: string;
  path: string;
  nome: string;
  podeEditar: boolean;
  uploading: boolean;
  onUpload: (file: File) => void;
  erroLocal?: string | null;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setUrl(null);
    const p = String(path ?? '').trim();
    if (!p) return;
    void urlAssinadaImobAnexo(p)
      .then((r) => {
        if (!cancelled && r.ok) setUrl(r.url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [path]);

  return (
    <div>
      <span className={labelCls} style={labelStyle}>
        {label}
      </span>
      <div className="mt-1 space-y-2">
        {url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url}
            alt={nome || label}
            className="max-h-40 w-full rounded-md object-contain"
            style={{ border: '0.5px solid var(--moni-border-default)', background: 'var(--moni-surface-0)' }}
          />
        ) : path ? (
          <p className="text-[11px]" style={{ color: 'var(--moni-text-secondary)' }}>
            {nome || path}
          </p>
        ) : (
          <p className="text-[11px]" style={{ color: 'var(--moni-text-tertiary)' }}>
            Nenhuma imagem anexada.
          </p>
        )}
        {podeEditar ? (
          <>
            <input
              ref={inputRef}
              type="file"
              accept="image/*"
              className="sr-only"
              disabled={uploading}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) onUpload(f);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              disabled={uploading}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                inputRef.current?.click();
              }}
              className="inline-flex min-h-[44px] items-center rounded-md px-2 py-1.5 text-xs font-medium sm:min-h-0"
              style={{
                border: '0.5px solid var(--moni-border-default)',
                background: 'var(--moni-surface-0)',
                color: 'var(--moni-text-secondary)',
              }}
            >
              {uploading ? 'Enviando…' : path ? 'Trocar imagem' : 'Anexar imagem'}
            </button>
            <p className="text-[10px]" style={{ color: 'var(--moni-text-tertiary)' }}>
              Imagens · até 10 MB
            </p>
            {erroLocal ? (
              <p className="text-[11px]" style={{ color: 'var(--moni-status-overdue-text)' }} role="alert">
                {erroLocal}
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

function EmpreendimentoBloco({
  item,
  index,
  total,
  kind,
  cardId,
  templateSalvo,
  podeEditar,
  salvandoId,
  uploadingOferta,
  erroUpload,
  onChange,
  onSalvar,
  onExcluir,
  onUploadOferta,
  ofertasExistentes,
  excluindoOfertaId,
  onExcluirOferta,
}: {
  item: ImobCardEmpreendimentoDraft;
  index: number;
  total: number;
  kind: 'empreendimento' | 'showroom';
  cardId: string;
  templateSalvo: boolean;
  podeEditar: boolean;
  salvandoId: string | null;
  uploadingOferta: boolean;
  erroUpload?: string | null;
  onChange: (key: keyof ImobCardEmpreendimentoDraft, value: string) => void;
  onSalvar: () => Promise<boolean>;
  onExcluir: () => void;
  onUploadOferta: (file: File) => void;
  ofertasExistentes: OfertaImobLink[];
  excluindoOfertaId: string | null;
  onExcluirOferta: (ofertaId: string) => void;
}) {
  const [isDirty, setIsDirty] = useState(false);
  const [statusBaseCasa, setStatusBaseCasa] = useState<'idle' | 'ok' | 'erro'>('idle');
  const [erroBaseCasa, setErroBaseCasa] = useState<string | null>(null);
  const salvandoBaseCasaRef = useRef(false);
  const setMoney = (key: ImobMoneyKey, value: string) => {
    if (key === 'valor_base_casa') {
      console.log('[DEBUG-MONEY] valor_base_casa onChange:', value);
      setStatusBaseCasa('idle');
      setErroBaseCasa(null);
    }
    handleCampo(key, value);
  };
  const produtoOpcoes = opcoesProdutoModeloComValorAtual(item.produto_modelo);
  const isShowroom = kind === 'showroom';
  const tituloFinal = isShowroom
    ? total > 1
      ? `Showroom ${index + 1} de ${total}`
      : 'Showroom'
    : total > 1
      ? `Oferta ${index + 1} de ${total}`
      : `Oferta ${index + 1}`;
  const temIdNoBanco = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
    String(item.id ?? '').trim(),
  );
  const salvando = salvandoId === item.id;
  const podeSalvarOferta = podeEditar && isDirty && !salvando;
  const podeCriarOferta = podeEditar && templateSalvo && temIdNoBanco && !isDirty && !salvando;

  function marcarDirty() {
    setIsDirty(true);
  }

  function handleCampo(key: keyof ImobCardEmpreendimentoDraft, value: string) {
    marcarDirty();
    onChange(key, value);
  }

  async function handleClickSalvar() {
    console.log('[SAVE-CLICK] id da oferta:', item.id);
    console.log('[SAVE-CLICK] valor_base_casa no draft:', item.valor_base_casa);
    console.log('[SAVE-CLICK] valor_base_casa no estado do input:', item.valor_base_casa ?? '');
    if (!podeSalvarOferta) return;
    const ok = await onSalvar();
    if (ok) setIsDirty(false);
  }

  async function handleBlurValorBaseCasa(raw: string) {
    if (!podeEditar || !temIdNoBanco || salvandoBaseCasaRef.current) return;
    const n = moedaPtBrParaNumero(raw || item.valor_base_casa || '');
    if (n == null || n <= 0) return;
    salvandoBaseCasaRef.current = true;
    setStatusBaseCasa('idle');
    setErroBaseCasa(null);
    const r = await salvarValorBaseCasa(item.id, cardId, n);
    salvandoBaseCasaRef.current = false;
    if (!r.ok) {
      setStatusBaseCasa('erro');
      setErroBaseCasa(r.error);
      return;
    }
    setStatusBaseCasa('ok');
  }

  return (
    <div
      className="space-y-3 rounded-lg p-2"
      style={{
        border: '0.5px solid var(--moni-border-default)',
        background: 'var(--moni-surface-50)',
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold" style={{ color: 'var(--moni-text-secondary)' }}>
          {tituloFinal}
        </p>
        {podeEditar && total > 0 ? (
          <button
            type="button"
            onClick={onExcluir}
            className="inline-flex min-h-[44px] items-center gap-1 rounded-md px-2 text-[11px] sm:min-h-0"
            style={{ color: 'var(--moni-text-secondary)' }}
            aria-label={isShowroom ? 'Remover showroom' : 'Remover oferta'}
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden />
            Remover
          </button>
        ) : null}
      </div>

      <div>
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--moni-text-tertiary)' }}>
          Modelo / Oferta
        </p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <label className="block sm:col-span-2">
            <span className={labelCls} style={labelStyle}>
              Produto / Modelo
            </span>
            {podeEditar ? (
              <select
                value={item.produto_modelo ?? ''}
                onChange={(e) => handleCampo('produto_modelo', e.target.value)}
                className={inputCls}
                style={inputStyle}
              >
                <option value="">Selecione</option>
                {produtoOpcoes.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            ) : (
              <div className="mt-0.5 text-xs" style={{ color: 'var(--moni-text-primary)' }}>
                {String(item.produto_modelo ?? '').trim() || '—'}
              </div>
            )}
          </label>
          <CampoTexto
            label="Título da oferta"
            value={item.titulo_oferta}
            podeEditar={podeEditar}
            onChange={(v) => handleCampo('titulo_oferta', v)}
          />
          <CampoTexto
            label="Ano de lançamento"
            value={item.ano_lancamento}
            podeEditar={podeEditar}
            onChange={(v) => handleCampo('ano_lancamento', v.replace(/\D/g, '').slice(0, 4))}
            placeholder="AAAA"
          />
          <CampoTexto
            label="Quartos"
            value={item.quartos}
            podeEditar={podeEditar}
            onChange={(v) => handleCampo('quartos', v)}
          />
          <CampoTexto
            label="Banheiros"
            value={item.banheiros}
            podeEditar={podeEditar}
            onChange={(v) => handleCampo('banheiros', v)}
          />
          <CampoTexto
            label="Vagas"
            value={item.vagas}
            podeEditar={podeEditar}
            onChange={(v) => handleCampo('vagas', v)}
          />
          <CampoTexto
            label="Área de Vendas (m²)"
            value={item.area_vendas_m2}
            podeEditar={podeEditar}
            onChange={(v) => handleCampo('area_vendas_m2', v)}
          />
          <CampoTexto
            label="Link Modelo"
            value={item.link_modelo}
            podeEditar={podeEditar}
            onChange={(v) => handleCampo('link_modelo', v)}
            placeholder="https://"
          />
          <CampoTexto
            label="Link Imagens e Planta"
            value={item.link_imagens_planta}
            podeEditar={podeEditar}
            onChange={(v) => handleCampo('link_imagens_planta', v)}
            placeholder="https://"
          />
          <div className="sm:col-span-2">
            <CampoTexto
              label="Descrição"
              value={item.descricao}
              podeEditar={podeEditar}
              onChange={(v) => handleCampo('descricao', v)}
              multiline
            />
          </div>
          <div className="sm:col-span-2">
            <AnexoImagem
              label="Imagem da Oferta"
          path={item.imagem_oferta_path ?? ''}
          nome={item.imagem_oferta_nome ?? ''}
              podeEditar={podeEditar}
              uploading={uploadingOferta}
              onUpload={(file) => {
                marcarDirty();
                onUploadOferta(file);
              }}
              erroLocal={erroUpload}
            />
          </div>
          {!isShowroom ? (
            <div className="sm:col-span-2">
              <CampoMoeda
                label="Valor base da casa (R$)"
                value={item.valor_base_casa ?? ''}
                podeEditar={podeEditar}
                onChange={(v) => setMoney('valor_base_casa', v)}
                onBlur={(v) => void handleBlurValorBaseCasa(v)}
              />
              <p className="mt-0.5 text-[10px]" style={{ color: 'var(--moni-text-tertiary)' }}>
                Custo de construção (input “Valor da casa” do simulador), antes do markup. Obrigatório.
              </p>
              {statusBaseCasa === 'ok' ? (
                <p className="mt-0.5 text-[10px]" style={{ color: 'var(--moni-green-800)' }}>
                  Valor base salvo
                </p>
              ) : null}
              {statusBaseCasa === 'erro' && erroBaseCasa ? (
                <p className="mt-0.5 text-[10px]" style={{ color: 'var(--moni-text-secondary)' }}>
                  {erroBaseCasa}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>

      {isShowroom ? (
        <div>
          <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--moni-text-tertiary)' }}>
            Dados gerais da simulação
          </p>
          <div className="space-y-2">
            <CampoMoeda
              label="Valor do imóvel à vista (R$)"
              value={item.valor_avista ?? ''}
              podeEditar={podeEditar}
              onChange={(v) => setMoney('valor_avista', v)}
            />
            <CampoMoeda
              label="Valor do acoplamento (R$)"
              value={item.valor_acoplamento ?? ''}
              podeEditar={podeEditar}
              onChange={(v) => setMoney('valor_acoplamento', v)}
            />
            <CampoMoeda
              label="Entrada (R$)"
              value={item.entrada ?? ''}
              podeEditar={podeEditar}
              onChange={(v) => setMoney('entrada', v)}
            />
            <CampoMoeda
              label="Parcelas mensais (R$)"
              value={item.parcelas_mensais ?? ''}
              podeEditar={podeEditar}
              onChange={(v) => setMoney('parcelas_mensais', v)}
            />
          </div>
        </div>
      ) : null}

      {podeEditar ? (
        <button
          type="button"
          onClick={() => void handleClickSalvar()}
          disabled={!podeSalvarOferta}
          className={`min-h-[44px] w-full rounded-md px-3 py-1.5 text-xs font-medium sm:min-h-0 ${
            !podeSalvarOferta ? 'opacity-50 cursor-not-allowed' : ''
          }`}
          style={{
            background: 'var(--moni-navy-800)',
            color: 'var(--moni-text-inverse, #fff)',
          }}
        >
          {salvando ? 'Salvando…' : isShowroom ? 'Salvar showroom' : 'Salvar oferta'}
        </button>
      ) : null}

      {!isShowroom ? (
        <div className="space-y-2">
          {ofertasExistentes.length > 0 ? (
            <ul className="flex flex-col gap-1">
              {ofertasExistentes.map((o) => (
                <li key={o.id} id={`oferta-revisao-${o.id}`} className="flex flex-col gap-1">
                  <div className="flex items-center gap-1">
                  <Link
                    href={`/loteadores/${cardId}/simulador-template/ofertas/${o.id}`}
                    className={btnOutlineCls}
                    style={{ ...btnOutlineStyle, flex: 1 }}
                  >
                    <Pencil className="mr-1 h-3 w-3 shrink-0" aria-hidden />
                    {o.nome}
                  </Link>
                  <button
                    type="button"
                    onClick={() => onExcluirOferta(o.id)}
                    disabled={excluindoOfertaId === o.id}
                    className="inline-flex min-h-[44px] items-center justify-center rounded-md px-2 sm:min-h-0"
                    style={{
                      border: 'var(--moni-border-width) solid var(--moni-border-default)',
                      color: 'var(--moni-text-secondary)',
                    }}
                    aria-label={`Apagar oferta ${o.nome}`}
                  >
                    {excluindoOfertaId === o.id ? (
                      <span className="text-[10px]">...</span>
                    ) : (
                      <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    )}
                  </button>
                  </div>
                  {o.revisaoMotivo != null ? (
                    <p
                      className="moni-tag-atencao px-2 py-1 text-[11px]"
                      style={{
                        borderRadius: 'var(--moni-radius-md)',
                        fontFamily: 'var(--moni-font-sans)',
                      }}
                    >
                      {o.revisaoMotivo
                        ? `Precisa de revisão: ${o.revisaoMotivo}`
                        : 'Precisa de revisão'}
                    </p>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}
          {podeEditar ? (
            templateSalvo ? (
              podeCriarOferta ? (
                <Link
                  href={`/loteadores/${cardId}/simulador-template/ofertas?empreendimento=${item.id}`}
                  className={btnOutlineCls}
                  style={btnOutlineStyle}
                >
                  {ofertasExistentes.length > 0 ? 'Criar nova oferta' : 'Criar Oferta'}
                </Link>
              ) : (
                <span
                  className={`${btnOutlineCls} opacity-50 cursor-not-allowed`}
                  style={btnOutlineStyle}
                  aria-disabled="true"
                >
                  {ofertasExistentes.length > 0 ? 'Criar nova oferta' : 'Criar Oferta'}
                </span>
              )
            ) : (
              <p className="text-[11px]" style={{ color: 'var(--moni-text-tertiary)' }}>
                Crie o template do loteador acima antes de gerar a oferta.
              </p>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function aplicarLegadoProduto(
  itens: ImobCardEmpreendimentoDraft[],
  legado: string,
): ImobCardEmpreendimentoDraft[] {
  const leg = legado.trim();
  if (!leg || itens.length === 0) return itens;
  const idxShowroom = itens.findIndex((it) => it.tipo === 'showroom' && !it.produto_modelo.trim());
  const idx =
    idxShowroom >= 0 ? idxShowroom : itens.findIndex((it) => !String(it.produto_modelo ?? '').trim());
  if (idx < 0) return itens;
  return itens.map((it, i) => (i === idx ? { ...it, produto_modelo: leg } : it));
}

export function KanbanCardModalSimulacoesImob({
  cardId,
  podeEditar,
  prefetch = null,
  esperarPrefetch = false,
  legadoProdutoModeloCasa = '',
  mostrarTemplate = false,
}: Props) {
  const pathname = usePathname();
  const prefetchOk = prefetch?.cardId === cardId ? prefetch : null;
  const [itens, setItens] = useState<ImobCardEmpreendimentoDraft[]>(() =>
    aplicarOfertasMarcadasNoCliente(
      cardId,
      aplicarLegadoProduto(prefetchOk?.itens ?? [], legadoProdutoModeloCasa),
    ),
  );
  const [modelo, setModelo] = useState<ImobCardModeloDraft>(
    () => prefetchOk?.modelo ?? emptyImobCardModeloDraft(),
  );
  const [loading, setLoading] = useState(!prefetchOk);
  const [erro, setErro] = useState<string | null>(prefetchOk?.error ?? null);
  const [msg, setMsg] = useState<string | null>(null);
  const [salvandoId, setSalvandoId] = useState<string | null>(null);
  const [salvandoModelo, setSalvandoModelo] = useState(false);
  const [criandoTipo, setCriandoTipo] = useState<'empreendimento' | 'showroom' | null>(null);
  const [uploadingPrincipal, setUploadingPrincipal] = useState(false);
  const [uploadingOfertaId, setUploadingOfertaId] = useState<string | null>(null);
  const [templateSalvo, setTemplateSalvo] = useState(
    () =>
      Boolean(mostrarTemplate && prefetchOk?.templateSalvo) ||
      (mostrarTemplate && simuladorTemplateMarcadoNoCliente(cardId)),
  );
  const [erroUploadPrincipal, setErroUploadPrincipal] = useState<string | null>(null);
  const [erroUploadOferta, setErroUploadOferta] = useState<{ id: string; msg: string } | null>(null);
  const [ofertasPorEmp, setOfertasPorEmp] = useState<Map<string, OfertaImobLink[]>>(
    new Map(),
  );
  const [marcadasRevisao, setMarcadasRevisao] = useState<string[]>([]);
  const [ajustandoRevisao, setAjustandoRevisao] = useState(false);
  const [resumoAjuste, setResumoAjuste] = useState<ResumoRecalculoOfertas | null>(null);
  const [excluindoOfertaId, setExcluindoOfertaId] = useState<string | null>(null);
  const itensRef = useRef(itens);
  itensRef.current = itens;
  const modeloRef = useRef(modelo);
  modeloRef.current = modelo;
  const imobIgnorarModeloRef = useRef(true);
  const imobIgnorarItensRef = useRef(true);
  const imobModeloDirtyRef = useRef(false);
  const imobItensDirtyRef = useRef(false);
  const imobHydratedCardId = useRef<string | null>(prefetchOk ? cardId : null);

  const carregarOfertas = useCallback(async () => {
    if (!mostrarTemplate) return;
    const { data } = await createClient()
      .from('simulacoes_pagamento')
      .select('id, nome, inputs, resultado')
      .eq('kanban_card_id', cardId)
      .not('nome', 'is', null)
      .limit(200);
    const map = new Map<string, OfertaImobLink[]>();
    for (const row of data ?? []) {
      const inputs =
        row.inputs && typeof row.inputs === 'object' && !Array.isArray(row.inputs)
          ? (row.inputs as Record<string, unknown>)
          : {};
      const empId = empreendimentoIdDaOferta({ inputs });
      if (!empId) continue;
      const nome = String(row.nome ?? '').trim();
      if (!nome) continue;
      const list = map.get(empId) ?? [];
      const revisao = resultadoPrecisaRevisao(row.resultado);
      list.push({
        id: row.id as string,
        nome,
        revisaoMotivo: revisao.precisa ? revisao.motivo ?? '' : null,
      });
      map.set(empId, list);
    }
    setOfertasPorEmp(map);
  }, [cardId, mostrarTemplate]);

  const handleExcluirOferta = useCallback(
    async (ofertaId: string) => {
      setExcluindoOfertaId(ofertaId);
      const r = await excluirOfertaSimulacao(ofertaId, cardId);
      setExcluindoOfertaId(null);
      if (!r.ok) {
        setMsg(`Erro ao apagar oferta: ${r.error}`);
        return;
      }
      await carregarOfertas();
    },
    [cardId, carregarOfertas],
  );

  const showrooms = itens.filter((it) => (it.tipo ?? 'empreendimento') === 'showroom');
  const empreendimentos = itens.filter((it) => (it.tipo ?? 'empreendimento') !== 'showroom');
  const idsImob = idsEmpreendimentoImobDoCard(empreendimentos);
  const ofertasEmRevisaoLista: { id: string; nome: string; motivo: string }[] = [];
  for (const item of empreendimentos) {
    if (!idsImob.has(item.id)) continue;
    for (const oferta of ofertasPorEmp.get(item.id) ?? []) {
      if (oferta.revisaoMotivo == null) continue;
      ofertasEmRevisaoLista.push({
        id: oferta.id,
        nome: oferta.nome,
        motivo: oferta.revisaoMotivo,
      });
    }
  }
  const ofertasEmRevisao = ofertasEmRevisaoLista.length;
  const idsRevisao = ofertasEmRevisaoLista.map((oferta) => oferta.id).join('|');
  useEffect(() => {
    setMarcadasRevisao(idsRevisao ? idsRevisao.split('|') : []);
  }, [idsRevisao]);
  const slugJornada = String(modelo.page_slug ?? '').trim();
  const temOfertaCadastrada = Array.from(ofertasPorEmp.values()).some((list) => list.length > 0);
  const podeAcessarJornada = temOfertaCadastrada && Boolean(slugJornada);
  const tituloJornadaDesabilitada = !temOfertaCadastrada
    ? 'Crie pelo menos uma oferta para habilitar'
    : 'Este empreendimento ainda não tem slug da jornada pública.';

  const recarregar = useCallback(async () => {
    setLoading(true);
    setErro(null);
    const r = await carregarImobSimulacoesCard(createClient(), cardId);
    setLoading(false);
    if (!r.ok) {
      setErro(r.error);
      return;
    }
    imobHydratedCardId.current = cardId;
    imobIgnorarModeloRef.current = true;
    imobIgnorarItensRef.current = true;
    setItens(
      aplicarOfertasMarcadasNoCliente(
        cardId,
        aplicarLegadoProduto(r.itens, legadoProdutoModeloCasa),
      ),
    );
    setModelo(r.modelo);
    void carregarOfertas();
  }, [cardId, legadoProdutoModeloCasa, carregarOfertas]);

  useEffect(() => {
    if (!mostrarTemplate) {
      setTemplateSalvo(false);
      return;
    }
    const aplicarLocal = () => {
      if (simuladorTemplateMarcadoNoCliente(cardId)) setTemplateSalvo(true);
      setItens((prev) => aplicarOfertasMarcadasNoCliente(cardId, prev));
    };
    aplicarLocal();
    let ativo = true;
    const carregarTemplate = () => {
      void existeSimuladorTemplateDoCard(createClient(), cardId)
        .then((existe) => {
          if (!ativo) return;
          setTemplateSalvo(existe || simuladorTemplateMarcadoNoCliente(cardId));
        })
        .catch(() => {
          if (!ativo) return;
          if (!simuladorTemplateMarcadoNoCliente(cardId)) setTemplateSalvo(false);
        });
    };
    carregarTemplate();
    void carregarOfertas();
    const unsub = subscribeSimuladorCardUi(cardId, aplicarLocal);
    const onVisivel = () => {
      if (document.visibilityState === 'hidden') return;
      aplicarLocal();
      carregarTemplate();
      void carregarOfertas();
    };
    window.addEventListener('focus', onVisivel);
    window.addEventListener('pageshow', onVisivel);
    document.addEventListener('visibilitychange', onVisivel);
    return () => {
      ativo = false;
      unsub();
      window.removeEventListener('focus', onVisivel);
      window.removeEventListener('pageshow', onVisivel);
      document.removeEventListener('visibilitychange', onVisivel);
    };
  }, [cardId, mostrarTemplate, pathname, carregarOfertas]);

  useEffect(() => {
    if (imobHydratedCardId.current && imobHydratedCardId.current !== cardId) {
      imobHydratedCardId.current = null;
    }
    if (prefetch?.cardId === cardId) {
      if (imobHydratedCardId.current === cardId) return;
      imobHydratedCardId.current = cardId;
      imobIgnorarModeloRef.current = true;
      imobIgnorarItensRef.current = true;
      setItens(
        aplicarOfertasMarcadasNoCliente(
          cardId,
          aplicarLegadoProduto(prefetch.itens, legadoProdutoModeloCasa),
        ),
      );
      setModelo(prefetch.modelo);
      setErro(prefetch.error);
      setLoading(false);
      if (typeof prefetch.templateSalvo === 'boolean') {
        setTemplateSalvo(prefetch.templateSalvo || simuladorTemplateMarcadoNoCliente(cardId));
      }
      return;
    }
    if (esperarPrefetch) return;
    void recarregar();
  }, [cardId, prefetch, esperarPrefetch, recarregar, legadoProdutoModeloCasa]);

  useEffect(() => {
    const onPageShow = () => {
      void recarregar();
    };
    window.addEventListener('pageshow', onPageShow);
    return () => {
      window.removeEventListener('pageshow', onPageShow);
    };
  }, [recarregar]);

  async function handleSalvarModelo() {
    setSalvandoModelo(true);
    setErro(null);
    setMsg(null);
    const r = await salvarImobCardModelo(cardId, modelo);
    setSalvandoModelo(false);
    if (!r.ok) {
      setErro(r.error);
      return;
    }
    setMsg('Dados do loteamento salvos.');
  }

  async function handleUploadPrincipal(file: File) {
    if (file.size > 10 * 1024 * 1024) {
      const msg = 'Imagem muito grande. Use arquivo de até 10 MB.';
      setErro(msg);
      setErroUploadPrincipal(msg);
      return;
    }
    setUploadingPrincipal(true);
    setErro(null);
    setErroUploadPrincipal(null);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.set('cardId', cardId);
      fd.set('file', file);
      const r = await uploadImobImagemPrincipal(fd);
      if (!r.ok) {
        setErro(r.error);
        setErroUploadPrincipal(r.error);
        return;
      }
      setModelo((m) => ({
        ...m,
        imagem_principal_path: r.path,
        imagem_principal_nome: r.nome,
      }));
      setMsg('Imagem principal anexada.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Falha ao enviar imagem.';
      setErro(msg);
      setErroUploadPrincipal(msg);
    } finally {
      setUploadingPrincipal(false);
    }
  }

  async function handleSalvar(id: string): Promise<boolean> {
    const item = itensRef.current.find((it) => it.id === id);
    if (!item) return false;
    console.log('[DEBUG-MONEY] save draft valor_base_casa:', item.valor_base_casa);
    setSalvandoId(item.id);
    setErro(null);
    setMsg(null);
    const r = await salvarImobSimulacaoEmpreendimento(cardId, item);
    setSalvandoId(null);
    if (!r.ok) {
      setErro(r.error);
      return false;
    }
    setMsg(item.tipo === 'showroom' ? 'Showroom salvo.' : 'Oferta salva.');
    return true;
  }

  useEffect(() => {
    if (imobHydratedCardId.current !== cardId) return;
    if (imobIgnorarModeloRef.current) {
      imobIgnorarModeloRef.current = false;
      return;
    }
    imobModeloDirtyRef.current = true;
    const timer = setTimeout(() => {
      imobModeloDirtyRef.current = false;
      void salvarImobCardModelo(cardId, modeloRef.current);
    }, 700);
    return () => clearTimeout(timer);
  }, [modelo, cardId]);

  useEffect(() => {
    if (imobHydratedCardId.current !== cardId) return;
    if (imobIgnorarItensRef.current) {
      imobIgnorarItensRef.current = false;
      return;
    }
    imobItensDirtyRef.current = true;
    const lista = itens;
    const timer = setTimeout(() => {
      imobItensDirtyRef.current = false;
      void Promise.all(lista.map((item) => salvarImobSimulacaoEmpreendimento(cardId, item)));
    }, 800);
    return () => clearTimeout(timer);
  }, [itens, cardId]);

  useEffect(() => {
    return () => {
      if (imobModeloDirtyRef.current) {
        imobModeloDirtyRef.current = false;
        void salvarImobCardModelo(cardId, modeloRef.current);
      }
      if (imobItensDirtyRef.current) {
        imobItensDirtyRef.current = false;
        const lista = itensRef.current;
        void Promise.all(lista.map((item) => salvarImobSimulacaoEmpreendimento(cardId, item)));
      }
    };
  }, [cardId]);

  async function handleCriar(tipo: 'empreendimento' | 'showroom') {
    setCriandoTipo(tipo);
    setErro(null);
    setMsg(null);
    const r = await criarImobSimulacaoEmpreendimento(cardId, tipo);
    setCriandoTipo(null);
    if (!r.ok) {
      setErro(r.error);
      return;
    }
    setItens((prev) => aplicarLegadoProduto([...prev, r.item], legadoProdutoModeloCasa));
  }

  async function handleExcluir(id: string, tipo: 'empreendimento' | 'showroom') {
    const ok = window.confirm(
      tipo === 'showroom' ? 'Remover este showroom da simulação?' : 'Remover esta oferta da simulação?',
    );
    if (!ok) return;
    setErro(null);
    setMsg(null);
    const r = await excluirImobSimulacaoEmpreendimento(cardId, id);
    if (!r.ok) {
      setErro(r.error);
      return;
    }
    setItens((prev) => prev.filter((it) => it.id !== id));
  }

  async function handleUploadOferta(empId: string, file: File) {
    if (file.size > 10 * 1024 * 1024) {
      const msg = 'Imagem muito grande. Use arquivo de até 10 MB.';
      setErro(msg);
      setErroUploadOferta({ id: empId, msg });
      return;
    }
    setUploadingOfertaId(empId);
    setErro(null);
    setErroUploadOferta(null);
    setMsg(null);
    try {
      const fd = new FormData();
      fd.set('cardId', cardId);
      fd.set('empreendimentoId', empId);
      fd.set('file', file);
      const r = await uploadImobImagemOferta(fd);
      if (!r.ok) {
        setErro(r.error);
        setErroUploadOferta({ id: empId, msg: r.error });
        return;
      }
      setItens((prev) =>
        prev.map((it) =>
          it.id === empId
            ? { ...it, imagem_oferta_path: r.path, imagem_oferta_nome: r.nome }
            : it,
        ),
      );
      setMsg('Imagem da oferta anexada.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : 'Falha ao enviar imagem.';
      setErro(msg);
      setErroUploadOferta({ id: empId, msg });
    } finally {
      setUploadingOfertaId(null);
    }
  }

  if (loading) {
    return (
      <p className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--moni-text-tertiary)' }}>
        <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
        Carregando modelo e simulações…
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {mostrarTemplate && ofertasEmRevisao > 0 ? (
        <div
          className="flex flex-col gap-2 px-3 py-3"
          role="status"
          style={{
            background: 'var(--moni-status-attention-bg)',
            color: 'var(--moni-status-attention-text)',
            border: 'var(--moni-border-width) solid var(--moni-status-attention-border)',
            borderRadius: 'var(--moni-radius-md)',
            fontFamily: 'var(--moni-font-sans)',
          }}
        >
          <p className="text-sm">{textoFaixaRevisaoCard(ofertasEmRevisao)}</p>
          <label className="flex min-h-[44px] items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={
                ofertasEmRevisaoLista.length > 0 &&
                ofertasEmRevisaoLista.every((oferta) => marcadasRevisao.includes(oferta.id))
              }
              onChange={() => {
                const todas = ofertasEmRevisaoLista.every((oferta) => marcadasRevisao.includes(oferta.id));
                setMarcadasRevisao(todas ? [] : ofertasEmRevisaoLista.map((oferta) => oferta.id));
              }}
              style={{ accentColor: 'var(--moni-navy-800)' }}
            />
            Selecionar todas
          </label>
          <ul className="flex flex-col gap-2">
            {ofertasEmRevisaoLista.map((oferta) => (
              <li
                key={oferta.id}
                className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
              >
                <label className="flex min-h-[44px] items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={marcadasRevisao.includes(oferta.id)}
                    onChange={() =>
                      setMarcadasRevisao((atual) =>
                        atual.includes(oferta.id)
                          ? atual.filter((id) => id !== oferta.id)
                          : [...atual, oferta.id],
                      )
                    }
                    style={{ accentColor: 'var(--moni-navy-800)' }}
                  />
                  {oferta.nome}
                </label>
                <Link
                  href={`/loteadores/${cardId}/simulador-template/ofertas/${oferta.id}?editar=1`}
                  className="inline-flex min-h-[44px] items-center underline"
                  style={{ color: 'inherit', fontFamily: 'var(--moni-font-sans)' }}
                >
                  Revisar oferta
                </Link>
              </li>
            ))}
          </ul>
          <button
            type="button"
            disabled={ajustandoRevisao || marcadasRevisao.length === 0}
            onClick={() => {
              void (async () => {
                setAjustandoRevisao(true);
                setErro(null);
                const r = await ajustarOfertasSelecionadasParaMinimos(cardId, marcadasRevisao);
                setAjustandoRevisao(false);
                if (!r.ok) {
                  setErro(r.error);
                  return;
                }
                setResumoAjuste(r.resumo);
                await carregarOfertas();
              })();
            }}
            className="inline-flex min-h-[44px] items-center justify-center px-4 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-60"
            style={{
              background: 'var(--moni-navy-800)',
              borderRadius: 'var(--moni-radius-md)',
              fontFamily: 'var(--moni-font-sans)',
            }}
          >
            {ajustandoRevisao ? 'Ajustando…' : 'Ajustar selecionadas para os valores mínimos'}
          </button>
          {resumoAjuste ? (
            <div className="flex flex-col gap-2 text-sm" style={{ color: 'inherit' }}>
              {resumoAjuste.ajustadas.map((item) => (
                <p key={item.id}>{item.texto}</p>
              ))}
              {resumoAjuste.revisao.length > 0 ? (
                <div className="flex flex-col gap-2">
                  <p>{textoListaRevisaoResumo(resumoAjuste.revisao.length)}</p>
                  {resumoAjuste.revisao.map((item) => (
                    <div
                      key={item.id}
                      className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <p>
                        {item.nome}
                        {item.motivo ? ` — ${item.motivo}` : ''}
                      </p>
                      <Link
                        href={`/loteadores/${cardId}/simulador-template/ofertas/${item.id}?editar=1`}
                        className="inline-flex min-h-[44px] items-center underline"
                        style={{ color: 'inherit' }}
                      >
                        Revisar oferta
                      </Link>
                    </div>
                  ))}
                </div>
              ) : null}
              {resumoAjuste.erros.length > 0 ? (
                <p>Não foi possível recalcular: {resumoAjuste.erros.map((item) => item.nome).join(', ')}</p>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
      <div
        className="space-y-2 rounded-lg p-2"
        style={{
          border: '0.5px solid var(--moni-border-default)',
          background: 'var(--moni-surface-50)',
        }}
      >
        <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--moni-text-tertiary)' }}>
          Dados do loteamento
        </p>
        <label className="block">
          <span className={labelCls} style={labelStyle}>
            Status do Loteamento
          </span>
          {podeEditar ? (
            <select
              value={modelo.status_imovel}
              onChange={(e) => setModelo((m) => ({ ...m, status_imovel: e.target.value }))}
              className={inputCls}
              style={inputStyle}
            >
              <option value="">Selecione</option>
              {IMOB_STATUS_IMOVEL.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.label}
                </option>
              ))}
            </select>
          ) : (
            <div className="mt-0.5 text-xs" style={{ color: 'var(--moni-text-primary)' }}>
              {labelStatusImovel(modelo.status_imovel)}
            </div>
          )}
        </label>
        {podeEditar ? (
          <button
            type="button"
            onClick={() => void handleSalvarModelo()}
            disabled={salvandoModelo}
            className="min-h-[44px] w-full rounded-md px-3 py-1.5 text-xs font-medium sm:min-h-0"
            style={{
              background: 'var(--moni-navy-800)',
              color: 'var(--moni-text-inverse, #fff)',
            }}
          >
            {salvandoModelo ? 'Salvando…' : 'Salvar status do loteamento'}
          </button>
        ) : null}
      </div>

      {mostrarTemplate ? (
        <div
          className="space-y-2 rounded-lg p-2"
          style={{
            border: '0.5px solid var(--moni-border-default)',
            background: 'var(--moni-surface-50)',
          }}
        >
          <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--moni-text-tertiary)' }}>
            Simulação de pagamentos - Template
          </p>
          {templateSalvo ? (
            <Link
              href={`/loteadores/${cardId}/simulador-template`}
              className={btnDarkCls}
              style={btnDarkStyle}
            >
              Ver Template
            </Link>
          ) : podeEditar ? (
            <Link
              href={`/loteadores/${cardId}/simulador-template`}
              className={btnDarkCls}
              style={btnDarkStyle}
            >
              Criar Template
            </Link>
          ) : (
            <p className="text-[11px]" style={{ color: 'var(--moni-text-tertiary)' }}>
              Nenhum template neste card.
            </p>
          )}
        </div>
      ) : null}

      {erro ? (
        <div
          className="rounded-md px-2 py-1.5 text-[11px]"
          style={{
            border: '0.5px solid var(--moni-status-overdue-border)',
            background: 'var(--moni-status-overdue-bg)',
            color: 'var(--moni-status-overdue-text)',
          }}
          role="alert"
        >
          {erro}
        </div>
      ) : null}
      {msg ? (
        <div
          className="rounded-md px-2 py-1.5 text-[11px]"
          style={{
            border: '0.5px solid var(--moni-status-done-border)',
            background: 'var(--moni-status-done-bg)',
            color: 'var(--moni-status-done-text)',
          }}
          role="status"
        >
          {msg}
        </div>
      ) : null}

      <div
        className="space-y-2 rounded-lg p-2"
        style={{
          border: '0.5px solid var(--moni-border-default)',
          background: 'var(--moni-surface-50)',
        }}
      >
        <p className="text-[10px] font-semibold uppercase tracking-wide" style={{ color: 'var(--moni-text-tertiary)' }}>
          Showroom
        </p>
        <AnexoImagem
          label="Imagem Principal"
          path={modelo.imagem_principal_path ?? ''}
          nome={modelo.imagem_principal_nome ?? ''}
          podeEditar={podeEditar}
          uploading={uploadingPrincipal}
          onUpload={(f) => void handleUploadPrincipal(f)}
          erroLocal={erroUploadPrincipal}
        />
        <CampoMoeda
          label="A partir de"
          value={modelo.preco_a_partir_de}
          podeEditar={podeEditar}
          onChange={(v) => setModelo((m) => ({ ...m, preco_a_partir_de: v }))}
        />
        {podeEditar ? (
          <button
            type="button"
            onClick={() => void handleSalvarModelo()}
            disabled={salvandoModelo}
            className="min-h-[44px] w-full rounded-md px-3 py-1.5 text-xs font-medium sm:min-h-0"
            style={{
              background: 'var(--moni-navy-800)',
              color: 'var(--moni-text-inverse, #fff)',
            }}
          >
            {salvandoModelo ? 'Salvando…' : 'Salvar “A partir de”'}
          </button>
        ) : null}
        {showrooms.length === 0 ? (
          <p className="text-[11px]" style={{ color: 'var(--moni-text-secondary)' }}>
            Nenhum showroom neste card.
          </p>
        ) : (
          <div className="space-y-3">
            {showrooms.map((item, idx) => (
              <EmpreendimentoBloco
                key={item.id}
                item={item}
                index={idx}
                total={showrooms.length}
                kind="showroom"
                cardId={cardId}
                templateSalvo={templateSalvo}
                podeEditar={podeEditar}
                salvandoId={salvandoId}
                uploadingOferta={uploadingOfertaId === item.id}
                erroUpload={erroUploadOferta?.id === item.id ? erroUploadOferta.msg : null}
                onChange={(key, value) => patchDraft(setItens, item.id, key, value)}
                onSalvar={() => handleSalvar(item.id)}
                onExcluir={() => void handleExcluir(item.id, 'showroom')}
                onUploadOferta={(f) => void handleUploadOferta(item.id, f)}
                ofertasExistentes={[]}
                excluindoOfertaId={null}
                onExcluirOferta={() => {}}
              />
            ))}
          </div>
        )}
        {podeEditar ? (
          <button
            type="button"
            onClick={() => void handleCriar('showroom')}
            disabled={criandoTipo != null}
            className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium sm:min-h-0"
            style={{
              border: '0.5px solid var(--moni-border-default)',
              background: 'var(--moni-surface-0)',
              color: 'var(--moni-text-secondary)',
            }}
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            {criandoTipo === 'showroom' ? 'Adicionando…' : 'Adicionar showroom'}
          </button>
        ) : null}
      </div>

      <p className="text-[10px] leading-snug" style={{ color: 'var(--moni-text-tertiary)' }}>
        Por oferta: parâmetros do simulador. Valor quitado, sinal e parcela mensal do
        cliente são preenchidos na simulação, não neste card.
      </p>

      {empreendimentos.length === 0 ? (
        <p className="text-[11px]" style={{ color: 'var(--moni-text-secondary)' }}>
          Nenhuma oferta neste card.
        </p>
      ) : (
        <div className="space-y-3">
          {empreendimentos.map((item, idx) => (
              <EmpreendimentoBloco
                key={item.id}
                item={item}
                index={idx}
                total={empreendimentos.length}
                kind="empreendimento"
                cardId={cardId}
                templateSalvo={templateSalvo}
                podeEditar={podeEditar}
              salvandoId={salvandoId}
              uploadingOferta={uploadingOfertaId === item.id}
              erroUpload={erroUploadOferta?.id === item.id ? erroUploadOferta.msg : null}
              onChange={(key, value) => patchDraft(setItens, item.id, key, value)}
              onSalvar={() => handleSalvar(item.id)}
              onExcluir={() => void handleExcluir(item.id, 'empreendimento')}
              onUploadOferta={(f) => void handleUploadOferta(item.id, f)}
              ofertasExistentes={ofertasPorEmp.get(item.id) ?? []}
              excluindoOfertaId={excluindoOfertaId}
              onExcluirOferta={handleExcluirOferta}
            />
          ))}
        </div>
      )}

      {podeEditar ? (
        <button
          type="button"
          onClick={() => void handleCriar('empreendimento')}
          disabled={criandoTipo != null}
          className="inline-flex min-h-[44px] w-full items-center justify-center gap-1 rounded-md px-2 py-1.5 text-xs font-medium sm:min-h-0"
          style={{
            border: '0.5px solid var(--moni-border-default)',
            background: 'var(--moni-surface-0)',
            color: 'var(--moni-text-secondary)',
          }}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden />
          {criandoTipo === 'empreendimento' ? 'Adicionando…' : 'Adicionar oferta'}
        </button>
      ) : null}

      {mostrarTemplate ? (
        <div
          className="space-y-2 rounded-lg p-2"
          style={{
            border: '0.5px solid var(--moni-border-default)',
            background: 'var(--moni-surface-50)',
          }}
        >
          <p
            className="text-[10px] font-semibold uppercase tracking-wide"
            style={{ color: 'var(--moni-text-tertiary)' }}
          >
            Jornada do Cliente - Moní
          </p>
          {podeAcessarJornada ? (
            <a
              href={`/empreendimento/${encodeURIComponent(slugJornada)}`}
              target="_blank"
              rel="noopener noreferrer"
              className={btnDarkCls}
              style={btnDarkStyle}
            >
              Acessar Jornada
            </a>
          ) : (
            <button
              type="button"
              disabled
              title={tituloJornadaDesabilitada}
              className={`${btnDarkCls} cursor-not-allowed opacity-50`}
              style={btnDarkStyle}
            >
              Acessar Jornada
            </button>
          )}
        </div>
      ) : null}
    </div>
  );
}
