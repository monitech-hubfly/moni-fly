'use client';

import { registrarAnexoChamado, type AnexoOrigem } from '@/app/sirene/actions';
import { createClient } from '@/lib/supabase/client';

const BUCKET = 'sirene-attachments';

function caminhoAnexo(chamadoId: number, origem: AnexoOrigem, nome: string, topicoId?: number): string {
  const safeName = nome.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80) || 'arquivo';
  const uid = crypto.randomUUID();
  if (origem === 'topico' && topicoId != null) {
    return `chamado_${chamadoId}/topico_${topicoId}_${uid}_${safeName}`;
  }
  return `chamado_${chamadoId}/${origem}_${uid}_${safeName}`;
}

function mensagemUpload(erro: string): string {
  const texto = erro.toLowerCase();
  if (
    texto.includes('payload too large') ||
    texto.includes('maximum allowed size') ||
    texto.includes('entity too large') ||
    texto.includes('exceeded')
  ) {
    return 'O arquivo é grande demais para anexar. Envie um PDF menor.';
  }
  if (texto.includes('row-level security') || texto.includes('not allowed') || texto.includes('403')) {
    return 'Sem permissão para enviar anexo neste chamado.';
  }
  return erro;
}

/** Sobe o arquivo direto no bucket e só então grava a linha do anexo. */
export async function enviarAnexoChamado(
  chamadoId: number,
  origem: AnexoOrigem,
  file: File,
  topicoId?: number,
): Promise<{ ok: true; anexoId?: number } | { ok: false; error: string }> {
  if (!file || file.size === 0) return { ok: false, error: 'Selecione um arquivo.' };

  const path = caminhoAnexo(chamadoId, origem, file.name, topicoId);
  const supabase = createClient();
  const { error: uploadErr } = await supabase.storage.from(BUCKET).upload(path, file, {
    contentType: file.type || undefined,
    upsert: false,
  });
  if (uploadErr) return { ok: false, error: mensagemUpload(uploadErr.message) };

  try {
    const res = await registrarAnexoChamado({
      chamadoId,
      origem,
      topicoId,
      storagePath: path,
      nomeOriginal: file.name,
      tipo: file.type || null,
    });
    if (!res.ok) {
      await supabase.storage.from(BUCKET).remove([path]);
      return { ok: false, error: res.error };
    }
    return res;
  } catch (erro) {
    await supabase.storage.from(BUCKET).remove([path]);
    const mensagem = erro instanceof Error ? erro.message : 'Não foi possível registrar o anexo.';
    return { ok: false, error: mensagemUpload(mensagem) };
  }
}
