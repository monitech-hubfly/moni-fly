-- 696: Funil Modelo Virtual — recoloca o item oculto responsavel_fase nas fases 1–9.
-- Kanban: 92d0033b-fd8c-432d-a089-e78c41a7cf48
-- A 695 apagou o item. Formato copiado do insert real da 674 (IMOB/Showroom):
--   ordem 0, label «Responsável do card», tipo usuario, obrigatorio false,
--   visivel_candidato false, campo_slug responsavel_fase, config_json oculto_ui.
-- Não grava resposta em card nenhum. Não altera mv_concluido.
-- Idempotente: só insere na fase que ainda não tem o campo_slug.

DO $mig$
DECLARE
  v_kanban uuid := '92d0033b-fd8c-432d-a089-e78c41a7cf48';
  v_slugs text[] := ARRAY[
    'mv_modelagem_casa',
    'mv_modelagem_infra',
    'mv_aguardar_boss',
    'mv_compat_estrutura',
    'mv_compat_infra',
    'mv_doc_fase1',
    'mv_doc_fase2',
    'mv_doc_fase3',
    'mv_doc_fase4'
  ];
  v_fases int;
BEGIN
  SELECT COUNT(*)::int INTO v_fases
  FROM public.kanban_fases
  WHERE kanban_id = v_kanban
    AND slug = ANY (v_slugs);

  IF v_fases <> 9 THEN
    RAISE EXCEPTION
      'Funil Modelo Virtual não tem as 9 fases esperadas (encontrei %). Migration 696 abortada sem alterações.',
      v_fases;
  END IF;

  INSERT INTO public.kanban_fase_checklist_itens (
    fase_id, ordem, label, tipo, obrigatorio, visivel_candidato, campo_slug, config_json
  )
  SELECT
    f.id,
    0,
    'Responsável do card',
    'usuario',
    false,
    false,
    'responsavel_fase',
    '{"oculto_ui": true}'::jsonb
  FROM public.kanban_fases f
  WHERE f.kanban_id = v_kanban
    AND f.slug = ANY (v_slugs)
    AND NOT EXISTS (
      SELECT 1
      FROM public.kanban_fase_checklist_itens i
      WHERE i.fase_id = f.id
        AND i.campo_slug = 'responsavel_fase'
    );

  IF EXISTS (
    SELECT 1
    FROM public.kanban_fases f
    LEFT JOIN public.kanban_fase_checklist_itens i
      ON i.fase_id = f.id
     AND i.campo_slug = 'responsavel_fase'
    WHERE f.kanban_id = v_kanban
      AND f.slug = ANY (v_slugs)
    GROUP BY f.id
    HAVING COUNT(i.id)::int <> 1
  ) THEN
    RAISE EXCEPTION
      'Cada fase 1–9 do Funil Modelo Virtual precisa de exatamente 1 item responsavel_fase. Migration 696 abortada.';
  END IF;
END
$mig$;

NOTIFY pgrst, 'reload schema';
