-- 701: valor em reais da compra parcial do terreno.
-- Aparece em Dados do Negócio, depois de % Compra Parcial Terreno.
-- Idempotente.

ALTER TABLE public.processo_step_one
  ADD COLUMN IF NOT EXISTS valor_compra_parcial text;

COMMENT ON COLUMN public.processo_step_one.valor_compra_parcial IS 'Valor em reais da compra parcial do terreno.';

NOTIFY pgrst, 'reload schema';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('701', 'processo_valor_compra_parcial')
ON CONFLICT (version) DO NOTHING;
