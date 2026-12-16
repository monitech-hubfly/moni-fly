import {
  NEGOCIO_PRAZO_DRAFT_VAZIO,
  negocioPrazoDbPatchFromValores,
  negocioPrazoDraftFromValores,
  negocioPrazoValoresFromDraft,
  negocioPrazoValoresFromProcessoRow,
  type NegocioPrazoDraft,
} from '@/lib/kanban/dados-negocio-prazo';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { ProcessoNegocioUpdatePayload } from '@/lib/kanban/kanban-card-modal-detalhes';
import { parseNumeroPtBr } from '@/lib/dashboard-novos-negocios/parseMoney';
import { campoManualMarcado } from '@/lib/livro-empreendimento/campo-manual';
import { topografiaValida } from '@/lib/livro-empreendimento/recuos-lote';
import {
  parseNegociacaoChecklistValor,
  serializarNegociacaoChecklist,
} from '@/lib/kanban/negociacao-linhas';

export const NEGOCIO_CHECKLIST_PREFIX = 'negocio:';

const CAMPOS_TEXTO = [
  'tipo_aquisicao_terreno',
  'valor_terreno',
  'divida_terreno',
  'vgv_pretendido',
  'produto_modelo_casa',
  'custo_obra',
  'divida_obra',
  'valor_recompra',
  'valor_compra_parcial',
  'link_pasta_drive',
  'link_bca',
  'link_gbox',
  'link_gbox_ozempic',
  'link_mapa_competidores',
  'link_acoplamento',
  'link_apresentacao_comite',
  'link_opcao_permuta',
  'extrato_modelo_configurado',
  'data_aprovacao_comite',
  'obs_opcao',
  'data_ass_opcao_terreno',
  'obs_instrumento_garantidor',
  'data_ass_contrato_terreno',
  'book_empreendimento',
  'check_analise_credito',
  'topografia',
  'topografia_manual',
  'recuo_frontal_manual',
  'recuo_fundo_manual',
  'recuo_lateral_manual',
  'casa_suites_manual',
  'casa_banheiros_manual',
  'casa_vagas_cobertas_manual',
  'casa_area_m2_manual',
  'mercado_compat_alta_manual',
  'mercado_compat_media_manual',
  'mercado_compat_baixa_manual',
  'mercado_preco_medio_manual',
  'mercado_valor_m2_manual',
  'pos_melhores_manual',
  'pos_similares_manual',
  'pos_superiores_manual',
] as const;

const CAMPOS_NUMERO = [
  'pct_compra_parcial_terreno',
  'pct_vgv_terrenista',
  'm2_terreno',
  'm2_casa',
  'recuo_frontal_m',
  'recuo_fundo_m',
  'recuo_lateral_m',
  'casa_suites',
  'casa_banheiros',
  'casa_vagas_cobertas',
  'casa_area_m2',
  'mercado_compat_alta',
  'mercado_compat_media',
  'mercado_compat_baixa',
  'mercado_preco_medio',
  'mercado_valor_m2',
  'pos_melhores',
  'pos_similares',
  'pos_superiores',
] as const;

const PRAZOS = ['prazo_opcao', 'prazo_instrumento_garantidor'] as const;

export function chaveNegocioChecklist(campo: string): string {
  return `${NEGOCIO_CHECKLIST_PREFIX}${campo}`;
}

export function campoNegocioFromChave(chave: string): string | null {
  const c = chave.trim();
  if (!c.startsWith(NEGOCIO_CHECKLIST_PREFIX)) return null;
  const campo = c.slice(NEGOCIO_CHECKLIST_PREFIX.length);
  return campo || null;
}

export function prazoDraftFromChecklistValor(raw: string | null | undefined): NegocioPrazoDraft {
  const s = String(raw ?? '').trim();
  if (!s) return { ...NEGOCIO_PRAZO_DRAFT_VAZIO };
  try {
    const p = JSON.parse(s) as Partial<NegocioPrazoDraft>;
    if (p && (p.modo === 'fase' || p.modo === 'data' || p.modo === '')) {
      return {
        modo: p.modo,
        dias: String(p.dias ?? ''),
        slaTipo: p.slaTipo === 'corridos' ? 'corridos' : 'uteis',
        faseId: String(p.faseId ?? ''),
        data: String(p.data ?? '').slice(0, 10),
      };
    }
  } catch {
    /* valor que não é o JSON do prazo */
  }
  return { ...NEGOCIO_PRAZO_DRAFT_VAZIO };
}

/** Valores da lateral do card, indexados pela chave compartilhada do checklist. */
export function negocioEspelhoFromProcesso(
  proc: Record<string, unknown> | null | undefined,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!proc) return out;
  for (const campo of CAMPOS_TEXTO) {
    const v = proc[campo];
    out[chaveNegocioChecklist(campo)] = v == null ? '' : String(v);
  }
  for (const campo of CAMPOS_NUMERO) {
    const v = proc[campo];
    out[chaveNegocioChecklist(campo)] = v == null || v === '' ? '' : String(v);
  }
  for (const prefix of PRAZOS) {
    const draft = negocioPrazoDraftFromValores(negocioPrazoValoresFromProcessoRow(proc, prefix));
    out[chaveNegocioChecklist(prefix)] = draft.modo ? JSON.stringify(draft) : '';
  }
  out[chaveNegocioChecklist('negociacao_linhas')] = serializarNegociacaoChecklist(proc.negociacao_linhas);
  return out;
}

function numeroOuNull(raw: string): number | null {
  return parseNumeroPtBr(raw);
}

export function processoPatchFromChecklistNegocio(
  chave: string,
  valor: string | null,
): ProcessoNegocioUpdatePayload | null {
  const campo = campoNegocioFromChave(chave);
  if (!campo) return null;
  const raw = String(valor ?? '').trim();
  if (campo === 'negociacao_linhas') {
    const serial = serializarNegociacaoChecklist(parseNegociacaoChecklistValor(raw));
    return {
      negociacao_linhas: serial
        ? (JSON.parse(serial) as ProcessoNegocioUpdatePayload['negociacao_linhas'])
        : null,
    };
  }
  if (campo === 'prazo_opcao' || campo === 'prazo_instrumento_garantidor') {
    const valores = negocioPrazoValoresFromDraft(prazoDraftFromChecklistValor(raw));
    return negocioPrazoDbPatchFromValores(valores, campo) as ProcessoNegocioUpdatePayload;
  }
  if (campo.endsWith('_manual')) {
    return { [campo]: campoManualMarcado(raw) } as ProcessoNegocioUpdatePayload;
  }
  if (campo === 'topografia') {
    return { topografia: topografiaValida(raw) };
  }
  if ((CAMPOS_NUMERO as readonly string[]).includes(campo)) {
    return { [campo]: numeroOuNull(raw) } as ProcessoNegocioUpdatePayload;
  }
  if ((CAMPOS_TEXTO as readonly string[]).includes(campo)) {
    return { [campo]: raw || null } as ProcessoNegocioUpdatePayload;
  }
  return null;
}

function textoValorChecklist(valor: unknown): string {
  if (typeof valor === 'string') return valor.trim();
  if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor);
  return '';
}

/** Valor Compra Parcial gravado no espelho do card quando a coluna do processo está vazia. */
export async function valorCompraParcialDoChecklist(
  supabase: SupabaseClient,
  cardId: string,
): Promise<string | null> {
  const id = String(cardId ?? '').trim();
  if (!id) return null;

  const { data, error } = await supabase
    .from('kanban_card_checklist_compartilhado')
    .select('valor')
    .eq('card_id', id)
    .eq('chave', chaveNegocioChecklist('valor_compra_parcial'))
    .maybeSingle();
  if (error || !data) return null;
  const texto = textoValorChecklist((data as { valor?: unknown }).valor);
  return texto || null;
}

export function checklistLinhasFromNegocioPayload(
  payload: ProcessoNegocioUpdatePayload,
): { chave: string; valor: string | null }[] {
  const linhas: { chave: string; valor: string | null }[] = [];
  const rec = payload as Record<string, unknown>;
  for (const campo of CAMPOS_TEXTO) {
    if (rec[campo] === undefined) continue;
    const v = rec[campo];
    if (v == null || String(v).trim() === '') continue;
    linhas.push({ chave: chaveNegocioChecklist(campo), valor: String(v) });
  }
  for (const campo of CAMPOS_NUMERO) {
    if (rec[campo] === undefined) continue;
    const v = rec[campo];
    if (v == null || v === '') continue;
    linhas.push({ chave: chaveNegocioChecklist(campo), valor: String(v) });
  }
  for (const prefix of PRAZOS) {
    if (
      rec[`${prefix}_modo`] === undefined &&
      rec[`${prefix}_dias`] === undefined &&
      rec[`${prefix}_data`] === undefined
    ) {
      continue;
    }
    const draft = negocioPrazoDraftFromValores(negocioPrazoValoresFromProcessoRow(rec, prefix));
    if (!draft.modo) continue;
    linhas.push({
      chave: chaveNegocioChecklist(prefix),
      valor: JSON.stringify(draft),
    });
  }
  if (rec.negociacao_linhas !== undefined) {
    const serial = serializarNegociacaoChecklist(rec.negociacao_linhas);
    if (serial) {
      linhas.push({
        chave: chaveNegocioChecklist('negociacao_linhas'),
        valor: serial,
      });
    }
  }
  return linhas;
}
