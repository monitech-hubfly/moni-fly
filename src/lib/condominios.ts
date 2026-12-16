/** Cadastro de condomínios (`condominios`). */

import type { createClient } from '@/lib/supabase/server';
import { isCadastroValorVazio } from '@/lib/cadastro-linha-em-branco';

export type CondominioRow = {
  id: string;
  nome: string;
  endereco: string | null;
  numero: string | null;
  cep: string | null;
  cidade: string | null;
  estado: string | null;
  descricao_breve: string | null;
  ticket_medio_lote: string | null;
  ticket_medio_casas: string | null;
  valor_tx_condominio: string | null;
  ticket_medio_casas_rsm2: number | null;
  estimativa_casas_vendidas_ano: number | null;
  extrato_como_eram_casas: string | null;
  extrato_tempo_venda: string | null;
  data_lancamento_vendas: string | null;
  data_liberacao_tvo: string | null;
  quantidade_lotes: number | null;
  metragem_lotes: string | null;
  metragem_casas: string | null;
  faixa_medios_area: string | null;
  faixa_medios_preco: string | null;
  faixa_grandes_area: string | null;
  faixa_grandes_preco: string | null;
  faixa_extra_area: string | null;
  faixa_extra_preco: string | null;
  faixas_lote_manual: boolean;
  planta_cadastral: string | null;
  manual_obras: string | null;
  casas_concorrentes: string | null;
  site_url: string | null;
  recuo_frontal_m: number | null;
  recuo_fundo_m: number | null;
  recuo_lateral_m: number | null;
  prazo_aprovacao_condominio_dias: number | null;
  prazo_aprovacao_condominio_sla_tipo: string | null;
  prazo_aprovacao_prefeitura_dias: number | null;
  prazo_aprovacao_prefeitura_sla_tipo: string | null;
  criado_por?: string | null;
  created_at?: string | null;
  updated_at?: string | null;
};

export function isCondominioLinhaEmBranco(row: { nome?: string | null }): boolean {
  return isCadastroValorVazio(row.nome);
}

export function filtrarLinhasEmBrancoCondominios<T extends { nome?: string | null }>(rows: T[]): T[] {
  return rows.filter((r) => !isCondominioLinhaEmBranco(r));
}

/** Aceita domínio sem esquema (`urbansquare.com.br`) e devolve uma URL http(s). */
export function normalizarSiteCondominio(valor: string | null | undefined): string | null {
  const t = String(valor ?? '').trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return t;
  if (/^[a-z][a-z0-9+.-]*:/i.test(t)) return t;
  return `https://${t.replace(/^\/+/, '')}`;
}

export const CONDOMINIO_CURRENCY_FMT = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
});

export function formatCondominioMoeda(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return CONDOMINIO_CURRENCY_FMT.format(value);
}

/** Número puro gravado em ticket (ex.: "250000"). Faixas em texto devolvem null. */
export function ticketCadastroNumero(value: string | number | null | undefined): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value == null) return null;
  const s = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** Moeda quando o ticket é numérico; o texto da faixa quando veio do loteador. */
export function formatTicketCadastro(value: string | number | null | undefined): string {
  if (value == null) return '—';
  const s = String(value).trim();
  if (!s) return '—';
  const n = ticketCadastroNumero(s);
  if (n != null) return formatCondominioMoeda(n);
  return s;
}

export function formatCondominioInteiro(value: number | null | undefined): string {
  if (value == null || Number.isNaN(value)) return '—';
  return String(Math.trunc(value));
}

export function normalizarParaBuscaCondominio(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function numToSearch(n: number | null): string {
  if (n == null || Number.isNaN(n)) return '';
  return String(n);
}

export function condominioRowMatchesBusca(row: CondominioRow, busca: string): boolean {
  const q = normalizarParaBuscaCondominio(busca);
  if (!q) return true;
  const parts: Array<string | null | undefined> = [
    row.nome,
    row.endereco,
    row.numero,
    row.cep,
    row.cidade,
    row.estado,
    row.descricao_breve,
    row.ticket_medio_lote,
    row.ticket_medio_casas,
    row.valor_tx_condominio,
    numToSearch(row.ticket_medio_casas_rsm2),
    numToSearch(row.estimativa_casas_vendidas_ano),
    row.extrato_como_eram_casas,
    row.extrato_tempo_venda,
    row.data_lancamento_vendas,
    row.data_liberacao_tvo,
    numToSearch(row.quantidade_lotes),
    row.metragem_lotes,
    row.metragem_casas,
    row.faixa_medios_area,
    row.faixa_medios_preco,
    row.faixa_grandes_area,
    row.faixa_grandes_preco,
    row.faixa_extra_area,
    row.faixa_extra_preco,
    row.planta_cadastral,
    row.manual_obras,
    row.casas_concorrentes,
    row.site_url,
    formatTicketCadastro(row.ticket_medio_lote),
    formatTicketCadastro(row.ticket_medio_casas),
    formatTicketCadastro(row.valor_tx_condominio),
    formatCondominioMoeda(row.ticket_medio_casas_rsm2),
  ];
  return parts.some((p) => normalizarParaBuscaCondominio(p ?? '').includes(q));
}

/** Condomínio pertence à praça (cidade + UF) da sessão de preenchimento. */
export function condominioRowNaPraca(
  row: CondominioRow,
  praca: { cidade: string; uf: string } | null | undefined,
): boolean {
  if (!praca) return false;
  const uf = String(praca.uf ?? '').trim().toUpperCase();
  const cidade = String(praca.cidade ?? '').trim();
  if (!cidade || uf.length !== 2) return false;
  const rowUf = String(row.estado ?? '').trim().toUpperCase();
  const rowCidade = String(row.cidade ?? '').trim();
  if (!rowCidade || rowUf.length !== 2) return false;
  return (
    rowUf === uf &&
    normalizarParaBuscaCondominio(rowCidade) === normalizarParaBuscaCondominio(cidade)
  );
}

export function ordenarCondominiosPorNome(rows: CondominioRow[]): CondominioRow[] {
  return [...rows].sort((a, b) =>
    (a.nome ?? '').localeCompare(b.nome ?? '', 'pt-BR', { sensitivity: 'base' }),
  );
}

function parseNumericField(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : null;
}

function parseDateField(v: unknown): string | null {
  if (v == null || v === '') return null;
  const s = String(v).trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function parseIntegerField(v: unknown): number | null {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : parseInt(String(v), 10);
  return Number.isFinite(n) ? Math.trunc(n) : null;
}

/** Texto vindo do banco. Objeto/array vira null em vez de quebrar a página. */
function textoDb(v: unknown): string | null {
  if (typeof v === 'string') {
    const s = v.trim();
    return s || null;
  }
  if (typeof v === 'number' || typeof v === 'boolean') {
    if (typeof v === 'number' && !Number.isFinite(v)) return null;
    const s = String(v).trim();
    return s || null;
  }
  return null;
}

function mapRow(r: Record<string, unknown>): CondominioRow {
  return {
    id: String(r.id),
    nome: String(r.nome ?? '').trim(),
    endereco: textoDb(r.endereco),
    numero: textoDb(r.numero),
    cep: textoDb(r.cep),
    cidade: textoDb(r.cidade),
    estado: textoDb(r.estado),
    descricao_breve: textoDb(r.descricao_breve),
    ticket_medio_lote: ((r.ticket_medio_lote as string | number | null) ?? null) == null
      ? null
      : String(r.ticket_medio_lote).trim() || null,
    ticket_medio_casas: ((r.ticket_medio_casas as string | number | null) ?? null) == null
      ? null
      : String(r.ticket_medio_casas).trim() || null,
    valor_tx_condominio: ((r.valor_tx_condominio as string | number | null) ?? null) == null
      ? null
      : String(r.valor_tx_condominio).trim() || null,
    ticket_medio_casas_rsm2: parseNumericField(r.ticket_medio_casas_rsm2),
    estimativa_casas_vendidas_ano: parseIntegerField(r.estimativa_casas_vendidas_ano),
    extrato_como_eram_casas: textoDb(r.extrato_como_eram_casas),
    extrato_tempo_venda: textoDb(r.extrato_tempo_venda),
    data_lancamento_vendas: parseDateField(r.data_lancamento_vendas),
    data_liberacao_tvo: parseDateField(r.data_liberacao_tvo),
    quantidade_lotes: parseIntegerField(r.quantidade_lotes),
    metragem_lotes: textoDb(r.metragem_lotes),
    metragem_casas: textoDb(r.metragem_casas),
    faixa_medios_area: textoDb(r.faixa_medios_area),
    faixa_medios_preco: textoDb(r.faixa_medios_preco),
    faixa_grandes_area: textoDb(r.faixa_grandes_area),
    faixa_grandes_preco: textoDb(r.faixa_grandes_preco),
    faixa_extra_area: textoDb(r.faixa_extra_area),
    faixa_extra_preco: textoDb(r.faixa_extra_preco),
    faixas_lote_manual: r.faixas_lote_manual === true,
    planta_cadastral: textoDb(r.planta_cadastral),
    manual_obras: textoDb(r.manual_obras),
    casas_concorrentes: textoDb(r.casas_concorrentes),
    site_url: textoDb(r.site_url),
    recuo_frontal_m: parseNumericField(r.recuo_frontal_m),
    recuo_fundo_m: parseNumericField(r.recuo_fundo_m),
    recuo_lateral_m: parseNumericField(r.recuo_lateral_m),
    prazo_aprovacao_condominio_dias: parseIntegerField(r.prazo_aprovacao_condominio_dias),
    prazo_aprovacao_condominio_sla_tipo: textoDb(r.prazo_aprovacao_condominio_sla_tipo),
    prazo_aprovacao_prefeitura_dias: parseIntegerField(r.prazo_aprovacao_prefeitura_dias),
    prazo_aprovacao_prefeitura_sla_tipo: textoDb(r.prazo_aprovacao_prefeitura_sla_tipo),
    criado_por: textoDb(r.criado_por),
    created_at: textoDb(r.created_at),
    updated_at: textoDb(r.updated_at),
  };
}

export function toCondominioRow(r: Record<string, unknown>): CondominioRow {
  return mapRow(r);
}

export async function condominioNomeJaExiste(
  supabase: Awaited<ReturnType<typeof import('@/lib/supabase/server').createClient>>,
  nome: string,
  ignorarId?: string,
): Promise<boolean> {
  const alvo = normalizarParaBuscaCondominio(nome);
  if (!alvo) return false;
  const { data } = await supabase.from('condominios').select('id, nome');
  for (const r of data ?? []) {
    const id = String((r as { id?: string }).id ?? '');
    if (ignorarId && id === ignorarId) continue;
    const n = String((r as { nome?: string }).nome ?? '');
    if (normalizarParaBuscaCondominio(n) === alvo) return true;
  }
  return false;
}

export function condominiosFromUnknown(data: unknown[] | null | undefined): CondominioRow[] {
  return (data ?? []).map((r) => mapRow(r as Record<string, unknown>));
}

export async function fetchCondominiosRows(
  supabase: Awaited<ReturnType<typeof createClient>>,
): Promise<CondominioRow[] | null> {
  const { data, error } = await supabase.from('condominios').select('*').order('nome', { ascending: true });
  if (error) return null;
  return filtrarLinhasEmBrancoCondominios(
    ordenarCondominiosPorNome((data ?? []).map((r) => mapRow(r as Record<string, unknown>))),
  );
}

export async function fetchCondominioRowById(
  supabase: Awaited<ReturnType<typeof createClient>>,
  id: string,
): Promise<CondominioRow | null> {
  const cid = String(id ?? '').trim();
  if (!cid) return null;
  const { data, error } = await supabase.from('condominios').select('*').eq('id', cid).maybeSingle();
  if (error || !data) return null;
  return mapRow(data as Record<string, unknown>);
}

export type CondominioPatch = {
  nome?: string;
  endereco?: string | null;
  numero?: string | null;
  cep?: string | null;
  cidade?: string | null;
  estado?: string | null;
  descricao_breve?: string | null;
  ticket_medio_lote?: string | null;
  ticket_medio_casas?: string | null;
  valor_tx_condominio?: string | null;
  ticket_medio_casas_rsm2?: number | null;
  estimativa_casas_vendidas_ano?: number | null;
  extrato_como_eram_casas?: string | null;
  extrato_tempo_venda?: string | null;
  data_lancamento_vendas?: string | null;
  data_liberacao_tvo?: string | null;
  quantidade_lotes?: number | null;
  metragem_lotes?: string | null;
  metragem_casas?: string | null;
  faixa_medios_area?: string | null;
  faixa_medios_preco?: string | null;
  faixa_grandes_area?: string | null;
  faixa_grandes_preco?: string | null;
  faixa_extra_area?: string | null;
  faixa_extra_preco?: string | null;
  faixas_lote_manual?: boolean;
  planta_cadastral?: string | null;
  manual_obras?: string | null;
  casas_concorrentes?: string | null;
  site_url?: string | null;
  prazo_aprovacao_condominio_dias?: number | null;
  prazo_aprovacao_condominio_sla_tipo?: string | null;
  prazo_aprovacao_prefeitura_dias?: number | null;
  prazo_aprovacao_prefeitura_sla_tipo?: string | null;
};

export function parseDecimalInput(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const normalized = t.replace(/\s/g, '').replace(/\./g, '').replace(',', '.');
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

export function parseIntegerInput(raw: string): number | null {
  const t = raw.trim();
  if (!t) return null;
  const n = parseInt(t.replace(/\D/g, ''), 10);
  return Number.isFinite(n) ? n : null;
}

export function decimalInputFromValue(value: number | null): string {
  if (value == null || Number.isNaN(value)) return '';
  return String(value);
}

export function integerInputFromValue(value: number | null): string {
  if (value == null || Number.isNaN(value)) return '';
  return String(Math.trunc(value));
}

export function formatEnderecoNumero(endereco: string | null, numero: string | null): string {
  const e = (endereco ?? '').trim();
  const n = (numero ?? '').trim();
  if (e && n) return `${e}, ${n}`;
  return e || n || '—';
}

export function formatCidadeEstadoCondominio(cidade: string | null, estado: string | null): string {
  const c = (cidade ?? '').trim();
  const e = (estado ?? '').trim();
  if (c && e) return `${c} / ${e}`;
  return c || e || '—';
}
