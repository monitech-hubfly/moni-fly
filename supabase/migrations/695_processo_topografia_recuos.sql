-- 695: topografia e recuos do lote em Dados do Negócio (processo_step_one).
-- Segunda fonte da ficha do lote no Livro do Empreendimento.
-- Idempotente.

ALTER TABLE public.processo_step_one
  ADD COLUMN IF NOT EXISTS topografia text,
  ADD COLUMN IF NOT EXISTS recuo_frontal_m numeric(8,2),
  ADD COLUMN IF NOT EXISTS recuo_fundo_m numeric(8,2),
  ADD COLUMN IF NOT EXISTS recuo_lateral_m numeric(8,2);

ALTER TABLE public.processo_step_one
  DROP CONSTRAINT IF EXISTS processo_step_one_topografia_check;

ALTER TABLE public.processo_step_one
  ADD CONSTRAINT processo_step_one_topografia_check
  CHECK (topografia IS NULL OR topografia IN ('Aclive', 'Declive', 'Plano'));

COMMENT ON COLUMN public.processo_step_one.topografia IS
  'Aclive, Declive ou Plano. Segunda fonte da ficha do lote.';
COMMENT ON COLUMN public.processo_step_one.recuo_frontal_m IS
  'Recuo de frente do lote, em metros.';
COMMENT ON COLUMN public.processo_step_one.recuo_fundo_m IS
  'Recuo de fundo do lote, em metros.';
COMMENT ON COLUMN public.processo_step_one.recuo_lateral_m IS
  'Recuo lateral do lote, em metros, igual nos dois lados.';

NOTIFY pgrst, 'reload schema';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('695', 'processo_topografia_recuos')
ON CONFLICT (version) DO NOTHING;
