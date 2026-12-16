-- 699: faixas de lote do book no cadastro de condomínios.
-- Desmarcado: a apresentação lê o comitê.
-- Marcado: a apresentação usa metragem e valor digitados.
-- Idempotente.

ALTER TABLE public.condominios
  ADD COLUMN IF NOT EXISTS faixa_medios_area text,
  ADD COLUMN IF NOT EXISTS faixa_medios_preco text,
  ADD COLUMN IF NOT EXISTS faixa_grandes_area text,
  ADD COLUMN IF NOT EXISTS faixa_grandes_preco text,
  ADD COLUMN IF NOT EXISTS faixa_extra_area text,
  ADD COLUMN IF NOT EXISTS faixa_extra_preco text,
  ADD COLUMN IF NOT EXISTS faixas_lote_manual boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.condominios.faixa_medios_area IS 'Metragem da faixa Médios no book.';
COMMENT ON COLUMN public.condominios.faixa_medios_preco IS 'Valor de referência da faixa Médios no book.';
COMMENT ON COLUMN public.condominios.faixa_grandes_area IS 'Metragem da faixa Grandes no book.';
COMMENT ON COLUMN public.condominios.faixa_grandes_preco IS 'Valor de referência da faixa Grandes no book.';
COMMENT ON COLUMN public.condominios.faixa_extra_area IS 'Metragem da faixa Extra grandes no book.';
COMMENT ON COLUMN public.condominios.faixa_extra_preco IS 'Valor de referência da faixa Extra grandes no book.';
COMMENT ON COLUMN public.condominios.faixas_lote_manual IS 'Quando verdadeiro, o book usa as faixas digitadas.';

NOTIFY pgrst, 'reload schema';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('699', 'condominios_faixas_lote')
ON CONFLICT (version) DO NOTHING;
