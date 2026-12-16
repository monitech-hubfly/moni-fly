-- 696: ficha técnica e análise de mercado em Dados do Negócio.
-- Segunda fonte da folha de especificações do Livro do Empreendimento.
-- Idempotente.

ALTER TABLE public.processo_step_one
  ADD COLUMN IF NOT EXISTS casa_suites integer,
  ADD COLUMN IF NOT EXISTS casa_banheiros integer,
  ADD COLUMN IF NOT EXISTS casa_vagas_cobertas integer,
  ADD COLUMN IF NOT EXISTS casa_area_m2 numeric(10,2),
  ADD COLUMN IF NOT EXISTS mercado_compat_alta integer,
  ADD COLUMN IF NOT EXISTS mercado_compat_media integer,
  ADD COLUMN IF NOT EXISTS mercado_compat_baixa integer,
  ADD COLUMN IF NOT EXISTS mercado_preco_medio numeric(14,2),
  ADD COLUMN IF NOT EXISTS mercado_valor_m2 numeric(14,2);

ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_casa_suites_check;
ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_casa_banheiros_check;
ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_casa_vagas_check;
ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_casa_area_check;
ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_compat_alta_check;
ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_compat_media_check;
ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_compat_baixa_check;
ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_preco_medio_check;
ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_valor_m2_check;

ALTER TABLE public.processo_step_one
  ADD CONSTRAINT processo_step_one_casa_suites_check CHECK (casa_suites IS NULL OR casa_suites >= 0),
  ADD CONSTRAINT processo_step_one_casa_banheiros_check CHECK (casa_banheiros IS NULL OR casa_banheiros >= 0),
  ADD CONSTRAINT processo_step_one_casa_vagas_check CHECK (casa_vagas_cobertas IS NULL OR casa_vagas_cobertas >= 0),
  ADD CONSTRAINT processo_step_one_casa_area_check CHECK (casa_area_m2 IS NULL OR casa_area_m2 >= 0),
  ADD CONSTRAINT processo_step_one_compat_alta_check CHECK (mercado_compat_alta IS NULL OR mercado_compat_alta >= 0),
  ADD CONSTRAINT processo_step_one_compat_media_check CHECK (mercado_compat_media IS NULL OR mercado_compat_media >= 0),
  ADD CONSTRAINT processo_step_one_compat_baixa_check CHECK (mercado_compat_baixa IS NULL OR mercado_compat_baixa >= 0),
  ADD CONSTRAINT processo_step_one_preco_medio_check CHECK (mercado_preco_medio IS NULL OR mercado_preco_medio >= 0),
  ADD CONSTRAINT processo_step_one_valor_m2_check CHECK (mercado_valor_m2 IS NULL OR mercado_valor_m2 >= 0);

COMMENT ON COLUMN public.processo_step_one.casa_suites IS 'Suítes da ficha técnica. Segunda fonte do livro.';
COMMENT ON COLUMN public.processo_step_one.casa_banheiros IS 'Banheiros da ficha técnica. Segunda fonte do livro.';
COMMENT ON COLUMN public.processo_step_one.casa_vagas_cobertas IS 'Vagas cobertas da ficha técnica. Segunda fonte do livro.';
COMMENT ON COLUMN public.processo_step_one.casa_area_m2 IS 'Área construída, em m². Segunda fonte do livro.';
COMMENT ON COLUMN public.processo_step_one.mercado_compat_alta IS 'Imóveis de alta compatibilidade. Segunda fonte da análise de mercado.';
COMMENT ON COLUMN public.processo_step_one.mercado_compat_media IS 'Imóveis de média compatibilidade. Segunda fonte da análise de mercado.';
COMMENT ON COLUMN public.processo_step_one.mercado_compat_baixa IS 'Imóveis de baixa compatibilidade. Segunda fonte da análise de mercado.';
COMMENT ON COLUMN public.processo_step_one.mercado_preco_medio IS 'Preço médio do estoque. Segunda fonte da análise de mercado.';
COMMENT ON COLUMN public.processo_step_one.mercado_valor_m2 IS 'Valor médio do m². Segunda fonte da análise de mercado.';

NOTIFY pgrst, 'reload schema';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('696', 'processo_ficha_tecnica_mercado')
ON CONFLICT (version) DO NOTHING;
