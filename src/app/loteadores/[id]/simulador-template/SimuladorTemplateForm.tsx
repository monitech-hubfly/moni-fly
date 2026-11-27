'use client';

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  preverRevisaoTemplateDoCard,
  salvarSimuladorTemplateDoCard,
} from '@/lib/actions/loteamento-simulador-template';
import { gerarSlugCard } from '@/lib/utils/slug';
import { CampoNumeroBr } from '@/components/simulador/CampoNumeroBr';
import {
  MENSAGEM_PREENCHA_CAMPO,
  MENSAGEM_PREENCHA_TEMPLATE,
  PCT_FIELDS,
  PCT_TAXA_GESTAO_PADRAO_UI,
  PRAZO_OBRA_MESES_MINIMO,
  PRAZO_OBRA_MESES_PADRAO,
  VALOR_TAXA_GESTAO_FIXO_PADRAO_UI,
  chavesVaziasDoRascunhoTemplate,
  rowToSimuladorTemplateDraft,
  type LoteamentoSimuladorTemplateDraft,
  type PremissaEntradaTipo,
  type TipoJurosCp,
  type TipoTaxaGestao,
} from '@/lib/loteamento-simulador-template';
import { marcarSimuladorTemplateSalvo } from '@/lib/simulador/simulador-card-ui-state';
import {
  formatarNumeroInput,
  parsearNumeroInput,
} from '@/lib/simulador/formatar-numero-input';
import {
  textoListaRevisaoResumo,
  textoOfertasAtualizadas,
  textoPreviaRevisao,
  type OfertaEmRevisao,
  type ResumoRecalculoOfertas,
} from '@/lib/simulador/revisao-oferta';

type Props = {
  cardId: string;
  cardTitulo: string;
  nomeCondominio: string | null;
  draftInicial: LoteamentoSimuladorTemplateDraft;
  jaSalvoInicial: boolean;
  pageSlugInicial: string | null;
  linkMoniInicial: string | null;
  pageAtivaInicial: boolean;
};

function slugInicialDoCard(cardId: string, nomeCondominio: string | null): string {
  return gerarSlugCard(nomeCondominio, cardId);
}

const fieldCls =
  'mt-1 min-h-[44px] w-full rounded-[var(--moni-radius-md)] px-3 py-2 text-sm outline-none';
const fieldStyle = {
  border: 'var(--moni-border-width) solid var(--moni-border-default)',
  background: 'var(--moni-surface-0)',
  color: 'var(--moni-text-primary)',
  fontFamily: 'var(--moni-font-sans)',
} as const;
const fieldStyleVazio = {
  ...fieldStyle,
  border: 'var(--moni-border-width) solid var(--moni-status-overdue-border)',
  boxShadow: '0 0 0 1px var(--moni-status-overdue-border)',
} as const;
const labelCls = 'text-xs font-medium';
const labelStyle = { color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' } as const;
const hintStyle = { color: 'var(--moni-text-tertiary)', fontFamily: 'var(--moni-font-sans)' } as const;

export function SimuladorTemplateForm({
  cardId,
  cardTitulo,
  nomeCondominio,
  draftInicial,
  jaSalvoInicial,
  pageSlugInicial,
  linkMoniInicial,
  pageAtivaInicial,
}: Props) {
  const router = useRouter();
  const [draft, setDraft] = useState(draftInicial);
  const draftRef = useRef(draftInicial);
  const [rascunhoBase, setRascunhoBase] = useState(() => JSON.stringify(draftInicial));
  const rascunhoBaseRef = useRef(JSON.stringify(draftInicial));
  const [pageSlug, setPageSlug] = useState(() =>
    slugInicialDoCard(cardId, nomeCondominio),
  );
  const [pageSlugSalvo, setPageSlugSalvo] = useState(() => String(pageSlugInicial ?? '').trim());
  const [linkMoni, setLinkMoni] = useState<string | null>(linkMoniInicial);
  const [pageAtiva, setPageAtiva] = useState(pageAtivaInicial);
  const [slugError, setSlugError] = useState<string | null>(null);
  const [jaSalvo, setJaSalvo] = useState(jaSalvoInicial);
  const [salvando, setSalvando] = useState(false);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [previa, setPrevia] = useState<{
    draft: LoteamentoSimuladorTemplateDraft;
    slug: string;
    revisao: OfertaEmRevisao[];
  } | null>(null);
  const [marcadasPrevia, setMarcadasPrevia] = useState<string[]>([]);
  const [resumo, setResumo] = useState<ResumoRecalculoOfertas | null>(null);
  const [copiadoMoni, setCopiadoMoni] = useState(false);

  useEffect(() => {
    if (JSON.stringify(draftRef.current) !== rascunhoBaseRef.current) return;
    draftRef.current = draftInicial;
    setDraft(draftInicial);
    const serial = JSON.stringify(draftInicial);
    rascunhoBaseRef.current = serial;
    setRascunhoBase(serial);
    setPageSlug(slugInicialDoCard(cardId, nomeCondominio));
    setPageSlugSalvo(String(pageSlugInicial ?? '').trim());
    setLinkMoni(linkMoniInicial);
    setPageAtiva(pageAtivaInicial);
    setJaSalvo(jaSalvoInicial);
  }, [cardId, nomeCondominio, draftInicial, pageSlugInicial, linkMoniInicial, pageAtivaInicial, jaSalvoInicial]);

  useEffect(() => {
    if (!mensagem) return;
    const t = window.setTimeout(() => setMensagem(null), 8000);
    return () => window.clearTimeout(t);
  }, [mensagem]);

  const setCampo = <K extends keyof LoteamentoSimuladorTemplateDraft>(
    key: K,
    value: LoteamentoSimuladorTemplateDraft[K],
  ) => {
    const next = { ...draftRef.current, [key]: value };
    draftRef.current = next;
    setDraft(next);
    setMensagem(null);
    setErro(null);
  };

  const prazoNum = useMemo(
    () => (draft.prazo_obra_meses.trim() === '' ? NaN : parsearNumeroInput(draft.prazo_obra_meses)),
    [draft.prazo_obra_meses],
  );

  const temAlteracoes =
    JSON.stringify(draft) !== rascunhoBase || pageSlug.trim().toLowerCase() !== pageSlugSalvo.trim().toLowerCase();
  const camposVazios = useMemo(() => new Set(chavesVaziasDoRascunhoTemplate(draft)), [draft]);
  const formularioIncompleto = camposVazios.size > 0;
  const podeSalvar = !salvando && !formularioIncompleto && (!jaSalvo || temAlteracoes);

  function aplicarErroSalvar(error: string) {
    if (/slug/i.test(error)) setSlugError(error);
    else setErro(error);
  }

  async function persistirTemplate(
    snapshot: LoteamentoSimuladorTemplateDraft,
    slugSnapshot: string,
    idsAjustar: string[] = [],
  ) {
    setSalvando(true);
    setErro(null);
    setMensagem(null);
    const res = await salvarSimuladorTemplateDoCard(cardId, snapshot, slugSnapshot, idsAjustar);
    if (!res.ok) {
      aplicarErroSalvar(res.error);
      setPrevia(null);
      setSalvando(false);
      return;
    }
    marcarSimuladorTemplateSalvo(cardId);
    setJaSalvo(true);
    const nextDraft = res.template ? rowToSimuladorTemplateDraft(res.template) : snapshot;
    draftRef.current = nextDraft;
    setDraft(nextDraft);
    const serial = JSON.stringify(nextDraft);
    rascunhoBaseRef.current = serial;
    setRascunhoBase(serial);
    const slugSalvo = String(res.pageSlug ?? '').trim();
    setPageSlug(slugSalvo);
    setPageSlugSalvo(slugSalvo);
    setSlugError(null);
    setPageAtiva(res.pageAtiva === true);
    setLinkMoni(res.linkMoni);
    setPrevia(null);
    if (
      res.resumo &&
      (res.resumo.revisao.length > 0 || res.resumo.erros.length > 0 || res.resumo.ajustadas.length > 0)
    ) {
      setResumo(res.resumo);
      setMensagem(null);
    } else {
      setResumo(null);
      setMensagem(res.mensagem);
    }
    setSalvando(false);
    router.refresh();
  }

  async function onSalvar() {
    if (chavesVaziasDoRascunhoTemplate(draftRef.current).length > 0) {
      setErro(MENSAGEM_PREENCHA_TEMPLATE);
      setPrevia(null);
      return;
    }
    if (!podeSalvar || salvando) return;
    const snapshot: LoteamentoSimuladorTemplateDraft = { ...draftRef.current };
    const slugSnapshot = pageSlug;
    setSalvando(true);
    setErro(null);
    setMensagem(null);
    setResumo(null);
    const prev = await preverRevisaoTemplateDoCard(cardId, snapshot);
    if (!prev.ok) {
      aplicarErroSalvar(prev.error);
      setSalvando(false);
      return;
    }
    if (prev.revisao.length > 0) {
      setPrevia({ draft: snapshot, slug: slugSnapshot, revisao: prev.revisao });
      setMarcadasPrevia(prev.revisao.map((item) => item.id));
      setSalvando(false);
      return;
    }
    await persistirTemplate(snapshot, slugSnapshot);
  }

  async function confirmarPrevia() {
    if (!previa || salvando) return;
    await persistirTemplate(previa.draft, previa.slug, marcadasPrevia);
  }

  async function copiarLinkMoni() {
    if (!linkMoni) return;
    try {
      await navigator.clipboard.writeText(linkMoni);
      setCopiadoMoni(true);
      window.setTimeout(() => setCopiadoMoni(false), 2000);
    } catch {
      setErro('Não foi possível copiar. Selecione o link e copie manualmente.');
    }
  }

  const linhaAtualizadas = resumo ? textoOfertasAtualizadas(resumo.atualizadas) : null;

  return (
    <>
    <form
      className="flex flex-col gap-8"
      onSubmit={(e) => {
        e.preventDefault();
        void onSalvar();
      }}
    >
      {formularioIncompleto ? (
        <p
          className="text-sm font-medium"
          role="alert"
          style={{ color: 'var(--moni-status-overdue-text)', fontFamily: 'var(--moni-font-sans)' }}
        >
          {MENSAGEM_PREENCHA_TEMPLATE}
        </p>
      ) : null}
      {erro && erro !== MENSAGEM_PREENCHA_TEMPLATE ? (
        <div
          className="moni-tag-atrasado px-4 py-3 text-sm"
          role="alert"
          style={{ borderRadius: 'var(--moni-radius-md)' }}
        >
          {erro}
        </div>
      ) : null}
      {mensagem ? (
        <div
          className="fixed right-4 top-4 z-[80] max-w-sm px-4 py-3 text-sm"
          role="status"
          style={{
            background: 'var(--moni-surface-0)',
            color: 'var(--moni-text-primary)',
            border: 'var(--moni-border-width) solid var(--moni-border-default)',
            borderRadius: 'var(--moni-radius-md)',
            boxShadow: 'var(--moni-shadow-card)',
            fontFamily: 'var(--moni-font-sans)',
          }}
        >
          {mensagem}
        </div>
      ) : null}

      <section>
        <label className="block">
          <span className={labelCls} style={labelStyle}>
            Nome do template
          </span>
          <input
            className={fieldCls}
            style={fieldStyle}
            value={draft.nome}
            onChange={(e) => setCampo('nome', e.target.value)}
            placeholder={cardTitulo}
          />
          <span className="mt-1 block text-[11px]" style={hintStyle}>
            Se vazio, usamos o título do card.
          </span>
        </label>
      </section>

      <section>
        <h2
          className="text-lg"
          style={{ fontFamily: 'var(--moni-font-display)', color: 'var(--moni-text-primary)' }}
        >
          Percentuais do empreendimento
        </h2>
        <p className="mt-1 text-sm" style={hintStyle}>
          Informe em % (ex.: 3 para 3%). Use vírgula decimal (3,5).
        </p>
        <div className="moni-form-novo-card mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {PCT_FIELDS.filter(
            (f) =>
              f.key !== 'pct_taxa_plataforma' &&
              f.key !== 'taxa_juros_credito_ponte' &&
              f.key !== 'taxa_juros_financiamento_anual' &&
              f.key !== 'pct_lucro_loteadora' &&
              f.key !== 'pct_lucro_moni' &&
              f.key !== 'pct_lucro_franqueado' &&
              f.key !== 'pct_comissao_corretor',
          ).map((f) => (
            <label key={f.key} className="block">
              <span className={labelCls} style={labelStyle}>
                {f.label}
                {'suffix' in f && f.suffix ? f.suffix : ' (%)'}
              </span>
              <CampoDraftNumero
                value={draft[f.key]}
                onChange={(v) => setCampo(f.key, v)}
                placeholder={'placeholder' in f && f.placeholder ? f.placeholder : '0'}
                invalido={camposVazios.has(f.key)}
              />
              <span className="mt-1 block text-[11px]" style={hintStyle}>
                {f.hint}
              </span>
            </label>
          ))}
        </div>
        <div className="moni-form-novo-card mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {PCT_FIELDS.filter((f) => f.key === 'taxa_juros_credito_ponte').map((f) => (
            <label key={f.key} className="block">
              <span className={labelCls} style={labelStyle}>
                {f.label}
                {'suffix' in f && f.suffix ? f.suffix : ' (%)'}
              </span>
              <CampoDraftNumero
                value={draft[f.key]}
                onChange={(v) => setCampo(f.key, v)}
                placeholder={'placeholder' in f && f.placeholder ? f.placeholder : '0'}
                invalido={camposVazios.has(f.key)}
              />
              <span className="mt-1 block text-[11px]" style={hintStyle}>
                {f.hint}
              </span>
            </label>
          ))}
          <label className="block">
            <span className={labelCls} style={labelStyle}>
              Método de cálculo dos juros CP
            </span>
            <select
              className={fieldCls}
              style={fieldStyle}
              value={draft.tipo_juros_cp ?? 'mes_a_mes'}
              onChange={(e) => setCampo('tipo_juros_cp', e.target.value as TipoJurosCp)}
            >
              <option value="mes_a_mes">Mês a mês (sobre saldo)</option>
              <option value="total">Total (sobre valor da obra)</option>
            </select>
            <span className="mt-1 block text-[11px]" style={hintStyle}>
              Ambos incluem 3 meses de buffer de segurança. O fluxo não ganha linhas extras.
            </span>
          </label>
        </div>
        <div className="moni-form-novo-card mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {PCT_FIELDS.filter((f) => f.key === 'taxa_juros_financiamento_anual').map((f) => (
            <label key={f.key} className="block">
              <span className={labelCls} style={labelStyle}>
                {f.label}
                {'suffix' in f && f.suffix ? f.suffix : ' (%)'}
              </span>
              <CampoDraftNumero
                value={draft[f.key]}
                onChange={(v) => setCampo(f.key, v)}
                placeholder={'placeholder' in f && f.placeholder ? f.placeholder : '0'}
                invalido={camposVazios.has(f.key)}
              />
              <span className="mt-1 block text-[11px]" style={hintStyle}>
                {f.hint}
              </span>
            </label>
          ))}
        </div>
        <div className="moni-form-novo-card mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {PCT_FIELDS.filter((f) => f.key === 'pct_taxa_plataforma').map((f) => (
            <label key={f.key} className="block">
              <span className={labelCls} style={labelStyle}>
                {f.label}
                {'suffix' in f && f.suffix ? f.suffix : ' (%)'}
              </span>
              <CampoDraftNumero
                value={draft[f.key]}
                onChange={(v) => setCampo(f.key, v)}
                placeholder={'placeholder' in f && f.placeholder ? f.placeholder : '0'}
                invalido={camposVazios.has(f.key)}
              />
              <span className="mt-1 block text-[11px]" style={hintStyle}>
                {f.hint}
              </span>
            </label>
          ))}
          <label className="block">
            <span className={labelCls} style={labelStyle}>
              Percentual da taxa de plataforma pago na entrada (%)
            </span>
            <CampoDraftNumero
              name="percentual_plataforma_entrada"
              value={draft.percentual_plataforma_entrada}
              onChange={(v) => setCampo('percentual_plataforma_entrada', v)}
              placeholder="0"
              invalido={camposVazios.has('percentual_plataforma_entrada')}
            />
            <span className="mt-1 block text-[11px]" style={hintStyle}>
              Quando maior que zero, esse percentual da taxa total é cobrado na entrada. O restante
              é pago nos 3 primeiros meses de obra.
            </span>
          </label>
        </div>
        <div className="moni-form-novo-card mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <label className="block">
            <span className={labelCls} style={labelStyle}>
              Tipo da taxa de gestão
            </span>
            <select
              className={fieldCls}
              style={fieldStyle}
              value={draft.tipo_taxa_gestao}
              onChange={(e) => {
                const tipo = e.target.value as TipoTaxaGestao;
                const prev = draftRef.current;
                const next = {
                  ...prev,
                  tipo_taxa_gestao: tipo,
                  pct_taxa_gestao:
                    tipo === 'percentual' && prev.pct_taxa_gestao.trim() === ''
                      ? PCT_TAXA_GESTAO_PADRAO_UI
                      : prev.pct_taxa_gestao,
                  taxa_gestao_valor:
                    tipo === 'fixo' && prev.taxa_gestao_valor.trim() === ''
                      ? VALOR_TAXA_GESTAO_FIXO_PADRAO_UI
                      : prev.taxa_gestao_valor,
                };
                draftRef.current = next;
                setDraft(next);
                setMensagem(null);
                setErro(null);
              }}
            >
              <option value="percentual">Percentual (%)</option>
              <option value="fixo">Valor fixo (R$)</option>
            </select>
          </label>
          <label className="block">
            <span className={labelCls} style={labelStyle}>
              {draft.tipo_taxa_gestao === 'fixo' ? 'Taxa de gestão (R$)' : 'Taxa de gestão (%)'}
            </span>
            {draft.tipo_taxa_gestao === 'fixo' ? (
              <CampoDraftNumero
                name="taxa_gestao_valor"
                value={draft.taxa_gestao_valor}
                onChange={(v) => setCampo('taxa_gestao_valor', v)}
                placeholder={VALOR_TAXA_GESTAO_FIXO_PADRAO_UI}
                invalido={camposVazios.has('taxa_gestao_valor')}
              />
            ) : (
              <CampoDraftNumero
                name="pct_taxa_gestao"
                value={draft.pct_taxa_gestao}
                onChange={(v) => setCampo('pct_taxa_gestao', v)}
                placeholder={PCT_TAXA_GESTAO_PADRAO_UI}
                invalido={camposVazios.has('pct_taxa_gestao')}
              />
            )}
            <span className="mt-1 block text-[11px]" style={hintStyle}>
              {draft.tipo_taxa_gestao === 'fixo'
                ? 'Valor absoluto em R$, rateado igualmente na obra.'
                : 'Sobre custo da casa + customização; parcelas iguais na obra.'}
            </span>
          </label>
        </div>
        <div className="moni-form-novo-card mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          {PCT_FIELDS.filter(
            (f) =>
              f.key === 'pct_lucro_loteadora' ||
              f.key === 'pct_lucro_moni' ||
              f.key === 'pct_lucro_franqueado' ||
              f.key === 'pct_comissao_corretor',
          ).map((f) => (
            <label key={f.key} className="block">
              <span className={labelCls} style={labelStyle}>
                {f.label}
                {'suffix' in f && f.suffix ? f.suffix : ' (%)'}
              </span>
              <CampoDraftNumero
                value={draft[f.key]}
                onChange={(v) => setCampo(f.key, v)}
                placeholder={'placeholder' in f && f.placeholder ? f.placeholder : '0'}
                invalido={camposVazios.has(f.key)}
              />
              <span className="mt-1 block text-[11px]" style={hintStyle}>
                {f.hint}
              </span>
            </label>
          ))}
        </div>
      </section>

      <section>
        <h2
          className="text-lg"
          style={{ fontFamily: 'var(--moni-font-display)', color: 'var(--moni-text-primary)' }}
        >
          Prazo de obra
        </h2>
        <p className="mt-1 text-sm" style={hintStyle}>
          Prazo de desembolsos da obra. Padrão {PRAZO_OBRA_MESES_PADRAO} meses, mínimo{' '}
          {PRAZO_OBRA_MESES_MINIMO}.
        </p>
        <div className="mt-4 max-w-sm">
          <label className="block">
            <span className={labelCls} style={labelStyle}>
              Prazo de obra (meses)
            </span>
            <CampoDraftNumero
              value={draft.prazo_obra_meses}
              onChange={(v) => setCampo('prazo_obra_meses', v)}
              inteiro
              placeholder={String(PRAZO_OBRA_MESES_PADRAO)}
              invalido={camposVazios.has('prazo_obra_meses')}
            />
            {Number.isFinite(prazoNum) && prazoNum < PRAZO_OBRA_MESES_PADRAO ? (
              <span className="mt-1 block text-[11px]" style={hintStyle}>
                Curva comprimida.
              </span>
            ) : null}
          </label>
        </div>
      </section>

      <section>
        <h2
          className="text-lg"
          style={{ fontFamily: 'var(--moni-font-display)', color: 'var(--moni-text-primary)' }}
        >
          Premissas da Loteadora
        </h2>
        <p className="mt-1 text-sm" style={hintStyle}>
          O valor já pago pelo cliente será informado na criação de cada oferta.
        </p>
        <div className="mt-4 flex flex-col gap-4">
          <PremissaFields
            titulo="Entrada mínima exigida pela loteadora"
            tipo={draft.entrada_minima_tipo}
            valor={draft.entrada_minima_valor}
            onTipo={(v) => setCampo('entrada_minima_tipo', v)}
            onValor={(v) => setCampo('entrada_minima_valor', v)}
            valorInvalido={camposVazios.has('entrada_minima_valor')}
            tipoInvalido={camposVazios.has('entrada_minima_tipo')}
          />
          <label className="block max-w-sm">
            <span className={labelCls} style={labelStyle}>
              Taxa de juros para pagamento parcelado (% ao mês)
            </span>
            <CampoDraftNumero
              value={draft.taxa_juros_parcelado_mes}
              onChange={(v) => setCampo('taxa_juros_parcelado_mes', v)}
              placeholder="0"
              invalido={camposVazios.has('taxa_juros_parcelado_mes')}
            />
            <span className="mt-1 block text-[11px]" style={hintStyle}>
              Conforme a loteadora. Use 0 se não houver taxa.
            </span>
          </label>
        </div>
      </section>

      <section>
        <label className="block">
          <span className={labelCls} style={labelStyle}>
            Slug da jornada pública
          </span>
          <input
            className={fieldCls}
            style={{ ...fieldStyle, cursor: 'default' }}
            value={pageSlug}
            readOnly
            aria-readonly="true"
            autoComplete="off"
            spellCheck={false}
          />
          {slugError ? (
            <p className="mt-1 text-xs text-destructive" style={{ color: 'var(--moni-status-overdue-border)' }}>
              {slugError}
            </p>
          ) : null}
          <span className="mt-1 block text-[11px]" style={hintStyle}>
            Gerado automaticamente pelo nome do condomínio e pelo id. Não pode ser alterado.
          </span>
        </label>
      </section>

      <section
        className="rounded-[var(--moni-radius-lg)] p-4 sm:p-5"
        style={{
          border: 'var(--moni-border-width) solid var(--moni-border-default)',
          background: 'var(--moni-surface-0)',
          boxShadow: 'var(--moni-shadow-card)',
        }}
      >
        <h2
          className="text-lg"
          style={{ fontFamily: 'var(--moni-font-display)', color: 'var(--moni-text-primary)' }}
        >
          Link Moní
        </h2>
        <p className="mt-1 text-sm" style={hintStyle}>
          Jornada pública do empreendimento, sem corretor.
        </p>
        {pageAtiva && linkMoni ? (
          <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center">
            <p
              className="min-w-0 flex-1 break-all rounded-[var(--moni-radius-md)] px-3 py-2 text-sm"
              style={{
                ...fieldStyle,
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              {linkMoni}
            </p>
            <button
              type="button"
              onClick={() => void copiarLinkMoni()}
              className="min-h-[44px] shrink-0 rounded-[var(--moni-radius-md)] px-4 text-sm font-medium text-white"
              style={{ background: 'var(--moni-navy-800)' }}
            >
              {copiadoMoni ? 'Copiado' : 'Copiar'}
            </button>
          </div>
        ) : (
          <div
            className="mt-3 cursor-not-allowed rounded-[var(--moni-radius-md)] px-3 py-3 opacity-50"
            style={{
              background: 'var(--moni-surface-100)',
              border: 'var(--moni-border-width) solid var(--moni-border-default)',
            }}
          >
            <p className="text-sm text-muted-foreground" style={hintStyle}>
              Envie a planilha de lotes para ativar o Link Moní
            </p>
          </div>
        )}
      </section>

      <div
        className="sticky bottom-0 z-10 -mx-4 flex flex-col gap-2 border-t px-4 py-3 sm:-mx-0 sm:static sm:flex-row sm:flex-wrap sm:border-0 sm:px-0 sm:py-0"
        style={{
          borderColor: 'var(--moni-border-default)',
          background: 'var(--moni-surface-50)',
        }}
      >
        <button
          type="submit"
          disabled={!podeSalvar}
          className="min-h-[44px] rounded-[var(--moni-radius-md)] px-5 text-sm font-medium disabled:cursor-not-allowed"
          style={{
            background: podeSalvar ? 'var(--moni-navy-800)' : 'var(--moni-surface-200)',
            color: podeSalvar ? 'var(--moni-text-inverse)' : 'var(--moni-text-tertiary)',
            fontFamily: 'var(--moni-font-sans)',
          }}
        >
          {salvando ? 'Salvando…' : 'Salvar template'}
        </button>
      </div>
    </form>
    {previa ? (
      <JanelaCentral
        titulo="Salvar template"
        tituloId="salvar-template-titulo"
        onFechar={() => {
          if (!salvando) setPrevia(null);
        }}
      >
        <p className="text-sm" style={{ color: 'var(--moni-text-secondary)', fontFamily: 'var(--moni-font-sans)' }}>
          {textoPreviaRevisao(previa.revisao.length)}
        </p>
        <ListaSelecaoOfertas
          itens={previa.revisao}
          marcadas={marcadasPrevia}
          onMarcadas={setMarcadasPrevia}
        />
        <p className="mt-3 text-sm" style={{ color: 'var(--moni-text-secondary)', fontFamily: 'var(--moni-font-sans)' }}>
          As ofertas marcadas serão ajustadas para os novos valores mínimos ao salvar. As desmarcadas ficam &apos;Precisa de revisão&apos;.
        </p>
        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:justify-end">
          <BotaoJanela
            tipo="secundario"
            disabled={salvando}
            onClick={() => setPrevia(null)}
          >
            Cancelar
          </BotaoJanela>
          <BotaoJanela tipo="primario" disabled={salvando} onClick={() => void confirmarPrevia()}>
            {salvando ? 'Salvando…' : 'Salvar e recalcular'}
          </BotaoJanela>
        </div>
      </JanelaCentral>
    ) : null}
    {resumo ? (
      <JanelaCentral
        titulo="Salvar template"
        tituloId="resumo-template-titulo"
        onFechar={() => setResumo(null)}
      >
        {linhaAtualizadas ? (
          <p className="text-sm" style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' }}>
            {linhaAtualizadas}
          </p>
        ) : null}
        {resumo.ajustadas.length > 0 ? (
          <ul className={linhaAtualizadas ? 'mt-3 flex flex-col gap-2' : 'flex flex-col gap-2'}>
            {resumo.ajustadas.map((item) => (
              <li
                key={item.id}
                className="text-sm"
                style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' }}
              >
                {item.texto}
              </li>
            ))}
          </ul>
        ) : null}
        {resumo.revisao.length > 0 ? (
          <div className={linhaAtualizadas || resumo.ajustadas.length > 0 ? 'mt-4' : undefined}>
            <p className="text-sm" style={{ color: 'var(--moni-text-secondary)', fontFamily: 'var(--moni-font-sans)' }}>
              {textoListaRevisaoResumo(resumo.revisao.length)}
            </p>
            <ListaOfertasRevisao
              itens={resumo.revisao}
              hrefOferta={(id) => `/loteadores/${cardId}/simulador-template/ofertas/${id}?editar=1`}
            />
          </div>
        ) : null}
        {resumo.erros.length > 0 ? (
          <div className="mt-4">
            <p className="text-sm" style={{ color: 'var(--moni-text-secondary)', fontFamily: 'var(--moni-font-sans)' }}>
              Não foi possível recalcular:
            </p>
            <ul className="mt-2 flex flex-col gap-2">
              {resumo.erros.map((item) => (
                <li
                  key={item.nome}
                  className="text-sm"
                  style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' }}
                >
                  {item.nome}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-6 flex justify-end">
          <BotaoJanela tipo="primario" onClick={() => setResumo(null)}>
            Fechar
          </BotaoJanela>
        </div>
      </JanelaCentral>
    ) : null}
    </>
  );
}

function CampoDraftNumero({
  value,
  onChange,
  inteiro,
  placeholder,
  name,
  invalido,
}: {
  value: string;
  onChange: (v: string) => void;
  inteiro?: boolean;
  placeholder?: string;
  name?: string;
  invalido?: boolean;
}) {
  const numero = value.trim() === '' ? null : parsearNumeroInput(value);
  return (
    <>
      <CampoNumeroBr
        name={name}
        className={fieldCls}
        style={invalido ? fieldStyleVazio : fieldStyle}
        valor={numero}
        inteiro={inteiro}
        placeholder={placeholder}
        aria-invalid={invalido ? true : undefined}
        onChange={(n) => {
          if (n == null) {
            onChange('');
            return;
          }
          onChange(formatarNumeroInput(n, { inteiro }));
        }}
      />
      {invalido ? (
        <span
          className="mt-1 block text-xs font-medium"
          role="alert"
          style={{ color: 'var(--moni-status-overdue-text)', fontFamily: 'var(--moni-font-sans)' }}
        >
          {MENSAGEM_PREENCHA_CAMPO}
        </span>
      ) : null}
    </>
  );
}

function PremissaFields({
  titulo,
  tipo,
  valor,
  onTipo,
  onValor,
  valorInvalido,
  tipoInvalido,
}: {
  titulo: string;
  tipo: PremissaEntradaTipo;
  valor: string;
  onTipo: (v: PremissaEntradaTipo) => void;
  onValor: (v: string) => void;
  valorInvalido?: boolean;
  tipoInvalido?: boolean;
}) {
  return (
    <div>
      <p className={labelCls} style={labelStyle}>
        {titulo}
      </p>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label className="block">
          <span className="text-[11px]" style={hintStyle}>
            Tipo
          </span>
          <select
            className={fieldCls}
            style={tipoInvalido ? fieldStyleVazio : fieldStyle}
            value={tipo}
            aria-invalid={tipoInvalido ? true : undefined}
            onChange={(e) => onTipo(e.target.value as PremissaEntradaTipo)}
          >
            <option value="percentual">Percentual do lote</option>
            <option value="valor_fixo">Valor fixo (R$)</option>
          </select>
          {tipoInvalido ? (
            <span
              className="mt-1 block text-xs font-medium"
              role="alert"
              style={{ color: 'var(--moni-status-overdue-text)', fontFamily: 'var(--moni-font-sans)' }}
            >
              {MENSAGEM_PREENCHA_CAMPO}
            </span>
          ) : null}
        </label>
        <label className="block">
          <span className="text-[11px]" style={hintStyle}>
            {tipo === 'percentual' ? 'Valor (%)' : 'Valor (R$)'}
          </span>
          <CampoDraftNumero
            value={valor}
            onChange={onValor}
            placeholder={tipo === 'percentual' ? '30' : '50.000'}
            invalido={valorInvalido}
          />
        </label>
      </div>
    </div>
  );
}

function JanelaCentral({
  titulo,
  tituloId,
  onFechar,
  children,
}: {
  titulo: string;
  tituloId: string;
  onFechar: () => void;
  children: ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-[230] flex items-center justify-center p-4"
      style={{ background: 'color-mix(in srgb, var(--moni-navy-800) 48%, transparent)' }}
      onClick={onFechar}
    >
      <div
        className="flex max-h-[min(85vh,40rem)] w-full max-w-lg flex-col p-6"
        role="dialog"
        aria-modal="true"
        aria-labelledby={tituloId}
        style={{
          background: 'var(--moni-surface-0)',
          color: 'var(--moni-text-primary)',
          borderRadius: 'var(--moni-radius-lg)',
          border: 'var(--moni-border-width) solid var(--moni-border-default)',
          boxShadow: 'var(--moni-shadow-lg)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <h3
          id={tituloId}
          className="text-base font-semibold"
          style={{ fontFamily: 'var(--moni-font-display)', color: 'var(--moni-text-primary)' }}
        >
          {titulo}
        </h3>
        <div className="mt-3 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

function BotaoJanela({
  tipo,
  disabled,
  onClick,
  children,
}: {
  tipo: 'primario' | 'secundario';
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  const primario = tipo === 'primario';
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="min-h-[44px] px-4 py-2 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-60"
      style={{
        borderRadius: 'var(--moni-radius-md)',
        fontFamily: 'var(--moni-font-sans)',
        background: primario ? 'var(--moni-navy-800)' : 'transparent',
        color: primario ? 'var(--moni-text-inverse)' : 'var(--moni-text-tertiary)',
      }}
    >
      {children}
    </button>
  );
}

function ListaSelecaoOfertas({
  itens,
  marcadas,
  onMarcadas,
}: {
  itens: OfertaEmRevisao[];
  marcadas: string[];
  onMarcadas: (ids: string[]) => void;
}) {
  const todas = itens.length > 0 && itens.every((item) => marcadas.includes(item.id));
  return (
    <div className="mt-3 flex flex-col gap-2">
      <label className="flex min-h-[44px] items-center gap-2 text-sm" style={{ fontFamily: 'var(--moni-font-sans)' }}>
        <input
          type="checkbox"
          checked={todas}
          onChange={() => onMarcadas(todas ? [] : itens.map((item) => item.id))}
          style={{ accentColor: 'var(--moni-navy-800)' }}
        />
        Selecionar todas
      </label>
      <ul className="flex flex-col gap-2">
        {itens.map((item) => (
          <li key={item.id}>
            <label
              className="flex min-h-[44px] items-start gap-2 p-3 text-sm"
              style={{
                borderRadius: 'var(--moni-radius-md)',
                border: 'var(--moni-border-width) solid var(--moni-border-default)',
                fontFamily: 'var(--moni-font-sans)',
                color: 'var(--moni-text-primary)',
              }}
            >
              <input
                type="checkbox"
                className="mt-1"
                checked={marcadas.includes(item.id)}
                onChange={() =>
                  onMarcadas(
                    marcadas.includes(item.id)
                      ? marcadas.filter((id) => id !== item.id)
                      : [...marcadas, item.id],
                  )
                }
                style={{ accentColor: 'var(--moni-navy-800)' }}
              />
              <span>
                <span className="font-medium">{item.nome}</span>
                <span className="mt-1 block" style={{ color: 'var(--moni-text-secondary)' }}>
                  {item.motivo}
                </span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ListaOfertasRevisao({
  itens,
  hrefOferta,
}: {
  itens: OfertaEmRevisao[];
  hrefOferta?: (id: string) => string;
}) {
  return (
    <ul className="mt-3 flex flex-col gap-2">
      {itens.map((item) => (
        <li
          key={item.id}
          className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
          style={{
            borderRadius: 'var(--moni-radius-md)',
            border: 'var(--moni-border-width) solid var(--moni-border-default)',
          }}
        >
          <div className="min-w-0">
            <p className="text-sm font-medium" style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' }}>
              {item.nome}
            </p>
            <p className="mt-1 text-sm" style={{ color: 'var(--moni-text-secondary)', fontFamily: 'var(--moni-font-sans)' }}>
              {item.motivo}
            </p>
          </div>
          {hrefOferta ? (
            <Link
              href={hrefOferta(item.id)}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center px-3 text-sm font-medium"
              style={{
                borderRadius: 'var(--moni-radius-md)',
                border: 'var(--moni-border-width) solid var(--moni-border-default)',
                color: 'var(--moni-text-primary)',
                fontFamily: 'var(--moni-font-sans)',
              }}
            >
              Revisar oferta
            </Link>
          ) : null}
        </li>
      ))}
    </ul>
  );
}
