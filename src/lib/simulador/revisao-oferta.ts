export const CHAVE_PRECISA_REVISAO = 'precisa_revisao';
export const CHAVE_MOTIVO_REVISAO = 'motivo_revisao';

function objeto(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  return raw as Record<string, unknown>;
}

export function resultadoPrecisaRevisao(resultado: unknown): {
  precisa: boolean;
  motivo: string | null;
} {
  const row = objeto(resultado);
  if (row[CHAVE_PRECISA_REVISAO] !== true) return { precisa: false, motivo: null };
  const motivo = String(row[CHAVE_MOTIVO_REVISAO] ?? '').trim();
  return { precisa: true, motivo: motivo || null };
}

/** A marcação junta as frases com espaço. Cada frase termina com ponto. */
export function linhasMotivoRevisao(motivo: string | null | undefined): string[] {
  const texto = String(motivo ?? '').trim();
  if (!texto) return [];
  return texto
    .split(/\.\s+/)
    .map((parte) => parte.trim())
    .filter(Boolean)
    .map((parte) => (parte.endsWith('.') ? parte : `${parte}.`));
}

export function marcarResultadoRevisao(resultado: unknown, motivo: string): Record<string, unknown> {
  return {
    ...objeto(resultado),
    [CHAVE_PRECISA_REVISAO]: true,
    [CHAVE_MOTIVO_REVISAO]: motivo,
  };
}

/**
 * Oferta da Helenna deste template.
 * template_id deste template, created_by preenchido, nome preenchido,
 * cliente_nome nulo e inputs.origem diferente de corretor_qr.
 */
export function ehOfertaHelenna(
  row: {
    template_id?: unknown;
    created_by?: unknown;
    nome?: unknown;
    cliente_nome?: unknown;
    inputs?: unknown;
  },
  templateId: string,
): boolean {
  if (String(row.template_id ?? '') !== templateId) return false;
  if (row.created_by == null || String(row.created_by).trim() === '') return false;
  if (row.nome == null || String(row.nome).trim() === '') return false;
  if (row.cliente_nome != null) return false;
  const origem = String(objeto(row.inputs).origem ?? '');
  return origem !== 'corretor_qr';
}

/** O mesmo vínculo do accordion e do passo 2: `inputs.empreendimento_id`. */
export function empreendimentoIdDaOferta(row: { inputs?: unknown }): string {
  return String(objeto(row.inputs).empreendimento_id ?? '').trim();
}

/**
 * Oferta da Helenna que entra na prévia e no recálculo.
 * O critério antigo, e o id do empreendimento presente na lista do IMOB do card
 * (tipo diferente de showroom). Sem esse id, a oferta fica fora e não é alterada.
 */
export function ehOfertaHelennaNoImob(
  row: {
    template_id?: unknown;
    created_by?: unknown;
    nome?: unknown;
    cliente_nome?: unknown;
    inputs?: unknown;
  },
  templateId: string,
  idsEmpreendimentoImob: ReadonlySet<string>,
): boolean {
  if (!ehOfertaHelenna(row, templateId)) return false;
  const empId = empreendimentoIdDaOferta(row);
  return empId !== '' && idsEmpreendimentoImob.has(empId);
}

/** Ids de `imob_card_empreendimentos` do card, sem showroom. Igual ao passo 2. */
export function idsEmpreendimentoImobDoCard(
  rows: readonly { id?: unknown; tipo?: unknown }[],
): Set<string> {
  const ids = new Set<string>();
  for (const row of rows) {
    const id = String(row.id ?? '').trim();
    if (!id) continue;
    if (String(row.tipo ?? 'empreendimento').trim() === 'showroom') continue;
    ids.add(id);
  }
  return ids;
}

export type OfertaEmRevisao = { id: string; nome: string; motivo: string };

export type OfertaAjustada = { id: string; nome: string; texto: string };

export type ResumoRecalculoOfertas = {
  atualizadas: number;
  revisao: OfertaEmRevisao[];
  ajustadas: OfertaAjustada[];
  erros: { nome: string }[];
};

/** Some quando a quantidade é zero. No singular, a frase fica no singular. */
export function textoOfertasAtualizadas(quantidade: number): string | null {
  if (quantidade <= 0) return null;
  if (quantidade === 1) return '1 oferta atualizada com as novas premissas.';
  return `${quantidade} ofertas atualizadas com as novas premissas.`;
}

/** No singular, a frase fica no singular. */
export function textoPreviaRevisao(quantidade: number): string {
  if (quantidade === 1) {
    return 'Com as novas premissas, 1 oferta vai precisar de revisão e deixará de aparecer na jornada do cliente até ser ajustada:';
  }
  return `Com as novas premissas, ${quantidade} ofertas vão precisar de revisão e deixarão de aparecer na jornada do cliente até serem ajustadas:`;
}

/** Frase da lista no resumo, com dois-pontos. No singular, a frase fica no singular. */
export function textoListaRevisaoResumo(quantidade: number): string {
  if (quantidade === 1) return '1 oferta precisa de revisão e não aparece na jornada do cliente:';
  return `${quantidade} ofertas precisam de revisão e não aparecem na jornada do cliente:`;
}

/** Faixa do card, com ponto final. No singular, a frase fica no singular. */
export function textoFaixaRevisaoCard(quantidade: number): string {
  if (quantidade === 1) return '1 oferta precisa de revisão e não aparece na jornada do cliente.';
  return `${quantidade} ofertas precisam de revisão e não aparecem na jornada do cliente.`;
}

export function mensagemResumoRecalculo(
  recalculadas: number,
  revisao: OfertaEmRevisao[],
  erros: { nome: string }[],
  ajustadas: OfertaAjustada[] = [],
): string | null {
  if (recalculadas === 0 && revisao.length === 0 && erros.length === 0 && ajustadas.length === 0) {
    return null;
  }
  const linhas: string[] = [];
  const atualizadas = textoOfertasAtualizadas(recalculadas);
  if (atualizadas) linhas.push(atualizadas);
  for (const item of ajustadas) linhas.push(item.texto);
  if (revisao.length > 0) {
    linhas.push(textoListaRevisaoResumo(revisao.length));
    for (const item of revisao) {
      linhas.push(item.motivo ? `${item.nome} — ${item.motivo}` : item.nome);
    }
  }
  if (erros.length > 0) {
    linhas.push('Não foi possível recalcular:');
    for (const item of erros) linhas.push(item.nome);
  }
  return linhas.join('\n');
}
