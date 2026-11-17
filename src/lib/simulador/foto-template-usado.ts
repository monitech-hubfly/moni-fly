import { mapTemplateRow } from '@/lib/loteamento-simulador-template';
import { montarTemplateParaEngine } from '@/lib/simulador/montar-template-jornada';
import type { TemplateConfig } from '@/lib/simulador/calcular-oferta';

/** Cópia da linha do template no momento da gravação, mais o instante dessa gravação. */
export type FotoTemplateUsado = {
  gravado_em: string;
  template: Record<string, unknown>;
};

function objeto(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as Record<string, unknown>;
}

export function montarFotoTemplateUsado(
  templateRow: Record<string, unknown>,
  gravadoEm = new Date().toISOString(),
): FotoTemplateUsado {
  return {
    gravado_em: gravadoEm,
    template: { ...templateRow },
  };
}

export function tituloTemplateUsado(dataIso: string | null | undefined): string {
  const s = String(dataIso ?? '').trim();
  if (!s) return 'Template usado em —';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return 'Template usado em —';
  const texto = d.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
  return `Template usado em ${texto}`;
}

/**
 * Lê `resultado.template_usado`. A data do título é `updated_at` da linha copiada.
 * Sem a cópia da linha, não há foto.
 */
export function lerFotoTemplateUsado(
  resultado: unknown,
): { template: TemplateConfig; titulo: string } | null {
  const foto = objeto(objeto(resultado)?.template_usado);
  const linha = objeto(foto?.template);
  if (!foto || !linha) return null;
  if (!String(linha.id ?? '').trim()) return null;
  const data =
    linha.updated_at != null && String(linha.updated_at).trim()
      ? String(linha.updated_at)
      : foto.gravado_em != null
        ? String(foto.gravado_em)
        : null;
  return {
    template: montarTemplateParaEngine(mapTemplateRow(linha)),
    titulo: tituloTemplateUsado(data),
  };
}
