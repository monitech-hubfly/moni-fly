-- 700: cenários de venda editáveis só no Book do Empreendimento.
-- Desmarcado: a apresentação lê a planilha do BCA.
-- Marcado: a apresentação usa os valores digitados.
-- Idempotente.

ALTER TABLE public.processo_step_one
  ADD COLUMN IF NOT EXISTS cen_venda_planta text,
  ADD COLUMN IF NOT EXISTS cen_venda_target text,
  ADD COLUMN IF NOT EXISTS cen_venda_liquidacao text,
  ADD COLUMN IF NOT EXISTS cen_metro_planta text,
  ADD COLUMN IF NOT EXISTS cen_metro_target text,
  ADD COLUMN IF NOT EXISTS cen_metro_liquidacao text,
  ADD COLUMN IF NOT EXISTS cen_mes_planta text,
  ADD COLUMN IF NOT EXISTS cen_mes_target text,
  ADD COLUMN IF NOT EXISTS cen_mes_liquidacao text,
  ADD COLUMN IF NOT EXISTS cenarios_manual boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.processo_step_one.cenarios_manual IS 'Quando verdadeiro, o book usa os cenários digitados.';

NOTIFY pgrst, 'reload schema';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('700', 'processo_cenarios_livro')
ON CONFLICT (version) DO NOTHING;
