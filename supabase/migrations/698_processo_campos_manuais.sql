-- 698: cada campo novo de Dados do Negócio pode ser manual.
-- Desmarcado: a apresentação usa a leitura automática.
-- Marcado: a apresentação usa o valor digitado.
-- Idempotente.

ALTER TABLE public.processo_step_one
  ADD COLUMN IF NOT EXISTS topografia_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recuo_frontal_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recuo_fundo_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS recuo_lateral_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS casa_suites_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS casa_banheiros_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS casa_vagas_cobertas_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS casa_area_m2_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mercado_compat_alta_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mercado_compat_media_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mercado_compat_baixa_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mercado_preco_medio_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS mercado_valor_m2_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pos_melhores_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pos_similares_manual boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pos_superiores_manual boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.processo_step_one.topografia_manual IS 'Quando verdadeiro, o book usa a topografia digitada.';
COMMENT ON COLUMN public.processo_step_one.recuo_frontal_manual IS 'Quando verdadeiro, o book usa o recuo frontal digitado.';
COMMENT ON COLUMN public.processo_step_one.recuo_fundo_manual IS 'Quando verdadeiro, o book usa o recuo de fundo digitado.';
COMMENT ON COLUMN public.processo_step_one.recuo_lateral_manual IS 'Quando verdadeiro, o book usa o recuo lateral digitado.';
COMMENT ON COLUMN public.processo_step_one.casa_suites_manual IS 'Quando verdadeiro, o book usa as suítes digitadas.';
COMMENT ON COLUMN public.processo_step_one.casa_banheiros_manual IS 'Quando verdadeiro, o book usa os banheiros digitados.';
COMMENT ON COLUMN public.processo_step_one.casa_vagas_cobertas_manual IS 'Quando verdadeiro, o book usa as vagas digitadas.';
COMMENT ON COLUMN public.processo_step_one.casa_area_m2_manual IS 'Quando verdadeiro, o book usa a área construída digitada.';
COMMENT ON COLUMN public.processo_step_one.mercado_compat_alta_manual IS 'Quando verdadeiro, o book usa a compatibilidade alta digitada.';
COMMENT ON COLUMN public.processo_step_one.mercado_compat_media_manual IS 'Quando verdadeiro, o book usa a compatibilidade média digitada.';
COMMENT ON COLUMN public.processo_step_one.mercado_compat_baixa_manual IS 'Quando verdadeiro, o book usa a compatibilidade baixa digitada.';
COMMENT ON COLUMN public.processo_step_one.mercado_preco_medio_manual IS 'Quando verdadeiro, o book usa o preço médio digitado.';
COMMENT ON COLUMN public.processo_step_one.mercado_valor_m2_manual IS 'Quando verdadeiro, o book usa o valor médio do m² digitado.';
COMMENT ON COLUMN public.processo_step_one.pos_melhores_manual IS 'Quando verdadeiro, o book usa as avaliações melhores digitadas.';
COMMENT ON COLUMN public.processo_step_one.pos_similares_manual IS 'Quando verdadeiro, o book usa as avaliações similares digitadas.';
COMMENT ON COLUMN public.processo_step_one.pos_superiores_manual IS 'Quando verdadeiro, o book usa os concorrentes superiores digitados.';

NOTIFY pgrst, 'reload schema';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('698', 'processo_campos_manuais')
ON CONFLICT (version) DO NOTHING;
