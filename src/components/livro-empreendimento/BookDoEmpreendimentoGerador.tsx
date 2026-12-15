'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { RECUOS_VAZIOS, type RecuosLote } from '@/lib/livro-empreendimento/recuos-lote';
import { cenariosLivroVazios, type CenariosLivroForm } from '@/lib/livro-empreendimento/cenarios-livro';
import { RESERVA_FICHA_VAZIA, type ReservaFichaTecnica } from '@/lib/livro-empreendimento/ficha-tecnica';
import { DocumentArrowDownIcon, BookOpenIcon } from '@heroicons/react/24/outline';
import Link from 'next/link';
import { SearchableSelect } from '@/components/SearchableSelect';
import { DadosNegocioBookSecao } from '@/components/livro-empreendimento/DadosNegocioBookSecao';
import type { FunilLivroOpcao } from '@/app/apresentacoes/book-empreendimento/dados-negocio-actions';
import { CAMPOS_EXIBICAO_CONDOMINIO } from '@/lib/condominio-campos-exibicao';
import { normalizarSiteCondominio, type CondominioRow } from '@/lib/condominios';
import { atualizarCondominio } from '@/app/rede-franqueados/condominios-actions';
import { FaixasLoteCondominioCampos } from '@/components/kanban-shared/FaixasLoteCondominioCampos';
import {
  faixasLoteDraftFromRow,
  faixasLotePatchFromDraft,
  faixasLoteVazias,
  type FaixasLoteDraft,
} from '@/lib/condominios-faixas-lote';

const MODELOS_CASA = [
  { codigo: 'ALE',  nome: 'ALÊ',  area: '47,0 m²',    suites: 2, banheiros: 1, dimensoes: '3,50 × 12,00 m', preco: 'R$ 288.553,20' },
  { codigo: 'DUDA', nome: 'DUDA', area: '103,0 m²',   suites: 3, banheiros: 2, dimensoes: '9,00 × 13,00 m', preco: 'R$ 533.937,05' },
  { codigo: 'LU',   nome: 'LU',   area: '191,5 m²',   suites: 3, banheiros: 3, dimensoes: '12,20 × 19 m',   preco: 'R$ 1.151.798,00' },
  { codigo: 'ISA',  nome: 'ISA',  area: '237,1 m²',   suites: 3, banheiros: 4, dimensoes: '8 × 17 m',       preco: 'R$ 1.352.110,00' },
  { codigo: 'LIZ',  nome: 'LIZ',  area: '234,2 m²',   suites: 4, banheiros: 5, dimensoes: '10,5 × 21 m',   preco: 'R$ 1.687.745,00' },
  { codigo: 'VAL',  nome: 'VAL',  area: '360,5 m²',   suites: 4, banheiros: 4, dimensoes: '10 × 20 m',      preco: 'R$ 1.747.719,00' },
  { codigo: 'IVY',  nome: 'IVY',  area: '305,9 m²',   suites: 4, banheiros: 5, dimensoes: '10 × 17 m',      preco: 'R$ 1.925.960,00' },
  { codigo: 'EVA',  nome: 'EVA',  area: '369,6 m²',   suites: 4, banheiros: 5, dimensoes: '10 × 20 m',      preco: 'R$ 2.330.656,00' },
  { codigo: 'CISSA',nome: 'CISSA',area: '425,0 m²',   suites: 4, banheiros: 5, dimensoes: '11 × 35 m',      preco: 'R$ 2.408.889,00' },
  { codigo: 'SOL',  nome: 'SOL',  area: '339,6 m²',   suites: 4, banheiros: 5, dimensoes: '10 × 21 m',      preco: 'R$ 2.529.190,00' },
  { codigo: 'GAL',  nome: 'GAL',  area: '393,5 m²',   suites: 4, banheiros: 5, dimensoes: '11,60 × 20 m',   preco: 'R$ 2.639.884,00' },
  { codigo: 'LENA', nome: 'LENA', area: '708,3 m²',   suites: 6, banheiros: 8, dimensoes: '24 × 42 m',      preco: 'R$ 3.527.092,00' },
];

const CAMPOS_IMAGEM_CONDOMINIO = [
  { id: 'condominio-abertura', rotulo: 'Abertura' },
  { id: 'condominio-localizacao', rotulo: 'Localização' },
] as const

const CAMPOS_IMAGEM_LOTE = [
  { id: 'lote-vista-aerea', rotulo: 'Vista aérea' },
  { id: 'lote-foto-2', rotulo: 'Foto 2' },
  { id: 'lote-foto-3', rotulo: 'Foto 3' },
] as const

const LIMITE_IMAGEM_LOTE = 1400
const MAX_BYTES_IMAGEM_LOTE = 25 * 1024 * 1024

function baixarArquivo(url: string, nome: string) {
  const link = document.createElement('a')
  link.href = url
  link.target = '_blank'
  link.rel = 'noopener noreferrer'
  link.download = nome
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
}

async function abrirBitmap(file: File): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { resizeWidth: LIMITE_IMAGEM_LOTE, resizeQuality: 'medium' })
  } catch {
    return await createImageBitmap(file)
  }
}

async function lerImagemLote(file: File): Promise<string> {
  if (!file || file.size <= 0) throw new Error('Não foi possível ler a imagem')
  if (file.size > MAX_BYTES_IMAGEM_LOTE) {
    throw new Error('A imagem é grande demais. Use um arquivo de até 25 MB.')
  }
  if (file.type && !/^image\/(jpeg|png|webp)$/i.test(file.type)) {
    throw new Error('Use uma imagem JPG, PNG ou WebP.')
  }

  const bitmap = await abrirBitmap(file)
  try {
    const maior = Math.max(bitmap.width, bitmap.height, 1)
    const escala = Math.min(1, LIMITE_IMAGEM_LOTE / maior)
    const width = Math.max(1, Math.round(bitmap.width * escala))
    const height = Math.max(1, Math.round(bitmap.height * escala))
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = height
    const contexto = canvas.getContext('2d')
    if (!contexto) throw new Error('Não foi possível ler a imagem')
    contexto.drawImage(bitmap, 0, 0, width, height)
    const dataUrl = canvas.toDataURL('image/jpeg', 0.82)
    if (!dataUrl.startsWith('data:image/')) throw new Error('Não foi possível ler a imagem')
    return dataUrl
  } finally {
    bitmap.close()
  }
}

function CampoImagemLote({
  id,
  rotulo,
  valor,
  onArquivo,
}: {
  id: string
  rotulo: string
  valor: string
  onArquivo: (arquivo: File) => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  return (
    <div className="relative flex min-h-11 flex-col gap-2 rounded-lg border border-[var(--moni-border)] p-3">
      <span className="text-xs text-stone-500">{rotulo}</span>
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="flex min-h-11 cursor-pointer flex-col text-left"
      >
        {valor ? (
          <img src={valor} alt="" className="h-24 w-full rounded-md object-cover" />
        ) : (
          <span className="flex h-24 items-center text-sm text-[var(--moni-navy-800)]">Escolher imagem</span>
        )}
      </button>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
        className="absolute h-px w-px opacity-0"
        tabIndex={-1}
        onChange={(event) => {
          const arquivo = event.target.files?.[0]
          event.target.value = ''
          event.target.blur()
          if (!arquivo) return
          onArquivo(arquivo)
        }}
      />
    </div>
  )
}

function comFotosDoCondominio(conteudo: unknown, imagens: [string, string]): unknown {
  const base = conteudo && typeof conteudo === 'object' ? { ...(conteudo as Record<string, unknown>) } : {}
  const principal = imagens[0] || (typeof base.fotoPrincipal === 'string' ? base.fotoPrincipal : undefined)
  const secundaria = imagens[1] || (typeof base.fotoSecundaria === 'string' ? base.fotoSecundaria : undefined)
  const anexou = Boolean(imagens[0] || imagens[1])
  const fotos = anexou
    ? [principal, secundaria].filter((foto): foto is string => Boolean(foto))
    : base.fotos
  return { ...base, fotoPrincipal: principal, fotoSecundaria: secundaria, fotos }
}

function palavrasDoCondominio(item: CondominioRow): string {
  const partes: string[] = [];
  for (const campo of CAMPOS_EXIBICAO_CONDOMINIO) {
    try {
      partes.push(campo.valor(item));
    } catch {
      /* um campo inválido não pode derrubar a página */
    }
  }
  return partes.join(' ');
}

export function BookDoEmpreendimentoGerador({
  condominios = [],
  funis = [],
}: {
  condominios?: CondominioRow[];
  funis?: FunilLivroOpcao[];
}) {
  const [listaCondominios, setListaCondominios] = useState(condominios);
  const [modeloSelecionado, setModeloSelecionado] = useState<string | null>(null);
  const [condominioId, setCondominioId] = useState('');
  const [faixasLote, setFaixasLote] = useState<FaixasLoteDraft>(faixasLoteVazias);
  const [salvandoFaixas, setSalvandoFaixas] = useState(false);
  const [avisoFaixas, setAvisoFaixas] = useState<string | null>(null);
  const [siteUrl, setSiteUrl] = useState('');
  const [imagensCondominio, setImagensCondominio] = useState<[string, string]>(['', '']);
  const [imagensLote, setImagensLote] = useState<[string, string, string]>(['', '', '']);
  const [gerando, setGerando] = useState<'pdf' | 'pptx' | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [linkBca, setLinkBca] = useState('');
  const [valorTerreno, setValorTerreno] = useState('');
  const [m2Terreno, setM2Terreno] = useState('');
  const [m2Casa, setM2Casa] = useState('');
  const [cardNegocioId, setCardNegocioId] = useState('');
  const [loteNegocio, setLoteNegocio] = useState('');
  const [quadraNegocio, setQuadraNegocio] = useState('');
  const [custoObra, setCustoObra] = useState('');
  const [tipoNegociacao, setTipoNegociacao] = useState('');
  const [valorCompraParcial, setValorCompraParcial] = useState('');
  const [vgvPretendido, setVgvPretendido] = useState('');
  const [linkComite, setLinkComite] = useState('');
  const [linkMapa, setLinkMapa] = useState('');
  const [recuos, setRecuos] = useState<RecuosLote>(RECUOS_VAZIOS);
  const [topografiaNegocio, setTopografiaNegocio] = useState('');
  const [recuosNegocio, setRecuosNegocio] = useState<RecuosLote>(RECUOS_VAZIOS);
  const [fichaTecnica, setFichaTecnica] = useState<ReservaFichaTecnica>(RESERVA_FICHA_VAZIA);
  const [posicionamentoNegocio, setPosicionamentoNegocio] = useState({ melhores: '', similares: '', superiores: '' });
  const [cenariosLivro, setCenariosLivro] = useState<CenariosLivroForm>(cenariosLivroVazios);
  const [fontesManuais, setFontesManuais] = useState({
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
  const definirLinkBca = useCallback((url: string) => {
    setLinkBca(url.trim());
  }, []);
  const definirValorTerreno = useCallback((valor: string) => {
    setValorTerreno(valor.trim());
  }, []);
  const definirM2Terreno = useCallback((valor: string) => {
    setM2Terreno(valor.trim());
  }, []);
  const definirM2Casa = useCallback((valor: string) => {
    setM2Casa(valor.trim());
  }, []);
  const definirCardNegocio = useCallback((id: string) => {
    setCardNegocioId(id.trim());
  }, []);
  const definirLote = useCallback((valor: string) => {
    setLoteNegocio(valor.trim());
  }, []);
  const definirQuadra = useCallback((valor: string) => {
    setQuadraNegocio(valor.trim());
  }, []);
  const definirCustoObra = useCallback((valor: string) => {
    setCustoObra(valor.trim());
  }, []);
  const definirTipoNegociacao = useCallback((valor: string) => {
    setTipoNegociacao(valor.trim());
  }, []);
  const definirValorCompraParcial = useCallback((valor: string) => {
    setValorCompraParcial(valor.trim());
  }, []);
  const definirVgv = useCallback((valor: string) => {
    setVgvPretendido(valor.trim());
  }, []);
  const definirLinkComite = useCallback((url: string) => {
    setLinkComite(url.trim());
  }, []);
  const definirLinkMapa = useCallback((url: string) => {
    setLinkMapa(url.trim());
  }, []);
  const definirRecuos = useCallback((valor: RecuosLote) => {
    setRecuos(valor);
  }, []);
  const definirTopografia = useCallback((valor: string) => {
    setTopografiaNegocio(valor.trim());
  }, []);
  const definirRecuosNegocio = useCallback((valor: RecuosLote) => {
    setRecuosNegocio(valor);
  }, []);
  const definirFichaTecnica = useCallback((valor: ReservaFichaTecnica) => {
    setFichaTecnica(valor);
  }, []);
  const definirPosicionamento = useCallback((valor: { melhores: string; similares: string; superiores: string }) => {
    setPosicionamentoNegocio(valor);
  }, []);
  const definirFontesManuais = useCallback((valor: typeof fontesManuais) => {
    setFontesManuais(valor);
  }, []);
  const definirCenarios = useCallback((valor: CenariosLivroForm) => {
    setCenariosLivro(valor);
  }, []);

  const modelo = MODELOS_CASA.find((m) => m.codigo === modeloSelecionado);
  useEffect(() => {
    setListaCondominios(condominios);
  }, [condominios]);

  const listaCondominiosRef = useRef(listaCondominios);
  listaCondominiosRef.current = listaCondominios;

  useEffect(() => {
    const row = listaCondominiosRef.current.find((item) => item.id === condominioId);
    setFaixasLote(faixasLoteDraftFromRow(row));
    setAvisoFaixas(null);
  }, [condominioId]);

  const condominio = listaCondominios.find((item) => item.id === condominioId) ?? null;

  function selecionarCondominio(id: string) {
    setCondominioId(id);
    const escolhido = listaCondominios.find((item) => item.id === id);
    const site = escolhido?.site_url;
    setSiteUrl(typeof site === 'string' ? site.trim() : '');
    if (id !== condominioId) setImagensCondominio(['', '']);
  }

  function patchCadastroCondominio() {
    const site = normalizarSiteCondominio(siteUrl);
    return {
      ...faixasLotePatchFromDraft(faixasLote),
      site_url: site,
    };
  }

  async function salvarFaixasNoCadastro() {
    if (!condominioId || salvandoFaixas) return;
    setSalvandoFaixas(true);
    setErro(null);
    setAvisoFaixas(null);
    const patch = patchCadastroCondominio();
    const res = await atualizarCondominio(condominioId, patch);
    setSalvandoFaixas(false);
    if (!res.ok) {
      setErro(res.error);
      return;
    }
    setSiteUrl(patch.site_url ?? '');
    setListaCondominios((atual) => atual.map((item) => (
      item.id === condominioId ? { ...item, ...patch } : item
    )));
    setAvisoFaixas('Salvo no cadastro do condomínio.');
  }

  async function handleGerar(formato: 'pdf' | 'pptx') {
    if (!modeloSelecionado || !condominioId || gerando) return;
    setGerando(formato);
    setErro(null);
    const patchCadastro = patchCadastroCondominio();
    const faixasSalvas = await atualizarCondominio(condominioId, patchCadastro);
    if (!faixasSalvas.ok) {
      setGerando(null);
      setErro(faixasSalvas.error);
      return;
    }
    setSiteUrl(patchCadastro.site_url ?? '');
    setListaCondominios((atual) => atual.map((item) => (
      item.id === condominioId ? { ...item, ...patchCadastro } : item
    )));
    try {
      const site = siteUrl.trim();
      let conteudoSite: unknown;
      if (site) {
        const scrape = await fetch('/api/livro-empreendimento/scrape-condominio', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ condominio_id: condominioId, site_url: site }),
        });
        const scrapeData = await scrape.json().catch(() => ({})) as { error?: string; scraped?: { aviso?: string } };
        if (!scrape.ok) {
          throw new Error(scrapeData.error ?? 'Não foi possível ler o site do condomínio');
        }
        conteudoSite = scrapeData.scraped;
        if (scrapeData.scraped?.aviso && !imagensCondominio[0] && !imagensCondominio[1]) {
          setErro(scrapeData.scraped.aviso);
        }
      }
      conteudoSite = comFotosDoCondominio(conteudoSite, imagensCondominio);

      const res = await fetch('/api/livro-empreendimento/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          casa_codigo: modeloSelecionado,
          condominio_id: condominioId,
          kanban_card_id: cardNegocioId || undefined,
          conteudo_site: conteudoSite,
          imagens_lote: imagensLote,
          link_bca: linkBca || undefined,
          valor_terreno: valorTerreno || undefined,
          m2_terreno: m2Terreno || undefined,
          m2_casa: m2Casa || undefined,
          lote: loteNegocio || undefined,
          quadra: quadraNegocio || undefined,
          tipo_aquisicao_terreno: tipoNegociacao || undefined,
          valor_compra_parcial: valorCompraParcial || undefined,
          custo_obra: custoObra || undefined,
          vgv_pretendido: vgvPretendido || undefined,
          link_apresentacao_comite: linkComite || undefined,
          link_mapa_competidores: linkMapa || undefined,
          recuo_frontal: recuos.frontal || undefined,
          recuo_fundos: recuos.fundos || undefined,
          recuo_lateral_direita: recuos.direita || undefined,
          recuo_lateral_esquerda: recuos.esquerda || undefined,
          topografia: topografiaNegocio || undefined,
          recuo_frontal_negocio: recuosNegocio.frontal || undefined,
          recuo_fundos_negocio: recuosNegocio.fundos || undefined,
          recuo_lateral_negocio: recuosNegocio.direita || undefined,
          casa_suites: fichaTecnica.suites || undefined,
          casa_banheiros: fichaTecnica.banheiros || undefined,
          casa_vagas: fichaTecnica.vagas || undefined,
          casa_area: fichaTecnica.area || undefined,
          mercado_alta: fichaTecnica.alta || undefined,
          mercado_media: fichaTecnica.media || undefined,
          mercado_baixa: fichaTecnica.baixa || undefined,
          mercado_preco_medio: fichaTecnica.precoMedio || undefined,
          mercado_valor_m2: fichaTecnica.valorM2 || undefined,
          pos_melhores: posicionamentoNegocio.melhores || undefined,
          pos_similares: posicionamentoNegocio.similares || undefined,
          pos_superiores: posicionamentoNegocio.superiores || undefined,
          manual_topografia: fontesManuais.topografia,
          manual_recuo_frontal: fontesManuais.recuoFrontal,
          manual_recuo_fundo: fontesManuais.recuoFundo,
          manual_recuo_lateral: fontesManuais.recuoLateral,
          manual_casa_suites: fontesManuais.suites,
          manual_casa_banheiros: fontesManuais.banheiros,
          manual_casa_vagas: fontesManuais.vagas,
          manual_casa_area: fontesManuais.area,
          manual_mercado_alta: fontesManuais.alta,
          manual_mercado_media: fontesManuais.media,
          manual_mercado_baixa: fontesManuais.baixa,
          manual_mercado_preco_medio: fontesManuais.precoMedio,
          manual_mercado_valor_m2: fontesManuais.valorM2,
          manual_pos_melhores: fontesManuais.melhores,
          manual_pos_similares: fontesManuais.similares,
          manual_pos_superiores: fontesManuais.superiores,
          faixas_lote: faixasLote,
          faixas_lote_manual: faixasLote.faixas_lote_manual,
          cenarios_manual: cenariosLivro.manual,
          cenarios_venda: cenariosLivro.venda,
          cenarios_metro: cenariosLivro.metro,
          cenarios_mes: cenariosLivro.mes,
          formato,
        }),
      });

      const data = await res.json().catch(() => ({})) as { url?: string; error?: string; aviso_bca?: string; aviso_comite?: string; aviso_mapa?: string };

      if (!res.ok) {
        throw new Error(data.error ?? 'Erro ao gerar o book');
      }

      if (!data.url) {
        throw new Error('O arquivo do book não foi retornado pela API');
      }

      const avisos = [data.aviso_bca, data.aviso_comite, data.aviso_mapa].filter(Boolean).join(' ');
      if (avisos) {
        setErro((atual) => (atual ? `${atual} ${avisos}` : avisos));
      }

      baixarArquivo(data.url, `book-empreendimento-${modeloSelecionado}-${Date.now()}.${formato}`);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Erro desconhecido');
    } finally {
      setGerando(null);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--moni-surface-50)]">
      <div className="mx-auto max-w-4xl px-4 py-10 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <div className="mb-6 flex items-center gap-2 text-xs text-stone-400">
          <Link href="/apresentacoes" className="hover:text-[var(--moni-primary)]">
            Apresentações
          </Link>
          <span>/</span>
          <span className="text-stone-600">Book do Empreendimento</span>
        </div>

        {/* Header */}
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--moni-navy-800)]">
            <BookOpenIcon className="h-5 w-5 text-white" aria-hidden />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-[var(--moni-navy-800)]">Book do Empreendimento</h1>
            <p className="text-sm text-stone-500">Selecione a casa e o condomínio. Gere o book em PDF ou em PowerPoint.</p>
          </div>
        </div>

        {/* Seletor de modelo */}
        <div className="mb-6 rounded-xl border border-[var(--moni-border)] bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold text-[var(--moni-navy-800)]">Modelo de casa</h2>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
            {MODELOS_CASA.map((m) => (
              <button
                key={m.codigo}
                type="button"
                onClick={() => setModeloSelecionado(m.codigo)}
                className={`flex flex-col rounded-lg border p-3 text-left transition ${
                  modeloSelecionado === m.codigo
                    ? 'border-[var(--moni-navy-800)] bg-[var(--moni-navy-800)] text-white'
                    : 'border-[var(--moni-border)] bg-white text-[var(--moni-navy-800)] hover:border-[var(--moni-navy-800)] hover:bg-[var(--moni-light)]'
                }`}
              >
                <span className="text-sm font-bold">{m.nome}</span>
                <span className={`text-[11px] ${modeloSelecionado === m.codigo ? 'text-white/70' : 'text-stone-400'}`}>
                  {m.area} · {m.suites} suítes
                </span>
              </button>
            ))}
          </div>
        </div>

        <div className="mb-6 rounded-xl border border-[var(--moni-border)] bg-white p-6 shadow-sm">
          <h2 className="mb-4 text-sm font-semibold text-[var(--moni-navy-800)]">Condomínio</h2>
          <label className="mb-1 block text-xs text-stone-400" htmlFor="condominio-livro">
            Buscar no cadastro
          </label>
          <SearchableSelect
            id="condominio-livro"
            className="w-full"
            size="md"
            value={condominioId}
            onChange={selecionarCondominio}
            placeholder="Digite para buscar o condomínio"
            searchPlaceholder="Nome, cidade, endereço ou site"
            aria-label="Buscar condomínio"
            triggerClassName="min-h-11 w-full border-[var(--moni-border)] text-[var(--moni-navy-800)]"
            options={listaCondominios.map((item) => {
              const local = [item.cidade, item.estado].filter(Boolean).join(' / ');
              return {
                value: String(item.id),
                label: local ? `${item.nome} — ${local}` : item.nome,
                keywords: palavrasDoCondominio(item),
              };
            })}
          />
          {condominio ? (
            <dl className="mt-4 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
              {CAMPOS_EXIBICAO_CONDOMINIO.map((campo) => {
                const largo = campo.key === 'descricao_breve' || campo.key === 'site_url';
                if (campo.key === 'site_url') {
                  return (
                    <div key={campo.key} className="sm:col-span-2">
                      <label className="text-[11px] font-medium text-stone-400" htmlFor="site-condominio-livro">
                        {campo.label}
                      </label>
                      <input
                        id="site-condominio-livro"
                        type="text"
                        inputMode="url"
                        autoComplete="url"
                        value={siteUrl}
                        onChange={(event) => setSiteUrl(event.target.value)}
                        placeholder="siteDoCondominio.com.br"
                        className="mt-0.5 w-full bg-white px-3 text-sm text-[var(--moni-navy-800)] outline-none"
                        style={{
                          minHeight: 44,
                          borderRadius: 'var(--moni-radius-md)',
                          border: 'var(--moni-border-width) solid var(--moni-border-default)',
                          fontFamily: 'var(--moni-font-sans)',
                        }}
                      />
                    </div>
                  );
                }
                let valor = '—';
                try {
                  valor = campo.valor(condominio);
                } catch {
                  valor = '—';
                }
                return (
                  <div key={campo.key} className={largo ? 'sm:col-span-2' : ''}>
                    <dt className="text-[11px] font-medium text-stone-400">{campo.label}</dt>
                    <dd className="mt-0.5 whitespace-pre-wrap text-sm text-[var(--moni-navy-800)]">{valor}</dd>
                  </div>
                );
              })}
            </dl>
          ) : (
            <p className="mt-3 text-xs text-stone-400">
              Escolha um condomínio para ver o cadastro completo, inclusive o site.
            </p>
          )}
          <p className="mt-3 text-xs text-stone-400">
            O site pode ser ajustado aqui e entra na leitura das folhas 2 e 3. Sem ele, essas folhas usam nome, cidade e a descrição já cadastrada.
          </p>
          {condominio ? (
            <div className="mt-6">
              <FaixasLoteCondominioCampos
                draft={faixasLote}
                disabled={salvandoFaixas}
                onChange={(patch) => {
                  setAvisoFaixas(null);
                  setFaixasLote((atual) => ({ ...atual, ...patch }));
                }}
              />
              <button
                type="button"
                onClick={() => { void salvarFaixasNoCadastro(); }}
                disabled={salvandoFaixas}
                className="mt-3 flex min-h-11 items-center justify-center rounded-lg bg-[var(--moni-navy-800)] px-5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {salvandoFaixas ? 'Salvando…' : 'Salvar no cadastro'}
              </button>
              {avisoFaixas ? <p className="mt-2 text-xs text-[var(--moni-text-secondary)]">{avisoFaixas}</p> : null}
            </div>
          ) : null}
        </div>

        <DadosNegocioBookSecao
          funis={funis}
          onLinkBca={definirLinkBca}
          onValorTerreno={definirValorTerreno}
          onM2Terreno={definirM2Terreno}
          onM2Casa={definirM2Casa}
          onCardId={definirCardNegocio}
          onLote={definirLote}
          onQuadra={definirQuadra}
          onCustoObra={definirCustoObra}
          onTipoNegociacao={definirTipoNegociacao}
          onValorCompraParcial={definirValorCompraParcial}
          onVgv={definirVgv}
          onLinkComite={definirLinkComite}
          onLinkMapa={definirLinkMapa}
          onRecuos={definirRecuos}
          onTopografia={definirTopografia}
          onRecuosNegocio={definirRecuosNegocio}
          onFichaTecnica={definirFichaTecnica}
          onPosicionamento={definirPosicionamento}
          onFontesManuais={definirFontesManuais}
          onCenarios={definirCenarios}
        />

        <div className="mb-6 rounded-xl border border-[var(--moni-border)] bg-white p-6 shadow-sm">
          <h2 className="mb-1 text-sm font-semibold text-[var(--moni-navy-800)]">Imagens do condomínio</h2>
          <p className="mb-4 text-xs text-stone-400">
            Duas fotos: a primeira na abertura e a segunda na página de localização.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            {CAMPOS_IMAGEM_CONDOMINIO.map((campo, indice) => (
              <CampoImagemLote
                key={campo.id}
                id={campo.id}
                rotulo={campo.rotulo}
                valor={imagensCondominio[indice]}
                onArquivo={(arquivo) => {
                  void lerImagemLote(arquivo)
                    .then((dataUrl) => {
                      setImagensCondominio((atual) => {
                        const proxima: [string, string] = [atual[0], atual[1]]
                        proxima[indice] = dataUrl
                        return proxima
                      })
                      setErro(null)
                    })
                    .catch((falha: unknown) => {
                      setErro(falha instanceof Error ? falha.message : 'Não foi possível ler a imagem')
                    })
                }}
              />
            ))}
          </div>
        </div>

        <div className="mb-6 rounded-xl border border-[var(--moni-border)] bg-white p-6 shadow-sm">
          <h2 className="mb-1 text-sm font-semibold text-[var(--moni-navy-800)]">Imagens do lote</h2>
          <p className="mb-4 text-xs text-stone-400">
            Três fotos, nesta ordem: vista aérea em cima e as duas de baixo na ficha do lote.
          </p>
          <div className="grid gap-3 sm:grid-cols-3">
            {CAMPOS_IMAGEM_LOTE.map((campo, indice) => (
              <CampoImagemLote
                key={campo.id}
                id={campo.id}
                rotulo={campo.rotulo}
                valor={imagensLote[indice]}
                onArquivo={(arquivo) => {
                  void lerImagemLote(arquivo)
                    .then((dataUrl) => {
                      setImagensLote((atual) => {
                        const proxima: [string, string, string] = [atual[0], atual[1], atual[2]]
                        proxima[indice] = dataUrl
                        return proxima
                      })
                      setErro(null)
                    })
                    .catch((falha: unknown) => {
                      setErro(falha instanceof Error ? falha.message : 'Não foi possível ler a imagem')
                    })
                }}
              />
            ))}
          </div>
        </div>

        {/* Resumo do modelo selecionado */}
        {modelo && (
          <div className="mb-6 rounded-xl border border-[var(--moni-border)] bg-white p-6 shadow-sm">
            <h2 className="mb-3 text-sm font-semibold text-[var(--moni-navy-800)]">Resumo — Casa {modelo.nome}</h2>
            <div className="grid grid-cols-2 gap-x-6 gap-y-2 text-sm sm:grid-cols-4">
              <div>
                <span className="text-xs text-stone-400">Área total</span>
                <p className="font-medium text-[var(--moni-navy-800)]">{modelo.area}</p>
              </div>
              <div>
                <span className="text-xs text-stone-400">Suítes</span>
                <p className="font-medium text-[var(--moni-navy-800)]">{modelo.suites}</p>
              </div>
              <div>
                <span className="text-xs text-stone-400">Banheiros</span>
                <p className="font-medium text-[var(--moni-navy-800)]">{modelo.banheiros}</p>
              </div>
              <div>
                <span className="text-xs text-stone-400">Dimensões</span>
                <p className="font-medium text-[var(--moni-navy-800)]">{modelo.dimensoes}</p>
              </div>
            </div>
            <div className="mt-3 border-t border-stone-100 pt-3">
              <span className="text-xs text-stone-400">Preço base</span>
              <p className="text-base font-semibold text-[var(--moni-gold-600)]">{modelo.preco}</p>
            </div>
          </div>
        )}

        {/* Erro */}
        {erro && (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {erro}
          </div>
        )}

        <div className="flex flex-col gap-2 sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => { void handleGerar('pdf') }}
            disabled={!modeloSelecionado || !condominioId || gerando !== null}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-[var(--moni-navy-800)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[var(--moni-secondary)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <DocumentArrowDownIcon className="h-4 w-4 shrink-0" aria-hidden />
            {gerando === 'pdf' ? 'Gerando PDF…' : 'Gerar PDF'}
          </button>
          <button
            type="button"
            onClick={() => { void handleGerar('pptx') }}
            disabled={!modeloSelecionado || !condominioId || gerando !== null}
            className="flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-[0.5px] border-[var(--moni-border)] bg-white px-5 py-2.5 text-sm font-semibold text-[var(--moni-navy-800)] shadow-sm transition hover:bg-[var(--moni-light)] disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
          >
            <DocumentArrowDownIcon className="h-4 w-4 shrink-0" aria-hidden />
            {gerando === 'pptx' ? 'Gerando PowerPoint…' : 'Gerar PowerPoint'}
          </button>
        </div>
      </div>
    </div>
  );
}
