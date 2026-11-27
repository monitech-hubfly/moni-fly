/**
 * Prévia do template no primeiro clique, sem login.
 * Roda com: npx --yes tsx scripts/testar-previa-template.ts
 *
 * Um percentual novo no formulário tem de aparecer na prévia já na primeira
 * passagem, e o recálculo marca a oferta com a linha gravada — mesmo que a
 * leitura devolvida pelo banco ainda seja a linha antiga.
 */
import {
  calcularOferta,
  calcularParcelaUnicaMinimaConfirmada,
  entradaMinimaOferta,
  mensagemJaPagoAcimaDoLote,
  type OfertaConfig,
} from '../src/lib/simulador/calcular-oferta';
import {
  ajustarConfirmadosParaMinimos,
  inputsAposAjusteMinimos,
  textoMudancaAjuste,
} from '../src/lib/simulador/ajuste-oferta-minimos';
import { montarTemplateParaEngine } from '../src/lib/simulador/montar-template-jornada';
import {
  MENSAGEM_PREENCHA_TEMPLATE,
  chavesVaziasDoRascunhoTemplate,
  linhaDoTemplateComRascunho,
  mapSimulacaoRow,
  mapTemplateRow,
  nomeGravadoDoTemplate,
  valoresImobDaSimulacao,
  rowToSimuladorTemplateDraft,
  valoresDoRascunhoTemplate,
} from '../src/lib/loteamento-simulador-template';
import { lerFotoTemplateUsado } from '../src/lib/simulador/foto-template-usado';
import type { TemplateConfig } from '../src/lib/simulador/calcular-oferta';
import {
  ehOfertaHelenna,
  ehOfertaHelennaNoImob,
  idsEmpreendimentoImobDoCard,
  marcarResultadoRevisao,
} from '../src/lib/simulador/revisao-oferta';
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
checar(
  'sem-entrada-recusa',
  !semEntrada.ok && semEntrada.ok === false && semEntrada.error === MENSAGEM_PREENCHA_TEMPLATE,
  semEntrada.ok ? 'aceitou entrada vazia' : semEntrada.error,
);
checar(
  'tela-bloqueia-entrada-vazia',
  chavesVaziasDoRascunhoTemplate({ ...rascunho, entrada_minima_valor: '' }).includes('entrada_minima_valor'),
  'a tela não marcou a entrada vazia',
);

const ofertaIgual = {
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

function numerosDaOferta(tpl: TemplateConfig) {
  const r = calcularOferta(tpl, ofertaIgual);
  return { vte: r.vte_avista, entrada: entradaMinimaOferta(r) };
}

function superficiesDoTemplate(row: Record<string, unknown>) {
  const mapeada = mapTemplateRow(row);
  const previa = linhaDoTemplateComRascunho(row, {
    pct_itbi: row.pct_itbi ?? 0,
    pct_impostos: row.pct_impostos ?? 0,
    pct_impostos_recursos_proprios: row.pct_impostos_recursos_proprios ?? 0,
    pct_taxa_plataforma: row.pct_taxa_plataforma ?? 0,
    pct_taxa_gestao: row.pct_taxa_gestao ?? 0,
    tipo_taxa_gestao: row.tipo_taxa_gestao ?? 'percentual',
    taxa_gestao_valor: row.taxa_gestao_valor ?? null,
    percentual_plataforma_entrada: row.percentual_plataforma_entrada ?? 0,
    pct_lucro_loteadora: row.pct_lucro_loteadora ?? 0,
    pct_lucro_moni: row.pct_lucro_moni ?? 0,
    pct_lucro_franqueado: row.pct_lucro_franqueado ?? 0,
    pct_comissao_corretor: row.pct_comissao_corretor ?? 0,
    taxa_juros_credito_ponte: row.taxa_juros_credito_ponte ?? 0,
    tipo_juros_cp: row.tipo_juros_cp ?? 'mes_a_mes',
    taxa_juros_financiamento_anual: row.taxa_juros_financiamento_anual ?? 0.1,
    taxa_juros_parcelado_mes: row.taxa_juros_parcelado_mes ?? 0,
    entrada_minima_loteadora: row.entrada_minima_loteadora ?? null,
    prazo_obra_meses: row.prazo_obra_meses ?? 0,
  });
  const foto = lerFotoTemplateUsado({
    template_usado: { gravado_em: '2026-01-01T00:00:00.000Z', template: row },
  });
  return {
    previa: numerosDaOferta(montarTemplateParaEngine(mapTemplateRow(previa))),
    recalculo: numerosDaOferta(montarTemplateParaEngine(mapTemplateRow(row))),
    trava: numerosDaOferta(montarTemplateParaEngine(mapTemplateRow(row))),
    calculadora: numerosDaOferta(montarTemplateParaEngine(mapeada)),
    step2: numerosDaOferta(montarTemplateParaEngine(mapTemplateRow(row))),
    step5: numerosDaOferta(montarTemplateParaEngine(mapTemplateRow(row))),
    foto: numerosDaOferta(foto?.template ?? montarTemplateParaEngine(null)),
    publico: numerosDaOferta(montarTemplateParaEngine(mapTemplateRow(row))),
  };
}

function mesmosNumeros(
  nome: string,
  superficies: Record<string, { vte: number; entrada: number }>,
) {
  const pares = Object.entries(superficies);
  const primeiro = pares[0]?.[1];
  if (!primeiro) {
    checar(nome, false, 'sem superfície');
    return;
  }
  for (const [superficie, valor] of pares) {
    checar(
      `${nome}.${superficie}`,
      Math.abs(valor.vte - primeiro.vte) < 0.02 && Math.abs(valor.entrada - primeiro.entrada) < 0.02,
      `${superficie} à vista ${valor.vte} entrada ${valor.entrada}; referência ${primeiro.vte} / ${primeiro.entrada}`,
    );
  }
}

const soColunaAntiga: Record<string, unknown> = {
  ...linhaAntiga,
  id: 'template-so-antiga',
  entrada_minima_loteadora: null,
  percentual_plataforma_entrada: null,
  pct_itbi: null,
  taxa_juros_credito_ponte: null,
  prazo_obra_meses: null,
  taxa_gestao_valor: null,
  tipo_taxa_gestao: 'fixo',
  pct_taxa_gestao: 80000,
  pct_plataforma_entrada: 0.8,
  itbi_percentual: 0.2,
  perc_cp: 0.09,
  perc_entrada_minima: null,
  perc_entrada_sugerida: 0.99,
  premissa_entrada_lote_nao_pago: { tipo: 'percentual', valor: 0.99 },
  premissa_entrada_lote_parcial: { tipo: 'percentual', valor: 0.99 },
  prazo_desembolso_sugerido: 36,
};

const semColunasAntigas: Record<string, unknown> = { ...soColunaAntiga };
delete semColunasAntigas.pct_plataforma_entrada;
delete semColunasAntigas.itbi_percentual;
delete semColunasAntigas.perc_cp;
delete semColunasAntigas.perc_entrada_sugerida;
delete semColunasAntigas.premissa_entrada_lote_nao_pago;
delete semColunasAntigas.premissa_entrada_lote_parcial;
delete semColunasAntigas.prazo_desembolso_sugerido;

const comNovaEAntiga: Record<string, unknown> = {
  ...linhaAntiga,
  id: 'template-nova-e-antiga',
  entrada_minima_loteadora: { tipo: 'percentual', valor: 0.1 },
  percentual_plataforma_entrada: 0.05,
  premissa_entrada_lote_nao_pago: { tipo: 'percentual', valor: 0.99 },
  premissa_entrada_lote_parcial: { tipo: 'percentual', valor: 0.99 },
  pct_plataforma_entrada: 0.8,
  prazo_desembolso_sugerido: 36,
};

const medidasAntigas = superficiesDoTemplate(soColunaAntiga);
const medidasLimpas = superficiesDoTemplate(semColunasAntigas);
const medidasNovas = superficiesDoTemplate(comNovaEAntiga);
mesmosNumeros('so-antiga', medidasAntigas);
mesmosNumeros('nova-e-antiga', medidasNovas);
checar(
  'so-antiga-igual-sem-coluna-antiga',
  Math.abs(medidasAntigas.previa.vte - medidasLimpas.previa.vte) < 0.02 &&
    Math.abs(medidasAntigas.previa.entrada - medidasLimpas.previa.entrada) < 0.02,
  `com coluna antiga ${medidasAntigas.previa.vte}/${medidasAntigas.previa.entrada}; sem ela ${medidasLimpas.previa.vte}/${medidasLimpas.previa.entrada}`,
);

const engineSoAntiga = montarTemplateParaEngine(mapTemplateRow(soColunaAntiga));
checar('so-antiga.entrada-vazia', engineSoAntiga.entrada_minima_loteadora == null, JSON.stringify(engineSoAntiga.entrada_minima_loteadora));
checar('so-antiga.plataforma-zero', engineSoAntiga.percentual_plataforma_entrada === 0, String(engineSoAntiga.percentual_plataforma_entrada));
checar('so-antiga.itbi-zero', engineSoAntiga.percentual_itbi === 0, String(engineSoAntiga.percentual_itbi));
checar('so-antiga.juros-zero', engineSoAntiga.taxa_juros_credito_ponte === 0, String(engineSoAntiga.taxa_juros_credito_ponte));
checar('so-antiga.prazo-zero', engineSoAntiga.prazo_obra_meses === 0, String(engineSoAntiga.prazo_obra_meses));
checar('so-antiga.gestao-zero', engineSoAntiga.tipo_taxa_gestao === 'fixo' && engineSoAntiga.percentual_taxa_gestao === 0, String(engineSoAntiga.percentual_taxa_gestao));

const engineNova = montarTemplateParaEngine(mapTemplateRow(comNovaEAntiga));
checar(
  'nova.entrada-10',
  engineNova.entrada_minima_loteadora?.tipo === 'percentual' &&
    Math.abs((engineNova.entrada_minima_loteadora?.valor ?? 0) - 0.1) < 1e-9,
  JSON.stringify(engineNova.entrada_minima_loteadora),
);
checar(
  'formulario-nao-mostra-premissa',
  rowToSimuladorTemplateDraft(mapTemplateRow(soColunaAntiga)).entrada_minima_valor === '',
  rowToSimuladorTemplateDraft(mapTemplateRow(soColunaAntiga)).entrada_minima_valor,
);

const rascunhoZero = { ...rascunho, pct_itbi: '0', nome: '' };
const salvoZero = valoresDoRascunhoTemplate(rascunhoZero);
checar('zero-salva', salvoZero.ok && salvoZero.ok === true && salvoZero.row.pct_itbi === 0, salvoZero.ok ? `itbi ${String(salvoZero.row.pct_itbi)}` : salvoZero.error);
checar(
  'zero-nao-e-vazio',
  !chavesVaziasDoRascunhoTemplate(rascunhoZero).includes('pct_itbi'),
  'zero foi tratado como vazio',
);
checar(
  'nome-vazio-usa-titulo',
  nomeGravadoDoTemplate('', 'Galpão do card') === 'Galpão do card' &&
    !chavesVaziasDoRascunhoTemplate({ ...rascunho, nome: '' }).includes('nome'),
  nomeGravadoDoTemplate('', 'Galpão do card') ?? 'null',
);
const gestaoFixaVazia = valoresDoRascunhoTemplate({
  ...rascunho,
  tipo_taxa_gestao: 'fixo',
  taxa_gestao_valor: '',
  pct_taxa_gestao: '7',
});
checar(
  'gestao-fixa-vazia-recusa',
  !gestaoFixaVazia.ok && chavesVaziasDoRascunhoTemplate({
    ...rascunho,
    tipo_taxa_gestao: 'fixo',
    taxa_gestao_valor: '',
    pct_taxa_gestao: '7',
  }).includes('taxa_gestao_valor'),
  gestaoFixaVazia.ok ? 'aceitou gestão fixa vazia' : gestaoFixaVazia.error,
);
const gestaoPercentualZero = valoresDoRascunhoTemplate({
  ...rascunho,
  tipo_taxa_gestao: 'percentual',
  pct_taxa_gestao: '0',
  taxa_gestao_valor: '',
});
checar(
  'gestao-percentual-zero-salva',
  gestaoPercentualZero.ok && gestaoPercentualZero.ok === true && gestaoPercentualZero.row.pct_taxa_gestao === 0,
  gestaoPercentualZero.ok ? String(gestaoPercentualZero.row.pct_taxa_gestao) : gestaoPercentualZero.error,
);

const templateId = 'template-1';
const idsImob = idsEmpreendimentoImobDoCard([
  { id: 'emp-gal', tipo: 'empreendimento' },
  { id: 'show-1', tipo: 'showroom' },
]);
const ofertaSemEmpreendimento = {
  template_id: templateId,
  created_by: 'helenna',
  nome: 'Gal 2',
  cliente_nome: null,
  inputs: { origem: 'helenna' },
  resultado: { precisa_revisao: true, motivo_revisao: 'já marcada' },
};
const ofertaComEmpreendimento = {
  ...ofertaSemEmpreendimento,
  nome: 'Gal',
  inputs: { origem: 'helenna', empreendimento_id: 'emp-gal' },
};
const ofertaEmpreendimentoApagado = {
  ...ofertaSemEmpreendimento,
  nome: 'Gal antiga',
  inputs: { origem: 'helenna', empreendimento_id: 'emp-que-saiu' },
};
const ofertaNoShowroom = {
  ...ofertaSemEmpreendimento,
  nome: 'Gal showroom',
  inputs: { origem: 'helenna', empreendimento_id: 'show-1' },
};
checar(
  'sem-empreendimento-ainda-e-helenna',
  ehOfertaHelenna(ofertaSemEmpreendimento, templateId),
  'o critério antigo deixou de reconhecer a oferta',
);
checar(
  'sem-empreendimento-fora-da-previa-e-do-recalculo',
  !ehOfertaHelennaNoImob(ofertaSemEmpreendimento, templateId, idsImob),
  'entrou sem empreendimento_id',
);
checar(
  'empreendimento-apagado-fora',
  !ehOfertaHelennaNoImob(ofertaEmpreendimentoApagado, templateId, idsImob),
  'entrou com id que não está no IMOB',
);
checar(
  'showroom-fora',
  !ehOfertaHelennaNoImob(ofertaNoShowroom, templateId, idsImob) && !idsImob.has('show-1'),
  'showroom entrou na lista do IMOB',
);
checar(
  'com-empreendimento-entra',
  ehOfertaHelennaNoImob(ofertaComEmpreendimento, templateId, idsImob),
  'a oferta com empreendimento no IMOB ficou de fora',
);
checar(
  'sem-empreendimento-nao-e-marcada-de-novo',
  ofertaSemEmpreendimento.resultado.precisa_revisao === true &&
    ofertaSemEmpreendimento.resultado.motivo_revisao === 'já marcada',
  'a linha da oferta sem empreendimento foi alterada no teste',
);

const engineAjuste = montarTemplateParaEngine(mapTemplateRow(linhaAntiga));
const ofertaAjuste: OfertaConfig = {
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
const entradaMinimaAjuste = entradaMinimaOferta(calcularOferta(engineAjuste, ofertaAjuste));
const unicaDepoisDaEntrada = calcularParcelaUnicaMinimaConfirmada(
  engineAjuste,
  ofertaAjuste,
  entradaMinimaAjuste,
  8_000,
);
const baseAjuste: CamposTravaOferta = {
  valorLote: 400_000,
  valorCasa: 350_000,
  valorCustomizacao: 0,
  valorAcoplamento: 0,
  valorJaPago: 0,
  prazoTotalMeses: 31,
  parcelaMensalBase: 8_000,
  renda: 20_000,
  prazoFinanciamentoAnos: 30,
  taxaFinanciamentoAnual: 0.1,
  entradaConfirmada: 1,
  mensalConfirmada: 8_000,
  parcelaUnicaConfirmada: 1,
};
const duasBaixas = ajustarConfirmadosParaMinimos(linhaAntiga, baseAjuste);
checar(
  'ajuste-duas-aplica',
  duasBaixas.aplicar,
  duasBaixas.aplicar ? 'ok' : duasBaixas.motivo,
);
if (duasBaixas.aplicar) {
  checar(
    'ajuste-entrada-igual-minima',
    duasBaixas.campos.entradaConfirmada === entradaMinimaAjuste,
    `entrada ${String(duasBaixas.campos.entradaConfirmada)} mínima ${entradaMinimaAjuste}`,
  );
  checar(
    'ajuste-unica-depois-da-entrada',
    duasBaixas.campos.parcelaUnicaConfirmada === unicaDepoisDaEntrada,
    `única ${String(duasBaixas.campos.parcelaUnicaConfirmada)} mínimo ${unicaDepoisDaEntrada}`,
  );
  checar(
    'ajuste-duas-mensal',
    duasBaixas.campos.mensalConfirmada === 8_000,
    String(duasBaixas.campos.mensalConfirmada),
  );
  const textoDuas = textoMudancaAjuste('Gal', duasBaixas.mudancas);
  checar(
    'ajuste-duas-texto',
    textoDuas.startsWith('Gal: entrada ') && textoDuas.includes('; parcela única '),
    textoDuas,
  );
}
const soEntrada = ajustarConfirmadosParaMinimos(linhaAntiga, {
  ...baseAjuste,
  parcelaUnicaConfirmada: unicaDepoisDaEntrada + 1_000,
});
checar(
  'ajuste-so-entrada-aplica',
  soEntrada.aplicar,
  soEntrada.aplicar ? 'ok' : soEntrada.motivo,
);
if (soEntrada.aplicar) {
  checar(
    'ajuste-so-entrada-muda-entrada',
    soEntrada.mudancas.length === 1 &&
      soEntrada.mudancas[0]?.campo === 'entrada' &&
      soEntrada.campos.entradaConfirmada === entradaMinimaAjuste &&
      soEntrada.campos.parcelaUnicaConfirmada === unicaDepoisDaEntrada + 1_000 &&
      soEntrada.campos.mensalConfirmada === 8_000,
    JSON.stringify(soEntrada.mudancas),
  );
}
const aindaQuebra = ajustarConfirmadosParaMinimos(linhaAntiga, {
  ...baseAjuste,
  valorJaPago: 400_100,
});
checar(
  'ajuste-trava-fica-em-revisao',
  !aindaQuebra.aplicar && aindaQuebra.aplicar === false && aindaQuebra.motivo.includes(mensagemJaPagoAcimaDoLote()),
  aindaQuebra.aplicar ? 'ajustou mesmo quebrando a trava' : aindaQuebra.motivo,
);
checar('ajuste-trava-nao-mexe-na-mensal', baseAjuste.mensalConfirmada === 8_000, String(baseAjuste.mensalConfirmada));

if (duasBaixas.aplicar) {
  const rowComoSalvarOferta: Record<string, unknown> = {
    id: 'gal',
    nome: 'Gal',
    inputs: {
      nome: 'Gal',
      empreendimento_id: 'emp-1',
      entrada_confirmada: 1,
      parcela_unica_confirmada: 1,
      parcela_mensal_confirmada: 8_000,
    },
    entrada_confirmada: 50,
    parcela_unica_confirmada: 50,
    parcela_mensal_confirmada: 1,
  };
  const inputsGravados = inputsAposAjusteMinimos(
    rowComoSalvarOferta.inputs as Record<string, unknown>,
    duasBaixas.campos,
  );
  const rowDepois = { ...rowComoSalvarOferta, inputs: inputsGravados };
  checar(
    'ajuste-grava-so-em-inputs',
    inputsGravados.entrada_confirmada === entradaMinimaAjuste &&
      inputsGravados.parcela_unica_confirmada === unicaDepoisDaEntrada &&
      inputsGravados.parcela_mensal_confirmada === 8_000 &&
      rowDepois.entrada_confirmada === 50 &&
      rowDepois.parcela_unica_confirmada === 50 &&
      rowDepois.parcela_mensal_confirmada === 1,
    JSON.stringify({ inputs: inputsGravados, colunas: {
      entrada: rowDepois.entrada_confirmada,
      unica: rowDepois.parcela_unica_confirmada,
      mensal: rowDepois.parcela_mensal_confirmada,
    } }),
  );
  const lidaNaTela = mapSimulacaoRow(rowDepois);
  checar(
    'ajuste-tela-e-proximo-recalculo',
    lidaNaTela.entrada_confirmada === entradaMinimaAjuste &&
      lidaNaTela.parcela_unica_confirmada === unicaDepoisDaEntrada &&
      lidaNaTela.parcela_mensal_confirmada === 8_000,
    JSON.stringify({
      entrada: lidaNaTela.entrada_confirmada,
      unica: lidaNaTela.parcela_unica_confirmada,
      mensal: lidaNaTela.parcela_mensal_confirmada,
    }),
  );
  const espelho = valoresImobDaSimulacao(lidaNaTela);
  checar(
    'ajuste-espelho-imob',
    espelho.entrada === entradaMinimaAjuste &&
      espelho.parcela_unica === unicaDepoisDaEntrada &&
      espelho.parcelas_mensais === 8_000,
    JSON.stringify(espelho),
  );
}

console.log(falhas.length === 0 ? 'Prévia do template: ok' : `Falhas: ${falhas.length}`);
for (const item of falhas) console.log(item);
if (falhas.length > 0) process.exit(1);
