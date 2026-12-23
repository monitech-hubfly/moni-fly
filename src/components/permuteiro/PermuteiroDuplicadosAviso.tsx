'use client';

import { formatarNumeroPtBr, type PermuteiroDuplicado } from '@/lib/permuteiro/permuteiro';

const ROTULO_STATUS: Record<PermuteiroDuplicado['status'], string> = {
  ativo: 'ativo',
  perdido: 'perdido',
  ganho: 'opção assinada',
};

function criterio(d: PermuteiroDuplicado): string {
  const partes: string[] = [];
  if (d.criterio.includes('distancia') && d.distancia_m != null) {
    partes.push(`a ${formatarNumeroPtBr(Math.round(d.distancia_m))} m`);
  }
  if (d.criterio.includes('quadra_lote')) partes.push('mesma quadra/lote');
  return partes.join(' · ');
}

/** Aviso dourado com os terrenos que podem ser o mesmo lote (não impede nada: quem decide é o time). */
export function PermuteiroDuplicadosAviso({
  duplicados,
  basePath,
  titulo = 'Possível duplicado',
}: {
  duplicados: PermuteiroDuplicado[];
  basePath: string;
  titulo?: string;
}) {
  if (duplicados.length === 0) return null;
  return (
    <div
      className="px-3 py-2 text-sm"
      style={{
        color: 'var(--moni-text-primary)',
        background: 'var(--moni-kanban-credito-light)',
        border: 'var(--moni-border-width) solid var(--moni-gold-400)',
        borderRadius: 'var(--moni-radius-md)',
        fontFamily: 'var(--moni-font-sans)',
      }}
    >
      <p className="font-medium">
        {titulo}
        {duplicados.length > 1 ? ` (${duplicados.length})` : ''}
      </p>
      <ul className="mt-1 space-y-1">
        {duplicados.map((d) => (
          <li key={d.card_id}>
            <a
              href={`${basePath}?card=${d.card_id}`}
              target="_blank"
              rel="noreferrer"
              className="underline"
              style={{ color: 'var(--moni-text-primary)' }}
            >
              {d.titulo || `#${d.id_terreno}`}
            </a>
            <span style={{ color: 'var(--moni-text-secondary)' }}>
              {' — '}
              {[criterio(d), d.fase, ROTULO_STATUS[d.status]].filter(Boolean).join(' · ')}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
