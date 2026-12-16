-- 694: Funil Acoplamento — fase Capa da Casa logo após Alterações do Acoplamento.
-- Aprovado e Paralisados avançam uma posição. Cards não são movidos.
-- Idempotente.

DO $$
DECLARE
  v_kanban uuid := '15847602-231d-4937-a06f-82027eb87ef3'::uuid;
BEGIN
  IF NOT EXISTS (SELECT 1 FROM public.kanbans WHERE id = v_kanban) THEN
    SELECT id INTO v_kanban
    FROM public.kanbans
    WHERE nome = 'Funil Acoplamento'
    ORDER BY id
    LIMIT 1;
  END IF;

  IF v_kanban IS NULL THEN
    RAISE NOTICE '694: Funil Acoplamento não encontrado; pulando.';
    RETURN;
  END IF;

  INSERT INTO public.kanban_fases (
    id, kanban_id, nome, slug, ordem, sla_dias, sla_tipo, fase_conversao, ativo, materiais
  )
  SELECT
    'a7c3e9d1-4b20-4f86-9a31-6e2d8c1b5f04'::uuid,
    v_kanban,
    'Capa da Casa',
    'capa_da_casa',
    10,
    1,
    'uteis',
    false,
    true,
    '[]'::jsonb
  WHERE NOT EXISTS (
    SELECT 1
    FROM public.kanban_fases f
    WHERE f.kanban_id = v_kanban
      AND (f.slug = 'capa_da_casa' OR f.nome = 'Capa da Casa')
  );

  UPDATE public.kanban_fases
  SET
    nome = 'Capa da Casa',
    slug = 'capa_da_casa',
    ordem = 10,
    sla_dias = 1,
    sla_tipo = 'uteis',
    fase_conversao = false,
    ativo = true
  WHERE kanban_id = v_kanban
    AND (slug = 'capa_da_casa' OR nome = 'Capa da Casa');

  UPDATE public.kanban_fases
  SET ordem = 11
  WHERE kanban_id = v_kanban
    AND slug = 'acoplamento_aprovado';

  UPDATE public.kanban_fases
  SET ordem = 12
  WHERE kanban_id = v_kanban
    AND slug = 'acoplamento_reprovado';

  INSERT INTO public.kanban_fase_checklist_itens (
    fase_id, ordem, label, tipo, obrigatorio, visivel_candidato, campo_slug, config_json
  )
  SELECT
    dest.id,
    i.ordem,
    i.label,
    i.tipo,
    i.obrigatorio,
    i.visivel_candidato,
    i.campo_slug,
    i.config_json
  FROM public.kanban_fases dest
  JOIN public.kanban_fases src
    ON src.kanban_id = dest.kanban_id
   AND src.slug = 'alteracoes_acoplamento'
  JOIN public.kanban_fase_checklist_itens i
    ON i.fase_id = src.id
   AND i.ordem <= 0
   AND i.campo_slug IS NOT NULL
  WHERE dest.kanban_id = v_kanban
    AND dest.slug = 'capa_da_casa'
    AND NOT EXISTS (
      SELECT 1
      FROM public.kanban_fase_checklist_itens x
      WHERE x.fase_id = dest.id
        AND x.campo_slug = i.campo_slug
    );
END $$;

NOTIFY pgrst, 'reload schema';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('694', 'acoplamento_fase_capa_da_casa')
ON CONFLICT (version) DO NOTHING;
