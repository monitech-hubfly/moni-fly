-- 697: avaliações do posicionamento competitivo em Dados do Negócio.
-- Segunda fonte da folha "A alternativa ideal".
-- Idempotente.

ALTER TABLE public.processo_step_one
  ADD COLUMN IF NOT EXISTS pos_melhores integer,
  ADD COLUMN IF NOT EXISTS pos_similares integer,
  ADD COLUMN IF NOT EXISTS pos_superiores integer;

ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_pos_melhores_check;
ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_pos_similares_check;
ALTER TABLE public.processo_step_one DROP CONSTRAINT IF EXISTS processo_step_one_pos_superiores_check;

ALTER TABLE public.processo_step_one
  ADD CONSTRAINT processo_step_one_pos_melhores_check CHECK (pos_melhores IS NULL OR pos_melhores >= 0),
  ADD CONSTRAINT processo_step_one_pos_similares_check CHECK (pos_similares IS NULL OR pos_similares >= 0),
  ADD CONSTRAINT processo_step_one_pos_superiores_check CHECK (pos_superiores IS NULL OR pos_superiores >= 0);

COMMENT ON COLUMN public.processo_step_one.pos_melhores IS 'Avaliações melhores. Segunda fonte do posicionamento.';
COMMENT ON COLUMN public.processo_step_one.pos_similares IS 'Avaliações similares. Segunda fonte do posicionamento.';
COMMENT ON COLUMN public.processo_step_one.pos_superiores IS 'Concorrentes superiores. Segunda fonte do posicionamento.';

NOTIFY pgrst, 'reload schema';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('697', 'processo_posicionamento')
ON CONFLICT (version) DO NOTHING;
