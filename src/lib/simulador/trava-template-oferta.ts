import { mapTemplateRow } from '@/lib/loteamento-simulador-template';
import {
  calcularOferta,
  calcularParcelaUnicaMinimaConfirmada,
  entradaAbaixoDoMinimo,
  entradaMinimaOferta,
  jaPagoAcimaDoLote,
  mensagemEntradaMinima,
  mensagemJaPagoAcimaDoLote,
  mensagemPagamentoAMaior,
  mensagemParcelaUnicaMinima,
  pagamentoAMaiorBloqueia,
  parcelaUnicaAbaixoDoMinimo,
  type OfertaConfig,
} from '@/lib/simulador/calcular-oferta';
import { montarTemplateParaEngine } from '@/lib/simulador/montar-template-jornada';

export type CamposTravaOferta = {
  valorLote: number;
  valorCasa: number;
  valorCustomizacao: number;
  valorAcoplamento: number;
  valorJaPago: number;
  prazoTotalMeses: number | null;
  parcelaMensalBase: number;
  renda: number;
  prazoFinanciamentoAnos: number | null;
  taxaFinanciamentoAnual: number;
  entradaConfirmada: number | null;
  mensalConfirmada: number;
  parcelaUnicaConfirmada: number | null;
};

/**
 * Travas de "Salvar oferta" com a linha de template já escolhida.
 * Não lê o banco. Sem linha, só a trava de já pago acima do lote.
 */
export function motivosTravaComLinha(
  templateRow: Record<string, unknown> | null,
  v: CamposTravaOferta,
): string[] {
  const motivos: string[] = [];
  if (jaPagoAcimaDoLote(v.valorJaPago, v.valorLote)) {
    motivos.push(mensagemJaPagoAcimaDoLote());
  }
  if (!templateRow) return motivos;

  const template = montarTemplateParaEngine(mapTemplateRow(templateRow));
  const prazoFase1 = (v.prazoTotalMeses ?? 0) - Math.max(0, Math.round(template.prazo_obra_meses));
  if (prazoFase1 < 1) return motivos;

  const oferta: OfertaConfig = {
    valor_lote: v.valorLote,
    valor_casa: v.valorCasa,
    valor_customizacao: v.valorCustomizacao,
    valor_acoplamento: v.valorAcoplamento,
    valor_ja_pago: v.valorJaPago,
    prazo_meses: prazoFase1,
    parcela_mensal: v.parcelaMensalBase,
    renda_cliente: v.renda,
    prazo_financiamento_anos: v.prazoFinanciamentoAnos ?? 30,
    taxa_financiamento_anual: v.taxaFinanciamentoAnual,
  };
  const fluxoConfirmado = calcularOferta(template, {
    ...oferta,
    ...(v.entradaConfirmada != null ? { entrada_confirmada: v.entradaConfirmada } : {}),
    ...(v.mensalConfirmada > 0 ? { mensal_confirmada: v.mensalConfirmada } : {}),
    ...(v.parcelaUnicaConfirmada != null ? { parcela_unica_confirmada: v.parcelaUnicaConfirmada } : {}),
  });
  if (pagamentoAMaiorBloqueia(fluxoConfirmado.valor_pago_a_maior)) {
    motivos.push(mensagemPagamentoAMaior(fluxoConfirmado.valor_pago_a_maior));
  }
  if (v.parcelaUnicaConfirmada == null && v.entradaConfirmada == null) {
    return motivos;
  }
  const sugerido = calcularOferta(template, oferta);
  const entradaMinima = entradaMinimaOferta(sugerido);
  if (v.entradaConfirmada != null && entradaAbaixoDoMinimo(v.entradaConfirmada, entradaMinima)) {
    motivos.push(mensagemEntradaMinima(entradaMinima));
  }
  if (v.parcelaUnicaConfirmada != null) {
    const entrada =
      v.entradaConfirmada != null && v.entradaConfirmada > 0
        ? v.entradaConfirmada
        : sugerido.entrada_sugerida;
    const mensal = v.mensalConfirmada > 0 ? v.mensalConfirmada : sugerido.parcela_mensal_usada;
    const minimo = calcularParcelaUnicaMinimaConfirmada(template, oferta, entrada, mensal);
    if (parcelaUnicaAbaixoDoMinimo(v.parcelaUnicaConfirmada, minimo)) {
      motivos.push(mensagemParcelaUnicaMinima(minimo));
    }
  }
  return motivos;
}
