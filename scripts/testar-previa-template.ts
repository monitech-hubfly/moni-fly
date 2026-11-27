/**
 * Prévia do template no primeiro clique, sem login.
 * Roda com: npx --yes tsx scripts/testar-previa-template.ts
 *
 * Um percentual novo no formulário tem de aparecer na prévia já na primeira
 * passagem, e o recálculo marca a oferta com a linha gravada — mesmo que a
 * leitura devolvida pelo banco ainda seja a linha antiga.
 */
import { calcularOferta, entradaMinimaOferta } from '../src/lib/simulador/calcular-oferta';
import { montarTemplateParaEngine } from '../src/lib/simulador/montar-template-jornada';
import {
  linhaDoTemplateComRascunho,
  mapTemplateRow,
  rowToSimuladorTemplateDraft,
  valoresDoRascunhoTemplate,
} from '../src/lib/loteamento-simulador-template';
import { marcarResultadoRevisao } from '../src/lib/simulador/revisao-oferta';
import {
  motivosTravaComLinha,
  type CamposTravaOferta,
} from '../src/lib/simulador/trava-template-oferta';

const falhas: string[] = [];

function checar(nome: string, ok: boolean, detalhe: string) {
  if (!ok) falhas.push(`${nome}: ${detalhe}`);
}

const linhaAntiga: Record<string, unknown> = {
  id: 'template-1',
  pct_itbi: 0.03,
  pct_impostos: 0.06,
  pct_impostos_recursos_proprios: 0.15,
  pct_taxa_plataforma: 0.08,
  pct_taxa_gestao: 0.07,
  tipo_taxa_gestao: 'percentual',
  taxa_gestao_valor: 90000,
  percentual_plataforma_entrada: 0,
  pct_plataforma_entrada: 0.8,
  pct_lucro_loteadora: 0,
  pct_lucro_moni: 0.1,
  pct_lucro_franqueado: 0,
  pct_comissao_corretor: 0.06,
  taxa_juros_credito_ponte: 0.025,
  tipo_juros_cp: 'mes_a_mes',
  taxa_juros_financiamento_anual: 0.1,
  taxa_juros_parcelado_mes: 0,
  entrada_minima_loteadora: { tipo: 'percentual', valor: 0.2 },
  premissa_entrada_lote_nao_pago: { tipo: 'percentual', valor: 0.99 },
  premissa_entrada_lote_parcial: { tipo: 'percentual', valor: 0.99 },
  prazo_obra_meses: 7,
  prazo_desembolso_sugerido: 7,
};

const rascunho = rowToSimuladorTemplateDraft(mapTemplateRow(linhaAntiga));
rascunho.pct_comissao_corretor = '20';

const convertido = valoresDoRascunhoTemplate(rascunho);
checar('conversao', convertido.ok, 'o rascunho devia converter');
if (!convertido.ok) {
  console.error(convertido.error);
  process.exit(1);
}

const previa = linhaDoTemplateComRascunho(linhaAntiga, convertido.row);
checar(
  'previa.comissao',
  previa.pct_comissao_corretor === 0.2,
  `a prévia ficou com ${String(previa.pct_comissao_corretor)} e o formulário era 20%`,
);
checar(
  'previa.alias',
  !('premissa_entrada_lote_nao_pago' in previa) && !('pct_plataforma_entrada' in previa),
  'a prévia ainda carrega coluna antiga do banco',
);

const enginePrevia = montarTemplateParaEngine(mapTemplateRow(previa));
const engineAntigo = montarTemplateParaEngine(mapTemplateRow(linhaAntiga));
checar(
  'engine.comissao',
  Math.abs(enginePrevia.percentual_comissao_corretor - 0.2) < 1e-9,
  `o motor viu ${enginePrevia.percentual_comissao_corretor}`,
);
checar(
  'engine.nao-e-o-antigo',
  Math.abs(enginePrevia.percentual_comissao_corretor - engineAntigo.percentual_comissao_corretor) > 0.01,
  'a prévia usou a mesma comissão da linha antiga',
);

const ofertaBase = {
  valor_lote: 400_000,
  valor_casa: 350_000,
  valor_customizacao: 0,
  valor_acoplamento: 0,
  valor_ja_pago: 0,
  prazo_meses: 24,
  parcela_mensal: 8_000,
  renda_cliente: 20_000,
  prazo_financiamento_anos: 30,
  taxa_financiamento_anual: 0.1,
};
const minimoAntigo = entradaMinimaOferta(calcularOferta(engineAntigo, ofertaBase));
const minimoNovo = entradaMinimaOferta(calcularOferta(enginePrevia, ofertaBase));
checar(
  'minimo-sobe',
  minimoNovo > minimoAntigo + 1,
  `mínimo antigo ${minimoAntigo} e novo ${minimoNovo}`,
);

const campos: CamposTravaOferta = {
  valorLote: ofertaBase.valor_lote,
  valorCasa: ofertaBase.valor_casa,
  valorCustomizacao: 0,
  valorAcoplamento: 0,
  valorJaPago: 0,
  prazoTotalMeses: 31,
  parcelaMensalBase: 8_000,
  renda: 20_000,
  prazoFinanciamentoAnos: 30,
  taxaFinanciamentoAnual: 0.1,
  entradaConfirmada: minimoAntigo,
  mensalConfirmada: 8_000,
  parcelaUnicaConfirmada: null,
};

const motivosPrimeiraPrevia = motivosTravaComLinha(previa, campos);
const motivosLinhaAntiga = motivosTravaComLinha(linhaAntiga, campos);
checar(
  'primeira-previa',
  motivosPrimeiraPrevia.length > 0,
  'a primeira prévia não acusou a oferta',
);
checar(
  'linha-antiga-nao-acusa',
  motivosLinhaAntiga.length === 0,
  `a linha antiga acusou: ${motivosLinhaAntiga.join(' | ')}`,
);

const retornoVelhoDoBanco: Record<string, unknown> = { ...linhaAntiga, updated_at: 'ontem' };
const linhaGravada = linhaDoTemplateComRascunho(retornoVelhoDoBanco, convertido.row);
const motivosRecalculo = motivosTravaComLinha(linhaGravada, campos);
checar(
  'recalculo-linha-gravada',
  motivosRecalculo.length > 0 && linhaGravada.pct_comissao_corretor === 0.2,
  `recálculo usou ${String(linhaGravada.pct_comissao_corretor)} e motivos ${motivosRecalculo.length}`,
);

const resultadoMarcado = marcarResultadoRevisao({ vte_avista: 1 }, motivosRecalculo.join(' '));
checar(
  'marca',
  resultadoMarcado.precisa_revisao === true && String(resultadoMarcado.motivo_revisao ?? '').length > 0,
  'a oferta não ficou marcada com o template novo',
);

const semEntrada = valoresDoRascunhoTemplate({
  ...rascunho,
  pct_comissao_corretor: '6',
  entrada_minima_valor: '',
});
checar('sem-entrada', semEntrada.ok, 'rascunho sem entrada devia converter');
if (semEntrada.ok) {
  const previaVazia = linhaDoTemplateComRascunho(linhaAntiga, semEntrada.row);
  const engineVazio = montarTemplateParaEngine(mapTemplateRow(previaVazia));
  checar(
    'entrada-vazia-nao-herda-premissa',
    engineVazio.entrada_minima_loteadora == null,
    `herdou ${JSON.stringify(engineVazio.entrada_minima_loteadora)}`,
  );
}

console.log(falhas.length === 0 ? 'Prévia do template: ok' : `Falhas: ${falhas.length}`);
for (const item of falhas) console.log(item);
if (falhas.length > 0) process.exit(1);
