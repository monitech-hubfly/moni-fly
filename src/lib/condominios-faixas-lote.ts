import type { CondominioPatch, CondominioRow } from '@/lib/condominios';

export type FaixasLoteDraft = {
  faixa_medios_area: string;
  faixa_medios_preco: string;
  faixa_grandes_area: string;
  faixa_grandes_preco: string;
  faixa_extra_area: string;
  faixa_extra_preco: string;
  faixas_lote_manual: boolean;
};

export type FaixaLoteLivro = { nome: string; area: string; preco: string };

const FAIXAS = [
  { nome: 'Médios', area: 'faixa_medios_area', preco: 'faixa_medios_preco' },
  { nome: 'Grandes', area: 'faixa_grandes_area', preco: 'faixa_grandes_preco' },
  { nome: 'Extra grandes', area: 'faixa_extra_area', preco: 'faixa_extra_preco' },
] as const;

export function faixasLoteVazias(): FaixasLoteDraft {
  return {
    faixa_medios_area: '',
    faixa_medios_preco: '',
    faixa_grandes_area: '',
    faixa_grandes_preco: '',
    faixa_extra_area: '',
    faixa_extra_preco: '',
    faixas_lote_manual: false,
  };
}

export function faixasLoteDraftFromRow(row: Pick<
  CondominioRow,
  | 'faixa_medios_area'
  | 'faixa_medios_preco'
  | 'faixa_grandes_area'
  | 'faixa_grandes_preco'
  | 'faixa_extra_area'
  | 'faixa_extra_preco'
  | 'faixas_lote_manual'
> | null | undefined): FaixasLoteDraft {
  if (!row) return faixasLoteVazias();
  return {
    faixa_medios_area: row.faixa_medios_area ?? '',
    faixa_medios_preco: row.faixa_medios_preco ?? '',
    faixa_grandes_area: row.faixa_grandes_area ?? '',
    faixa_grandes_preco: row.faixa_grandes_preco ?? '',
    faixa_extra_area: row.faixa_extra_area ?? '',
    faixa_extra_preco: row.faixa_extra_preco ?? '',
    faixas_lote_manual: row.faixas_lote_manual === true,
  };
}

export function faixasLotePatchFromDraft(draft: FaixasLoteDraft): Pick<
  CondominioPatch,
  | 'faixa_medios_area'
  | 'faixa_medios_preco'
  | 'faixa_grandes_area'
  | 'faixa_grandes_preco'
  | 'faixa_extra_area'
  | 'faixa_extra_preco'
  | 'faixas_lote_manual'
> {
  const texto = (valor: string) => valor.trim() || null;
  return {
    faixa_medios_area: texto(draft.faixa_medios_area),
    faixa_medios_preco: texto(draft.faixa_medios_preco),
    faixa_grandes_area: texto(draft.faixa_grandes_area),
    faixa_grandes_preco: texto(draft.faixa_grandes_preco),
    faixa_extra_area: texto(draft.faixa_extra_area),
    faixa_extra_preco: texto(draft.faixa_extra_preco),
    faixas_lote_manual: draft.faixas_lote_manual,
  };
}

export function faixasLoteParaLivro(draft: FaixasLoteDraft): FaixaLoteLivro[] {
  return FAIXAS.flatMap((faixa) => {
    const area = draft[faixa.area].trim();
    const preco = draft[faixa.preco].trim();
    if (!area && !preco) return [];
    return [{ nome: faixa.nome, area, preco }];
  });
}

export function resumoFaixasLote(row: Pick<
  CondominioRow,
  | 'faixa_medios_area'
  | 'faixa_medios_preco'
  | 'faixa_grandes_area'
  | 'faixa_grandes_preco'
  | 'faixa_extra_area'
  | 'faixa_extra_preco'
>): string {
  const partes = faixasLoteParaLivro(faixasLoteDraftFromRow({ ...row, faixas_lote_manual: false }))
    .map((faixa) => [faixa.nome, faixa.area, faixa.preco].filter(Boolean).join(' '));
  return partes.join(' · ');
}

export function faixasLoteFromUnknown(valor: unknown): FaixasLoteDraft {
  const base = faixasLoteVazias();
  if (!valor || typeof valor !== 'object') return base;
  const raw = valor as Record<string, unknown>;
  const texto = (chave: Exclude<keyof FaixasLoteDraft, 'faixas_lote_manual'>) => (
    typeof raw[chave] === 'string' ? raw[chave] : base[chave]
  );
  return {
    faixa_medios_area: texto('faixa_medios_area'),
    faixa_medios_preco: texto('faixa_medios_preco'),
    faixa_grandes_area: texto('faixa_grandes_area'),
    faixa_grandes_preco: texto('faixa_grandes_preco'),
    faixa_extra_area: texto('faixa_extra_area'),
    faixa_extra_preco: texto('faixa_extra_preco'),
    faixas_lote_manual: raw.faixas_lote_manual === true,
  };
}
