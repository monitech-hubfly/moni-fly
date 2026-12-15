'use client';

import { useEffect, useRef, useState } from 'react';
import { SearchableSelect } from '@/components/SearchableSelect';
import { KanbanCardModalMoedaField } from '@/components/kanban-shared/KanbanCardModalMoedaField';
import {
  carregarDadosNegocioLivro,
  listarCardsDoFunilLivro,
  salvarDadosNegocioDoLivro,
  type CardFunilLivro,
  type DadosNegocioLivro,
  type FunilLivroOpcao,
} from '@/app/apresentacoes/book-empreendimento/dados-negocio-actions';
import {
  faseLabelFromOpcoes,
  formatNegocioPrazoDisplay,
  negocioPrazoValoresFromProcessoModal,
} from '@/lib/kanban/dados-negocio-prazo';
import { displayOrDash, fmtMoedaKanban } from '@/lib/kanban/kanban-card-modal-detalhes';
import { negocioDraftFromProcesso, type NegocioDraftKanban } from '@/lib/kanban/negocio-draft';
import {
  isTipoPermutaParcial,
  isTipoPermutaVGV,
  opcoesProdutoModeloCasaComValorAtual,
  opcoesTipoNegociacaoComValorAtual,
} from '@/lib/kanban/tipo-negociacao-terreno';
import { CenariosLivroCampos } from '@/components/livro-empreendimento/CenariosLivroCampos';
import { FormulariosBookSecao } from '@/components/livro-empreendimento/FormulariosBookSecao';
import { carregarRecuosChecklistDoCard } from '@/lib/actions/formulario-leitura';
import { MSG_PERCENTUAL_NEGOCIO, parseNumeroPtBr, percentualNegocioForaDaFaixa } from '@/lib/dashboard-novos-negocios/parseMoney';
import { CheckboxValorDigitado } from '@/components/kanban-shared/CheckboxValorDigitado';
import {
  cenariosLivroIguais,
  cenariosLivroVazios,
  type CenariosLivroForm,
} from '@/lib/livro-empreendimento/cenarios-livro';
import { RESERVA_FICHA_VAZIA, type ReservaFichaTecnica } from '@/lib/livro-empreendimento/ficha-tecnica';
import { MANUAIS_PADRAO_BOOK, type ColunaCampoManual } from '@/lib/livro-empreendimento/campo-manual';
import {
  chavesNegocioAlteradas,
  payloadNegocioDoDraftLivro,
  type ChaveNegocioLivro,
} from '@/lib/livro-empreendimento/payload-negocio-livro';
import {
  RECUOS_VAZIOS,
  TOPOGRAFIAS_LOTE,
  recuosDeMedidas,
  textoMedidasRecuos,
  topografiaValida,
  type RecuosLote,
} from '@/lib/livro-empreendimento/recuos-lote';

function dataBr(iso: string | null | undefined): string {
  const s = String(iso ?? '').trim().slice(0, 10);
  if (!s) return '—';
  const [y, m, d] = s.split('-');
  if (!y || !m || !d) return s;
  return `${d}/${m}/${y}`;
}

function metro(valor: number | null | undefined): string {
  if (valor == null || Number.isNaN(Number(valor))) return '—';
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(Number(valor))} m²`;
}

function percentual(valor: number | null | undefined): string {
  if (valor == null || Number.isNaN(Number(valor))) return '—';
  return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(Number(valor))}%`;
}

function rotuloCard(card: CardFunilLivro): string {
  const titulo = card.titulo || card.nome_condominio || '(sem título)';
  const local = [card.quadra ? `Q ${card.quadra}` : '', card.lote ? `L ${card.lote}` : ''].filter(Boolean).join(' ');
  const condo = card.nome_condominio && card.nome_condominio !== titulo ? card.nome_condominio : '';
  const extra = [condo, local, card.arquivado ? 'arquivado' : ''].filter(Boolean).join(' · ');
  return extra ? `${titulo} — ${extra}` : titulo;
}

function camposDoProcesso(dados: DadosNegocioLivro): { key: string; label: string; valor: string; largo?: boolean }[] {
  const proc = dados.processo;
  if (!proc) return [];
  const fases = Array.isArray(dados.fases) ? dados.fases : [];
  const prazos = negocioPrazoValoresFromProcessoModal(proc, fases);
  const tipo = proc.tipo_aquisicao_terreno;
  const negociacao = (Array.isArray(proc.negociacao_linhas) ? proc.negociacao_linhas : [])
    .map((linha) => {
      const condicao = String(linha?.condicao ?? '').trim();
      const valor = String(linha?.valor ?? '').trim();
      const data = dataBr(linha?.dataPagamento);
      const partes = [condicao, valor ? fmtMoedaKanban(valor) : '', data === '—' ? '' : data].filter(Boolean);
      return partes.join(' · ');
    })
    .filter(Boolean)
    .join('\n');

  const campos: { key: string; label: string; valor: string; largo?: boolean }[] = [
    { key: 'tipo', label: 'Tipo de negociação', valor: displayOrDash(tipo) },
    { key: 'drive', label: 'Pasta do Drive', valor: displayOrDash(proc.link_pasta_drive), largo: true },
    { key: 'valor_terreno', label: 'Valor do Terreno', valor: fmtMoedaKanban(proc.valor_terreno) },
  ];
  if (isTipoPermutaParcial(tipo)) {
    campos.push({
      key: 'pct_parcial',
      label: '% Compra Parcial Terreno',
      valor: percentual(proc.pct_compra_parcial_terreno),
    });
    campos.push({
      key: 'valor_parcial',
      label: 'Valor Compra Parcial',
      valor: fmtMoedaKanban(proc.valor_compra_parcial),
    });
  }
  if (isTipoPermutaVGV(tipo)) {
    campos.push({
      key: 'pct_vgv',
      label: '% VGV Terrenista',
      valor: percentual(proc.pct_vgv_terrenista),
    });
  }
  campos.push(
    { key: 'm2_terreno', label: 'M² Terreno', valor: metro(proc.m2_terreno) },
    { key: 'topografia', label: 'Topografia', valor: displayOrDash(topografiaValida(proc.topografia)) },
    {
      key: 'recuos',
      label: 'Recuos',
      valor: displayOrDash(
        textoMedidasRecuos(recuosDeMedidas(proc.recuo_frontal_m, proc.recuo_fundo_m, proc.recuo_lateral_m)),
      ),
      largo: true,
    },
    { key: 'suites', label: 'Suítes', valor: proc.casa_suites != null ? String(proc.casa_suites) : '—' },
    { key: 'banheiros', label: 'Banheiros', valor: proc.casa_banheiros != null ? String(proc.casa_banheiros) : '—' },
    { key: 'vagas', label: 'Vagas cobertas', valor: proc.casa_vagas_cobertas != null ? String(proc.casa_vagas_cobertas) : '—' },
    { key: 'area_construida', label: 'Área construída', valor: proc.casa_area_m2 != null ? `${proc.casa_area_m2} m²` : '—' },
    { key: 'compat_alta', label: 'Compatibilidade alta', valor: proc.mercado_compat_alta != null ? String(proc.mercado_compat_alta) : '—' },
    { key: 'compat_media', label: 'Compatibilidade média', valor: proc.mercado_compat_media != null ? String(proc.mercado_compat_media) : '—' },
    { key: 'compat_baixa', label: 'Compatibilidade baixa', valor: proc.mercado_compat_baixa != null ? String(proc.mercado_compat_baixa) : '—' },
    {
      key: 'preco_medio',
      label: 'Preço médio',
      valor: fmtMoedaKanban(proc.mercado_preco_medio == null ? null : String(proc.mercado_preco_medio).replace('.', ',')),
    },
    {
      key: 'valor_m2',
      label: 'Valor médio do m²',
      valor: fmtMoedaKanban(proc.mercado_valor_m2 == null ? null : String(proc.mercado_valor_m2).replace('.', ',')),
    },
    { key: 'pos_melhores', label: 'Avaliações melhores', valor: proc.pos_melhores != null ? String(proc.pos_melhores) : '—' },
    { key: 'pos_similares', label: 'Avaliações similares', valor: proc.pos_similares != null ? String(proc.pos_similares) : '—' },
    { key: 'pos_superiores', label: 'Concorrentes superiores', valor: proc.pos_superiores != null ? String(proc.pos_superiores) : '—' },
    { key: 'contratos', label: 'Contratos', valor: displayOrDash(proc.link_opcao_permuta), largo: true },
    {
      key: 'prazo_opcao',
      label: 'Prazo Opção',
      valor: formatNegocioPrazoDisplay(
        prazos.prazo_opcao,
        faseLabelFromOpcoes(prazos.prazo_opcao.faseId, fases),
      ),
    },
    { key: 'obs_opcao', label: 'Obs. Opção', valor: displayOrDash(proc.obs_opcao), largo: true },
    { key: 'data_opcao', label: 'Data Ass. Opção Terreno', valor: dataBr(proc.data_ass_opcao_terreno) },
    { key: 'produto', label: 'Produto / Modelo', valor: displayOrDash(proc.produto_modelo_casa) },
    {
      key: 'extrato',
      label: 'Extrato Modelo Configurado',
      valor: displayOrDash(proc.extrato_modelo_configurado),
      largo: true,
    },
    { key: 'm2_casa', label: 'M² Casa', valor: metro(proc.m2_casa) },
    { key: 'custo_obra', label: 'Custo da Obra', valor: fmtMoedaKanban(proc.custo_obra) },
    { key: 'bca', label: 'BCA', valor: displayOrDash(proc.link_bca), largo: true },
    { key: 'mapa', label: 'Mapa de Competidores', valor: displayOrDash(proc.link_mapa_competidores), largo: true },
    { key: 'vgv', label: 'VGV pretendido', valor: fmtMoedaKanban(proc.vgv_pretendido) },
    { key: 'recompra', label: 'Valor Recompra', valor: fmtMoedaKanban(proc.valor_recompra) },
    { key: 'acoplamento', label: 'Acoplamento', valor: displayOrDash(proc.link_acoplamento), largo: true },
    { key: 'gbox', label: 'GBOX', valor: displayOrDash(proc.link_gbox), largo: true },
    { key: 'gbox_oz', label: 'GBOX Ozempic', valor: displayOrDash(proc.link_gbox_ozempic), largo: true },
    {
      key: 'comite',
      label: 'Apresentação Comitê',
      valor: displayOrDash(proc.link_apresentacao_comite),
      largo: true,
    },
    { key: 'data_comite', label: 'Data Aprovação Comitê', valor: dataBr(proc.data_aprovacao_comite) },
    {
      key: 'prazo_inst',
      label: 'Prazo Instrumento Garantidor',
      valor: formatNegocioPrazoDisplay(
        prazos.prazo_instrumento_garantidor,
        faseLabelFromOpcoes(prazos.prazo_instrumento_garantidor.faseId, fases),
      ),
    },
    {
      key: 'obs_inst',
      label: 'Obs. Instrumento Garantidor',
      valor: displayOrDash(proc.obs_instrumento_garantidor),
      largo: true,
    },
    { key: 'data_contrato', label: 'Data Ass. Contrato Terreno', valor: dataBr(proc.data_ass_contrato_terreno) },
    { key: 'negociacao', label: 'Negociação', valor: negociacao || '—', largo: true },
  );
  return campos;
}

const inputClass =
  'mt-1 min-h-11 w-full rounded-md bg-white px-3 text-sm text-[var(--moni-text-primary)] outline-none';
const inputStyle = {
  border: 'var(--moni-border-width) solid var(--moni-border-default)',
  fontFamily: 'var(--moni-font-sans)',
  borderRadius: 'var(--moni-radius-md)',
};
const moedaClass =
  'flex min-h-11 items-center bg-transparent px-3 [&_input]:text-sm [&_input]:text-[var(--moni-text-primary)]';

function CampoMoeda({
  label,
  value,
  onChange,
  disabled,
  digitado,
  onDigitado,
}: {
  label: string;
  value: string;
  onChange: (valor: string) => void;
  disabled?: boolean;
  digitado?: boolean;
  onDigitado?: (marcado: boolean) => void;
}) {
  return (
    <div>
      <span className="flex items-center justify-between gap-2">
        {rotuloCampo(label)}
        {onDigitado ? (
          <CheckboxValorDigitado checked={digitado === true} disabled={disabled} onChange={onDigitado} />
        ) : null}
      </span>
      <div className="mt-1 bg-white" style={inputStyle}>
        <KanbanCardModalMoedaField value={value} disabled={disabled} className={moedaClass} onChange={onChange} />
      </div>
    </div>
  );
}

function rotuloCampo(texto: string) {
  return (
    <span className="text-[11px] font-medium" style={{ color: 'var(--moni-text-tertiary)' }}>
      {texto}
    </span>
  );
}

function CampoTexto({
  label,
  value,
  onChange,
  largo,
  tipo = 'text',
  disabled,
  digitado,
  onDigitado,
}: {
  label: string;
  value: string;
  onChange: (valor: string) => void;
  largo?: boolean;
  tipo?: 'text' | 'date';
  disabled?: boolean;
  digitado?: boolean;
  onDigitado?: (marcado: boolean) => void;
}) {
  return (
    <div className={largo ? 'sm:col-span-2' : ''}>
      <span className="flex items-center justify-between gap-2">
        {rotuloCampo(label)}
        {onDigitado ? (
          <CheckboxValorDigitado checked={digitado === true} disabled={disabled} onChange={onDigitado} />
        ) : null}
      </span>
      <input
        type={tipo}
        value={tipo === 'date' ? value.slice(0, 10) : value}
        disabled={disabled}
        onChange={(evento) => onChange(evento.target.value)}
        className={inputClass}
        style={inputStyle}
      />
    </div>
  );
}

export function DadosNegocioBookSecao({
  funis = [],
  onLinkBca,
  onValorTerreno,
  onM2Terreno,
  onM2Casa,
  onCardId,
  onLote,
  onQuadra,
  onCustoObra,
  onTipoNegociacao,
  onValorCompraParcial,
  onVgv,
  onLinkComite,
  onLinkMapa,
  onRecuos,
  onTopografia,
  onRecuosNegocio,
  onFichaTecnica,
  onPosicionamento,
  onFontesManuais,
  onCenarios,
}: {
  funis?: FunilLivroOpcao[];
  onLinkBca?: (url: string) => void;
  onValorTerreno?: (valor: string) => void;
  onM2Terreno?: (valor: string) => void;
  onM2Casa?: (valor: string) => void;
  onCardId?: (id: string) => void;
  onLote?: (valor: string) => void;
  onQuadra?: (valor: string) => void;
  onCustoObra?: (valor: string) => void;
  onTipoNegociacao?: (valor: string) => void;
  onValorCompraParcial?: (valor: string) => void;
  onVgv?: (valor: string) => void;
  onLinkComite?: (url: string) => void;
  onLinkMapa?: (url: string) => void;
  onRecuos?: (recuos: RecuosLote) => void;
  onTopografia?: (valor: string) => void;
  onRecuosNegocio?: (recuos: RecuosLote) => void;
  onFichaTecnica?: (reserva: ReservaFichaTecnica) => void;
  onPosicionamento?: (valor: { melhores: string; similares: string; superiores: string }) => void;
  onFontesManuais?: (valor: {
    topografia: boolean;
    recuoFrontal: boolean;
    recuoFundo: boolean;
    recuoLateral: boolean;
    suites: boolean;
    banheiros: boolean;
    vagas: boolean;
    area: boolean;
    alta: boolean;
    media: boolean;
    baixa: boolean;
    precoMedio: boolean;
    valorM2: boolean;
    melhores: boolean;
    similares: boolean;
    superiores: boolean;
  }) => void;
  onCenarios?: (valor: CenariosLivroForm) => void;
}) {
  const [funilId, setFunilId] = useState('');
  const [cards, setCards] = useState<CardFunilLivro[]>([]);
  const [cardId, setCardId] = useState('');
  const [dados, setDados] = useState<DadosNegocioLivro | null>(null);
  const [carregandoCards, setCarregandoCards] = useState(false);
  const [carregandoDados, setCarregandoDados] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [draft, setDraft] = useState<NegocioDraftKanban | null>(null);
  const [baseDraft, setBaseDraft] = useState<NegocioDraftKanban | null>(null);
  const [cenarios, setCenarios] = useState<CenariosLivroForm>(cenariosLivroVazios);
  const [cenariosBase, setCenariosBase] = useState<CenariosLivroForm>(cenariosLivroVazios);
  const pedidoCardRef = useRef(0);
  const dadosVistosRef = useRef<DadosNegocioLivro | null>(null);

  if (dados !== dadosVistosRef.current) {
    dadosVistosRef.current = dados;
    const proximo = dados?.processo
      ? negocioDraftFromProcesso(dados.processo, Array.isArray(dados.fases) ? dados.fases : [])
      : null;
    if (proximo) {
      for (const chave of MANUAIS_PADRAO_BOOK) proximo[chave] = true;
    }
    setDraft(proximo);
    setBaseDraft(proximo);
    const cenariosCarregados = dados?.cenarios ?? cenariosLivroVazios();
    setCenarios(cenariosCarregados);
    setCenariosBase(cenariosCarregados);
  }

  function editar(chave: ChaveNegocioLivro, valor: string) {
    setAviso(null);
    setDraft((atual) => (atual ? { ...atual, [chave]: valor } : atual));
  }

  function editarManual(chave: ColunaCampoManual, valor: boolean) {
    setAviso(null);
    setDraft((atual) => (atual ? { ...atual, [chave]: valor } : atual));
  }

  useEffect(() => {
    const card = cards.find((item) => item.id === cardId);
    const lote = String(card?.lote || dados?.processo?.lote || '').trim();
    const quadra = String(card?.quadra || dados?.processo?.quadra || '').trim();
    onLote?.(lote);
    onQuadra?.(quadra);
    if (!draft) return;
    onLinkBca?.(draft.link_bca.trim());
    onValorTerreno?.(draft.valor_terreno.trim());
    onM2Terreno?.(draft.m2_terreno.trim());
    onM2Casa?.(draft.m2_casa.trim());
    onCustoObra?.(draft.custo_obra.trim());
    onTipoNegociacao?.(draft.tipo_aquisicao_terreno.trim());
    onValorCompraParcial?.(draft.valor_compra_parcial.trim());
    onVgv?.(draft.vgv_pretendido.trim());
    onLinkComite?.(draft.link_apresentacao_comite.trim());
    onLinkMapa?.(draft.link_mapa_competidores.trim());
    onTopografia?.(topografiaValida(draft.topografia) ?? '');
    onRecuosNegocio?.(recuosDeMedidas(draft.recuo_frontal_m, draft.recuo_fundo_m, draft.recuo_lateral_m));
    onFichaTecnica?.({
      suites: draft.casa_suites,
      banheiros: draft.casa_banheiros,
      vagas: draft.casa_vagas_cobertas,
      area: draft.casa_area_m2,
      alta: draft.mercado_compat_alta,
      media: draft.mercado_compat_media,
      baixa: draft.mercado_compat_baixa,
      precoMedio: draft.mercado_preco_medio,
      valorM2: draft.mercado_valor_m2,
    });
    onPosicionamento?.({
      melhores: draft.pos_melhores,
      similares: draft.pos_similares,
      superiores: draft.pos_superiores,
    });
    onFontesManuais?.({
      topografia: draft.topografia_manual,
      recuoFrontal: draft.recuo_frontal_manual,
      recuoFundo: draft.recuo_fundo_manual,
      recuoLateral: draft.recuo_lateral_manual,
      suites: draft.casa_suites_manual,
      banheiros: draft.casa_banheiros_manual,
      vagas: draft.casa_vagas_cobertas_manual,
      area: draft.casa_area_m2_manual,
      alta: draft.mercado_compat_alta_manual,
      media: draft.mercado_compat_media_manual,
      baixa: draft.mercado_compat_baixa_manual,
      precoMedio: draft.mercado_preco_medio_manual,
      valorM2: draft.mercado_valor_m2_manual,
      melhores: draft.pos_melhores_manual,
      similares: draft.pos_similares_manual,
      superiores: draft.pos_superiores_manual,
    });
    onCenarios?.(cenarios);
  }, [draft, dados, cards, cardId, cenarios, onLinkBca, onValorTerreno, onM2Terreno, onM2Casa, onLote, onQuadra, onCustoObra, onTipoNegociacao, onValorCompraParcial, onVgv, onLinkComite, onLinkMapa, onTopografia, onRecuosNegocio, onFichaTecnica, onPosicionamento, onFontesManuais, onCenarios]);

  async function selecionarFunil(id: string) {
    pedidoCardRef.current += 1;
    setFunilId(id);
    setCardId('');
    setCards([]);
    setDados(null);
    setErro(null);
    setAviso(null);
    onRecuos?.(RECUOS_VAZIOS);
    onTopografia?.('');
    onRecuosNegocio?.(RECUOS_VAZIOS);
    onFichaTecnica?.(RESERVA_FICHA_VAZIA);
    onM2Casa?.('');
    onCardId?.('');
    onCenarios?.(cenariosLivroVazios());
    onPosicionamento?.({ melhores: '', similares: '', superiores: '' });
    onFontesManuais?.({
      topografia: false,
      recuoFrontal: false,
      recuoFundo: false,
      recuoLateral: false,
      suites: false,
      banheiros: false,
      vagas: false,
      area: false,
      alta: false,
      media: false,
      baixa: false,
      precoMedio: false,
      valorM2: false,
      melhores: false,
      similares: false,
      superiores: false,
    });
    if (!id) return;
    setCarregandoCards(true);
    try {
      const res = await listarCardsDoFunilLivro(id);
      if (!res.ok) {
        setErro(res.error);
        return;
      }
      setCards(Array.isArray(res.cards) ? res.cards : []);
    } catch (falha) {
      setErro(falha instanceof Error ? falha.message : 'Não foi possível carregar os cards do funil.');
    } finally {
      setCarregandoCards(false);
    }
  }

  async function selecionarCard(id: string) {
    const pedido = ++pedidoCardRef.current;
    setCardId(id);
    onCardId?.(id);
    setDados(null);
    setErro(null);
    setAviso(null);
    onRecuos?.(RECUOS_VAZIOS);
    onTopografia?.('');
    onRecuosNegocio?.(RECUOS_VAZIOS);
    onFichaTecnica?.(RESERVA_FICHA_VAZIA);
    onM2Casa?.('');
    onPosicionamento?.({ melhores: '', similares: '', superiores: '' });
    onFontesManuais?.({
      topografia: false,
      recuoFrontal: false,
      recuoFundo: false,
      recuoLateral: false,
      suites: false,
      banheiros: false,
      vagas: false,
      area: false,
      alta: false,
      media: false,
      baixa: false,
      precoMedio: false,
      valorM2: false,
      melhores: false,
      similares: false,
      superiores: false,
    });
    if (!id) return;
    setCarregandoDados(true);
    try {
      const [res, recuos] = await Promise.all([
        carregarDadosNegocioLivro(id),
        carregarRecuosChecklistDoCard(id).catch(() => RECUOS_VAZIOS),
      ]);
      if (pedido !== pedidoCardRef.current) return;
      onRecuos?.(recuos);
      if (!res.ok) {
        setErro(res.error);
        return;
      }
      setDados(res.dados);
    } catch (falha) {
      if (pedido !== pedidoCardRef.current) return;
      setErro(falha instanceof Error ? falha.message : 'Não foi possível carregar os dados do negócio.');
    } finally {
      if (pedido === pedidoCardRef.current) setCarregandoDados(false);
    }
  }

  let campos: { key: string; label: string; valor: string; largo?: boolean }[] = [];
  let erroLeitura: string | null = null;
  if (dados) {
    try {
      campos = camposDoProcesso(dados);
    } catch (falha) {
      erroLeitura = falha instanceof Error ? falha.message : 'Não foi possível ler os dados do negócio.';
    }
  }
  const semProcesso = Boolean(dados && !dados.processo);
  const somenteLeitura = campos.filter(
    (campo) => campo.key === 'prazo_opcao' || campo.key === 'prazo_inst' || campo.key === 'negociacao',
  );

  async function salvar() {
    if (!draft || !baseDraft || !cardId || salvando) return;
    if (
      percentualNegocioForaDaFaixa(parseNumeroPtBr(draft.pct_compra_parcial_terreno)) ||
      percentualNegocioForaDaFaixa(parseNumeroPtBr(draft.pct_vgv_terrenista))
    ) {
      setErro(MSG_PERCENTUAL_NEGOCIO);
      return;
    }
    const pedido = pedidoCardRef.current;
    const id = cardId;
    const alterados = chavesNegocioAlteradas(baseDraft, draft);
    setSalvando(true);
    setErro(null);
    setAviso(null);
    try {
      const cenariosAlterados = !cenariosLivroIguais(cenariosBase, cenarios);
      const res = await salvarDadosNegocioDoLivro({
        cardId: id,
        payload: payloadNegocioDoDraftLivro(draft),
        alterados,
        cenarios: cenariosAlterados ? cenarios : undefined,
      });
      if (pedido !== pedidoCardRef.current) return;
      if (!res.ok) {
        setErro(res.error);
        return;
      }
      const atualizado = await carregarDadosNegocioLivro(id);
      if (pedido !== pedidoCardRef.current) return;
      if (!atualizado.ok) {
        setErro(atualizado.error);
        return;
      }
      setDados(atualizado.dados);
      setAviso(
        alterados.length > 0 || cenariosAlterados ? 'Salvo no card e nos cards vinculados.' : 'Salvo no card.',
      );
    } catch (falha) {
      if (pedido !== pedidoCardRef.current) return;
      setErro(falha instanceof Error ? falha.message : 'Não foi possível salvar os dados do negócio.');
    } finally {
      if (pedido === pedidoCardRef.current) setSalvando(false);
    }
  }

  return (
    <>
    <div className="mb-6 rounded-xl border border-[var(--moni-border)] bg-white p-6 shadow-sm">
      <h2 className="mb-4 text-sm font-semibold text-[var(--moni-navy-800)]">Dados do Negócio</h2>
      <label className="mb-1 block text-xs text-stone-400" htmlFor="funil-livro">
        Funil
      </label>
      <SearchableSelect
        id="funil-livro"
        className="w-full"
        size="md"
        value={funilId}
        onChange={(id) => void selecionarFunil(id)}
        placeholder="Digite para buscar o funil"
        searchPlaceholder="Nome do funil"
        aria-label="Buscar funil"
        triggerClassName="min-h-11 w-full border-[var(--moni-border)] text-[var(--moni-navy-800)]"
        options={funis.map((funil) => ({ value: funil.id, label: funil.nome }))}
      />

      <label className="mb-1 mt-4 block text-xs text-stone-400" htmlFor="card-livro">
        Negócio
      </label>
      <SearchableSelect
        id="card-livro"
        className="w-full"
        size="md"
        value={cardId}
        onChange={(id) => void selecionarCard(id)}
        disabled={!funilId || carregandoCards}
        placeholder={
          !funilId
            ? 'Escolha o funil para buscar o card'
            : carregandoCards
              ? 'Carregando cards…'
              : 'Digite para buscar o card'
        }
        searchPlaceholder="Título, condomínio, quadra ou lote"
        aria-label="Buscar card do funil"
        triggerClassName="min-h-11 w-full border-[var(--moni-border)] text-[var(--moni-navy-800)]"
        options={cards.map((card) => ({
          value: String(card.id),
          label: rotuloCard(card),
          keywords: [card.titulo, card.nome_condominio, card.quadra, card.lote, card.id]
            .filter((parte) => parte != null && parte !== '')
            .join(' '),
        }))}
      />

      {erro || erroLeitura ? <p className="mt-3 text-xs text-red-700">{erro || erroLeitura}</p> : null}
      {aviso ? (
        <p className="mt-3 text-xs" style={{ color: 'var(--moni-green-800)' }}>
          {aviso}
        </p>
      ) : null}
      {carregandoDados ? <p className="mt-3 text-xs text-stone-400">Carregando dados do negócio…</p> : null}
      {semProcesso ? (
        <p className="mt-3 text-xs text-stone-400">Sem processo vinculado — dados de negócio indisponíveis.</p>
      ) : null}
      {draft ? (
        <form
          className="mt-4"
          onSubmit={(evento) => {
            evento.preventDefault();
            void salvar();
          }}
        >
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
            <label>
              {rotuloCampo('Tipo de negociação')}
              <SearchableSelect
                className="mt-1 w-full"
                size="md"
                value={draft.tipo_aquisicao_terreno}
                disabled={salvando}
                onChange={(valor) => editar('tipo_aquisicao_terreno', valor)}
                placeholder="Selecione"
                aria-label="Tipo de negociação"
                triggerClassName="min-h-11 w-full border-[var(--moni-border)] text-[var(--moni-navy-800)]"
                options={opcoesTipoNegociacaoComValorAtual(draft.tipo_aquisicao_terreno)}
              />
            </label>
            <CampoTexto
              label="Pasta do Drive"
              value={draft.link_pasta_drive}
              largo
              disabled={salvando}
              onChange={(valor) => editar('link_pasta_drive', valor)}
            />
            <CampoMoeda
              label="Valor do Terreno"
              value={draft.valor_terreno}
              disabled={salvando}
              onChange={(valor) => editar('valor_terreno', valor)}
            />
            {isTipoPermutaParcial(draft.tipo_aquisicao_terreno) ? (
              <CampoTexto
                label="% Compra Parcial Terreno"
                value={draft.pct_compra_parcial_terreno}
                disabled={salvando}
                onChange={(valor) => editar('pct_compra_parcial_terreno', valor)}
              />
            ) : null}
            {isTipoPermutaParcial(draft.tipo_aquisicao_terreno) ? (
              <CampoMoeda
                label="Valor Compra Parcial"
                value={draft.valor_compra_parcial}
                disabled={salvando}
                onChange={(valor) => editar('valor_compra_parcial', valor)}
              />
            ) : null}
            {isTipoPermutaVGV(draft.tipo_aquisicao_terreno) ? (
              <CampoTexto
                label="% VGV Terrenista"
                value={draft.pct_vgv_terrenista}
                disabled={salvando}
                onChange={(valor) => editar('pct_vgv_terrenista', valor)}
              />
            ) : null}
            <CampoTexto
              label="M² Terreno"
              value={draft.m2_terreno}
              disabled={salvando}
              onChange={(valor) => editar('m2_terreno', valor)}
            />
            <div>
              <span className="flex items-center justify-between gap-2">
                {rotuloCampo('Topografia')}
                <CheckboxValorDigitado
                  checked={draft.topografia_manual}
                  disabled={salvando}
                  onChange={(marcado) => editarManual('topografia_manual', marcado)}
                />
              </span>
              <SearchableSelect
                className="mt-1 w-full"
                size="md"
                value={draft.topografia}
                disabled={salvando}
                onChange={(valor) => editar('topografia', topografiaValida(valor) ?? '')}
                placeholder="Selecione"
                aria-label="Topografia"
                triggerClassName="min-h-11 w-full border-[var(--moni-border)] text-[var(--moni-navy-800)]"
                options={TOPOGRAFIAS_LOTE.map((item) => ({ value: item, label: item }))}
              />
            </div>
            <CampoTexto
              label="Recuo frontal (m)"
              value={draft.recuo_frontal_m}
              disabled={salvando}
              digitado={draft.recuo_frontal_manual}
              onDigitado={(marcado) => editarManual('recuo_frontal_manual', marcado)}
              onChange={(valor) => editar('recuo_frontal_m', valor)}
            />
            <CampoTexto
              label="Recuo de fundo (m)"
              value={draft.recuo_fundo_m}
              disabled={salvando}
              digitado={draft.recuo_fundo_manual}
              onDigitado={(marcado) => editarManual('recuo_fundo_manual', marcado)}
              onChange={(valor) => editar('recuo_fundo_m', valor)}
            />
            <CampoTexto
              label="Recuo lateral (m)"
              value={draft.recuo_lateral_m}
              disabled={salvando}
              digitado={draft.recuo_lateral_manual}
              onDigitado={(marcado) => editarManual('recuo_lateral_manual', marcado)}
              onChange={(valor) => editar('recuo_lateral_m', valor)}
            />
            <CampoTexto
              label="Suítes"
              value={draft.casa_suites}
              disabled={salvando}
              digitado={draft.casa_suites_manual}
              onDigitado={(marcado) => editarManual('casa_suites_manual', marcado)}
              onChange={(valor) => editar('casa_suites', valor)}
            />
            <CampoTexto
              label="Banheiros"
              value={draft.casa_banheiros}
              disabled={salvando}
              digitado={draft.casa_banheiros_manual}
              onDigitado={(marcado) => editarManual('casa_banheiros_manual', marcado)}
              onChange={(valor) => editar('casa_banheiros', valor)}
            />
            <CampoTexto
              label="Vagas cobertas"
              value={draft.casa_vagas_cobertas}
              disabled={salvando}
              digitado={draft.casa_vagas_cobertas_manual}
              onDigitado={(marcado) => editarManual('casa_vagas_cobertas_manual', marcado)}
              onChange={(valor) => editar('casa_vagas_cobertas', valor)}
            />
            <CampoTexto
              label="Área construída (m²)"
              value={draft.casa_area_m2}
              disabled={salvando}
              digitado={draft.casa_area_m2_manual}
              onDigitado={(marcado) => editarManual('casa_area_m2_manual', marcado)}
              onChange={(valor) => editar('casa_area_m2', valor)}
            />
            <CampoTexto
              label="Compatibilidade alta"
              value={draft.mercado_compat_alta}
              disabled={salvando}
              digitado={draft.mercado_compat_alta_manual}
              onDigitado={(marcado) => editarManual('mercado_compat_alta_manual', marcado)}
              onChange={(valor) => editar('mercado_compat_alta', valor)}
            />
            <CampoTexto
              label="Compatibilidade média"
              value={draft.mercado_compat_media}
              disabled={salvando}
              digitado={draft.mercado_compat_media_manual}
              onDigitado={(marcado) => editarManual('mercado_compat_media_manual', marcado)}
              onChange={(valor) => editar('mercado_compat_media', valor)}
            />
            <CampoTexto
              label="Compatibilidade baixa"
              value={draft.mercado_compat_baixa}
              disabled={salvando}
              digitado={draft.mercado_compat_baixa_manual}
              onDigitado={(marcado) => editarManual('mercado_compat_baixa_manual', marcado)}
              onChange={(valor) => editar('mercado_compat_baixa', valor)}
            />
            <CampoMoeda
              label="Preço médio"
              value={draft.mercado_preco_medio}
              disabled={salvando}
              digitado={draft.mercado_preco_medio_manual}
              onDigitado={(marcado) => editarManual('mercado_preco_medio_manual', marcado)}
              onChange={(valor) => editar('mercado_preco_medio', valor)}
            />
            <CampoMoeda
              label="Valor médio do m²"
              value={draft.mercado_valor_m2}
              disabled={salvando}
              digitado={draft.mercado_valor_m2_manual}
              onDigitado={(marcado) => editarManual('mercado_valor_m2_manual', marcado)}
              onChange={(valor) => editar('mercado_valor_m2', valor)}
            />
            <CampoTexto
              label="Avaliações melhores"
              value={draft.pos_melhores}
              disabled={salvando}
              digitado={draft.pos_melhores_manual}
              onDigitado={(marcado) => editarManual('pos_melhores_manual', marcado)}
              onChange={(valor) => editar('pos_melhores', valor)}
            />
            <CampoTexto
              label="Avaliações similares"
              value={draft.pos_similares}
              disabled={salvando}
              digitado={draft.pos_similares_manual}
              onDigitado={(marcado) => editarManual('pos_similares_manual', marcado)}
              onChange={(valor) => editar('pos_similares', valor)}
            />
            <CampoTexto
              label="Concorrentes superiores"
              value={draft.pos_superiores}
              disabled={salvando}
              digitado={draft.pos_superiores_manual}
              onDigitado={(marcado) => editarManual('pos_superiores_manual', marcado)}
              onChange={(valor) => editar('pos_superiores', valor)}
            />
            <CampoTexto
              label="Contratos"
              value={draft.link_opcao_permuta}
              largo
              disabled={salvando}
              onChange={(valor) => editar('link_opcao_permuta', valor)}
            />
            <label className="sm:col-span-2">
              {rotuloCampo('Obs. Opção')}
              <textarea
                value={draft.obs_opcao}
                disabled={salvando}
                rows={2}
                onChange={(evento) => editar('obs_opcao', evento.target.value)}
                className={inputClass}
                style={inputStyle}
              />
            </label>
            <CampoTexto
              label="Data Ass. Opção Terreno"
              tipo="date"
              value={draft.data_ass_opcao_terreno}
              disabled={salvando}
              onChange={(valor) => editar('data_ass_opcao_terreno', valor)}
            />
            <label>
              {rotuloCampo('Produto / Modelo')}
              <SearchableSelect
                className="mt-1 w-full"
                size="md"
                value={draft.produto_modelo_casa}
                disabled={salvando}
                onChange={(valor) => editar('produto_modelo_casa', valor)}
                placeholder="Selecione"
                aria-label="Produto ou modelo"
                triggerClassName="min-h-11 w-full border-[var(--moni-border)] text-[var(--moni-navy-800)]"
                options={opcoesProdutoModeloCasaComValorAtual(draft.produto_modelo_casa)}
              />
            </label>
            <CampoTexto
              label="Extrato Modelo Configurado"
              value={draft.extrato_modelo_configurado}
              largo
              disabled={salvando}
              onChange={(valor) => editar('extrato_modelo_configurado', valor)}
            />
            <CampoTexto
              label="M² Casa"
              value={draft.m2_casa}
              disabled={salvando}
              onChange={(valor) => editar('m2_casa', valor)}
            />
            <CampoMoeda
              label="Custo da Obra"
              value={draft.custo_obra}
              disabled={salvando}
              onChange={(valor) => editar('custo_obra', valor)}
            />
            <CampoTexto
              label="BCA"
              value={draft.link_bca}
              largo
              disabled={salvando}
              onChange={(valor) => editar('link_bca', valor)}
            />
            <CampoTexto
              label="Mapa de Competidores"
              value={draft.link_mapa_competidores}
              largo
              disabled={salvando}
              onChange={(valor) => editar('link_mapa_competidores', valor)}
            />
            <CampoMoeda
              label="VGV pretendido"
              value={draft.vgv_pretendido}
              disabled={salvando}
              onChange={(valor) => editar('vgv_pretendido', valor)}
            />
            <CampoMoeda
              label="Valor Recompra"
              value={draft.valor_recompra}
              disabled={salvando}
              onChange={(valor) => editar('valor_recompra', valor)}
            />
            <CampoTexto
              label="Acoplamento"
              value={draft.link_acoplamento}
              largo
              disabled={salvando}
              onChange={(valor) => editar('link_acoplamento', valor)}
            />
            <CampoTexto
              label="GBOX"
              value={draft.link_gbox}
              largo
              disabled={salvando}
              onChange={(valor) => editar('link_gbox', valor)}
            />
            <CampoTexto
              label="GBOX Ozempic"
              value={draft.link_gbox_ozempic}
              largo
              disabled={salvando}
              onChange={(valor) => editar('link_gbox_ozempic', valor)}
            />
            <CampoTexto
              label="Apresentação Comitê"
              value={draft.link_apresentacao_comite}
              largo
              disabled={salvando}
              onChange={(valor) => editar('link_apresentacao_comite', valor)}
            />
            <CampoTexto
              label="Data Aprovação Comitê"
              tipo="date"
              value={draft.data_aprovacao_comite}
              disabled={salvando}
              onChange={(valor) => editar('data_aprovacao_comite', valor)}
            />
            <label className="sm:col-span-2">
              {rotuloCampo('Obs. Instrumento Garantidor')}
              <textarea
                value={draft.obs_instrumento_garantidor}
                disabled={salvando}
                rows={2}
                onChange={(evento) => editar('obs_instrumento_garantidor', evento.target.value)}
                className={inputClass}
                style={inputStyle}
              />
            </label>
            <CampoTexto
              label="Data Ass. Contrato Terreno"
              tipo="date"
              value={draft.data_ass_contrato_terreno}
              disabled={salvando}
              onChange={(valor) => editar('data_ass_contrato_terreno', valor)}
            />
            <CenariosLivroCampos
              draft={cenarios}
              disabled={salvando}
              onChange={(proximo) => {
                setAviso(null);
                setCenarios(proximo);
              }}
            />
            {somenteLeitura.map((campo) => (
              <div key={campo.key} className={campo.largo ? 'sm:col-span-2' : ''}>
                {rotuloCampo(campo.label)}
                <p className="mt-1 whitespace-pre-wrap break-all text-sm text-[var(--moni-navy-800)]">{campo.valor}</p>
              </div>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={salvando}
              className="min-h-11 rounded-md px-4 text-sm font-medium text-white disabled:opacity-60"
              style={{ background: 'var(--moni-navy-800)', borderRadius: 'var(--moni-radius-md)' }}
            >
              {salvando ? 'Salvando…' : 'Salvar no card'}
            </button>
            <p className="text-xs" style={{ color: 'var(--moni-text-tertiary)' }}>
              A alteração vale para este card e para os cards vinculados.
            </p>
          </div>
        </form>
      ) : !carregandoDados && !semProcesso ? (
        <p className="mt-3 text-xs text-stone-400">
          Escolha o funil e o card para editar os campos de Dados do Negócio.
        </p>
      ) : null}
    </div>
    {cardId && dados?.processo && !carregandoDados ? <FormulariosBookSecao cardId={cardId} /> : null}
    </>
  );
}
