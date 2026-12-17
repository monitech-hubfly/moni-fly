import type { SupabaseClient } from '@supabase/supabase-js';
import { isoWeek } from '@/utils/periodos';
import {
  avaliarMetaMae,
  dataBrasilia,
  diasEntreDatas,
  ehDiaUtil,
  resultadoCicloPorSemanas,
  segundaDaSemana,
  tierPorDias,
  umaFotoPorDia,
} from '@/lib/carometro/scoring-utils';
import {
  calcularScoresFechamentoPorPessoa,
  MES_INICIO_REGRA_METAS,
  METAS_FORA_DO_BONE_DAY,
} from '@/lib/carometro/fechamento-scores';

/**
 * Histórico do Boné Day — mostra, por pessoa, como cada nota do mês foi formada.
 *
 * Não tem regra própria: o resultado do mês de cada pessoa e da área vem de
 * `calcularScoresFechamentoPorPessoa` (o mesmo cálculo do Fechamento Boné Day).
 * Aqui só se detalha o caminho até ele:
 * - Sirene e Engajamento: a nota de cada dia vem da foto diária (carometro_status_diario);
 *   o que mudou no dia sai da comparação da foto com a do dia anterior, item a item.
 * - Indicadores: remontado pelas datas reais das Metas Mães (quando a pessoa assumiu,
 *   prazo combinado e conclusão), porque as fotos antigas foram gravadas com regras anteriores.
 */

// ── Tipos devolvidos à tela ──────────────────────────────────────────────────

export type TipoEventoHistorico =
  | 'novo'
  | 'concluido'
  | 'atrasado'
  | 'subiu'
  | 'caiu'
  | 'prazo'
  | 'saiu'
  | 'reaberto'
  | 'info';

/** Um acontecimento do dia; `itens` são os chamados/metas a que ele se aplica. */
export type EventoHistorico = { tipo: TipoEventoHistorico; detalhe: string; itens: string[] };

/** Linha do dia a dia: um dia com alteração ou um trecho de dias sem alteração. */
export type LinhaHistorico = {
  tipo: 'evento' | 'quieto';
  rotulo: string;
  nota: number | null;
  eventos: EventoHistorico[];
};

export type SemanaHistorico = {
  rotulo: string;
  periodo: string;
  /** Notas dos dias úteis (segunda a sexta) da semana, em ordem. */
  notasDias: number[];
  nota: number | null;
  linhas: LinhaHistorico[];
};

export type CategoriaHistorico = {
  /** Resultado do mês — o mesmo número do Fechamento Boné Day. */
  mes: number | null;
  /** false quando o detalhe abaixo não fecha com o resultado do mês. */
  confere: boolean;
  semanas: SemanaHistorico[];
};

export type MetaMaeHistorico = {
  id: string;
  nome: string;
  tipo: 'Recorrente' | 'Projeto';
  assumiu: string | null;
  prazo: string;
  concluiu: string | null;
  diasAtraso: number | null;
  nota: number;
};

export type PessoaHistorico = {
  profileId: string;
  nome: string;
  /** Pessoa ativa da área. Quem não é entra só pelo IND das Metas Mães que assumiu na área. */
  membro: boolean;
  /** Dia da foto mais recente considerada ("YYYY-MM-DD"). */
  ate: string | null;
  sirene: CategoriaHistorico | null;
  engajamento: CategoriaHistorico | null;
  indicadores: CategoriaHistorico & { metas: MetaMaeHistorico[]; observacao: string | null };
};

export type HistoricoBoneDay = {
  mes: string;
  area: {
    id: string;
    nome: string;
    sirene: number | null;
    engajamento: number | null;
    indicadores: number | null;
    /** Nomes das Metas Mães do mês sem responsável (fora da nota de Indicadores). */
    metasSemResponsavel: string[];
  };
  semanas: { rotulo: string; periodo: string }[];
  pessoas: PessoaHistorico[];
  /** Dia da foto mais recente entre as pessoas da área. */
  atualizadoAte: string | null;
};

// ── Datas e textos ───────────────────────────────────────────────────────────

const DIAS_DA_SEMANA = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];

function somaDias(data: string, n: number): string {
  const d = new Date(`${data.slice(0, 10)}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

function diaDaSemana(data: string): string {
  return DIAS_DA_SEMANA[new Date(`${data.slice(0, 10)}T12:00:00Z`).getUTCDay()];
}

/** "YYYY-MM-DD" → "DD/MM". */
function fmt(data: string): string {
  return `${data.slice(8, 10)}/${data.slice(5, 7)}`;
}

function rotuloDia(data: string): string {
  return `${diaDaSemana(data)} ${fmt(data)}`;
}

function plural(n: number, singular: string, pluralTxt: string): string {
  return `${n} ${n === 1 ? singular : pluralTxt}`;
}

function notaNumerica(valor: unknown): number | null {
  return typeof valor === 'number' && Number.isFinite(valor) ? Math.round(valor) : null;
}

function media(valores: number[]): number | null {
  if (valores.length === 0) return null;
  return Math.round(valores.reduce((a, b) => a + b, 0) / valores.length);
}

function ultimoDiaDoMes(mes: string): string {
  const [y, m] = mes.split('-').map(Number);
  const dia = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${mes}-${String(dia).padStart(2, '0')}`;
}

function textoCredito(diasAtraso: number | null, credito: number): string {
  if (diasAtraso === null || diasAtraso <= 0) return 'no prazo · vale 100%';
  return `${plural(diasAtraso, 'dia', 'dias')} de atraso · vale ${credito}%`;
}

// ── Semanas do mês ───────────────────────────────────────────────────────────

type SemanaDoMes = { segunda: string; rotulo: string; periodo: string };

/**
 * Semanas (segunda a sexta) com pelo menos um dia útil dentro do mês, até `limite`.
 * Mesmo recorte do resultado do ciclo: só contam os dias do próprio mês.
 */
function semanasDoMes(primeiroDia: string, ultimoDia: string, limite: string): SemanaDoMes[] {
  const semanas: SemanaDoMes[] = [];
  for (let seg = segundaDaSemana(primeiroDia); seg <= limite; seg = somaDias(seg, 7)) {
    const uteis = [0, 1, 2, 3, 4].map(i => somaDias(seg, i)).filter(d => d >= primeiroDia && d <= ultimoDia);
    if (uteis.length === 0 || uteis[0] > limite) continue;
    semanas.push({
      segunda: seg,
      rotulo: `S${isoWeek(new Date(`${seg}T12:00:00`)) as number}`,
      periodo: `${fmt(uteis[0])} – ${fmt(uteis[uteis.length - 1])}`,
    });
  }
  return semanas;
}

// ── Do dia a dia para as linhas da tela ──────────────────────────────────────

type EventoBruto = { tipo: TipoEventoHistorico; item: string; detalhe: string };
type DiaSerie = { data: string; nota: number | null; eventos: EventoBruto[] };

/** Junta os itens que tiveram o mesmo acontecimento no dia. */
function agruparEventos(eventos: EventoBruto[]): EventoHistorico[] {
  const grupos: EventoHistorico[] = [];
  for (const e of eventos) {
    const grupo = grupos.find(g => g.tipo === e.tipo && g.detalhe === e.detalhe);
    if (grupo) grupo.itens.push(e.item);
    else grupos.push({ tipo: e.tipo, detalhe: e.detalhe, itens: [e.item] });
  }
  return grupos;
}

function montarLinhas(dias: DiaSerie[], marcarFimDeSemana: boolean): LinhaHistorico[] {
  const linhas: LinhaHistorico[] = [];
  let quietos: DiaSerie[] = [];
  const fecharQuietos = () => {
    if (quietos.length === 0) return;
    const primeiro = quietos[0];
    const ultimo = quietos[quietos.length - 1];
    linhas.push({
      tipo: 'quieto',
      rotulo:
        quietos.length === 1
          ? `${rotuloDia(primeiro.data)} · sem alterações`
          : `${diaDaSemana(primeiro.data)} ${primeiro.data.slice(8, 10)} – ${diaDaSemana(ultimo.data)} ${ultimo.data.slice(8, 10)} · ${quietos.length} dias sem alterações`,
      nota: ultimo.nota,
      eventos: [],
    });
    quietos = [];
  };
  for (const d of dias) {
    if (d.eventos.length === 0) {
      quietos.push(d);
      continue;
    }
    fecharQuietos();
    linhas.push({
      tipo: 'evento',
      rotulo: rotuloDia(d.data) + (marcarFimDeSemana && !ehDiaUtil(d.data) ? ' · fim de semana, não conta' : ''),
      nota: d.nota,
      eventos: agruparEventos(d.eventos),
    });
  }
  fecharQuietos();
  return linhas;
}

/**
 * `media`: a semana vale a média dos dias úteis (Sirene e Engajamento).
 * `fim`: a semana vale a nota do último dia dela (Indicadores — "se fechasse no fim da semana").
 */
function montarSemanas(serie: DiaSerie[], semanas: SemanaDoMes[], modo: 'media' | 'fim'): SemanaHistorico[] {
  return semanas.map(w => {
    const dias = serie.filter(d => segundaDaSemana(d.data) === w.segunda);
    const notasDias = dias.filter(d => ehDiaUtil(d.data) && d.nota !== null).map(d => d.nota as number);
    let nota: number | null;
    if (modo === 'media') {
      nota = media(notasDias);
    } else {
      const comNota = dias.filter(d => d.nota !== null);
      nota = comNota.length > 0 ? comNota[comNota.length - 1].nota : null;
    }
    return {
      rotulo: w.rotulo,
      periodo: w.periodo,
      notasDias,
      nota,
      linhas: montarLinhas(dias, modo === 'media'),
    };
  });
}

// ── Sirene: comparação das fotos ─────────────────────────────────────────────

type FotoCategoria = { data: string; conteudo: unknown };

type Topico = {
  id: string;
  nome: string;
  prazo: string | null;
  concluido: boolean;
  diasAtraso: number | null;
  tier: string;
  credito: number;
  atualizadoEm: string | null;
};

/** Lista de chamados da foto; null quando a foto não guardou o detalhe. */
function lerTopicos(sirene: unknown): Topico[] | null {
  const lista = (sirene as { topicos?: unknown } | null)?.topicos;
  if (!Array.isArray(lista)) return null;
  return (lista as Record<string, unknown>[]).map(t => ({
    id: String(t.id),
    nome: String(t.nome ?? '').trim() || 'Chamado sem nome',
    prazo: t.prazo ? String(t.prazo).slice(0, 10) : null,
    concluido: t.tipo === 'concluido',
    diasAtraso: typeof t.dias_atraso === 'number' ? t.dias_atraso : null,
    tier: String(t.tier ?? ''),
    credito: typeof t.credito === 'number' ? t.credito : 0,
    atualizadoEm: t.updated_at ? String(t.updated_at) : null,
  }));
}

/**
 * Sirene dia a dia. `base` é a foto da véspera do mês (o que a pessoa já tinha em aberto);
 * sem ela, o primeiro dia mostra só a nota.
 */
function serieSirene(fotos: FotoCategoria[], base: FotoCategoria | null): DiaSerie[] {
  type Estado = { itens: Topico[] | null; nota: number | null; cap: boolean };
  const estadoDe = (f: FotoCategoria): Estado => {
    const s = f.conteudo as { score?: unknown; cap_ativo?: unknown } | null;
    return { itens: lerTopicos(s), nota: notaNumerica(s?.score), cap: s?.cap_ativo === true };
  };

  let anterior: Estado | null = base ? estadoDe(base) : null;
  const serie: DiaSerie[] = [];

  for (const f of fotos) {
    const atual = estadoDe(f);
    const eventos: EventoBruto[] = [];
    const ev = (tipo: TipoEventoHistorico, item: string, detalhe: string) => eventos.push({ tipo, item, detalhe });

    if (anterior && anterior.itens && atual.itens) {
      const antes = new Map(anterior.itens.map(x => [x.id, x]));
      const agora = new Set(atual.itens.map(x => x.id));
      let concluidosQueSairam = 0;

      for (const x of atual.itens) {
        const p = antes.get(x.id);
        const da = x.diasAtraso;
        if (!p) {
          if (x.concluido) ev('concluido', x.nome, textoCredito(da, x.credito));
          else {
            ev(
              'novo',
              x.nome,
              (x.prazo ? `prazo ${fmt(x.prazo)}` : 'sem prazo') +
                (da !== null && da > 0 ? ` · já com ${plural(da, 'dia', 'dias')} de atraso` : ''),
            );
          }
        } else if (x.concluido && !p.concluido) {
          ev('concluido', x.nome, textoCredito(da, x.credito));
        } else if (!x.concluido && p.concluido) {
          ev('reaberto', x.nome, 'chamado reaberto');
        } else if (x.concluido && p.credito !== x.credito) {
          // A data de conclusão do chamado é a da última atualização: mexer nele depois muda a faixa
          const quando = x.atualizadoEm ? dataBrasilia(x.atualizadoEm) : f.data;
          ev(
            x.credito < p.credito ? 'atrasado' : 'concluido',
            x.nome,
            `passou a valer ${x.credito}% (antes ${p.credito}%) · o chamado foi atualizado em ${fmt(quando)}, depois de concluído`,
          );
        } else if (!x.concluido && p.prazo !== x.prazo) {
          ev(
            'prazo',
            x.nome,
            `prazo mudou de ${p.prazo ? fmt(p.prazo) : 'sem prazo'} para ${x.prazo ? fmt(x.prazo) : 'sem prazo'}`,
          );
        } else if (
          !x.concluido &&
          p.tier !== x.tier &&
          da !== null &&
          da > 0 &&
          !(p.tier === 'no_prazo' && da === 1) // o vencimento já foi avisado na véspera ("vence hoje")
        ) {
          ev(
            'atrasado',
            x.nome,
            `${plural(da, 'dia', 'dias')} de atraso, segue em aberto` +
              (x.tier === 'ultra_atrasado' ? ' · limita a nota a 50%' : ''),
          );
        }
        if (!x.concluido && x.prazo === f.data) {
          ev('atrasado', x.nome, 'vence hoje e segue em aberto · conta como 0% até concluir');
        }
      }

      for (const p of anterior.itens) {
        if (agora.has(p.id)) continue;
        if (p.concluido) concluidosQueSairam++;
        else ev('saiu', p.nome, 'saiu dos abertos (concluído antes do prazo ou arquivado)');
      }
      if (concluidosQueSairam > 0) {
        // Concluídos só contam na semana em que foram concluídos
        ev(
          'info',
          diaDaSemana(f.data) === 'Seg' ? 'Semana nova' : 'Lista atualizada',
          `${plural(concluidosQueSairam, 'concluído deixa', 'concluídos deixam')} de contar`,
        );
      }
      if (atual.cap && !anterior.cap) {
        ev('info', 'Chamado com mais de 15 dias de atraso', 'nota do dia limitada a 50%');
      }
    }

    if (anterior && anterior.nota !== null && atual.nota !== null && atual.nota !== anterior.nota) {
      eventos.unshift({
        tipo: atual.nota > anterior.nota ? 'subiu' : 'caiu',
        item: 'Nota do dia',
        detalhe: `${anterior.nota}% → ${atual.nota}%`,
      });
    }

    serie.push({ data: f.data, nota: atual.nota, eventos });
    // Foto sem detalhe não apaga a última lista conhecida
    anterior = { itens: atual.itens ?? anterior?.itens ?? null, nota: atual.nota ?? anterior?.nota ?? null, cap: atual.cap };
  }
  return serie;
}

// ── Engajamento: comparação das fotos ────────────────────────────────────────

type Filha = {
  id: string;
  nome: string;
  prazo: string | null;
  concluida: boolean;
  diasAtraso: number | null;
  tier: string;
  credito: number;
};

/** Metas Filhas da foto; null quando a foto não guardou o detalhe. */
function lerFilhas(engajamento: unknown): Filha[] | null {
  const lista = (engajamento as { filhas?: { detalhes?: unknown } } | null)?.filhas?.detalhes;
  if (!Array.isArray(lista)) return null;
  return (lista as Record<string, unknown>[]).map(x => ({
    id: String(x.id),
    nome: String(x.descricao ?? '').trim() || 'Meta Filha sem nome',
    prazo: x.data_fim ? String(x.data_fim).slice(0, 10) : null,
    concluida: x.status === 'concluido',
    diasAtraso: typeof x.dias_atraso === 'number' ? x.dias_atraso : null,
    tier: String(x.tier ?? ''),
    credito: typeof x.credito === 'number' ? x.credito : 0,
  }));
}

/**
 * Engajamento dia a dia. Começa de lista vazia: as Metas Filhas são do próprio mês,
 * então as do mês anterior não aparecem como "saiu da lista" na virada.
 */
function serieEngajamento(fotos: FotoCategoria[]): DiaSerie[] {
  let itensAntes: Filha[] = [];
  let notaAntes: number | null = null;
  let totalAntes = -1;
  const serie: DiaSerie[] = [];

  for (const f of fotos) {
    const e = f.conteudo as { score?: unknown } | null;
    const itens = lerFilhas(e);
    const nota = notaNumerica(e?.score);
    const eventos: EventoBruto[] = [];
    const ev = (tipo: TipoEventoHistorico, item: string, detalhe: string) => eventos.push({ tipo, item, detalhe });

    if (itens) {
      const antes = new Map(itensAntes.map(x => [x.id, x]));
      const agora = new Set(itens.map(x => x.id));

      for (const x of itens) {
        const p = antes.get(x.id);
        if (!p) {
          if (x.concluida) ev('concluido', x.nome, textoCredito(x.diasAtraso, x.credito));
          else {
            ev(
              'novo',
              x.nome,
              (x.prazo ? `prazo ${fmt(x.prazo)}` : 'sem prazo') + (x.tier === 'vencida_aberta' ? ' · já vencida' : ''),
            );
          }
        } else if (x.concluida && !p.concluida) {
          ev('concluido', x.nome, textoCredito(x.diasAtraso, x.credito));
        } else if (!x.concluida && p.concluida) {
          ev('reaberto', x.nome, 'meta reaberta');
        } else if (x.concluida && p.credito !== x.credito) {
          ev(
            x.credito < p.credito ? 'atrasado' : 'concluido',
            x.nome,
            `passou a valer ${x.credito}% (antes ${p.credito}%)`,
          );
        } else if (!x.concluida && p.prazo !== x.prazo) {
          ev(
            'prazo',
            x.nome,
            `prazo mudou de ${p.prazo ? fmt(p.prazo) : 'sem prazo'} para ${x.prazo ? fmt(x.prazo) : 'sem prazo'}`,
          );
        } else if (!x.concluida && p.tier !== x.tier && x.tier === 'vencida_aberta') {
          ev(
            'atrasado',
            x.nome,
            `venceu${x.prazo ? ` em ${fmt(x.prazo)}` : ''} sem concluir · conta como 0% até concluir`,
          );
        }
      }
      for (const p of itensAntes) {
        if (!agora.has(p.id)) ev('saiu', p.nome, 'arquivada ou removida');
      }
      if (itens.length === 0 && totalAntes !== 0) {
        ev('info', 'Nenhuma Meta Filha do mês cadastrada', 'nota do dia fica em 0%');
      }
      itensAntes = itens;
      totalAntes = itens.length;
    }

    if (notaAntes !== null && nota !== null && nota !== notaAntes) {
      eventos.unshift({
        tipo: nota > notaAntes ? 'subiu' : 'caiu',
        item: 'Nota do dia',
        detalhe: `${notaAntes}% → ${nota}%`,
      });
    }
    serie.push({ data: f.data, nota, eventos });
    if (nota !== null) notaAntes = nota;
  }
  return serie;
}

// ── Indicadores: pelas datas reais das Metas Mães ────────────────────────────

/**
 * "Nota se o Boné Day fechasse no dia", para cada dia do mês até `fim`, e os dias
 * depois do mês em que ainda houve conclusão (o resultado segue mudando sem trava).
 */
function serieIndicadores(
  metas: MetaMaeHistorico[],
  primeiroDia: string,
  fim: string,
  hoje: string,
): { noMes: DiaSerie[]; depois: DiaSerie[] } {
  const assumiuEm = (m: MetaMaeHistorico) => (m.assumiu && m.assumiu > primeiroDia ? m.assumiu : primeiroDia);
  const concluiuEm = (m: MetaMaeHistorico) =>
    m.concluiu === null ? null : m.concluiu > primeiroDia ? m.concluiu : primeiroDia;

  const notaEm = (dia: string): number | null =>
    media(
      metas
        .filter(m => assumiuEm(m) <= dia)
        .map(m => {
          const concluiu = concluiuEm(m);
          return concluiu !== null && concluiu <= dia ? m.nota : 0;
        }),
    );

  const eventosEm = (dia: string): EventoBruto[] => {
    const eventos: EventoBruto[] = [];
    for (const m of metas) {
      if (assumiuEm(m) === dia) {
        eventos.push({ tipo: 'novo', item: m.nome, detalhe: `assumiu a meta · prazo ${fmt(m.prazo)}` });
      }
      if (
        somaDias(m.prazo, 1) === dia &&
        assumiuEm(m) <= dia &&
        !(m.concluiu !== null && m.concluiu <= m.prazo)
      ) {
        eventos.push({ tipo: 'atrasado', item: m.nome, detalhe: `prazo ${fmt(m.prazo)} venceu sem concluir` });
      }
      if (concluiuEm(m) === dia) {
        eventos.push({ tipo: 'concluido', item: m.nome, detalhe: textoCredito(m.diasAtraso, m.nota) });
      }
    }
    return eventos;
  };

  const noMes: DiaSerie[] = [];
  const depois: DiaSerie[] = [];
  let notaAntes: number | null = null;
  for (let dia = primeiroDia; dia <= hoje; dia = somaDias(dia, 1)) {
    const nota = notaEm(dia);
    const eventos = eventosEm(dia);
    if (notaAntes !== null && nota !== null && nota !== notaAntes) {
      eventos.unshift({
        tipo: nota > notaAntes ? 'subiu' : 'caiu',
        item: 'Nota se fechasse hoje',
        detalhe: `${notaAntes}% → ${nota}%`,
      });
    }
    if (dia <= fim) noMes.push({ data: dia, nota, eventos });
    else if (eventos.length > 0) depois.push({ data: dia, nota, eventos });
    if (nota !== null) notaAntes = nota;
  }
  return { noMes, depois };
}

// ── Leitura ──────────────────────────────────────────────────────────────────

type FotoCompleta = {
  area_id: string;
  profile_id: string;
  data: string;
  criado_em: string | null;
  sirene: unknown;
  engajamento: unknown;
};

async function carregarFotos(
  db: SupabaseClient,
  profileIds: string[],
  de: string,
  ate: string,
): Promise<FotoCompleta[]> {
  if (profileIds.length === 0) return [];
  const todas: FotoCompleta[] = [];
  const TAMANHO_PAGINA = 200; // linhas grandes (listas de chamados e metas dentro da foto)
  for (let from = 0; from < 100_000; ) {
    const { data, error } = await db
      .from('carometro_status_diario')
      .select('area_id, profile_id, data, criado_em, sirene, engajamento')
      .in('profile_id', profileIds)
      .gte('data', de)
      .lte('data', ate)
      .order('data', { ascending: true })
      .order('profile_id', { ascending: true })
      .order('area_id', { ascending: true })
      .range(from, from + TAMANHO_PAGINA - 1);
    if (error) throw new Error(`carometro_status_diario: ${error.message}`);
    const rows = (data ?? []) as unknown as FotoCompleta[];
    if (rows.length === 0) break;
    todas.push(...rows);
    from += rows.length;
  }
  return todas;
}

type MetaRow = {
  id: string;
  descricao: string | null;
  status: string;
  tipo: string | null;
  data_fim: string | null;
  concluido_em_data: string | null;
};

type RespRow = {
  objetivo_id: string;
  profile_id: string;
  concluido: boolean | null;
  concluido_em: string | null;
  data_fim: string | null;
  criado_em: string | null;
};

async function carregarEmLotes<T>(
  ids: string[],
  buscar: (lote: string[]) => PromiseLike<{ data: unknown; error: { message: string } | null }>,
  rotulo: string,
): Promise<T[]> {
  const todos: T[] = [];
  const LOTE = 100;
  for (let i = 0; i < ids.length; i += LOTE) {
    const { data, error } = await buscar(ids.slice(i, i + LOTE));
    if (error) throw new Error(`${rotulo}: ${error.message}`);
    todos.push(...((data ?? []) as T[]));
  }
  return todos;
}

// ── Montagem ─────────────────────────────────────────────────────────────────

/**
 * Histórico do mês de uma área, com o detalhe de cada pessoa.
 * `db` deve enxergar todos os registros (service role). Traz notas individuais:
 * só deve ser devolvido a quem pode vê-las.
 */
export async function montarHistoricoBoneDay(
  db: SupabaseClient,
  mes: string,
  areaId: string,
  hoje: string = dataBrasilia(),
): Promise<HistoricoBoneDay> {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) throw new Error('mes inválido (use YYYY-MM)');
  if (mes < MES_INICIO_REGRA_METAS) {
    throw new Error(`Histórico disponível a partir de ${MES_INICIO_REGRA_METAS}`);
  }
  const [ano, mesNum] = mes.split('-').map(Number);
  const primeiroDia = `${mes}-01`;
  const ultimoDia = ultimoDiaDoMes(mes);
  const vespera = somaDias(primeiroDia, -1);
  const fim = hoje < ultimoDia ? hoje : ultimoDia;

  // Resultado oficial: o mesmo cálculo do Fechamento Boné Day
  const oficial = await calcularScoresFechamentoPorPessoa(db, mes, areaId);
  const membros = oficial.pessoas.filter(p => p.membro).map(p => p.profile_id);

  const [areaRes, metasRes, fotos] = await Promise.all([
    db.from('areas').select('id, nome').eq('id', areaId).maybeSingle(),
    db
      .from('objetivos')
      .select('id, descricao, status, tipo, data_fim, concluido_em_data')
      .eq('area_id', areaId)
      .eq('mes', mes)
      .in('status', ['ativo', 'concluido', 'relancada'])
      .is('objetivo_pai_id', null),
    carregarFotos(db, membros, vespera, ultimoDia),
  ]);
  if (areaRes.error) throw new Error(`areas: ${areaRes.error.message}`);
  if (metasRes.error) throw new Error(`objetivos: ${metasRes.error.message}`);

  const metas = ((metasRes.data ?? []) as MetaRow[]).filter(m => !METAS_FORA_DO_BONE_DAY.has(m.id));
  const responsaveis = await carregarEmLotes<RespRow>(
    metas.map(m => m.id),
    lote =>
      db
        .from('objetivo_responsaveis')
        .select('objetivo_id, profile_id, concluido, concluido_em, data_fim, criado_em')
        .in('objetivo_id', lote),
    'objetivo_responsaveis',
  );
  const perfis = await carregarEmLotes<{ id: string; full_name: string | null }>(
    oficial.pessoas.map(p => p.profile_id),
    lote => db.from('profiles').select('id, full_name').in('id', lote),
    'profiles',
  );
  const nomePorPerfil = new Map(perfis.map(p => [p.id, (p.full_name ?? '').trim()]));

  // Metas Mães de cada pessoa na área, avaliadas pela regra única (avaliarMetaMae)
  const metasPorPessoa = new Map<string, MetaMaeHistorico[]>();
  for (const meta of metas) {
    for (const resp of responsaveis.filter(r => r.objetivo_id === meta.id)) {
      const avaliacao = avaliarMetaMae({
        tipo: meta.tipo,
        data_fim: meta.data_fim,
        data_fim_responsavel: resp.data_fim,
        status: meta.status,
        concluido: resp.concluido,
        concluido_em: resp.concluido_em ?? meta.concluido_em_data,
        ano,
        mes: mesNum,
      });
      if (!metasPorPessoa.has(resp.profile_id)) metasPorPessoa.set(resp.profile_id, []);
      metasPorPessoa.get(resp.profile_id)!.push({
        id: meta.id,
        nome: (meta.descricao ?? '').trim() || 'Meta Mãe sem nome',
        tipo: (meta.tipo ?? '').toLowerCase() === 'recorrente' ? 'Recorrente' : 'Projeto',
        assumiu: resp.criado_em ? dataBrasilia(resp.criado_em) : null,
        prazo: avaliacao.prazo,
        concluiu: avaliacao.concluidaEm,
        diasAtraso: avaliacao.diasAtraso,
        nota: avaliacao.previa,
      });
    }
  }
  const idsComResponsavel = new Set(responsaveis.map(r => r.objetivo_id));
  const metasSemResponsavel = metas
    .filter(m => !idsComResponsavel.has(m.id))
    .map(m => (m.descricao ?? '').trim() || 'Meta Mãe sem nome');

  const fotosPorPessoa = new Map<string, FotoCompleta[]>();
  for (const f of fotos) {
    if (!fotosPorPessoa.has(f.profile_id)) fotosPorPessoa.set(f.profile_id, []);
    fotosPorPessoa.get(f.profile_id)!.push(f);
  }

  const semanas = semanasDoMes(primeiroDia, ultimoDia, fim);

  const pessoas: PessoaHistorico[] = oficial.pessoas.map(oficialPessoa => {
    const profileId = oficialPessoa.profile_id;
    const fotosDaPessoa = fotosPorPessoa.get(profileId) ?? [];

    // Sirene / Engajamento — uma foto por dia, com a mesma escolha do Fechamento
    const categoriaPorFotos = (
      campo: 'sirene' | 'engajamento',
      notaOficial: number | null,
    ): { categoria: CategoriaHistorico | null; ultimaFoto: string | null } => {
      if (!oficialPessoa.membro) return { categoria: null, ultimaFoto: null };
      const comNota = fotosDaPessoa.filter(
        f => notaNumerica((f[campo] as { score?: unknown } | null)?.score) !== null,
      );
      const escolhidas = umaFotoPorDia(comNota, areaId)
        .map(f => ({ data: f.data.slice(0, 10), conteudo: f[campo] }))
        .sort((a, b) => a.data.localeCompare(b.data));
      const doMes = escolhidas.filter(f => f.data >= primeiroDia);
      const serie =
        campo === 'sirene'
          ? serieSirene(doMes, escolhidas.find(f => f.data === vespera) ?? null)
          : serieEngajamento(doMes);
      const proprio = resultadoCicloPorSemanas(serie.map(d => ({ data: d.data, valor: d.nota })));
      return {
        categoria: {
          mes: notaOficial,
          confere: proprio === notaOficial,
          semanas: montarSemanas(serie, semanas, 'media'),
        },
        ultimaFoto: doMes.length > 0 ? doMes[doMes.length - 1].data : null,
      };
    };
    const sir = categoriaPorFotos('sirene', oficialPessoa.sirene);
    const eng = categoriaPorFotos('engajamento', oficialPessoa.engajamento);
    const ate = [sir.ultimaFoto, eng.ultimaFoto].filter((d): d is string => d !== null).sort().pop() ?? null;

    // Indicadores — pelas datas reais das Metas Mães
    const metasDaPessoa = (metasPorPessoa.get(profileId) ?? []).sort(
      (a, b) => a.prazo.localeCompare(b.prazo) || a.nome.localeCompare(b.nome),
    );
    let indicadores: PessoaHistorico['indicadores'];
    if (metasDaPessoa.length > 0) {
      const { noMes, depois } = serieIndicadores(metasDaPessoa, primeiroDia, fim, hoje);
      const semanasInd = montarSemanas(noMes, semanas, 'fim');
      if (depois.length > 0) {
        semanasInd.push({
          rotulo: 'Depois do mês',
          periodo: `a partir de ${fmt(somaDias(ultimoDia, 1))}`,
          notasDias: [],
          nota: depois[depois.length - 1].nota,
          linhas: montarLinhas(depois, false),
        });
      }
      const proprio = media(metasDaPessoa.map(m => m.nota));
      indicadores = {
        mes: oficialPessoa.indicadores,
        confere: proprio === oficialPessoa.indicadores,
        semanas: semanasInd,
        metas: metasDaPessoa,
        observacao: null,
      };
    } else {
      indicadores = {
        mes: oficialPessoa.indicadores,
        confere: true,
        semanas: [],
        metas: [],
        observacao:
          oficialPessoa.indicadores === null
            ? 'As Metas Mães desta pessoa no mês estão em outra área: ela não entra na média de Indicadores desta área.'
            : 'Não assumiu nenhuma Meta Mãe no mês: conta como 0% na média de Indicadores da área.',
      };
    }

    return {
      profileId,
      nome: nomePorPerfil.get(profileId) || 'Pessoa sem nome',
      membro: oficialPessoa.membro,
      ate,
      sirene: sir.categoria,
      engajamento: eng.categoria,
      indicadores,
    };
  });

  // Pessoas da área primeiro, em ordem alfabética
  pessoas.sort((a, b) => Number(b.membro) - Number(a.membro) || a.nome.localeCompare(b.nome, 'pt-BR'));
  const atualizadoAte =
    pessoas
      .map(p => p.ate)
      .filter((d): d is string => d !== null)
      .sort()
      .pop() ?? null;

  return {
    mes,
    area: {
      id: areaId,
      nome: ((areaRes.data as { nome?: string | null } | null)?.nome ?? '').trim() || 'Área',
      sirene: oficial.area.sirene,
      engajamento: oficial.area.engajamento,
      indicadores: oficial.area.indicadores,
      metasSemResponsavel,
    },
    semanas: semanas.map(s => ({ rotulo: s.rotulo, periodo: s.periodo })),
    pessoas,
    atualizadoAte,
  };
}
