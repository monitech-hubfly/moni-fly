-- 704: Motor do Kanban — acréscimos genéricos pedidos para o Funil Permuteiro (servem a todos os funis).
-- Só ADICIONA colunas e um gatilho novo. Não altera função, gatilho, policy nem dado existente.
--   kanban_cards:         perdido_em, perdido_por, fase_perda_id (última perda; mantidos ao reativar)
--   kanban_motivos_perda: kanban_id (NULL = motivo global, como hoje)
--   kanban_fases:         is_ganho (default false; nenhuma fase existente muda)
--   gatilho de ganho:     entrar em fase is_ganho grava resultado = 'ganho'; sair dela desfaz.
--                         Enquanto nenhuma fase tiver is_ganho = true, não muda nada.
--   gatilho de perda:     ao marcar resultado = 'perda', preenche perdido_em, perdido_por e fase_perda_id.
--                         Só escreve nessas três colunas novas.
-- Idempotente.

ALTER TABLE public.kanban_cards
  ADD COLUMN IF NOT EXISTS perdido_em timestamptz,
  ADD COLUMN IF NOT EXISTS perdido_por uuid,
  ADD COLUMN IF NOT EXISTS fase_perda_id uuid;

COMMENT ON COLUMN public.kanban_cards.perdido_em IS 'Data/hora da última perda. Mantida ao reativar; só muda numa nova perda.';
COMMENT ON COLUMN public.kanban_cards.perdido_por IS 'Usuário que registrou a última perda.';
COMMENT ON COLUMN public.kanban_cards.fase_perda_id IS 'Fase em que o card estava na última perda.';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'kanban_cards_perdido_por_fkey' AND conrelid = 'public.kanban_cards'::regclass
  ) THEN
    ALTER TABLE public.kanban_cards
      ADD CONSTRAINT kanban_cards_perdido_por_fkey
      FOREIGN KEY (perdido_por) REFERENCES auth.users(id) ON DELETE SET NULL;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'kanban_cards_fase_perda_id_fkey' AND conrelid = 'public.kanban_cards'::regclass
  ) THEN
    ALTER TABLE public.kanban_cards
      ADD CONSTRAINT kanban_cards_fase_perda_id_fkey
      FOREIGN KEY (fase_perda_id) REFERENCES public.kanban_fases(id) ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE public.kanban_motivos_perda
  ADD COLUMN IF NOT EXISTS kanban_id uuid;

COMMENT ON COLUMN public.kanban_motivos_perda.kanban_id IS
  'NULL = motivo global. Preenchido = motivo só daquele funil. Funil com motivos próprios mostra só os dele.';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'kanban_motivos_perda_kanban_id_fkey' AND conrelid = 'public.kanban_motivos_perda'::regclass
  ) THEN
    ALTER TABLE public.kanban_motivos_perda
      ADD CONSTRAINT kanban_motivos_perda_kanban_id_fkey
      FOREIGN KEY (kanban_id) REFERENCES public.kanbans(id) ON DELETE CASCADE;
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_kanban_motivos_perda_kanban_id
  ON public.kanban_motivos_perda (kanban_id);

ALTER TABLE public.kanban_fases
  ADD COLUMN IF NOT EXISTS is_ganho boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.kanban_fases.is_ganho IS
  'Fase de ganho: entrar nela grava kanban_cards.resultado = ''ganho''; sair dela desfaz.';

-- Ganho automático pela fase. Nunca bloqueia a troca de fase: qualquer erro vira aviso.
CREATE OR REPLACE FUNCTION public.fn_kanban_cards_fase_ganho()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_nova_ganho boolean;
  v_nova_nome text;
  v_antiga_ganho boolean;
BEGIN
  IF NEW.fase_id IS NOT DISTINCT FROM OLD.fase_id THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(f.is_ganho, false), f.nome
    INTO v_nova_ganho, v_nova_nome
  FROM public.kanban_fases f
  WHERE f.id = NEW.fase_id;

  SELECT COALESCE(f.is_ganho, false)
    INTO v_antiga_ganho
  FROM public.kanban_fases f
  WHERE f.id = OLD.fase_id;

  IF COALESCE(v_nova_ganho, false) THEN
    IF NEW.resultado IS NULL THEN
      NEW.resultado := 'ganho';
      NEW.justificativa_ganho := COALESCE(
        NULLIF(trim(NEW.justificativa_ganho), ''),
        NULLIF(trim(regexp_replace(COALESCE(v_nova_nome, ''), '\s*\(ganho\)\s*$', '', 'i')), ''),
        'Ganho'
      );
    END IF;
  ELSIF COALESCE(v_antiga_ganho, false) AND NEW.resultado = 'ganho' THEN
    NEW.resultado := NULL;
    NEW.justificativa_ganho := NULL;
  END IF;

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'fn_kanban_cards_fase_ganho: erro ignorado — %', SQLERRM;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_kanban_cards_fase_ganho() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_kanban_cards_fase_ganho ON public.kanban_cards;
CREATE TRIGGER trg_kanban_cards_fase_ganho
  BEFORE UPDATE OF fase_id ON public.kanban_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_kanban_cards_fase_ganho();

-- Perda: grava sozinho quando, quem e em que fase. Vale para a tela, a API e mudança direta no banco,
-- sem depender do código do app. Ao reativar, os três campos ficam como estão (última perda).
CREATE OR REPLACE FUNCTION public.fn_kanban_cards_perda_registro()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF NEW.resultado = 'perda' AND OLD.resultado IS DISTINCT FROM 'perda' THEN
    NEW.perdido_em := now();
    NEW.fase_perda_id := NEW.fase_id;
    NEW.perdido_por := COALESCE(public.fn_kanban_historico_actor_id(), NEW.perdido_por);
  END IF;
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'fn_kanban_cards_perda_registro: erro ignorado — %', SQLERRM;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.fn_kanban_cards_perda_registro() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_kanban_cards_perda_registro ON public.kanban_cards;
CREATE TRIGGER trg_kanban_cards_perda_registro
  BEFORE UPDATE OF resultado ON public.kanban_cards
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_kanban_cards_perda_registro();

NOTIFY pgrst, 'reload schema';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('704', 'kanban_perda_por_funil_fase_ganho')
ON CONFLICT (version) DO NOTHING;
