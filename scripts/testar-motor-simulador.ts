/**
 * Prova do motor do simulador. Roda com:
 * npx --yes tsx scripts/testar-motor-simulador.ts
 */
import {
  calcularOferta,
  calcularParcelaUnicaMinimaConfirmada,
  jaPagoAcimaDoLote,
  pagamentoAMaiorBloqueia,
  sugerirParcelaMensal,
  type OfertaConfig,
  type ResultadoCalculo,
  type TemplateConfig,
} from '../src/lib/simulador/calcular-oferta';
import {
  definirModoReguasRp,
  estadoInicialReguasRp,
  moverReguaRp,
  type CampoReguaRp,
  type ReguasAplicadas,
} from '../src/lib/simulador/personalizar-recursos-proprios';
import {
  montarTemplateParaEngine,
  type TemplateFonteEngine,
} from '../src/lib/simulador/montar-template-jornada';

const SEMENTE = 20261106;
const COMBINACOES = 5000;
const TOL = 1;

type Falha = { check: string; entrada: unknown; detalhe: string };

const falhas: Falha[] = [];
const exemplos = new Map<string, Falha[]>();

function r2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

function perto(a: number, b: number): boolean {
  return Math.abs(a - b) <= TOL;
}

function registrar(check: string, entrada: unknown, detalhe: string) {
  const item = { check, entrada, detalhe };
  falhas.push(item);
  const lista = exemplos.get(check) ?? [];
  if (lista.length < 3) {
    lista.push(item);
    exemplos.set(check, lista);
  }
}

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function templateDe(fonte: TemplateFonteEngine): TemplateConfig {
  return montarTemplateParaEngine(fonte);
}

function baseFonte(extra: Partial<TemplateFonteEngine> = {}): TemplateFonteEngine {
  return {
    pct_itbi: 0.03,
    pct_impostos: 0.06,
    pct_taxa_plataforma: 0.08,
    percentual_plataforma_entrada: 0.5,
    pct_taxa_gestao: 0.07,
    tipo_taxa_gestao: 'percentual',
    pct_lucro_loteadora: 0,
    pct_lucro_moni: 0.1,
    pct_lucro_franqueado: 0,
    pct_comissao_corretor: 0.06,
    taxa_juros_credito_ponte: 0.025,
    tipo_juros_cp: 'mes_a_mes',
    taxa_juros_parcelado_mes: 0,
    taxa_juros_financiamento_anual: 0.1,
    prazo_obra_meses: 7,
    entrada_minima_loteadora: { tipo: 'percentual', valor: 0.2 },
    ...extra,
  };
}

function ofertaBase(parcial: Partial<OfertaConfig> & { parcela_mensal: number }): OfertaConfig {
  return {
    valor_lote: 1_200_000,
    valor_casa: 1_000_000,
    valor_customizacao: 0,
    valor_acoplamento: 200_000,
    valor_ja_pago: 0,
    prazo_meses: 5,
    renda_cliente: 0,
    prazo_financiamento_anos: 30,
    ...parcial,
  };
}

function soma(valores: number[]): number {
  return valores.reduce((a, b) => a + b, 0);
}

function verificar(r: ResultadoCalculo, oferta: OfertaConfig, tpl: TemplateConfig) {
  const entrada = {
    lote: oferta.valor_lote,
    casa: oferta.valor_casa,
    acoplamento: oferta.valor_acoplamento ?? 0,
    customizacao: oferta.valor_customizacao,
    jaPago: oferta.valor_ja_pago,
    prazoFase1: oferta.prazo_meses,
    obra: tpl.prazo_obra_meses,
    mensal: oferta.parcela_mensal,
    metodo: tpl.tipo_juros_cp ?? 'mes_a_mes',
    jurosLote: tpl.taxa_juros_parcelado_mes,
    entradaConfirmada: oferta.entrada_confirmada ?? null,
    mensalConfirmada: oferta.mensal_confirmada ?? null,
    unicaConfirmada: oferta.parcela_unica_confirmada ?? null,
  };
  const entradas = soma(r.fluxo.map((l) => l.entrada_cliente));
  const loteadora = soma(r.fluxo.map((l) => l.pagamento_loteadora));
  const jurosCp = soma(r.fluxo.map((l) => l.juros_obra_mes));
  const jurosLote = soma(r.fluxo.map((l) => l.juros_lote_mes));
  const teto = oferta.valor_lote + jurosLote;
  if (loteadora > teto + TOL) {
    registrar('V1', entrada, `loteadora ${r2(loteadora)} > lote + juros ${r2(teto)}`);
  }
  if (r.falta_parcela_unica <= TOL && !perto(loteadora, teto)) {
    registrar('V1', entrada, `lote quitado, loteadora ${r2(loteadora)} ≠ ${r2(teto)}`);
  }

  const construcao = oferta.valor_casa + (oferta.valor_acoplamento ?? 0) + oferta.valor_customizacao;
  const lucros = r.lucro_loteadora_amount + r.lucro_moni_amount + r.lucro_franqueado_amount;
  const direita =
    oferta.valor_lote +
    jurosLote +
    r.itbi_amount +
    r.comissao_amount +
    r.taxa_plataforma_amount +
    r.taxa_gestao_amount +
    construcao +
    lucros +
    r.impostos_amount +
    jurosCp;
  const esquerda = entradas + r.saldo_financiar - r.valor_pago_a_maior;
  if (!perto(esquerda, direita)) {
    registrar('V2', entrada, `esquerda ${r2(esquerda)} direita ${r2(direita)}`);
  }

  const mes0 = r.fluxo.find((l) => l.fase === 'mes0');
  const unica = r.fluxo.find((l) => l.fase === 'parcela_unica');
  const obra = r.fluxo.filter((l) => l.fase === 'fase2');
  const fracPlat = Math.min(1, Math.max(0, tpl.percentual_plataforma_entrada ?? 0));
  const platEntrada = r2(r.taxa_plataforma_amount * fracPlat);
  const platRest = r2(r.taxa_plataforma_amount - platEntrada);
  if (mes0 && !perto(mes0.saidas_total - mes0.pagamento_loteadora, r.comissao_amount + platEntrada)) {
    registrar('V3', entrada, `comissão/plataforma no mês 0 ${r2(mes0.saidas_total - mes0.pagamento_loteadora)}`);
  }
  if (unica && !perto(unica.saidas_total - unica.pagamento_loteadora, r.itbi_amount)) {
    registrar('V3', entrada, `ITBI ${r2(unica.saidas_total - unica.pagamento_loteadora)} ≠ ${r2(r.itbi_amount)}`);
  }
  const k = Math.min(3, obra.length);
  const parcelaPlat = k > 0 ? r2(platRest / k) : 0;
  let accPlat = 0;
  const gestaoMes = obra.length > 0 ? r.taxa_gestao_amount / obra.length : 0;
  obra.forEach((linha, i) => {
    let plat = 0;
    if (i < k - 1) plat = parcelaPlat;
    else if (i === k - 1) plat = r2(platRest - accPlat);
    if (i < k - 1) accPlat += parcelaPlat;
    const extra = linha.saidas_obra - linha.desembolso_obra;
    if (!perto(extra, gestaoMes + plat)) {
      registrar('V3', entrada, `mês ${linha.mes} gestão+plataforma ${r2(extra)} ≠ ${r2(gestaoMes + plat)}`);
    }
  });
  const construido = soma(obra.map((l) => l.desembolso_obra));
  if (!perto(construido, construcao)) {
    registrar('V3', entrada, `construção ${r2(construido)} ≠ ${r2(construcao)}`);
  }

  for (const linha of r.fluxo) {
    if (linha.saldo_lote < -TOL || linha.saldo_credito_ponte < -TOL || linha.caixa_cliente < -TOL) {
      registrar('V4', entrada, `linha ${linha.mes} ${linha.fase} negativa`);
    }
  }
  if (r.saldo_financiar < -TOL || r.caixa_final < -TOL || r.valor_pago_a_maior < -TOL) {
    registrar('V4', entrada, 'saldo ou caixa final negativo');
  }
  if (r.saldo_financiar > TOL && r.caixa_final > TOL) {
    registrar('V5', entrada, `saldo ${r.saldo_financiar} e caixa ${r.caixa_final}`);
  }
  const trava = pagamentoAMaiorBloqueia(r.valor_pago_a_maior);
  if (trava !== r.caixa_final > TOL) {
    registrar('V6', entrada, `trava ${trava} caixa ${r.caixa_final}`);
  }

  let caixaAnt = 0;
  for (const linha of r.fluxo) {
    if (linha.fase === 'fase1' && linha.saldo_lote > TOL && linha.caixa_cliente > caixaAnt + TOL) {
      registrar('V7', entrada, `mês ${linha.mes} caixa subiu com lote em aberto`);
    }
    caixaAnt = linha.caixa_cliente;
  }

  obra.forEach((linha, i) => {
    if (i === obra.length - 1) return;
    if (!perto(linha.saidas_total, linha.saidas_obra + linha.amortizacao_cp)) {
      registrar(
        'V8',
        entrada,
        `mês ${linha.mes} saídas ${linha.saidas_total} ≠ ${r2(linha.saidas_obra + linha.amortizacao_cp)}`,
      );
    }
  });

  if (!perto(esquerda, r.vte)) {
    registrar('V9', entrada, `fluxo ${r2(esquerda)} ≠ resumo ${r2(r.vte)}`);
  }
  return { entradas, loteadora, jurosCp };
}

function verificarRecursosProprios(
  r: ResultadoCalculo,
  oferta: OfertaConfig,
  tpl: TemplateConfig,
) {
  const entrada = {
    lote: oferta.valor_lote,
    casa: oferta.valor_casa,
    acoplamento: oferta.valor_acoplamento ?? 0,
    customizacao: oferta.valor_customizacao,
    jaPago: oferta.valor_ja_pago,
    prazoFase1: oferta.prazo_meses,
    obra: tpl.prazo_obra_meses,
    mensal: oferta.parcela_mensal,
    impostosRp: tpl.percentual_impostos_recursos_proprios,
  };
  const custo =
    oferta.valor_casa + (oferta.valor_acoplamento ?? 0) + oferta.valor_customizacao;
  const entradas = soma(r.fluxo.map((l) => l.entrada_cliente));
  const trava = pagamentoAMaiorBloqueia(r.valor_pago_a_maior);
  if (!trava && !perto(entradas, r.vte)) {
    registrar('RP1', entrada, `pago ${r2(entradas)} ≠ total ${r2(r.vte)}`);
  }
  if (!perto(r.itbi_amount, 0)) {
    registrar('RP2', entrada, `ITBI ${r.itbi_amount}`);
  }
  const impostosEsp = tpl.percentual_impostos_recursos_proprios * custo;
  if (!perto(r.impostos_amount, impostosEsp)) {
    registrar('RP2', entrada, `impostos ${r.impostos_amount} ≠ ${r2(impostosEsp)}`);
  }
  if (!perto(r.juros_obra_total, 0) || !perto(r.saldo_financiar, 0)) {
    registrar('RP3', entrada, `juros obra ${r.juros_obra_total} saldo ${r.saldo_financiar}`);
  }
  for (const linha of r.fluxo) {
    if (Math.abs(linha.saldo_credito_ponte) > TOL || Math.abs(linha.juros_obra_mes) > TOL) {
      registrar('RP3', entrada, `mês ${linha.mes} ${linha.fase} tem crédito-ponte ou juros de obra`);
    }
    if (linha.caixa_cliente < -TOL || linha.entrada_cliente < -TOL) {
      registrar('RP4', entrada, `mês ${linha.mes} ${linha.fase} caixa ou parcela negativa`);
    }
  }
  const loteadora = soma(r.fluxo.map((l) => l.pagamento_loteadora));
  const jurosLote = soma(r.fluxo.map((l) => l.juros_lote_mes));
  if (loteadora > oferta.valor_lote + jurosLote + TOL) {
    registrar('RP5', entrada, `loteadora ${r2(loteadora)} > lote + juros ${r2(oferta.valor_lote + jurosLote)}`);
  }
  const antesDaUnica = [...r.fluxo]
    .reverse()
    .find((l) => l.fase === 'fase1' || l.fase === 'mes0');
  if ((antesDaUnica?.saldo_lote ?? 0) <= TOL && !perto(r.parcela_unica_sugerida, 0)) {
    registrar('RP6', entrada, `única ${r.parcela_unica_sugerida} com lote já quitado`);
  }
  if (trava !== r.valor_pago_a_maior > TOL || !perto(r.caixa_final, r.valor_pago_a_maior)) {
    registrar(
      'RP7',
      entrada,
      `trava ${trava} caixa ${r.caixa_final} a maior ${r.valor_pago_a_maior}`,
    );
  }
  const obra = r.fluxo.filter((l) => l.fase === 'fase2');
  obra.forEach((linha, i) => {
    if (i < obra.length - 1 && linha.entrada_cliente + TOL < r.parcela_mensal_usada) {
      registrar(
        'RP8',
        entrada,
        `mês ${linha.mes} parcela ${linha.entrada_cliente} < mensal da Fase 1 ${r.parcela_mensal_usada}`,
      );
    }
  });
  const lucrosImpostos =
    r.lucro_loteadora_amount +
    r.lucro_moni_amount +
    r.lucro_franqueado_amount +
    r.impostos_amount;
  const partes = obra.map((l) => l.parcela_lucros_impostos ?? 0);
  if (partes.length > 0 && !perto(partes[0] ?? 0, lucrosImpostos * 0.2)) {
    registrar('RP9', entrada, `primeiro mês ${partes[0]} ≠ 20% de ${r2(lucrosImpostos)}`);
  }
  if (partes.length > 2) {
    const igual = partes[1] ?? 0;
    for (let i = 2; i < partes.length - 1; i += 1) {
      if (Math.abs((partes[i] ?? 0) - igual) > 0.001) {
        registrar('RP9', entrada, `mês de obra ${i + 1} ${partes[i]} ≠ ${igual}`);
      }
    }
  }
  if (!perto(soma(partes), lucrosImpostos)) {
    registrar('RP9', entrada, `soma ${r2(soma(partes))} ≠ ${r2(lucrosImpostos)}`);
  }
}

function exigir(nome: string, ok: boolean, detalhe: string) {
  if (!ok) registrar(nome, nome, detalhe);
}

function casoFixo(nome: string, tpl: TemplateConfig, oferta: OfertaConfig) {
  const r = calcularOferta(tpl, oferta, oferta.valor_acoplamento);
  verificar(r, oferta, tpl);
  const entradas = r2(soma(r.fluxo.map((l) => l.entrada_cliente)));
  const saidas = r2(soma(r.fluxo.map((l) => l.saidas_total)));
  console.log(
    nome,
    JSON.stringify({
      saldo: r.saldo_financiar,
      entradas,
      saidas,
      juros: r.juros_obra_total,
      caixa: r.caixa_final,
      maior: r.valor_pago_a_maior,
      trava: pagamentoAMaiorBloqueia(r.valor_pago_a_maior),
      vte: r.vte,
      loteadora: r2(soma(r.fluxo.map((l) => l.pagamento_loteadora))),
      jurosLote: r.juros_lote_total,
      minima: r.parcela_unica_minima_display,
    }),
  );
  return r;
}

function igual(nome: string, valor: number, esperado: number) {
  exigir(nome, perto(valor, esperado), `${nome}: ${valor} ≠ ${esperado}`);
}

const rand = mulberry32(SEMENTE);
const entre = (min: number, max: number) => min + rand() * (max - min);
const inteiro = (min: number, max: number) => min + Math.floor(rand() * (max - min + 1));
const escolha = <T,>(itens: T[]): T => itens[Math.floor(rand() * itens.length)]!;

for (let i = 0; i < COMBINACOES; i += 1) {
  const obra = inteiro(3, 7);
  const fonte = baseFonte({
    pct_itbi: entre(0.02, 0.04),
    pct_impostos: entre(0.04, 0.08),
    pct_taxa_plataforma: entre(0.04, 0.1),
    percentual_plataforma_entrada: escolha([0, 0.25, 0.5, 1]),
    pct_taxa_gestao: entre(0.04, 0.1),
    pct_lucro_loteadora: entre(0, 0.05),
    pct_lucro_moni: entre(0.05, 0.15),
    pct_lucro_franqueado: entre(0, 0.05),
    pct_comissao_corretor: entre(0.04, 0.08),
    taxa_juros_credito_ponte: entre(0.01, 0.03),
    tipo_juros_cp: rand() < 0.5 ? 'mes_a_mes' : 'total',
    taxa_juros_parcelado_mes: rand() < 0.5 ? 0 : entre(0.005, 0.02),
    prazo_obra_meses: obra,
    entrada_minima_loteadora: { tipo: 'percentual', valor: entre(0.1, 0.3) },
  });
  const tpl = templateDe(fonte);
  const lote = Math.round(entre(100_000, 2_000_000));
  const modoPago = escolha(['zero', 'parcial', 'quitado'] as const);
  const jaPago = modoPago === 'zero' ? 0 : modoPago === 'quitado' ? lote : Math.round(lote * entre(0.05, 0.9));
  const oferta: OfertaConfig = {
    valor_lote: lote,
    valor_casa: Math.round(entre(200_000, 1_500_000)),
    valor_customizacao: rand() < 0.3 ? 0 : Math.round(entre(0, 80_000)),
    valor_acoplamento: rand() < 0.3 ? 0 : Math.round(entre(0, 300_000)),
    valor_ja_pago: jaPago,
    prazo_meses: inteiro(1, 18),
    parcela_mensal: rand() < 0.05 ? 0 : Math.round(entre(1_000, 80_000)),
    renda_cliente: 0,
    prazo_financiamento_anos: 30,
  };
  let r = calcularOferta(tpl, oferta, oferta.valor_acoplamento);
  verificar(r, oferta, tpl);

  if (rand() < 0.55) {
    const mensal = Math.round(r.parcela_mensal_usada * entre(0.2, 2.5));
    const entrada = Math.round(r.entrada_sugerida * entre(1, 1.8));
    const minima = calcularParcelaUnicaMinimaConfirmada(tpl, oferta, entrada, mensal, oferta.valor_acoplamento);
    const unica = Math.round(minima + Math.max(0, r.parcela_unica_sugerida) * entre(0, 0.4));
    const confirmada: OfertaConfig = {
      ...oferta,
      entrada_confirmada: entrada,
      mensal_confirmada: mensal,
      parcela_unica_confirmada: unica,
    };
    r = calcularOferta(tpl, confirmada, confirmada.valor_acoplamento);
    verificar(r, confirmada, tpl);
  }

  const pctRp = rand() < 0.1 ? 0 : entre(0, 0.25);
  const tplRp = templateDe({ ...fonte, pct_impostos_recursos_proprios: pctRp });
  const ofertaRp: OfertaConfig = { ...oferta, modalidade: 'recursos_proprios' };
  verificarRecursosProprios(
    calcularOferta(tplRp, ofertaRp, ofertaRp.valor_acoplamento),
    ofertaRp,
    tplRp,
  );
}

const tpl = templateDe(baseFonte());
const tplTotal = templateDe(baseFonte({ tipo_juros_cp: 'total' }));
const tplJuros = templateDe(baseFonte({ taxa_juros_parcelado_mes: 0.01 }));
const ofertaReal: OfertaConfig = {
  valor_lote: 100_000,
  valor_casa: 1_000_000,
  valor_customizacao: 0,
  valor_acoplamento: 200_000,
  valor_ja_pago: 0,
  prazo_meses: 5,
  parcela_mensal: 500_000,
  renda_cliente: 0,
  prazo_financiamento_anos: 30,
  entrada_confirmada: 420_000,
  mensal_confirmada: 120_000,
  parcela_unica_confirmada: 0,
};

console.log('\nCasos fixos');
const a = casoFixo('a', tpl, ofertaBase({ parcela_mensal: 500_000 }));
igual('a.saldo', a.saldo_financiar, 0);
igual('a.maior', a.valor_pago_a_maior, 3_296_640);
igual('a.m2', a.fluxo.find((l) => l.mes === 2 && l.fase === 'fase1')?.pagamento_loteadora ?? -1, 460_000);

const b = casoFixo('b', tpl, ofertaBase({ parcela_mensal: 15_000 }));
igual('b.saldo', b.saldo_financiar, 1_845_528.91);
igual('b.unica', b.parcela_unica_sugerida, 885_000);

const c = casoFixo('c', tplTotal, ofertaBase({ parcela_mensal: 15_000 }));
igual('c.saldo', c.saldo_financiar, 2_033_816.97);
igual('c.juros', c.juros_obra_total, 373_072.61);

const d = casoFixo('d', tpl, ofertaBase({ parcela_mensal: 15_000, valor_ja_pago: 300_000 }));
igual('d.saldo', d.saldo_financiar, 1_845_528.91);
igual('d.mes0', d.fluxo.find((l) => l.fase === 'mes0')?.entrada_cliente ?? -1, 219_360);
igual('d.unica', d.parcela_unica_sugerida, 825_000);

const e = casoFixo('e', tpl, ofertaBase({ parcela_mensal: 150_000 }));
igual('e.saldo', e.saldo_financiar, 744_808.98);
igual('e.juros', e.juros_obra_total, 48_536.77);
igual('e.entradas', soma(e.fluxo.map((l) => l.entrada_cliente)), 2_505_360);

const f = casoFixo(
  'f',
  tpl,
  ofertaBase({ parcela_mensal: 15_000, parcela_unica_confirmada: 1_085_000 }),
);
igual('f.saldo', f.saldo_financiar, 1_598_325.71);

const g = casoFixo('g', tpl, ofertaReal);
igual('g.saldo', g.saldo_financiar, 0);
igual('g.maior', g.valor_pago_a_maior, 56_440);
igual('g.m0', g.fluxo.find((l) => l.fase === 'mes0')?.pagamento_loteadora ?? -1, 100_000);
igual('g.caixa0', g.fluxo.find((l) => l.fase === 'mes0')?.caixa_cliente ?? -1, 175_220);

const h = casoFixo('h', tpl, { ...ofertaReal, mensal_confirmada: 100_000 });
igual('h.saldo', h.saldo_financiar, 183_560);
igual('h.cp', Math.max(...h.fluxo.map((l) => l.saldo_credito_ponte)), 0);

const j = casoFixo('j', tpl, ofertaBase({ parcela_mensal: 15_000, entrada_confirmada: 600_000 }));
igual('j.m0', j.fluxo.find((l) => l.fase === 'mes0')?.pagamento_loteadora ?? -1, 380_640);
igual('j.minima', j.parcela_unica_minima_display, 744_360);

const k = casoFixo('k', tpl, ofertaBase({ parcela_mensal: 200_000 }));
const amortK = k.fluxo.filter((l) => l.fase === 'fase2' && l.etapa_obra !== 7 && l.amortizacao_cp > TOL);
exigir('k.amort', amortK.length > 0, 'nenhum mês de obra amortizou crédito-ponte');
console.log(
  'k meses',
  k.fluxo
    .filter((l) => l.fase === 'fase2')
    .map((l) => ({ mes: l.mes, caixa: l.caixa_cliente, cp: l.saldo_credito_ponte, amort: l.amortizacao_cp })),
);

const l = casoFixo('l', tpl, ofertaBase({ parcela_mensal: 70_000 }));
const obraL = l.fluxo.filter((lnh) => lnh.fase === 'fase2');
const fim = obraL[obraL.length - 1]!;
const antes = obraL[obraL.length - 2]!;
const jurosMes = antes.saldo_credito_ponte * 0.025;
const baseBuffer = antes.saldo_credito_ponte + jurosMes - fim.amortizacao_cp;
const buffer = baseBuffer * ((1.025) ** 3 - 1);
exigir('l.parcial', fim.amortizacao_cp > TOL && fim.saldo_credito_ponte > TOL, 'não quitou só uma parte');
exigir('l.buffer', perto(fim.juros_obra_mes, jurosMes + buffer), `juros ${fim.juros_obra_mes} ≠ ${r2(jurosMes + buffer)}`);
console.log('l último', {
  amort: fim.amortizacao_cp,
  cpAberto: fim.saldo_credito_ponte,
  juros: fim.juros_obra_mes,
  bufferSobre: r2(baseBuffer),
  buffer: r2(buffer),
});

const m = casoFixo('m', tplJuros, ofertaBase({ parcela_mensal: 15_000 }));
const pagoM = soma(m.fluxo.map((l) => l.pagamento_loteadora));
igual('m.loteadora', pagoM, 1_200_000 + m.juros_lote_total);

const ofertaN = ofertaBase({
  valor_lote: 100_000,
  valor_casa: 1_000_000,
  valor_acoplamento: 200_000,
  parcela_mensal: 130_000,
});
const n = casoFixo('n', tpl, ofertaN);
igual('n.juros', n.juros_obra_total, 0);
igual('n.impostos', n.impostos_amount, 96_780);
igual('n.vte', n.vte, 1_806_560);
igual('n.saldo', n.saldo_financiar, 78_780);
exigir('n.cp', Math.max(...n.fluxo.filter((l) => l.fase === 'fase2').map((l) => l.saldo_credito_ponte)) <= TOL, 'crédito-ponte no fluxo');

const o = casoFixo('o', tpl, {
  ...ofertaN,
  entrada_confirmada: 248_010,
  mensal_confirmada: 130_000,
  parcela_unica_confirmada: 0,
});
igual('o.m0', o.fluxo.find((l) => l.fase === 'mes0')?.pagamento_loteadora ?? -1, 100_000);
igual('o.caixa0', o.fluxo.find((l) => l.fase === 'mes0')?.caixa_cliente ?? -1, 3_230);
igual('o.entradas', soma(o.fluxo.map((l) => l.entrada_cliente)), 1_811_010);
igual('o.maior', o.valor_pago_a_maior, 4_450);
exigir('o.trava', pagamentoAMaiorBloqueia(o.valor_pago_a_maior), 'trava inativa');

console.log('\nLimites');
casoFixo('lote quitado', tpl, ofertaBase({ parcela_mensal: 15_000, valor_ja_pago: 1_200_000 }));
const entradaMin = calcularOferta(tpl, ofertaBase({ parcela_mensal: 15_000 }), 200_000);
casoFixo(
  'entrada igual à mínima',
  tpl,
  ofertaBase({
    parcela_mensal: 15_000,
    entrada_confirmada: entradaMin.entrada_sugerida,
    mensal_confirmada: 15_000,
    parcela_unica_confirmada: entradaMin.parcela_unica_sugerida,
  }),
);
casoFixo('mensal zero', tpl, ofertaBase({ parcela_mensal: 0 }));
casoFixo('obra 3', templateDe(baseFonte({ prazo_obra_meses: 3 })), ofertaBase({ parcela_mensal: 15_000, prazo_meses: 1 }));
casoFixo('acoplamento e customização zero', tpl, ofertaBase({ parcela_mensal: 15_000, valor_acoplamento: 0, valor_customizacao: 0 }));

const jaPagoMaior = calcularOferta(tpl, ofertaBase({ parcela_mensal: 15_000, valor_ja_pago: 2_000_000 }), 200_000);
const pagMaior = soma(jaPagoMaior.fluxo.map((l) => l.pagamento_loteadora));
console.log('\nJá pago maior que o lote');
console.log(
  JSON.stringify({
    trava: jaPagoAcimaDoLote(2_000_000, 1_200_000),
    igualAoLoteBloqueado: jaPagoAcimaDoLote(1_200_000, 1_200_000),
    pagoALoteadora: r2(pagMaior),
    preContrato: jaPagoMaior.fluxo.find((l) => l.fase === 'pre_contrato')?.pagamento_loteadora ?? 0,
  }),
);
exigir('jaPago.trava', jaPagoAcimaDoLote(2_000_000, 1_200_000), 'já pago acima do lote não bloqueia');
exigir('jaPago.igual', !jaPagoAcimaDoLote(1_200_000, 1_200_000), 'já pago igual ao lote foi bloqueado');

function imprimirRecursosProprios(nome: string, r: ResultadoCalculo) {
  console.log(
    `\n${nome} preço`,
    JSON.stringify({
      itbi: r.itbi_amount,
      impostos: r.impostos_amount,
      plataforma: r.taxa_plataforma_amount,
      gestao: r.taxa_gestao_amount,
      lucroLoteadora: r.lucro_loteadora_amount,
      lucroMoni: r.lucro_moni_amount,
      lucroFranqueado: r.lucro_franqueado_amount,
      comissao: r.comissao_amount,
      jurosLote: r.juros_lote_total,
      jurosObra: r.juros_obra_total,
      vtp: r.vtp,
      valorTotal: r.vte,
      entrada: r.entrada_sugerida,
      mensalDesejada: r.parcela_mensal_usada,
      unica: r.parcela_unica_sugerida,
      saldo: r.saldo_financiar,
      sacPrimeira: r.parcela_sac_primeira,
      caixa: r.caixa_final,
      maior: r.valor_pago_a_maior,
      trava: pagamentoAMaiorBloqueia(r.valor_pago_a_maior),
    }),
  );
  console.log(`${nome} fluxo`);
  for (const linha of r.fluxo) {
    console.log(
      JSON.stringify({
        mes: linha.mes,
        fase: linha.fase,
        entrada: linha.entrada_cliente,
        loteadora: linha.pagamento_loteadora,
        desembolsoObra: linha.desembolso_obra,
        lucrosImpostos: linha.parcela_lucros_impostos ?? 0,
        saidas: linha.saidas_total,
        caixa: linha.caixa_cliente,
        cota: linha.cota_caixa ?? 0,
      }),
    );
  }
}

console.log(
  '\nRecursos próprios — prazo 12 de entrega vira fase 1 de 5 meses, com obra de 7 no template',
);
const tplRp = templateDe(baseFonte({ pct_impostos_recursos_proprios: 0.15 }));
const ofertaRpA: OfertaConfig = {
  valor_lote: 100_000,
  valor_casa: 1_000_000,
  valor_customizacao: 0,
  valor_acoplamento: 200_000,
  valor_ja_pago: 0,
  prazo_meses: 5,
  parcela_mensal: 50_000,
  renda_cliente: 0,
  prazo_financiamento_anos: 30,
  modalidade: 'recursos_proprios',
};
const rpA = calcularOferta(tplRp, ofertaRpA, ofertaRpA.valor_acoplamento);
verificarRecursosProprios(rpA, ofertaRpA, tplRp);
imprimirRecursosProprios('RP-a', rpA);
exigir('RP-a.trava', !pagamentoAMaiorBloqueia(rpA.valor_pago_a_maior), 'RP-a disparou a trava');

const ofertaRpB: OfertaConfig = { ...ofertaRpA, parcela_mensal: 7_000 };
const rpB = calcularOferta(tplRp, ofertaRpB, ofertaRpB.valor_acoplamento);
verificarRecursosProprios(rpB, ofertaRpB, tplRp);
imprimirRecursosProprios('RP-b', rpB);
exigir('RP-b.trava', !pagamentoAMaiorBloqueia(rpB.valor_pago_a_maior), 'RP-b disparou a trava');

const ofertaRpC: OfertaConfig = { ...ofertaRpA, valor_lote: 1_200_000, parcela_mensal: 15_000 };
const rpC = calcularOferta(tplRp, ofertaRpC, ofertaRpC.valor_acoplamento);
verificarRecursosProprios(rpC, ofertaRpC, tplRp);
imprimirRecursosProprios('RP-c', rpC);
exigir('RP-c.unica', rpC.parcela_unica_sugerida > TOL, 'RP-c quitou o lote sem parcela única');
exigir('RP-c.trava', !pagamentoAMaiorBloqueia(rpC.valor_pago_a_maior), 'RP-c disparou a trava');

const ofertaRpD: OfertaConfig = { ...ofertaRpA, parcela_mensal: 500_000 };
const rpD = calcularOferta(tplRp, ofertaRpD, ofertaRpD.valor_acoplamento);
verificarRecursosProprios(rpD, ofertaRpD, tplRp);
imprimirRecursosProprios('RP-d', rpD);
exigir('RP-d.trava', pagamentoAMaiorBloqueia(rpD.valor_pago_a_maior), 'RP-d não disparou a trava');

const { modalidade: _modalidadeRp, ...ofertaRpE } = ofertaRpA;
void _modalidadeRp;
const rpE = calcularOferta(tplRp, ofertaRpE, ofertaRpE.valor_acoplamento);
const rpEMarcado = calcularOferta(
  tplRp,
  { ...ofertaRpE, modalidade: 'financiamento' },
  ofertaRpE.valor_acoplamento,
);
verificar(rpE, ofertaRpE, tplRp);
imprimirRecursosProprios('RP-e', rpE);
const rpEHoje = calcularOferta(
  templateDe(baseFonte()),
  ofertaRpE,
  ofertaRpE.valor_acoplamento,
);
exigir(
  'RP-e',
  JSON.stringify(rpE) === JSON.stringify(rpEMarcado) && JSON.stringify(rpE) === JSON.stringify(rpEHoje),
  'modo financiamento divergiu do cálculo atual',
);

function checarReguas(nome: string, tpl: TemplateConfig, oferta: OfertaConfig, aplicado: ReguasAplicadas) {
  const r = aplicado.resultado;
  const pago = soma(r.fluxo.map((l) => l.entrada_cliente));
  if (!perto(pago, r.vte)) registrar('P1', nome, `pago ${r2(pago)} ≠ total ${r2(r.vte)}`);
  const piso = sugerirParcelaMensal(oferta.valor_lote);
  const entradaMin = r.entrada_sugerida;
  const quitacao = r.personalizacao_rp?.quitacao_terreno ?? 0;
  if (aplicado.estado.entrada + TOL < entradaMin) registrar('P2', nome, `entrada ${aplicado.estado.entrada} < ${entradaMin}`);
  if (aplicado.estado.mensal + TOL < piso) registrar('P2', nome, `mensal ${aplicado.estado.mensal} < ${piso}`);
  if (aplicado.estado.unica + TOL < quitacao) registrar('P2', nome, `única ${aplicado.estado.unica} < ${quitacao}`);
  if (aplicado.estado.modo === 'fixa' && aplicado.estado.fixa + TOL < piso) {
    registrar('P2', nome, `parcela fixa ${aplicado.estado.fixa} < ${piso}`);
  }
  const obra = r.fluxo.filter((l) => l.fase === 'fase2');
  obra.forEach((linha, i) => {
    if (i < obra.length - 1 && linha.caixa_cliente < -TOL) {
      registrar('P3', nome, `caixa ${linha.caixa_cliente} no mês ${linha.mes}`);
    }
  });
  const ultima = obra[obra.length - 1];
  if (ultima && ultima.entrada_cliente < -TOL) registrar('P3', nome, `última ${ultima.entrada_cliente}`);
  if (aplicado.estado.modo === 'variavel') {
    let taxaAnterior: number | null = null;
    obra.forEach((linha, i) => {
      if (i === obra.length - 1) return;
      if (linha.entrada_cliente <= r.parcela_mensal_usada + TOL || linha.saidas_total <= TOL) {
        taxaAnterior = null;
        return;
      }
      const taxa = (linha.saidas_total - linha.entrada_cliente) / linha.saidas_total;
      if (taxaAnterior != null && Math.abs(taxa - taxaAnterior) > 0.0001) {
        registrar('P4', nome, `desconto ${taxa} ≠ ${taxaAnterior}`);
      }
      taxaAnterior = taxa;
    });
  } else {
    obra.forEach((linha, i) => {
      if (i === obra.length - 1) return;
      if (!perto(linha.entrada_cliente, aplicado.estado.fixa)) {
        registrar('P5', nome, `mês ${linha.mes} ${linha.entrada_cliente} ≠ fixa ${aplicado.estado.fixa}`);
      }
    });
  }
  for (const limite of aplicado.limites) {
    const noTeto = moverReguaRp(tpl, oferta, aplicado.estado, limite.campo, limite.maximo);
    const pagoTeto = soma(noTeto.resultado.fluxo.map((l) => l.entrada_cliente));
    if (!perto(pagoTeto, noTeto.resultado.vte)) {
      registrar('P6', nome, `${limite.campo} no máximo paga ${r2(pagoTeto)} ≠ ${r2(noTeto.resultado.vte)}`);
    }
    const forcar = { ...noTeto.estado };
    if (limite.campo === 'entrada') forcar.entrada = limite.maximo + 1000;
    else if (limite.campo === 'mensal') forcar.mensal = limite.maximo + 1000;
    else if (limite.campo === 'unica') forcar.unica = limite.maximo + 1000;
    else forcar.fixa = limite.maximo + 1000;
    const acima = calcularOferta(
      tpl,
      {
        ...oferta,
        modalidade: 'recursos_proprios',
        entrada_confirmada: forcar.entrada,
        mensal_confirmada: forcar.mensal,
        parcela_unica_confirmada: forcar.unica,
        modo_parcelas_obra: forcar.modo,
        parcela_fixa_obra: forcar.fixa,
        ancora_cobertura: forcar.ancora === 'fixa' ? 'parcela_fixa' : 'parcela_unica',
      },
      oferta.valor_acoplamento,
    );
    const pagoAcima = soma(acima.fluxo.map((l) => l.entrada_cliente));
    if (!(pagoAcima > acima.vte + TOL) && !pagamentoAMaiorBloqueia(acima.valor_pago_a_maior)) {
      registrar('P6', nome, `${limite.campo} + 1000 não passou do total (${r2(pagoAcima)} / ${r2(acima.vte)})`);
    }
  }
}

function valorCampo(aplicado: ReguasAplicadas, campo: CampoReguaRp): number {
  if (campo === 'entrada') return aplicado.estado.entrada;
  if (campo === 'mensal') return aplicado.estado.mensal;
  if (campo === 'unica') return aplicado.estado.unica;
  return aplicado.estado.fixa;
}

const tpl52 = templateDe(
  baseFonte({
    pct_taxa_plataforma: 0.08,
    percentual_plataforma_entrada: 0.1,
    pct_taxa_gestao: 0.07,
    pct_lucro_loteadora: 0,
    pct_lucro_moni: 0.1,
    pct_lucro_franqueado: 0,
    pct_comissao_corretor: 0.06,
    pct_impostos_recursos_proprios: 0.15,
    taxa_juros_parcelado_mes: 0,
    prazo_obra_meses: 7,
    entrada_minima_loteadora: { tipo: 'percentual', valor: 0.1 },
  }),
);
const oferta52: OfertaConfig = {
  valor_lote: 180_000,
  valor_casa: 1_000_000,
  valor_customizacao: 0,
  valor_acoplamento: 200_000,
  valor_ja_pago: 100_000,
  prazo_meses: 5,
  parcela_mensal: 7_000,
  renda_cliente: 0,
  prazo_financiamento_anos: 30,
  modalidade: 'recursos_proprios',
};
const rp52 = calcularOferta(tpl52, oferta52, oferta52.valor_acoplamento);
verificarRecursosProprios(rp52, oferta52, tpl52);
const obra52 = rp52.fluxo.filter((l) => l.fase === 'fase2').map((l) => Math.round(l.entrada_cliente));
console.log('\nCaso 5.2 sem personalização', {
  total: rp52.vte,
  entrada: rp52.entrada_sugerida,
  unica: rp52.parcela_unica_sugerida,
  obra: obra52,
});
igual('5.2.total', rp52.vte, 1_979_880);
igual('5.2.entrada', rp52.entrada_sugerida, 111_480);
igual('5.2.unica', rp52.parcela_unica_sugerida, 45_000);
[130_920, 218_800, 351_160, 382_480, 225_280, 272_560, 107_200].forEach((esperado, i) => {
  igual(`5.2.obra.${i + 1}`, obra52[i] ?? -1, esperado);
});

const inicial52 = estadoInicialReguasRp(tpl52, oferta52);
checarReguas('5.2.inicial', tpl52, oferta52, inicial52);
const maxUnica = inicial52.limites.find((l) => l.campo === 'unica')?.maximo ?? 0;
const maxEntrada = inicial52.limites.find((l) => l.campo === 'entrada')?.maximo ?? 0;
const maxMensal = inicial52.limites.find((l) => l.campo === 'mensal')?.maximo ?? 0;
console.log('Caso 5.2 máximos variável', { maxUnica, maxEntrada, maxMensal });
igual('5.2.max.unica', maxUnica, 1_688_427);
igual('5.2.max.entrada', maxEntrada, 1_799_907);
igual('5.2.max.mensal', maxMensal, 154_782);

let passo = definirModoReguasRp(tpl52, oferta52, inicial52.estado, 'fixa');
checarReguas('5.2.fixa', tpl52, oferta52, passo);
console.log('Caso 5.2 valor fixo', {
  fixa: passo.estado.fixa,
  unica: passo.estado.unica,
  ultima: passo.ultimaParcela,
  total: passo.resultado.vte,
});
igual('5.2.fixa.x', passo.estado.fixa, 241_200);
igual('5.2.fixa.unica', passo.estado.unica, 179_000);
igual('5.2.fixa.ultima', passo.ultimaParcela, 107_200);
igual('5.2.fixa.total', passo.resultado.vte, 1_979_880);

passo = moverReguaRp(tpl52, oferta52, passo.estado, 'unica', 600_000);
checarReguas('5.2.u600', tpl52, oferta52, passo);
console.log('Caso 5.2 única 600000', { fixa: passo.estado.fixa, ultima: passo.ultimaParcela, unica: passo.estado.unica });
igual('5.2.u600.ultima', passo.ultimaParcela, 0);
igual('5.2.u600.fixa', passo.estado.fixa, 188_900);
igual('5.2.u600.total', passo.resultado.vte, 1_979_880);

passo = moverReguaRp(tpl52, oferta52, passo.estado, 'unica', 100_000);
checarReguas('5.2.u100', tpl52, oferta52, passo);
console.log('Caso 5.2 única 100000', { fixa: passo.estado.fixa, ultima: passo.ultimaParcela });
igual('5.2.u100.fixa', passo.estado.fixa, 257_090);
igual('5.2.u100.ultima', passo.ultimaParcela, 90_860);
igual('5.2.u100.total', passo.resultado.vte, 1_979_880);

passo = moverReguaRp(tpl52, oferta52, passo.estado, 'fixa', 150_000);
checarReguas('5.2.x150', tpl52, oferta52, passo);
console.log('Caso 5.2 fixa 150000', { unica: passo.estado.unica, ultima: passo.ultimaParcela, fixa: passo.estado.fixa });
igual('5.2.x150.unica', passo.estado.unica, 726_200);
igual('5.2.x150.ultima', passo.ultimaParcela, 107_200);
igual('5.2.x150.total', passo.resultado.vte, 1_979_880);

passo = moverReguaRp(tpl52, oferta52, passo.estado, 'entrada', 900_000);
checarReguas('5.2.e900', tpl52, oferta52, passo);
console.log('Caso 5.2 entrada 900000', { fixa: passo.estado.fixa, ultima: passo.ultimaParcela });
igual('5.2.e900.fixa', passo.estado.fixa, 36_447);
igual('5.2.e900.ultima', passo.ultimaParcela, 0);
igual('5.2.e900.total', passo.resultado.vte, 1_979_880);

for (let i = 0; i < 20; i += 1) {
  const lote = Math.round(entre(120_000, 900_000));
  const ofertaAleatoria: OfertaConfig = {
    ...oferta52,
    valor_lote: lote,
    valor_ja_pago: Math.round(lote * entre(0, 0.8)),
    parcela_mensal: sugerirParcelaMensal(lote),
    prazo_meses: inteiro(4, 10),
  };
  let atual = estadoInicialReguasRp(tpl52, ofertaAleatoria);
  checarReguas(`P.aleatorio.${i}`, tpl52, ofertaAleatoria, atual);
  const campos = atual.limites.map((l) => l.campo);
  const campo = escolha(campos);
  const limite = atual.limites.find((l) => l.campo === campo)!;
  const pedido = limite.minimo + rand() * Math.max(0, limite.maximo - limite.minimo);
  const antes = valorCampo(atual, campo);
  atual = moverReguaRp(tpl52, ofertaAleatoria, atual.estado, campo, pedido);
  checarReguas(`P.aleatorio.${i}.${campo}`, tpl52, ofertaAleatoria, atual);
  const escolhido = Math.min(Math.max(pedido, limite.minimo), limite.maximo);
  if (!perto(valorCampo(atual, campo), escolhido) && Math.abs(valorCampo(atual, campo) - antes) > TOL) {
    const ficou = valorCampo(atual, campo);
    if (Math.abs(ficou - escolhido) > TOL) {
      registrar('P7', `P.aleatorio.${i}`, `${campo} ficou ${ficou} e o pedido era ${escolhido}`);
    }
  }
}

console.log(`\nFalhas: ${falhas.length}`);
for (const [check, itens] of exemplos) {
  console.log(`\n${check} (${itens.length} exemplo(s) de até 3)`);
  for (const item of itens) console.log(item.detalhe, JSON.stringify(item.entrada));
}
if (falhas.length > 0) process.exit(1);
console.log(
  `\n${COMBINACOES} combinações aleatórias mais os casos fixos passaram nas verificações V1–V9 e, no modo recursos próprios, em RP1–RP9 e P1–P7.`,
);
