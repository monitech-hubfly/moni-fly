'use client';

import { startTransition, useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { AlertTriangle } from 'lucide-react';
import {
  criarSimuladorOfertaDoCard,
  atualizarSimuladorOferta,
} from '@/lib/actions/loteamento-simulador-template';
import {
  listarPlanilhaLotesDoCard,
  urlVisualizarPlanilhaLotesDoCard,
} from '@/lib/actions/loteadores-card-lotes';
import { marcarSimuladorOfertaVinculada } from '@/lib/simulador/simulador-card-ui-state';
import {
  fracaoParaPercentualUi,
  numeroParaInputBr,
  prazoTotalDePrazoSalvo,
  type SimulacaoPagamentoResumo,
} from '@/lib/loteamento-simulador-template';
import { CampoNumeroBr } from '@/components/simulador/CampoNumeroBr';
import { QuadroPremissasTemplate } from '@/components/simulador/QuadroPremissasTemplate';
import {
  MENSAGEM_TERRENO_OBRIGATORIO_OFERTA,
  textoValorExibidoNaJornada,
  valorExibidoNaJornada,
} from '@/lib/simulador/valor-exibido-jornada';
import {
  CardResultado,
  Secao,
  TabelaFluxo,
  TabelaSimples,
} from '@/components/simulador/oferta-resultado-ui';
import {
  cardsTotaisResumo,
  linhasComposicaoPreco,
  type CardResultadoItem,
} from '@/lib/simulador/oferta-resultado-helpers';
import {
  calcularOferta,
  calcularParcelaUnicaMinimaConfirmada,
  entradaAbaixoDoMinimo,
  entradaMinimaOferta,
  formatarMoeda,
  jaPagoAcimaDoLote,
  mensagemEntradaMinima,
  mensagemJaPagoAcimaDoLote,
  mensagemPagamentoAMaior,
  mensagemParcelaUnicaMinima,
  pagamentoAMaiorBloqueia,
  parcelaUnicaAbaixoDoMinimo,
  sugerirParcelaMensal,
  type OfertaConfig,
  type ResultadoCalculo,
  type TemplateConfig,
} from '@/lib/simulador/calcular-oferta';
import {
  formatarNumeroInput,
  parsearNumeroInput,
} from '@/lib/simulador/formatar-numero-input';

type Props = {
  template: TemplateConfig;
  loteadorId: string;
  kanbanCardId?: string;
  empreendimentoId?: string | null;
  /** Quando fornecido, a calculadora entra em modo de edição da oferta existente */
  ofertaId?: string;
  /** Dados da oferta existente para pré-preencher os campos */
  ofertaInicial?: SimulacaoPagamentoResumo;
  /** Custo de construção do card IMOB (`valor_base_casa`). Usado se a simulação ainda não tiver valor_casa. */
  valorBaseCasaInicial?: number | null;
  onSalvaComSucesso?: () => void;
};

const fieldCls =
  'mt-1 min-h-[44px] w-full rounded-[var(--moni-radius-md)] px-3 py-2 text-sm outline-none';
const fieldStyle = {
  border: 'var(--moni-border-width) solid var(--moni-border-default)',
  background: 'var(--moni-surface-0)',
  color: 'var(--moni-text-primary)',
  fontFamily: 'var(--moni-font-sans)',
} as const;
const labelCls = 'text-xs font-medium';
const labelStyle = { color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' } as const;
const hintStyle = { color: 'var(--moni-text-tertiary)', fontFamily: 'var(--moni-font-sans)' } as const;

const dicaConfStyle = {
  color: 'var(--moni-status-attention-text)',
  fontFamily: 'var(--moni-font-sans)',
} as const;

function calcularParcelaUnicaMinimaHint(
  template: TemplateConfig,
  oferta: OfertaConfig,
  resultado: ResultadoCalculo,
  entradaEfetiva: number,
  mensalEfetiva: number,
): number {
  const entrada = entradaEfetiva > 0 ? entradaEfetiva : resultado.entrada_sugerida;
  const mensal = mensalEfetiva > 0 ? mensalEfetiva : resultado.parcela_mensal_usada;
  return calcularParcelaUnicaMinimaConfirmada(template, oferta, entrada, mensal);
}

export function CalculadoraOferta({
  template,
  loteadorId,
  kanbanCardId,
  empreendimentoId,
  ofertaId,
  ofertaInicial,
  valorBaseCasaInicial = null,
  onSalvaComSucesso,
}: Props) {
  const router = useRouter();
  const cardId = kanbanCardId || loteadorId;
  const modoEdicao = Boolean(ofertaId);

  const prazoObraMeses = Math.max(0, Math.round(template.prazo_obra_meses));

  // Inicializa os campos a partir da oferta existente (modo edição) ou com defaults
  const [valorLote, setValorLote] = useState<number | null>(
    () => ofertaInicial?.valor_lote ?? null,
  );
  const [valorCasa, setValorCasa] = useState<number | null>(() => {
    const daSimulacao = ofertaInicial?.valor_casa;
    if (daSimulacao != null && Number.isFinite(daSimulacao) && daSimulacao > 0) {
      return daSimulacao;
    }
    const daOfertaImob = Number(valorBaseCasaInicial);
    if (Number.isFinite(daOfertaImob) && daOfertaImob > 0) return daOfertaImob;
    return null;
  });
  const [valorCustomizacao, setValorCustomizacao] = useState<number | null>(
    () => ofertaInicial?.valor_customizacao ?? 0,
  );
  const [valorAcoplamento, setValorAcoplamento] = useState<number | null>(
    () => ofertaInicial?.valor_acoplamento ?? 0,
  );
  const [valorJaPago, setValorJaPago] = useState<number | null>(
    () => ofertaInicial?.valor_ja_pago ?? 0,
  );
  // prazo_meses na DB = fase1 (sem obra); prazo total = fase1 + prazoObraMeses
  const [prazoTotal, setPrazoTotal] = useState<number | null>(() => {
    if (ofertaInicial?.prazo_meses != null) {
      return prazoTotalDePrazoSalvo(ofertaInicial.prazo_meses, prazoObraMeses);
    }
    return 12;
  });
  const [parcelaMensal, setParcelaMensal] = useState<number | null>(
    () => ofertaInicial?.parcela_mensal ?? null,
  );
  const [parcelaEditada, setParcelaEditada] = useState(() => ofertaInicial != null);
  const [rendaCliente, setRendaCliente] = useState<number | null>(
    () => ofertaInicial?.renda_cliente ?? ofertaInicial?.renda_informada_cliente ?? null,
  );
  const [prazoFinanciamentoAnos, setPrazoFinanciamentoAnos] = useState<number | null>(
    () => ofertaInicial?.prazo_financiamento_anos ?? 30,
  );
  const [taxaFinanciamento, setTaxaFinanciamento] = useState<number | null>(() => {
    const taxa =
      ofertaInicial?.taxa_financiamento_anual ?? template.taxa_juros_financiamento_anual;
    const ui = fracaoParaPercentualUi(taxa);
    return ui ? parsearNumeroInput(ui) : 10;
  });
  const [nomeOferta, setNomeOferta] = useState(() => ofertaInicial?.nome ?? '');

  const [resultado, setResultado] = useState<ResultadoCalculo | null>(null);
  const [ultimaOferta, setUltimaOferta] = useState<OfertaConfig | null>(null);
  const [detalhesAbertos, setDetalhesAbertos] = useState(false);
  const [detalheAberto, setDetalheAberto] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [mensagem, setMensagem] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  const [entradaConf, setEntradaConf] = useState(
    () => ofertaInicial?.entrada_confirmada ?? 0,
  );
  const [parcelaMensalConf, setParcelaMensalConf] = useState(
    () =>
      ofertaInicial?.parcela_mensal_confirmada ??
      ofertaInicial?.parcela_mensal ??
      0,
  );
  const [parcelaUnicaConf, setParcelaUnicaConf] = useState(
    () => ofertaInicial?.parcela_unica_confirmada ?? 0,
  );
  const [fluxoFinalResultado, setFluxoFinalResultado] = useState<ResultadoCalculo | null>(null);
  const [detalheFinalAberto, setDetalheFinalAberto] = useState(false);

  // Planilha de lotes disponíveis
  const [temPlanilha, setTemPlanilha] = useState(false);
  const [carregandoLotes, setCarregandoLotes] = useState(false);

  useEffect(() => {
    listarPlanilhaLotesDoCard(cardId)
      .then((r) => { setTemPlanilha(r.ok && r.anexo != null); })
      .catch(() => {});
  }, [cardId]);

  const handleVerLotes = useCallback(async () => {
    setCarregandoLotes(true);
    try {
      const r = await urlVisualizarPlanilhaLotesDoCard(cardId);
      if (!r.ok) { setErro(r.error); return; }
      if (r.nome.toLowerCase().endsWith('.xlsx')) {
        window.open(
          `https://view.officeapps.live.com/op/view.aspx?src=${encodeURIComponent(r.url)}`,
          '_blank',
          'noopener',
        );
      } else {
        window.open(r.url, '_blank', 'noopener');
      }
    } catch {
      setErro('Não foi possível abrir a planilha.');
    } finally {
      setCarregandoLotes(false);
    }
  }, [cardId]);

  const loteAtual = valorLote ?? 0;
  const sugestaoParcela = sugerirParcelaMensal(loteAtual);
  const prazoFase1 = prazoTotal != null ? prazoTotal - prazoObraMeses : null;
  const prazoTotalInvalido = prazoTotal != null && prazoTotal <= prazoObraMeses;

  function onValorLoteChange(n: number | null) {
    setValorLote(n);
    setResultado(null);
    if (!parcelaEditada && n != null && n > 0) {
      setParcelaMensal(sugerirParcelaMensal(n));
    }
  }

  function onCalcular() {
    setErro(null);
    setMensagem(null);
    const lote = valorLote;
    const casa = valorCasa;
    if (lote == null || lote <= 0) {
      setErro('Informe o valor do lote à vista.');
      return;
    }
    if (casa == null || casa < 0) {
      setErro('Informe o valor da casa.');
      return;
    }
    const custom = valorCustomizacao ?? 0;
    const acoplamento = valorAcoplamento ?? 0;
    const jaPago = valorJaPago ?? 0;
    if (jaPagoAcimaDoLote(jaPago, lote)) {
      setErro(mensagemJaPagoAcimaDoLote());
      return;
    }
    const prazoTotalInformado = prazoTotal;
    if (prazoTotalInformado == null || prazoTotalInformado < 1) {
      setErro('Informe o prazo total do contrato (meses).');
      return;
    }
    const prazoFase1Calc = prazoTotalInformado - prazoObraMeses;
    if (prazoFase1Calc < 1) {
      setErro(`O prazo total deve ser maior que o prazo de obra (${prazoObraMeses} meses).`);
      return;
    }
    const parcela = parcelaMensal;
    if (parcela == null || parcela < 0) {
      setErro('Informe a parcela mensal.');
      return;
    }
    const renda = rendaCliente ?? 0;
    const prazoFin = prazoFinanciamentoAnos;
    if (prazoFin == null || prazoFin < 1) {
      setErro('Informe o prazo do financiamento em anos.');
      return;
    }
    const taxaFrac =
      taxaFinanciamento == null
        ? template.taxa_juros_financiamento_anual
        : taxaFinanciamento / 100;
    if (taxaFrac < 0) {
      setErro('Taxa do financiamento inválida.');
      return;
    }

    const oferta: OfertaConfig = {
      valor_lote: lote,
      valor_casa: casa,
      valor_customizacao: custom,
      valor_acoplamento: acoplamento,
      valor_ja_pago: jaPago,
      prazo_meses: prazoFase1Calc,
      parcela_mensal: parcela,
      renda_cliente: renda,
      prazo_financiamento_anos: prazoFin,
      taxa_financiamento_anual: taxaFrac,
    };
    const calc = calcularOferta(template, oferta, acoplamento);
    setUltimaOferta(oferta);
    setResultado(calc);
    setEntradaConf(calc.entrada_sugerida);
    setParcelaMensalConf(calc.parcela_mensal_usada);
    setParcelaUnicaConf(calc.parcela_unica_sugerida);
  }

  useEffect(() => {
    if (!resultado) {
      setFluxoFinalResultado(null);
      return;
    }
    setEntradaConf(resultado.entrada_sugerida);
    setParcelaMensalConf(resultado.parcela_mensal_usada);
    setParcelaUnicaConf(
      aplicarMinimoParcelaUnica(
        resultado.entrada_sugerida,
        resultado.parcela_mensal_usada,
        resultado.parcela_unica_sugerida,
      ),
    );
    setFluxoFinalResultado(null);
    setDetalheFinalAberto(false);
  }, [resultado]);

  async function onSalvar() {
    if (!resultado || !ultimaOferta) return;
    const nome = nomeOferta.trim();
    if (!nome) {
      setErro('Informe o nome da oferta.');
      return;
    }
    if (valorLote == null || !Number.isFinite(valorLote) || valorLote <= 0) {
      setErro(MENSAGEM_TERRENO_OBRIGATORIO_OFERTA);
      return;
    }
    if (errosMinimos.length > 0) {
      setErro(errosMinimos[0]!);
      return;
    }
    setSalvando(true);
    setErro(null);
    setMensagem(null);

    const draftPayload = {
      nome,
      valor_lote: numeroParaInputBr(ultimaOferta.valor_lote),
      valor_casa: numeroParaInputBr(ultimaOferta.valor_casa),
      valor_customizacao: numeroParaInputBr(ultimaOferta.valor_customizacao),
      valor_acoplamento: numeroParaInputBr(valorAcoplamento ?? 0),
      valor_ja_pago: numeroParaInputBr(ultimaOferta.valor_ja_pago),
      prazo_meses: String(prazoTotal ?? ultimaOferta.prazo_meses + prazoObraMeses),
      parcela_mensal: numeroParaInputBr(parcelaMensalConf),
      renda_cliente: numeroParaInputBr(ultimaOferta.renda_cliente),
      prazo_financiamento_anos: String(ultimaOferta.prazo_financiamento_anos),
      taxa_financiamento_anual:
        taxaFinanciamento == null ? '' : numeroParaInputBr(taxaFinanciamento),
      entrada_confirmada: numeroParaInputBr(entradaConf),
      parcela_unica_confirmada: numeroParaInputBr(parcelaUnicaConf),
      parcela_mensal_confirmada: numeroParaInputBr(parcelaMensalConf),
      empreendimento_id: empreendimentoId?.trim() || undefined,
      vte_avista: resultado.vte_avista,
      entrada_sugerida: resultado.entrada_sugerida,
      parcela_mensal_sugerida: resultado.parcela_mensal_usada,
      parcela_unica_sugerida: resultado.parcela_unica_sugerida,
      prazo_total_meses: resultado.quantidade_parcelas_total,
    };

    let res;
    if (modoEdicao && ofertaId) {
      res = await atualizarSimuladorOferta(cardId, ofertaId, draftPayload);
    } else {
      res = await criarSimuladorOfertaDoCard(cardId, draftPayload);
    }

    setSalvando(false);
    if (!res.ok) {
      setErro(res.error);
      return;
    }

    if (modoEdicao) {
      setMensagem('Oferta atualizada com sucesso!');
      onSalvaComSucesso?.();
      startTransition(() => {
        router.refresh();
      });
    } else {
      setMensagem('Oferta salva como rascunho!');
      const empId = empreendimentoId?.trim() ?? '';
      if (empId) {
        marcarSimuladorOfertaVinculada(cardId, empId, res.oferta.id);
      }
      startTransition(() => {
        router.refresh();
        if (empId) {
          router.push(`/loteadores/${cardId}/simulador-template/ofertas/${res.oferta.id}`);
        }
      });
    }
  }

  function gerarFluxoFinal() {
    if (!resultado || !ultimaOferta || errosMinimos.length > 0) return;
    const ofertaConfirmada: OfertaConfig = {
      ...ultimaOferta,
      entrada_confirmada: entradaConf,
      mensal_confirmada: parcelaMensalConf,
      parcela_unica_confirmada: parcelaUnicaConf,
    };
    setFluxoFinalResultado(calcularOferta(template, ofertaConfirmada));
  }

  function aplicarMinimoParcelaUnica(entrada: number, parcela: number, unicaAtual: number): number {
    if (!resultado || !ultimaOferta) return unicaAtual;
    const parcelaUnicaMinima = calcularParcelaUnicaMinimaHint(
      template,
      ultimaOferta,
      resultado,
      entrada,
      parcela,
    );
    return unicaAtual < parcelaUnicaMinima ? parcelaUnicaMinima : unicaAtual;
  }

  function onEntradaConfirmada(n: number) {
    setEntradaConf(n);
    setParcelaUnicaConf((u) => aplicarMinimoParcelaUnica(n, parcelaMensalConf, u));
    setFluxoFinalResultado(null);
  }

  function onParcelaMensalConfirmada(n: number) {
    setParcelaMensalConf(n);
    if (resultado && ultimaOferta) {
      setParcelaUnicaConf(
        calcularParcelaUnicaMinimaHint(template, ultimaOferta, resultado, entradaConf, n),
      );
    }
    setFluxoFinalResultado(null);
  }

  function onParcelaUnicaConfirmada(n: number) {
    setParcelaUnicaConf(n);
    setFluxoFinalResultado(null);
  }

  const parcelaUnicaMinimaHint = useMemo(() => {
    if (!resultado || !ultimaOferta) return 0;
    return calcularParcelaUnicaMinimaHint(
      template,
      ultimaOferta,
      resultado,
      entradaConf,
      parcelaMensalConf,
    );
  }, [entradaConf, parcelaMensalConf, resultado, template, ultimaOferta]);
  const unicaAbaixoMinimo =
    resultado != null && parcelaUnicaAbaixoDoMinimo(parcelaUnicaConf, parcelaUnicaMinimaHint);
  const entradaMinima = resultado ? entradaMinimaOferta(resultado) : 0;
  const entradaAbaixoMinimo =
    resultado != null && entradaAbaixoDoMinimo(entradaConf, entradaMinima);
  const erroEntrada = entradaAbaixoMinimo ? mensagemEntradaMinima(entradaMinima) : null;
  const erroUnica = unicaAbaixoMinimo ? mensagemParcelaUnicaMinima(parcelaUnicaMinimaHint) : null;
  const resultadoConfirmado = useMemo(() => {
    if (!resultado || !ultimaOferta) return null;
    try {
      return calcularOferta(template, {
        ...ultimaOferta,
        entrada_confirmada: entradaConf,
        mensal_confirmada: parcelaMensalConf,
        parcela_unica_confirmada: parcelaUnicaConf,
      });
    } catch {
      return null;
    }
  }, [entradaConf, parcelaMensalConf, parcelaUnicaConf, resultado, template, ultimaOferta]);
  const erroPagoAMaior =
    resultadoConfirmado && pagamentoAMaiorBloqueia(resultadoConfirmado.valor_pago_a_maior)
      ? mensagemPagamentoAMaior(resultadoConfirmado.valor_pago_a_maior)
      : null;
  const errosMinimos = [erroEntrada, erroUnica, erroPagoAMaior].filter((m): m is string => m != null);
  const erroJaPago =
    jaPagoAcimaDoLote(valorJaPago ?? 0, valorLote ?? 0) ? mensagemJaPagoAcimaDoLote() : null;
  const erroTerreno =
    valorLote == null || !Number.isFinite(valorLote) || valorLote <= 0
      ? MENSAGEM_TERRENO_OBRIGATORIO_OFERTA
      : null;
  const ofertaParaExibicao = useMemo((): OfertaConfig | null => {
    const casa = valorCasa;
    if (casa == null || casa < 0) return null;
    const prazoTotalInformado = prazoTotal;
    if (prazoTotalInformado == null || prazoTotalInformado < 1) return null;
    const prazoFase1Calc = prazoTotalInformado - prazoObraMeses;
    if (prazoFase1Calc < 1) return null;
    const parcela = parcelaMensal;
    if (parcela == null || parcela < 0) return null;
    const prazoFin = prazoFinanciamentoAnos;
    if (prazoFin == null || prazoFin < 1) return null;
    const taxaFrac =
      taxaFinanciamento == null
        ? template.taxa_juros_financiamento_anual
        : taxaFinanciamento / 100;
    if (taxaFrac < 0) return null;
    return {
      valor_lote: valorLote ?? 0,
      valor_casa: casa,
      valor_customizacao: valorCustomizacao ?? 0,
      valor_acoplamento: valorAcoplamento ?? 0,
      valor_ja_pago: valorJaPago ?? 0,
      prazo_meses: prazoFase1Calc,
      parcela_mensal: parcela,
      renda_cliente: rendaCliente ?? 0,
      prazo_financiamento_anos: prazoFin,
      taxa_financiamento_anual: taxaFrac,
    };
  }, [
    parcelaMensal,
    prazoFinanciamentoAnos,
    prazoObraMeses,
    prazoTotal,
    rendaCliente,
    taxaFinanciamento,
    template.taxa_juros_financiamento_anual,
    valorAcoplamento,
    valorCasa,
    valorCustomizacao,
    valorJaPago,
    valorLote,
  ]);
  const exibicaoJornada = useMemo(() => {
    if (!ofertaParaExibicao) return null;
    try {
      const calc = calcularOferta(
        template,
        ofertaParaExibicao,
        ofertaParaExibicao.valor_acoplamento,
      );
      return valorExibidoNaJornada(calc.vte_avista, ofertaParaExibicao.valor_lote);
    } catch {
      return null;
    }
  }, [ofertaParaExibicao, template]);

  const avisosSalvar = useMemo(() => {
    const vazio = { parcela: [] as string[] };
    if (!resultado || !ultimaOferta) return vazio;
    const parcela: string[] = [];

    if (parcelaMensalConf < resultado.parcela_mensal_usada) {
      parcela.push(
        `⚠ Parcela mensal abaixo do sugerido (${formatarMoeda(resultado.parcela_mensal_usada)}).`,
      );
    }

    return { parcela };
  }, [parcelaMensalConf, resultado, ultimaOferta]);

  const cardsTotais = useMemo((): CardResultadoItem[] => {
    if (!resultado) return [];
    return cardsTotaisResumo(resultado);
  }, [resultado]);

  const cardsSugeridos = useMemo((): CardResultadoItem[] => {
    if (!resultado) return [];
    return [
      { label: 'Entrada sugerida', valor: formatarMoeda(resultado.entrada_sugerida) },
      {
        label: 'Parcela mensal sugerida',
        valor: `${formatarMoeda(resultado.parcela_mensal_usada)} × ${resultado.quantidade_parcelas_total} meses`,
      },
      {
        label: 'Parcela única sugerida',
        valor: `${formatarMoeda(resultado.parcela_unica_sugerida)} no mês ${resultado.mes_parcela_unica}`,
      },
      { label: 'Saldo a financiar estimado', valor: formatarMoeda(resultado.saldo_financiar) },
      ...(resultado.saldo_financiar <= 0
        ? [{ label: 'Financiamento após a entrega', valor: 'Sem saldo a financiar' }]
        : [
            {
              label: '1ª parcela SAC estimada',
              valor: formatarMoeda(resultado.parcela_sac_primeira),
            },
            {
              label: 'Última parcela SAC estimada',
              valor: formatarMoeda(resultado.parcela_sac_ultima),
            },
          ]),
    ];
  }, [resultado]);

  const linhasCascata =
    resultado && ultimaOferta
      ? linhasComposicaoPreco(resultado, ultimaOferta)
      : [];

  const saldoFinalDiferente = Boolean(
    resultado &&
      fluxoFinalResultado &&
      Math.round(fluxoFinalResultado.saldo_financiar) !== Math.round(resultado.saldo_financiar),
  );

  return (
    <div className="flex flex-col gap-6">
      {erro ? (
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
          className="moni-tag-concluido px-4 py-3 text-sm"
          role="status"
          style={{ borderRadius: 'var(--moni-radius-md)' }}
        >
          {mensagem}
        </div>
      ) : null}

      <form
        className="rounded-[var(--moni-radius-lg)] p-4 sm:p-5"
        style={{
          border: 'var(--moni-border-width) solid var(--moni-border-default)',
          background: 'var(--moni-surface-0)',
          boxShadow: 'var(--moni-shadow-card)',
        }}
        onSubmit={(e) => {
          e.preventDefault();
          onCalcular();
        }}
      >
        <h2
          className="text-lg"
          style={{ fontFamily: 'var(--moni-font-display)', color: 'var(--moni-text-primary)' }}
        >
          {modoEdicao ? 'Editar oferta' : 'Calculadora da oferta'}
        </h2>
        <p className="mt-1 text-sm" style={hintStyle}>
          O cálculo roda neste navegador, com as premissas do template.
        </p>
        <label className="mt-4 block">
          <span className={labelCls} style={labelStyle}>
            Nome da oferta
          </span>
          <input
            className={fieldCls}
            style={fieldStyle}
            type="text"
            required
            placeholder='Ex.: "Oferta João Silva — Lote 12"'
            value={nomeOferta}
            onChange={(e) => setNomeOferta(e.target.value)}
          />
        </label>
        <QuadroPremissasTemplate template={template} />
        <p
          className="mt-4 text-sm"
          style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' }}
        >
          {textoValorExibidoNaJornada(exibicaoJornada?.valor ?? null)}
        </p>
        <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <Campo
              label="Valor do lote à vista (R$)"
              value={valorLote}
              onChange={onValorLoteChange}
              placeholder="180.000"
              erro={erroTerreno}
            />
            {temPlanilha ? (
              <button
                type="button"
                onClick={() => { void handleVerLotes(); }}
                disabled={carregandoLotes}
                className="self-start text-xs underline decoration-dotted disabled:opacity-50"
                style={{
                  color: 'var(--moni-navy-600)',
                  fontFamily: 'var(--moni-font-sans)',
                  lineHeight: '1.4',
                }}
              >
                {carregandoLotes ? 'Carregando…' : '↗ Ver lista de lotes disponíveis'}
              </button>
            ) : null}
          </div>
          <Campo
            label="Valor da casa (R$)"
            value={valorCasa}
            onChange={(v) => {
              setValorCasa(v);
              setResultado(null);
            }}
            placeholder="320.000"
          />
          <Campo
            label="Valor da customização (R$)"
            value={valorCustomizacao}
            onChange={(v) => {
              setValorCustomizacao(v);
              setResultado(null);
            }}
            placeholder="0"
          />
          <Campo
            label="Valor do acoplamento (R$)"
            value={valorAcoplamento}
            onChange={(v) => {
              setValorAcoplamento(v);
              setResultado(null);
            }}
            placeholder="0"
          />
          <Campo
            label="Valor já pago à loteadora (R$)"
            value={valorJaPago}
            onChange={(v) => {
              setValorJaPago(v);
              setResultado(null);
            }}
            placeholder="0"
            erro={erroJaPago}
          />
          <label className="block" htmlFor="prazo_total_contrato">
            <span className={labelCls} style={labelStyle}>
              Prazo total do contrato (meses)
            </span>
            <CampoNumeroBr
              id="prazo_total_contrato"
              name="prazo_total_contrato"
              className={fieldCls}
              style={fieldStyle}
              valor={prazoTotal}
              inteiro
              onChange={(n) => {
                setPrazoTotal(n);
                setResultado(null);
              }}
              placeholder="12"
              aria-invalid={prazoTotalInvalido}
              aria-describedby="prazo_total_contrato_hint"
            />
            <span
              id="prazo_total_contrato_hint"
              className="mt-1 block text-[11px]"
              style={hintStyle}
            >
              Fase 1: {prazoFase1 != null ? prazoFase1 : '—'} meses · Obra: {prazoObraMeses} meses
            </span>
            {prazoTotalInvalido ? (
              <span
                className="mt-1 block text-[11px]"
                role="alert"
                style={{
                  color: 'var(--moni-status-overdue-text)',
                  fontFamily: 'var(--moni-font-sans)',
                }}
              >
                O prazo total deve ser maior que o prazo de obra ({prazoObraMeses} meses).
              </span>
            ) : null}
          </label>
          <label className="block">
            <span className={labelCls} style={labelStyle}>
              Parcela mensal · sugestão por faixa: {formatarMoeda(sugestaoParcela)}
            </span>
            <CampoNumeroBr
              className={fieldCls}
              style={fieldStyle}
              valor={parcelaMensal}
              onChange={(n) => {
                setParcelaMensal(n);
                setParcelaEditada(true);
                setResultado(null);
              }}
              placeholder={formatarNumeroInput(sugestaoParcela)}
            />
          </label>
          <Campo
            label="Renda do cliente (R$/mês)"
            value={rendaCliente}
            onChange={(v) => {
              setRendaCliente(v);
              setResultado(null);
            }}
            placeholder="12.000"
          />
          <Campo
            label="Prazo do financiamento (anos)"
            value={prazoFinanciamentoAnos}
            onChange={(v) => {
              setPrazoFinanciamentoAnos(v);
              setResultado(null);
            }}
            placeholder="30"
            inteiro
          />
          <Campo
            label="Taxa do financiamento (% ao ano)"
            value={taxaFinanciamento}
            onChange={(v) => {
              setTaxaFinanciamento(v);
              setResultado(null);
            }}
            placeholder="10"
          />
        </div>
        <button
          type="submit"
          disabled={erroJaPago != null}
          className="mt-6 min-h-[44px] rounded-[var(--moni-radius-md)] px-5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
          style={{ background: 'var(--moni-navy-800)' }}
        >
          Calcular
        </button>
      </form>

      {resultado ? (
        <>
          <div className="flex flex-col gap-3">
            <div className="mx-auto grid w-full max-w-3xl grid-cols-1 gap-3 sm:grid-cols-2">
              {cardsTotais.map((c) => (
                <CardResultado key={c.label} {...c} />
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {cardsSugeridos.map((c) => (
                <CardResultado key={c.label} {...c} />
              ))}
            </div>
          </div>

          {resultado.alertas.map((a) => {
            const informativo = a.tipo === 'parcela_unica_zero';
            return (
              <div
                key={a.tipo}
                className={informativo ? 'px-4 py-3 text-sm' : 'moni-tag-atrasado px-4 py-3 text-sm'}
                role="status"
                style={
                  informativo
                    ? {
                        borderRadius: 'var(--moni-radius-md)',
                        background: 'var(--moni-surface-100)',
                        border: 'var(--moni-border-width) solid var(--moni-border-default)',
                        color: 'var(--moni-text-secondary)',
                        fontFamily: 'var(--moni-font-sans)',
                      }
                    : { borderRadius: 'var(--moni-radius-md)' }
                }
              >
                {a.mensagem}
              </div>
            );
          })}

          <div>
            <button
              type="button"
              onClick={() => setDetalhesAbertos((v) => !v)}
              className="min-h-[44px] rounded-[var(--moni-radius-md)] px-4 text-sm font-medium"
              style={{
                border: 'var(--moni-border-width) solid var(--moni-border-default)',
                background: 'var(--moni-surface-0)',
                color: 'var(--moni-text-primary)',
              }}
            >
              {detalhesAbertos ? 'Ocultar detalhes' : 'Ver detalhes'}
            </button>
          </div>

          {detalhesAbertos ? (
            <div className="flex flex-col gap-6">
              <Secao titulo="Composição do preço">
                <TabelaSimples
                  linhas={linhasCascata.map((l) => ({
                    cols: [l.label, formatarMoeda(l.valor)],
                    destaque: l.destaque,
                  }))}
                />
              </Secao>
              <Secao titulo="Fluxo mês a mês sugerido">
                <TabelaFluxo
                  fluxo={resultado.fluxo}
                  detalheAberto={detalheAberto}
                  onToggleDetalhe={() => setDetalheAberto((v) => !v)}
                  rotuloMesPreContrato="Já pago"
                />
              </Secao>
              <Secao titulo="Detalhamento da parcela única">
                <p className="text-sm" style={{ color: 'var(--moni-text-secondary)' }}>
                  A parcela única de {formatarMoeda(resultado.parcela_unica_sugerida)} é o maior entre o
                  mínimo para quitar o lote (
                  {formatarMoeda(resultado.parcela_unica_detalhe.min_quitar_lote)}) e o mínimo para
                  atingir 30% do VTE (
                  {formatarMoeda(resultado.parcela_unica_detalhe.min_atingir_30pct)}). Isso cobre{' '}
                  {resultado.parcela_unica_detalhe.pct_vte_antes_obra.toLocaleString('pt-BR', {
                    maximumFractionDigits: 1,
                  })}
                  % do valor total antes do início da obra.
                </p>
              </Secao>
            </div>
          ) : null}

          <div
            className="rounded-[var(--moni-radius-lg)] p-4 sm:p-5"
            style={{
              border: 'var(--moni-border-width) solid var(--moni-border-default)',
              background: 'var(--moni-surface-0)',
              boxShadow: 'var(--moni-shadow-card)',
            }}
          >
            <h3
              className="text-lg"
              style={{ fontFamily: 'var(--moni-font-display)', color: 'var(--moni-text-primary)' }}
            >
              {modoEdicao ? 'Salvar alterações' : 'Salvar oferta'}
            </h3>
            <p className="mt-1 text-sm" style={hintStyle}>
              Ajuste o que vai constar no contrato e grave como rascunho.
            </p>
            <div className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <CampoMoedaConfirmado
                label="Entrada confirmada (R$)"
                valor={entradaConf}
                onValorChange={onEntradaConfirmada}
                dica={entradaAbaixoMinimo ? undefined : `Mínimo: ${formatarMoeda(entradaMinima)}`}
                dicaValida={entradaAbaixoMinimo ? undefined : true}
                erro={entradaAbaixoMinimo ? `Mínimo: ${formatarMoeda(entradaMinima)}` : null}
              />
              <CampoMoedaConfirmado
                label="Parcela mensal confirmada (R$)"
                valor={parcelaMensalConf}
                onValorChange={onParcelaMensalConfirmada}
                avisos={avisosSalvar.parcela}
                erro={erroPagoAMaior}
              />
              <CampoMoedaConfirmado
                label="Parcela única confirmada (R$)"
                valor={parcelaUnicaConf}
                onValorChange={onParcelaUnicaConfirmada}
                dica={unicaAbaixoMinimo ? undefined : `Mínimo: ${formatarMoeda(parcelaUnicaMinimaHint)}`}
                dicaValida={unicaAbaixoMinimo ? undefined : true}
                erro={unicaAbaixoMinimo ? `Mínimo: ${formatarMoeda(parcelaUnicaMinimaHint)}` : null}
              />
            </div>
            <div className="mt-6 flex flex-col gap-4">
            {erroTerreno ? (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-[var(--moni-radius-md)] px-4 py-3 text-sm"
                style={{
                  background: 'var(--moni-status-overdue-bg)',
                  border: 'var(--moni-border-width) solid var(--moni-status-overdue-border)',
                  color: 'var(--moni-status-overdue-text)',
                  fontFamily: 'var(--moni-font-sans)',
                }}
              >
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>{erroTerreno}</p>
              </div>
            ) : null}
            <AvisoBloqueioMinimos erros={errosMinimos} />
            <button
              type="button"
              onClick={gerarFluxoFinal}
              disabled={errosMinimos.length > 0}
              className="min-h-[44px] self-start rounded-[var(--moni-radius-md)] px-5 text-sm font-medium disabled:cursor-not-allowed disabled:opacity-50"
              style={{
                border: 'var(--moni-border-width) solid var(--moni-border-default)',
                background: 'var(--moni-surface-0)',
                color: 'var(--moni-text-primary)',
              }}
            >
              Gerar fluxo de pagamentos final
            </button>
            {fluxoFinalResultado ? (
              <div
                className="rounded-[var(--moni-radius-md)] p-4"
                style={{
                  border: 'var(--moni-border-width) solid var(--moni-border-default)',
                  background: 'var(--moni-surface-100)',
                }}
              >
                <h4
                  className="mb-3 text-sm font-semibold"
                  style={{ color: 'var(--moni-text-primary)', fontFamily: 'var(--moni-font-sans)' }}
                >
                  Fluxo de pagamentos final
                </h4>
                <TabelaFluxo
                  fluxo={fluxoFinalResultado.fluxo}
                  detalheAberto={detalheFinalAberto}
                  onToggleDetalhe={() => setDetalheFinalAberto((v) => !v)}
                  rotuloMesPreContrato="Já pago"
                />
                <div className="mt-4 flex flex-col gap-1 text-sm" style={{ fontFamily: 'var(--moni-font-sans)' }}>
                  <p
                    style={{
                      color: saldoFinalDiferente
                        ? 'var(--moni-status-overdue-text)'
                        : 'var(--moni-text-secondary)',
                      fontWeight: saldoFinalDiferente ? 600 : 400,
                    }}
                  >
                    Saldo a financiar final: {formatarMoeda(fluxoFinalResultado.saldo_financiar)}
                    {saldoFinalDiferente ? (
                      <span>
                        {' '}
                        ({fluxoFinalResultado.saldo_financiar > resultado.saldo_financiar ? '+' : ''}
                        {formatarMoeda(fluxoFinalResultado.saldo_financiar - resultado.saldo_financiar)}{' '}
                        vs. sugerido {formatarMoeda(resultado.saldo_financiar)})
                      </span>
                    ) : null}
                  </p>
                  <p style={{ color: 'var(--moni-text-secondary)' }}>
                    {fluxoFinalResultado.saldo_financiar <= 0
                      ? 'Sem saldo a financiar'
                      : `1ª SAC final: ${formatarMoeda(fluxoFinalResultado.parcela_sac_primeira)}`}
                  </p>
                </div>
              </div>
            ) : null}
            <button
              type="button"
              disabled={salvando || errosMinimos.length > 0 || erroTerreno != null || erroJaPago != null}
              onClick={() => void onSalvar()}
              className="min-h-[44px] self-start rounded-[var(--moni-radius-md)] px-5 text-sm font-medium text-white disabled:cursor-not-allowed disabled:opacity-50"
              style={{ background: 'var(--moni-navy-800)' }}
            >
              {salvando
                ? 'Salvando…'
                : modoEdicao
                  ? 'Salvar alterações'
                  : 'Salvar oferta'}
            </button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}

function AvisoBloqueioMinimos({ erros }: { erros: string[] }) {
  if (erros.length === 0) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-[var(--moni-radius-md)] px-4 py-3 text-sm"
      style={{
        background: 'var(--moni-status-overdue-bg)',
        border: 'var(--moni-border-width) solid var(--moni-status-overdue-border)',
        color: 'var(--moni-status-overdue-text)',
        fontFamily: 'var(--moni-font-sans)',
      }}
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div>
        <p className="font-semibold">Não é possível salvar nem gerar o fluxo final:</p>
        <ul className="mt-1 list-disc pl-4">
          {erros.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function CampoMoedaConfirmado({
  label,
  valor,
  onValorChange,
  dica,
  dicaValida,
  avisos,
  erro,
}: {
  label: string;
  valor: number;
  onValorChange: (n: number) => void;
  dica?: string;
  dicaValida?: boolean;
  avisos?: string[];
  erro?: string | null;
}) {
  const dicaStyle =
    dicaValida === true
      ? { ...dicaConfStyle, color: 'var(--moni-status-done-text)' }
      : dicaValida === false
        ? { ...dicaConfStyle, color: 'var(--moni-status-overdue-text)' }
        : dicaConfStyle;
  return (
    <label className="block">
      <span className={labelCls} style={labelStyle}>
        {label}
      </span>
      <CampoNumeroBr
        className={fieldCls}
        style={
          erro
            ? { ...fieldStyle, border: 'var(--moni-border-width) solid var(--moni-status-overdue-border)', boxShadow: '0 0 0 1px var(--moni-status-overdue-border)' }
            : fieldStyle
        }
        valor={valor}
        onChange={(n) => onValorChange(n ?? 0)}
        aria-invalid={erro ? true : undefined}
      />
      {erro ? (
        <span
          className="mt-1 block text-xs font-medium"
          role="alert"
          style={{ color: 'var(--moni-status-overdue-text)', fontFamily: 'var(--moni-font-sans)' }}
        >
          {erro}
        </span>
      ) : dica ? (
        <span
          className="mt-1 block text-[11px]"
          style={dicaStyle}
          role={dicaValida === false ? 'alert' : undefined}
        >
          {dica}
        </span>
      ) : null}
      {avisos?.map((a) => (
        <span
          key={a}
          className="mt-1 block text-[11px]"
          role="alert"
          style={{
            color: 'var(--moni-status-overdue-text)',
            fontFamily: 'var(--moni-font-sans)',
          }}
        >
          {a}
        </span>
      ))}
    </label>
  );
}

function Campo({
  label,
  value,
  onChange,
  placeholder,
  inteiro,
  avisos,
  erro,
}: {
  label: string;
  value: number | null;
  onChange: (v: number | null) => void;
  placeholder?: string;
  inteiro?: boolean;
  avisos?: string[];
  erro?: string | null;
}) {
  return (
    <label className="block">
      <span className={labelCls} style={labelStyle}>
        {label}
      </span>
      <CampoNumeroBr
        className={fieldCls}
        style={
          erro
            ? {
                ...fieldStyle,
                border: 'var(--moni-border-width) solid var(--moni-status-overdue-border)',
                boxShadow: '0 0 0 1px var(--moni-status-overdue-border)',
              }
            : fieldStyle
        }
        valor={value}
        onChange={onChange}
        inteiro={inteiro}
        placeholder={placeholder}
        aria-invalid={erro ? true : undefined}
      />
      {erro ? (
        <span
          className="mt-1 block text-[11px]"
          role="alert"
          style={{
            color: 'var(--moni-status-overdue-text)',
            fontFamily: 'var(--moni-font-sans)',
          }}
        >
          {erro}
        </span>
      ) : null}
      {avisos?.map((a) => (
        <span
          key={a}
          className="mt-1 block text-[11px]"
          role="alert"
          style={{
            color: 'var(--moni-status-overdue-text)',
            fontFamily: 'var(--moni-font-sans)',
          }}
        >
          {a}
        </span>
      ))}
    </label>
  );
}
