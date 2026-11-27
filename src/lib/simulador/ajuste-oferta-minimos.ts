import { mapTemplateRow } from '@/lib/loteamento-simulador-template';
import {
  calcularOferta,
  calcularParcelaUnicaMinimaConfirmada,
  entradaAbaixoDoMinimo,
  entradaMinimaOferta,
  formatarMoeda,
  parcelaUnicaAbaixoDoMinimo,
  type OfertaConfig,
} from '@/lib/simulador/calcular-oferta';
import { montarTemplateParaEngine } from '@/lib/simulador/montar-template-jornada';
import {
  motivosTravaComLinha,
  type CamposTravaOferta,
} from '@/lib/simulador/trava-template-oferta';

export type CampoAjustado = 'entrada' | 'parcela_unica';

export type MudancaAjuste = {
  campo: CampoAjustado;
  de: number;
  para: number;
};

export type PlanoAjusteMinimos =
  | { aplicar: true; campos: CamposTravaOferta; mudancas: MudancaAjuste[] }
  | { aplicar: false; motivo: string };

function ofertaBase(templatePrazoObra: number, v: CamposTravaOferta): OfertaConfig | null {
  const prazoFase1 = (v.prazoTotalMeses ?? 0) - Math.max(0, Math.round(templatePrazoObra));
  if (prazoFase1 < 1) return null;
  return {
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
}

/**
 * Sobe só a entrada confirmada e, depois dela, a parcela única confirmada,
 * quando estão abaixo do mínimo. A parcela mensal confirmada não entra.
 * Se a oferta ainda quebra uma trava de "Salvar oferta", não devolve valores novos.
 */
export function ajustarConfirmadosParaMinimos(
  templateRow: Record<string, unknown> | null,
  v: CamposTravaOferta,
): PlanoAjusteMinimos {
  const mudancas: MudancaAjuste[] = [];
  let entrada = v.entradaConfirmada;
  let unica = v.parcelaUnicaConfirmada;

  if (templateRow) {
    const template = montarTemplateParaEngine(mapTemplateRow(templateRow));
    const base = ofertaBase(template.prazo_obra_meses, v);
    if (base) {
      const sugerido = calcularOferta(template, base);
      const entradaMinima = entradaMinimaOferta(sugerido);
      if (entrada != null && entradaAbaixoDoMinimo(entrada, entradaMinima)) {
        mudancas.push({ campo: 'entrada', de: entrada, para: entradaMinima });
        entrada = entradaMinima;
      }
      if (unica != null) {
        const entradaCalculo =
          entrada != null && entrada > 0 ? entrada : sugerido.entrada_sugerida;
        const mensal = v.mensalConfirmada > 0 ? v.mensalConfirmada : sugerido.parcela_mensal_usada;
        const minimoUnica = calcularParcelaUnicaMinimaConfirmada(
          template,
          base,
          entradaCalculo,
          mensal,
        );
        if (parcelaUnicaAbaixoDoMinimo(unica, minimoUnica)) {
          mudancas.push({ campo: 'parcela_unica', de: unica, para: minimoUnica });
          unica = minimoUnica;
        }
      }
    }
  }

  const campos: CamposTravaOferta = {
    ...v,
    entradaConfirmada: entrada,
    parcelaUnicaConfirmada: unica,
    mensalConfirmada: v.mensalConfirmada,
  };
  const motivos = motivosTravaComLinha(templateRow, campos);
  if (motivos.length > 0) {
    return { aplicar: false, motivo: motivos.join(' ') };
  }
  return { aplicar: true, campos, mudancas };
}

/**
 * Mesmo destino do "Salvar oferta": `inputs.entrada_confirmada` e
 * `inputs.parcela_unica_confirmada`. Não grava as colunas da tabela.
 * Não reescreve `parcela_mensal_confirmada`.
 */
export function inputsAposAjusteMinimos(
  inputsAtuais: Record<string, unknown>,
  campos: CamposTravaOferta,
): Record<string, unknown> {
  return {
    ...inputsAtuais,
    entrada_confirmada: campos.entradaConfirmada,
    parcela_unica_confirmada: campos.parcelaUnicaConfirmada,
  };
}

export function textoMudancaAjuste(nome: string, mudancas: readonly MudancaAjuste[]): string {
  const partes = mudancas.map((mudanca) => {
    const rotulo = mudanca.campo === 'entrada' ? 'entrada' : 'parcela única';
    return `${rotulo} ${formatarMoeda(mudanca.de)} → ${formatarMoeda(mudanca.para)}`;
  });
  return `${nome}: ${partes.join('; ')}`;
}
