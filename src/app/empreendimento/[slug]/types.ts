// src/app/empreendimento/[slug]/types.ts

export type LotePublicoEmp = {
  id: string;
  codigo: string;
  /** Exibição no step 3: Quadra + Lote (ex.: "A1"). */
  rotulo: string;
  valor: number;
  acoplamento: number; // valor de acoplamento do lote (vem da planilha)
  /** true = à venda (Disponível = Sim). */
  disponivel: boolean;
  frente_m: number | null;
  fundo_m: number | null;
  lateral1_m: number | null;
  lateral2_m: number | null;
  area_m2: number | null;
  topografia: string | null;
};

export type ItemCustomizacao = {
  id: string;
  categoria: 'kit_moni' | 'gadget';
  nome: string;
  descricao: string | null;
  valor: number;
  ordem: number;
};

/** Item do banco global `customizacao_itens` (RPC jornada_customizacao_itens). */
export type ItemCustomizacaoCasa = {
  id: string;
  item: string;
  descricao: string | null;
  /** null = item só existe nos modelos de valores_por_modelo. */
  valor_padrao: number | null;
  /** Chave = nome oficial do modelo (IMOB_PRODUTOS_MODELO, com ™). */
  valores_por_modelo: Record<string, number>;
  ordem: number;
};

/** Item marcado no step 4 com o valor aplicado ao modelo da oferta. */
export type ItemCustomizacaoEscolhido = {
  id: string;
  item: string;
  valor: number;
};

export type OfertaEmpreendimento = {
  /** id da oferta da Helenna (`simulacoes_pagamento`). */
  id: string;
  nome: string | null;
  ordem: number;
  /** Valor total à vista da calculadora da Helenna. */
  valor_avista: number | null;
  /** Bloco IMOB pai (FK da sessão). Não é o card listado no passo 2. */
  imob_empreendimento_id: string | null;
  /** Custo de construção no card IMOB; input do engine. */
  valor_base_casa: number | null;
  /** Acoplamento de referência da oferta da Helenna (preview step 2). */
  valor_acoplamento: number | null;
  /** Lote que a Helenna usou na calculadora (preview step 2). */
  valor_lote_oferta: number | null;
  /** Customização que a Helenna usou na calculadora (preview step 2). */
  valor_customizacao_oferta: number | null;
  titulo_oferta: string | null;
  produto_modelo: string | null;
  descricao: string | null;
};

export type TemplateConfigPublico = {
  id: string;
  link_token: string;
  prazo_obra_meses: number;
  valor_lote_padrao: number | null;
  taxa_juros_financiamento_anual: number | null;
  taxa_juros_parcelado_mes: number | null;
  perc_entrada_minima: number | null;
  perc_entrada_sugerida: number | null;
  perc_parcela_mensal: number | null;
  perc_cp: number | null;
  num_meses_cp: number | null;
  itbi_percentual: number | null;
  pct_itbi?: number | null;
  taxa_juros_credito_ponte?: number | null;
  pct_taxa_plataforma?: number | null;
  pct_taxa_gestao?: number | null;
  tipo_taxa_gestao?: string | null;
  taxa_gestao_valor?: number | null;
  tipo_juros_cp?: 'mes_a_mes' | 'total';
  percentual_plataforma_entrada?: number | null;
  pct_plataforma_entrada?: number | null;
  pct_impostos?: number | null;
  pct_impostos_recursos_proprios?: number | null;
  pct_comissao_corretor?: number | null;
  pct_lucro_loteadora?: number | null;
  pct_lucro_moni?: number | null;
  pct_lucro_franqueado?: number | null;
};

export type EmpreendimentoPublico = {
  card_id: string;
  slug: string;
  titulo: string;
  descricao: string | null;
  status_imovel: string | null;
  imagem_principal_path: string | null;
  planilha_lotes_path: string | null;
  planilha_lotes_nome: string | null;
  template: TemplateConfigPublico | null;
  itens_customizacao: ItemCustomizacao[];
  /** Itens ativos de `customizacao_itens` — lista única do step 4. */
  customizacao_itens: ItemCustomizacaoCasa[];
  /** Mensagem para o cliente quando a lista de customização não carregou. */
  customizacao_erro: string | null;
  ofertas: OfertaEmpreendimento[];
  /** Ids da simulação e do bloco IMOB das ofertas marcadas para revisão. */
  ofertas_em_revisao: string[];
  /** Todas as ofertas elegíveis do step 2 estão em revisão. */
  todas_ofertas_em_revisao: boolean;
  lotes: LotePublicoEmp[];
  /** Mensagem para o cliente quando a planilha de lotes não carregou. */
  lotes_erro: string | null;
};

export type ModoTerrenoJornada = 'disponivel' | 'informar';

// Estado da sessão do cliente (salvo no banco)
export type JornadaSessao = {
  session_token: string;
  etapa_atual: number;
  nome_cliente: string | null;
  telefone_cliente: string | null;
  lote_codigo: string | null;
  lote_valor: number | null;
  lote_ja_adquirido: boolean | null;
  valor_ja_pago: number | null;
  empreendimento_id: string | null;
  itens_selecionados: string[];
  customizacao_itens: ItemCustomizacaoEscolhido[];
  valor_acoplamento: number | null;
  valor_kit: number | null;
  valor_gadgets: number | null;
  valor_lote: number | null;
  valor_casa: number | null;
  valor_customizacao: number | null;
  simulacao_id: string | null;
  vcl_card_id: string | null;
  concluida: boolean;
};

export type JornadaLocal = {
  etapa: number;
  sessaoToken: string | null;

  nomeCliente: string;
  telefoneCliente: string;

  ofertaSelecionada: OfertaEmpreendimento | null;
  previewVteAvista: number | null;

  modoTerreno: ModoTerrenoJornada | null;
  loteSelecionado: LotePublicoEmp | null;
  valorJaPago: number;

  /** ids de `customizacao_itens` marcados no step 4. */
  customizacaoSelecionados: Set<string>;
  acabamentosArquiteto: boolean;

  valorAcoplamento: number;
  /** Itens marcados com o valor do modelo da oferta. */
  customizacaoEscolhidos: ItemCustomizacaoEscolhido[];
  /** Preço-base da casa da oferta (valor_base_casa), não o VTE. */
  valorCasa: number;
  valorCustomizacao: number;
  valorLote: number;

  simulacaoId: string | null;
  rendaMensal: number | null;
  prazoObraMeses: number;
  prazoFinanciamento: number;
  taxaJuros: number;
  /** Começa em sim. Não altera o fluxo de financiamento. */
  precisaFinanciamento: boolean;
  /** Null usa a sugestão por faixa. Zero é valor digitado. */
  parcelaMensalDesejada: number | null;
};
