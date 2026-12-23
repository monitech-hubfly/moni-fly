-- 705: Funil Permuteiro – Terrenos (IMOB, Vinícius Melo).
-- Cria: o funil com 10 fases e 12 motivos de perda próprios; tabelas municipios, permuteiro_condominios,
-- permuteiro_lotes (1:1 com o card), permuteiro_lote_franqueados e permuteiro_api_log; funções, gatilhos,
-- RLS e visões vw_permuteiro_*.
-- Depende da 704 (kanban_motivos_perda.kanban_id, kanban_fases.is_ganho, kanban_cards.perdido_*).
-- Em tabelas que já existem, só acrescenta um gatilho em kanban_cards, restrito aos cards deste funil.
-- Franqueado não vê nada deste funil. Idempotente.

-- ---------------------------------------------------------------------------
-- 1. Funil, fases e motivos de perda
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_kanban uuid := 'd2f6a9c4-3e17-4b85-9a60-7c1e5f8b2d43'::uuid;
  v_nome text := 'Funil Permuteiro – Terrenos';
BEGIN
  INSERT INTO public.kanbans (id, nome, descricao, ativo)
  SELECT v_kanban, v_nome,
    'IMOB — compra de terrenos para os franqueados: da indicação do lote até a opção assinada.',
    true
  WHERE NOT EXISTS (SELECT 1 FROM public.kanbans k WHERE k.id = v_kanban OR k.nome = v_nome);

  IF NOT EXISTS (SELECT 1 FROM public.kanbans WHERE id = v_kanban) THEN
    RAISE EXCEPTION '705: já existe um kanban chamado "%" com outro id. Migration abortada sem alterações.', v_nome;
  END IF;

  INSERT INTO public.kanban_fases (
    kanban_id, nome, slug, ordem, sla_dias, sla_tipo, fase_conversao, ativo, instrucoes, materiais, is_ganho
  )
  SELECT v_kanban, v.nome, v.slug, v.ordem, NULL, 'corridos', false, true, v.instrucoes, '[]'::jsonb, v.is_ganho
  FROM (
    VALUES
      (1, 'pmt_novas_indicacoes', 'Novas indicações', false,
        'Entra todo lote: indicação de franqueado, corretor ou prospecção da Casa Moní. Sai quando os campos obrigatórios estão preenchidos.'),
      (2, 'pmt_falta_informacao', 'Falta de informação', false,
        'Cobrar o dado que faltou de quem indicou. Completou: segue para Triagem.'),
      (3, 'pmt_triagem', 'Triagem', false,
        'Régua: dentro do polígono? Área na faixa? Preço até o teto? Tem matrícula? Não é "só à vista"? Aprovado: Primeiro contato. Reprovado: perdido. Quase dentro: perdido com motivo "Backup".'),
      (4, 'pmt_primeiro_contato', 'Primeiro contato', false,
        'Contato com corretor ou dono: disponibilidade, preço, documentação e apresentação do pagamento futuro. Sai quando aceita receber proposta.'),
      (5, 'pmt_proposta_enviada', 'Proposta enviada', false,
        'Modalidade, valor e prazo, por escrito. Sai com a resposta.'),
      (6, 'pmt_negociacao', 'Negociação', false,
        'Contrapropostas. Sai com acordo ou perda.'),
      (7, 'pmt_aceite_proposta', 'Aceite da proposta', false,
        'Pedir matrícula e certidões; montar a pasta. Sai com os documentos mínimos recebidos.'),
      (8, 'pmt_checkpoint_franqueado', 'Checkpoint com o franqueado', false,
        'O franqueado vê lote, proposta e número e decide. Aprova: Opção de compra e venda. Recusa: perdido.'),
      (9, 'pmt_opcao_compra_venda', 'Opção de compra e venda', false,
        'Solicitação ao jurídico (Sirene); o card espera aqui até a opção assinada.'),
      (10, 'pmt_opcao_assinada', 'Opção assinada (ganho)', true,
        'Fim do funil. Entrar nesta fase registra o ganho.')
  ) AS v(ordem, slug, nome, is_ganho, instrucoes)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.kanban_fases f WHERE f.kanban_id = v_kanban AND f.slug = v.slug
  );

  UPDATE public.kanban_fases
  SET is_ganho = (slug = 'pmt_opcao_assinada')
  WHERE kanban_id = v_kanban
    AND is_ganho IS DISTINCT FROM (slug = 'pmt_opcao_assinada');

  -- Responsável do card (campo oculto do checklist, mesmo padrão dos outros funis).
  INSERT INTO public.kanban_fase_checklist_itens (
    fase_id, ordem, label, tipo, obrigatorio, visivel_candidato, campo_slug, config_json
  )
  SELECT f.id, 0, 'Responsável do card', 'usuario', false, false, 'responsavel_fase', '{"oculto_ui": true}'::jsonb
  FROM public.kanban_fases f
  WHERE f.kanban_id = v_kanban
    AND NOT EXISTS (
      SELECT 1 FROM public.kanban_fase_checklist_itens i
      WHERE i.fase_id = f.id AND i.campo_slug = 'responsavel_fase'
    );

  INSERT INTO public.kanban_motivos_perda (descricao, ordem, ativo, kanban_id)
  SELECT v.descricao, v.ordem, true, v_kanban
  FROM (
    VALUES
      (1, 'Fora dos polígonos'),
      (2, 'Área fora da faixa'),
      (3, 'Preço acima do teto'),
      (4, 'Sem matrícula ou documentação'),
      (5, 'Dono só aceita à vista'),
      (6, 'Dono recusou a proposta'),
      (7, 'Indisponível'),
      (8, 'Negociação enrolada'),
      (9, 'Recusado pelos franqueados'),
      (10, 'Duplicado (já indicado por outro corretor)'),
      (11, 'Falta informação'),
      (12, 'Backup')
  ) AS v(ordem, descricao)
  WHERE NOT EXISTS (
    SELECT 1 FROM public.kanban_motivos_perda m
    WHERE m.kanban_id = v_kanban AND m.descricao = v.descricao
  );
END $$;

-- ---------------------------------------------------------------------------
-- 2. Funções utilitárias (sem acesso a dados)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.permuteiro_kanban_id()
RETURNS uuid
LANGUAGE sql
IMMUTABLE
AS $$ SELECT 'd2f6a9c4-3e17-4b85-9a60-7c1e5f8b2d43'::uuid $$;

-- Sem acento, minúsculo, sem espaços nem pontuação: "Entre Verdes" = "Entreverdes" = "entreverdes".
CREATE OR REPLACE FUNCTION public.permuteiro_norm(p_texto text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT regexp_replace(
    translate(
      lower(COALESCE(p_texto, '')),
      'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ',
      'aaaaaaeeeeiiiiooooouuuucnyy'
    ),
    '[^a-z0-9]', '', 'g'
  )
$$;

-- "Q-T L7" = "Quadra T Lote 7" = "t7".
CREATE OR REPLACE FUNCTION public.permuteiro_norm_quadra_lote(p_texto text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  v text;
  m text[];
BEGIN
  v := translate(
    lower(COALESCE(p_texto, '')),
    'áàâãäåéèêëíìîïóòôõöúùûüçñýÿ',
    'aaaaaaeeeeiiiiooooouuuucnyy'
  );
  v := regexp_replace(v, '\m(quadra|qd)\M', ' q ', 'g');
  v := regexp_replace(v, '\m(lote|lt)\M', ' l ', 'g');

  m := regexp_match(v, '^\W*q\W*([a-z0-9]+?)\W*l\W*([a-z0-9]+)\W*$');
  IF m IS NOT NULL THEN
    RETURN m[1] || m[2];
  END IF;
  m := regexp_match(v, '^\W*[ql]\W*([a-z0-9]+)\W*$');
  IF m IS NOT NULL THEN
    RETURN m[1];
  END IF;
  RETURN regexp_replace(v, '[^a-z0-9]', '', 'g');
END;
$$;

-- Número em pt-BR: 1010 -> "1.010"; 1010.5 -> "1.010,5".
CREATE OR REPLACE FUNCTION public.permuteiro_fmt_num(p_valor numeric)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT CASE
    WHEN s.v IS NULL THEN NULL
    ELSE
      replace(to_char(trunc(s.v), 'FM999,999,999,999,990'), ',', '.')
      || CASE
           WHEN s.v = trunc(s.v) THEN ''
           ELSE ',' || rtrim(substr(to_char(abs(s.v) - trunc(abs(s.v)), 'FM0.00'), 3), '0')
         END
  END
  FROM (SELECT round(p_valor, 2) AS v) s
$$;

-- Título do card: #<ID> – <Condomínio> – <Quadra/Lote> – <área> m² – R$ <valor>. Parte vazia é omitida.
CREATE OR REPLACE FUNCTION public.permuteiro_montar_titulo(
  p_id_terreno integer,
  p_condominio text,
  p_quadra_lote text,
  p_area_m2 numeric,
  p_valor numeric
)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT array_to_string(
    ARRAY[
      '#' || p_id_terreno::text,
      NULLIF(trim(COALESCE(p_condominio, '')), ''),
      NULLIF(trim(COALESCE(p_quadra_lote, '')), ''),
      CASE WHEN p_area_m2 IS NOT NULL THEN public.permuteiro_fmt_num(p_area_m2) || ' m²' END,
      CASE WHEN p_valor IS NOT NULL THEN 'R$ ' || public.permuteiro_fmt_num(p_valor) END
    ],
    ' – '
  )
$$;

-- Origem da mudança: 'api' (definida pela função da API), 'tela' (usuário logado) ou 'banco' (SQL direto).
CREATE OR REPLACE FUNCTION public.permuteiro_origem()
RETURNS text
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(
    NULLIF(trim(current_setting('app.origem', true)), ''),
    CASE WHEN auth.uid() IS NOT NULL THEN 'tela' ELSE 'banco' END
  )
$$;

-- Contexto do histórico (origem e usuário) válido só até o fim da transação.
-- As funções de negócio guardam o contexto anterior e o devolvem ao terminar.
CREATE OR REPLACE FUNCTION public.permuteiro_ctx_ler()
RETURNS text[]
LANGUAGE sql
STABLE
AS $$
  SELECT ARRAY[
    COALESCE(current_setting('app.origem', true), ''),
    COALESCE(current_setting('app.kanban_historico_user_id', true), ''),
    COALESCE(current_setting('app.user_id', true), '')
  ]
$$;

CREATE OR REPLACE FUNCTION public.permuteiro_ctx_definir(p_ctx text[])
RETURNS void
LANGUAGE sql
AS $$
  SELECT
    set_config('app.origem', COALESCE(p_ctx[1], ''), true),
    set_config('app.kanban_historico_user_id', COALESCE(p_ctx[2], ''), true),
    set_config('app.user_id', COALESCE(p_ctx[3], ''), true)
$$;

-- Time interno (mesmos papéis que enxergam os cards dos funis).
CREATE OR REPLACE FUNCTION public.permuteiro_is_staff()
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p
    WHERE p.id = auth.uid()
      AND p.role IN ('admin', 'team', 'consultor', 'supervisor')
  )
$$;

-- ---------------------------------------------------------------------------
-- 3. Tabelas
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.municipios (
  codigo_ibge integer PRIMARY KEY,
  nome        text NOT NULL,
  uf          char(2) NOT NULL,
  nome_uf     text NOT NULL UNIQUE,
  nome_busca  text GENERATED ALWAYS AS (public.permuteiro_norm(nome)) STORED
);

COMMENT ON TABLE public.municipios IS
  'Municípios do Brasil (IBGE). nome_uf = "Campinas, SP": valor exibido na tela e aceito na API.';

CREATE INDEX IF NOT EXISTS idx_municipios_uf_busca ON public.municipios (uf, nome_busca);

CREATE TABLE IF NOT EXISTS public.permuteiro_condominios (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome        text NOT NULL,
  codigo_ibge integer NOT NULL REFERENCES public.municipios (codigo_ibge),
  nome_busca  text GENERATED ALWAYS AS (public.permuteiro_norm(nome)) STORED,
  poligono    jsonb,
  criado_em   timestamptz NOT NULL DEFAULT now(),
  criado_por  uuid REFERENCES auth.users (id) ON DELETE SET NULL,
  CONSTRAINT permuteiro_condominios_nome_busca_chk CHECK (public.permuteiro_norm(nome) <> ''),
  CONSTRAINT permuteiro_condominios_cidade_nome_uk UNIQUE (codigo_ibge, nome_busca)
);

COMMENT ON TABLE public.permuteiro_condominios IS
  'Condomínios do Funil Permuteiro. Nome único por cidade (comparação sem acento, espaço e pontuação).';
COMMENT ON COLUMN public.permuteiro_condominios.poligono IS
  'Contorno do condomínio em GeoJSON (Polygon ou MultiPolygon). Opcional.';

CREATE SEQUENCE IF NOT EXISTS public.permuteiro_id_terreno_seq START WITH 1;

CREATE TABLE IF NOT EXISTS public.permuteiro_lotes (
  card_id               uuid PRIMARY KEY REFERENCES public.kanban_cards (id) ON DELETE CASCADE,
  id_terreno            integer NOT NULL UNIQUE,
  id_grupo              integer NOT NULL,
  uf                    char(2),
  codigo_ibge           integer REFERENCES public.municipios (codigo_ibge),
  condominio_id         uuid REFERENCES public.permuteiro_condominios (id),
  quadra_lote           text,
  lat                   numeric(9, 6) NOT NULL,
  lng                   numeric(9, 6) NOT NULL,
  area_m2               numeric(12, 2),
  valor_pedido          numeric(14, 2),
  observacoes           text,
  drive_url             text,
  canal                 text,
  pipedrive_org_id      integer,
  pipedrive_org_nome    text,
  pipedrive_person_id   integer,
  pipedrive_person_nome text,
  feedback_corretor_em  date,
  id_origem             text,
  origem                text NOT NULL DEFAULT 'tela',
  criado_em             timestamptz NOT NULL DEFAULT now(),
  atualizado_em         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT permuteiro_lotes_canal_chk CHECK (
    canal IS NULL OR canal IN ('franqueado', 'corretor_imobiliaria', 'prospeccao_moni', 'direto_dono')
  ),
  CONSTRAINT permuteiro_lotes_origem_chk CHECK (origem IN ('tela', 'api')),
  CONSTRAINT permuteiro_lotes_lat_chk CHECK (lat BETWEEN -90 AND 90),
  CONSTRAINT permuteiro_lotes_lng_chk CHECK (lng BETWEEN -180 AND 180)
);

COMMENT ON TABLE public.permuteiro_lotes IS
  'Dados do terreno do Funil Permuteiro, 1:1 com kanban_cards. No banco só lat/lng são obrigatórios; os demais obrigatórios são regra de avanço de fase.';
COMMENT ON COLUMN public.permuteiro_lotes.id_grupo IS
  'Igual ao id_terreno quando o lote é novo; id do primeiro terreno (raiz) quando é o mesmo lote indicado de novo. Sem FK de propósito.';

CREATE UNIQUE INDEX IF NOT EXISTS permuteiro_lotes_id_origem_uk
  ON public.permuteiro_lotes (id_origem) WHERE id_origem IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_permuteiro_lotes_id_grupo ON public.permuteiro_lotes (id_grupo);
CREATE INDEX IF NOT EXISTS idx_permuteiro_lotes_condominio ON public.permuteiro_lotes (condominio_id);
CREATE INDEX IF NOT EXISTS idx_permuteiro_lotes_lat_lng ON public.permuteiro_lotes (lat, lng);

CREATE TABLE IF NOT EXISTS public.permuteiro_lote_franqueados (
  card_id            uuid NOT NULL REFERENCES public.permuteiro_lotes (card_id) ON DELETE CASCADE,
  rede_franqueado_id uuid NOT NULL REFERENCES public.rede_franqueados (id) ON DELETE CASCADE,
  criado_em          timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (card_id, rede_franqueado_id)
);

CREATE INDEX IF NOT EXISTS idx_permuteiro_lote_franqueados_rede
  ON public.permuteiro_lote_franqueados (rede_franqueado_id);

-- Registro de cada chamada da API (data, endpoint, resultado). Também é a base do limite por minuto.
CREATE TABLE IF NOT EXISTS public.permuteiro_api_log (
  id         bigserial PRIMARY KEY,
  criado_em  timestamptz NOT NULL DEFAULT now(),
  metodo     text NOT NULL,
  endpoint   text NOT NULL,
  status     integer NOT NULL,
  id_terreno integer,
  id_origem  text,
  detalhe    jsonb
);

CREATE INDEX IF NOT EXISTS idx_permuteiro_api_log_criado_em ON public.permuteiro_api_log (criado_em DESC);

-- ---------------------------------------------------------------------------
-- 4. Gatilhos das tabelas do funil
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_permuteiro_lotes_antes()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.id_terreno := COALESCE(NEW.id_terreno, nextval('public.permuteiro_id_terreno_seq')::integer);
    NEW.id_grupo := COALESCE(NEW.id_grupo, NEW.id_terreno);
  ELSE
    NEW.card_id := OLD.card_id;
    NEW.id_terreno := OLD.id_terreno;
    NEW.criado_em := OLD.criado_em;
    NEW.atualizado_em := now();
  END IF;
  -- O estado acompanha a cidade escolhida.
  IF NEW.codigo_ibge IS NOT NULL THEN
    SELECT m.uf INTO NEW.uf FROM public.municipios m WHERE m.codigo_ibge = NEW.codigo_ibge;
  END IF;
  NEW.uf := upper(NEW.uf);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_permuteiro_lotes_antes ON public.permuteiro_lotes;
CREATE TRIGGER trg_permuteiro_lotes_antes
  BEFORE INSERT OR UPDATE ON public.permuteiro_lotes
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_permuteiro_lotes_antes();

-- Título do card recalculado quando muda condomínio, quadra/lote, área ou valor.
CREATE OR REPLACE FUNCTION public.fn_permuteiro_lotes_titulo()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cond text;
  v_titulo text;
BEGIN
  SELECT c.nome INTO v_cond FROM public.permuteiro_condominios c WHERE c.id = NEW.condominio_id;
  v_titulo := public.permuteiro_montar_titulo(NEW.id_terreno, v_cond, NEW.quadra_lote, NEW.area_m2, NEW.valor_pedido);

  UPDATE public.kanban_cards
  SET titulo = v_titulo
  WHERE id = NEW.card_id
    AND titulo IS DISTINCT FROM v_titulo;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_permuteiro_lotes_titulo ON public.permuteiro_lotes;
CREATE TRIGGER trg_permuteiro_lotes_titulo
  AFTER INSERT OR UPDATE OF condominio_id, quadra_lote, area_m2, valor_pedido ON public.permuteiro_lotes
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_permuteiro_lotes_titulo();

-- Nome de quem fez a mudança, para o histórico.
CREATE OR REPLACE FUNCTION public.permuteiro_hist_usuario_nome(p_usuario uuid, p_origem text)
RETURNS text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT CASE
    WHEN p_usuario IS NULL THEN NULL
    WHEN p_origem = 'api' THEN public.fn_resolve_usuario_nome(p_usuario) || ' (via API)'
    ELSE public.fn_resolve_usuario_nome(p_usuario)
  END
$$;

-- Criação do lote: completa o evento "card criado" com a origem (tela ou API).
CREATE OR REPLACE FUNCTION public.fn_permuteiro_lotes_criado_historico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_origem text := public.permuteiro_origem();
BEGIN
  UPDATE public.kanban_historico h
  SET
    detalhe = COALESCE(h.detalhe, '{}'::jsonb)
      || jsonb_build_object('origem', v_origem, 'id_terreno', NEW.id_terreno),
    usuario_nome = CASE
      WHEN v_origem = 'api' AND h.usuario_id IS NOT NULL
        THEN public.permuteiro_hist_usuario_nome(h.usuario_id, 'api')
      ELSE h.usuario_nome
    END
  WHERE h.card_id = NEW.card_id
    AND h.acao = 'card_criado';
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'fn_permuteiro_lotes_criado_historico: erro ignorado — %', SQLERRM;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_permuteiro_lotes_criado_historico ON public.permuteiro_lotes;
CREATE TRIGGER trg_permuteiro_lotes_criado_historico
  AFTER INSERT ON public.permuteiro_lotes
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_permuteiro_lotes_criado_historico();

-- Campo alterado no lote (qualquer coluna, menos as de controle) e ID do grupo definido.
CREATE OR REPLACE FUNCTION public.fn_permuteiro_lotes_historico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r record;
  v_campos jsonb := '[]'::jsonb;
  v_partes text[] := ARRAY[]::text[];
  v_rotulo text;
  v_ant text;
  v_novo text;
  v_actor uuid := public.fn_kanban_historico_actor_id();
  v_origem text := public.permuteiro_origem();
  v_so_grupo boolean := true;
  v_descricao text;
BEGIN
  FOR r IN
    SELECT o.key AS campo, o.value AS ant, n.value AS novo
    FROM jsonb_each(to_jsonb(OLD)) o
    JOIN jsonb_each(to_jsonb(NEW)) n USING (key)
    WHERE o.value IS DISTINCT FROM n.value
      AND o.key NOT IN ('card_id', 'id_terreno', 'criado_em', 'atualizado_em')
    ORDER BY o.key
  LOOP
    v_ant := r.ant #>> '{}';
    v_novo := r.novo #>> '{}';
    v_rotulo := CASE r.campo
      WHEN 'id_grupo' THEN 'ID do grupo'
      WHEN 'uf' THEN 'Estado'
      WHEN 'codigo_ibge' THEN 'Cidade'
      WHEN 'condominio_id' THEN 'Condomínio'
      WHEN 'quadra_lote' THEN 'Quadra/Lote'
      WHEN 'lat' THEN 'Latitude'
      WHEN 'lng' THEN 'Longitude'
      WHEN 'area_m2' THEN 'Área (m²)'
      WHEN 'valor_pedido' THEN 'Valor (R$)'
      WHEN 'observacoes' THEN 'Observações'
      WHEN 'drive_url' THEN 'Link da pasta no Drive'
      WHEN 'canal' THEN 'Canal de aquisição'
      WHEN 'pipedrive_org_id' THEN 'Imobiliária (ID Pipedrive)'
      WHEN 'pipedrive_org_nome' THEN 'Imobiliária'
      WHEN 'pipedrive_person_id' THEN 'Corretor (ID Pipedrive)'
      WHEN 'pipedrive_person_nome' THEN 'Corretor'
      WHEN 'feedback_corretor_em' THEN 'Feedback ao corretor'
      WHEN 'id_origem' THEN 'ID de origem'
      WHEN 'origem' THEN 'Origem'
      ELSE r.campo
    END;

    IF r.campo = 'codigo_ibge' THEN
      SELECT m.nome_uf INTO v_ant FROM public.municipios m WHERE m.codigo_ibge = OLD.codigo_ibge;
      SELECT m.nome_uf INTO v_novo FROM public.municipios m WHERE m.codigo_ibge = NEW.codigo_ibge;
    ELSIF r.campo = 'condominio_id' THEN
      SELECT c.nome INTO v_ant FROM public.permuteiro_condominios c WHERE c.id = OLD.condominio_id;
      SELECT c.nome INTO v_novo FROM public.permuteiro_condominios c WHERE c.id = NEW.condominio_id;
    ELSIF r.campo IN ('area_m2', 'valor_pedido') THEN
      v_ant := public.permuteiro_fmt_num(v_ant::numeric);
      v_novo := public.permuteiro_fmt_num(v_novo::numeric);
    END IF;

    IF r.campo <> 'id_grupo' THEN
      v_so_grupo := false;
    END IF;

    v_campos := v_campos || jsonb_build_array(jsonb_build_object(
      'campo', r.campo, 'rotulo', v_rotulo, 'valor_anterior', v_ant, 'valor_novo', v_novo
    ));
    v_partes := v_partes || (
      v_rotulo || ': "' || COALESCE(NULLIF(v_ant, ''), '—') || '" → "' || COALESCE(NULLIF(v_novo, ''), '—') || '"'
    );
  END LOOP;

  IF jsonb_array_length(v_campos) = 0 THEN
    RETURN NEW;
  END IF;

  v_descricao := CASE
    WHEN v_so_grupo AND NEW.id_grupo <> NEW.id_terreno
      THEN 'ID do grupo definido: duplicado de #' || NEW.id_grupo::text
    WHEN v_so_grupo
      THEN 'ID do grupo voltou a ser o do próprio terreno (#' || NEW.id_grupo::text || ')'
    ELSE array_to_string(v_partes, '; ')
  END;

  INSERT INTO public.kanban_historico (card_id, usuario_id, usuario_nome, acao, tipo, detalhe)
  VALUES (
    NEW.card_id,
    v_actor,
    public.permuteiro_hist_usuario_nome(v_actor, v_origem),
    'campo_alterado',
    'campo',
    jsonb_build_object(
      'descricao', v_descricao,
      'evento', CASE WHEN v_so_grupo THEN 'grupo_definido' ELSE 'campo_alterado' END,
      'origem', v_origem,
      'campos', v_campos
    )
  );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'fn_permuteiro_lotes_historico: erro ignorado — %', SQLERRM;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_permuteiro_lotes_historico ON public.permuteiro_lotes;
CREATE TRIGGER trg_permuteiro_lotes_historico
  AFTER UPDATE ON public.permuteiro_lotes
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_permuteiro_lotes_historico();

-- Inclusão e remoção de franqueado vinculado (a carga inicial, na criação do lote, não gera evento).
CREATE OR REPLACE FUNCTION public.fn_permuteiro_lote_franqueados_historico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_card uuid := COALESCE(NEW.card_id, OLD.card_id);
  v_rede uuid := COALESCE(NEW.rede_franqueado_id, OLD.rede_franqueado_id);
  v_actor uuid := public.fn_kanban_historico_actor_id();
  v_origem text := public.permuteiro_origem();
  v_rotulo text;
BEGIN
  -- Vínculos gravados junto com a criação do lote fazem parte do evento "card criado".
  IF COALESCE(current_setting('app.permuteiro_carga_inicial', true), '') = v_card::text THEN
    RETURN NULL;
  END IF;
  -- Lote sendo excluído junto com o card: não há mais onde registrar.
  IF NOT EXISTS (SELECT 1 FROM public.permuteiro_lotes l WHERE l.card_id = v_card) THEN
    RETURN NULL;
  END IF;

  SELECT concat_ws(' – ', NULLIF(trim(r.n_franquia), ''), NULLIF(trim(r.nome_completo), ''))
    INTO v_rotulo
  FROM public.rede_franqueados r
  WHERE r.id = v_rede;

  INSERT INTO public.kanban_historico (card_id, usuario_id, usuario_nome, acao, tipo, detalhe)
  VALUES (
    v_card,
    v_actor,
    public.permuteiro_hist_usuario_nome(v_actor, v_origem),
    'campo_alterado',
    'campo',
    jsonb_build_object(
      'descricao',
        CASE WHEN TG_OP = 'INSERT' THEN 'Franqueado vinculado: ' ELSE 'Franqueado desvinculado: ' END
        || COALESCE(NULLIF(v_rotulo, ''), v_rede::text),
      'evento', CASE WHEN TG_OP = 'INSERT' THEN 'franqueado_vinculado' ELSE 'franqueado_desvinculado' END,
      'origem', v_origem,
      'rede_franqueado_id', v_rede
    )
  );
  RETURN NULL;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'fn_permuteiro_lote_franqueados_historico: erro ignorado — %', SQLERRM;
    RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_permuteiro_lote_franqueados_historico ON public.permuteiro_lote_franqueados;
CREATE TRIGGER trg_permuteiro_lote_franqueados_historico
  AFTER INSERT OR DELETE ON public.permuteiro_lote_franqueados
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_permuteiro_lote_franqueados_historico();

-- ---------------------------------------------------------------------------
-- 5. Gatilho em kanban_cards, só para os cards deste funil: perda, reativação e ganho no histórico
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_permuteiro_cards_resultado_historico()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor uuid := public.fn_kanban_historico_actor_id();
  v_origem text := public.permuteiro_origem();
  v_motivo text;
  v_fase text;
  v_acao text := 'campo_alterado';
  v_tipo text := 'campo';
  v_evento text;
  v_descricao text;
BEGIN
  SELECT f.nome INTO v_fase FROM public.kanban_fases f WHERE f.id = NEW.fase_id;

  IF NEW.resultado = 'perda' THEN
    SELECT m.descricao INTO v_motivo FROM public.kanban_motivos_perda m WHERE m.id = NEW.motivo_perda_id;
    v_evento := 'perda';
    v_descricao := 'Perdido em ' || COALESCE(v_fase, '—')
      || ' — motivo: ' || COALESCE(v_motivo, '—')
      || COALESCE('. ' || NULLIF(trim(NEW.justificativa_perda), ''), '');
  ELSIF NEW.resultado = 'ganho' THEN
    v_evento := 'ganho';
    v_descricao := 'Ganho registrado'
      || COALESCE(': ' || NULLIF(trim(NEW.justificativa_ganho), ''), '');
  ELSIF OLD.resultado = 'perda' THEN
    v_evento := 'reativacao';
    v_acao := 'card_reativado';
    v_tipo := 'arquivamento';
    v_descricao := 'Reativado após perda';
  ELSE
    v_evento := 'ganho_desfeito';
    v_descricao := 'Ganho desfeito: o card saiu da fase de ganho';
  END IF;

  INSERT INTO public.kanban_historico (card_id, usuario_id, usuario_nome, acao, tipo, detalhe)
  VALUES (
    NEW.id,
    v_actor,
    public.permuteiro_hist_usuario_nome(v_actor, v_origem),
    v_acao,
    v_tipo,
    jsonb_build_object(
      'descricao', v_descricao,
      'evento', v_evento,
      'origem', v_origem,
      'fase_id', NEW.fase_id,
      'fase_nome', v_fase,
      'motivo_perda_id', NEW.motivo_perda_id,
      'motivo', v_motivo,
      'campos', jsonb_build_array(jsonb_build_object(
        'campo', 'resultado', 'rotulo', 'Status',
        'valor_anterior', COALESCE(OLD.resultado, 'ativo'),
        'valor_novo', COALESCE(NEW.resultado, 'ativo')
      ))
    )
  );
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'fn_permuteiro_cards_resultado_historico: erro ignorado — %', SQLERRM;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_permuteiro_cards_resultado_historico ON public.kanban_cards;
CREATE TRIGGER trg_permuteiro_cards_resultado_historico
  AFTER UPDATE ON public.kanban_cards
  FOR EACH ROW
  WHEN (
    NEW.kanban_id = 'd2f6a9c4-3e17-4b85-9a60-7c1e5f8b2d43'::uuid
    AND OLD.resultado IS DISTINCT FROM NEW.resultado
  )
  EXECUTE FUNCTION public.fn_permuteiro_cards_resultado_historico();

-- Card com obrigatório faltando só fica em "Novas indicações" ou "Falta de informação".
-- Vale para qualquer caminho (arrastar, menu, API, banco). Só olha cards deste funil.
CREATE OR REPLACE FUNCTION public.fn_permuteiro_cards_gate_fase()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_slug text;
  v_faltas text[];
BEGIN
  SELECT f.slug INTO v_slug FROM public.kanban_fases f WHERE f.id = NEW.fase_id;
  IF v_slug IN ('pmt_novas_indicacoes', 'pmt_falta_informacao') THEN
    RETURN NEW;
  END IF;

  v_faltas := public.permuteiro_campos_faltantes(NEW.id);
  IF COALESCE(cardinality(v_faltas), 0) > 0 THEN
    RAISE EXCEPTION 'Card incompleto: falta %. Preencha em "Dados do terreno" antes de avançar.',
      array_to_string(v_faltas, ', ')
      USING ERRCODE = 'P0001';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_permuteiro_cards_gate_fase ON public.kanban_cards;
CREATE TRIGGER trg_permuteiro_cards_gate_fase
  BEFORE UPDATE OF fase_id ON public.kanban_cards
  FOR EACH ROW
  WHEN (
    NEW.kanban_id = 'd2f6a9c4-3e17-4b85-9a60-7c1e5f8b2d43'::uuid
    AND OLD.fase_id IS DISTINCT FROM NEW.fase_id
  )
  EXECUTE FUNCTION public.fn_permuteiro_cards_gate_fase();

-- ---------------------------------------------------------------------------
-- 6. Funções de negócio (rodam com a permissão de quem chama: RLS vale)
-- ---------------------------------------------------------------------------

-- Obrigatórios que ainda faltam no lote. Vazio = pode avançar de fase.
CREATE OR REPLACE FUNCTION public.permuteiro_campos_faltantes(p_card_id uuid)
RETURNS text[]
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT array_remove(ARRAY[
    CASE WHEN l.uf IS NULL THEN 'estado' END,
    CASE WHEN l.codigo_ibge IS NULL THEN 'cidade' END,
    CASE WHEN l.condominio_id IS NULL THEN 'condomínio' END,
    CASE WHEN l.area_m2 IS NULL THEN 'área' END,
    CASE WHEN l.valor_pedido IS NULL THEN 'valor' END,
    CASE WHEN l.canal IS NULL THEN 'canal de aquisição' END,
    CASE
      WHEN l.canal = 'franqueado' AND NOT EXISTS (
        SELECT 1 FROM public.permuteiro_lote_franqueados lf WHERE lf.card_id = l.card_id
      ) THEN 'franqueado vinculado'
    END
  ], NULL)
  FROM public.permuteiro_lotes l
  WHERE l.card_id = p_card_id
$$;

-- Candidatos a duplicado: até p_raio_m metros (padrão 20, máximo 500) ou mesmo condomínio + mesma quadra/lote.
-- Inclui perdidos e arquivados. Não altera nada.
CREATE OR REPLACE FUNCTION public.permuteiro_buscar_duplicados(
  p_lat numeric DEFAULT NULL,
  p_lng numeric DEFAULT NULL,
  p_raio_m numeric DEFAULT 20,
  p_condominio_id uuid DEFAULT NULL,
  p_quadra_lote text DEFAULT NULL,
  p_excluir_card_id uuid DEFAULT NULL
)
RETURNS TABLE (
  id_terreno integer,
  id_grupo integer,
  card_id uuid,
  titulo text,
  fase text,
  status text,
  distancia_m numeric,
  criterio text
)
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  WITH params AS (
    SELECT
      LEAST(GREATEST(COALESCE(p_raio_m, 20), 0), 500)::float8 AS raio,
      public.permuteiro_norm_quadra_lote(p_quadra_lote) AS ql
  ),
  base AS (
    SELECT
      l.id_terreno,
      l.id_grupo,
      l.card_id,
      l.condominio_id,
      l.quadra_lote,
      c.titulo,
      c.resultado,
      f.nome AS fase_nome,
      CASE
        WHEN p_lat IS NOT NULL AND p_lng IS NOT NULL THEN
          6371000 * 2 * asin(LEAST(1, sqrt(
            power(sin(radians((l.lat - p_lat)::float8) / 2), 2)
            + cos(radians(p_lat::float8)) * cos(radians(l.lat::float8))
              * power(sin(radians((l.lng - p_lng)::float8) / 2), 2)
          )))
      END AS dist
    FROM public.permuteiro_lotes l
    JOIN public.kanban_cards c ON c.id = l.card_id
    LEFT JOIN public.kanban_fases f ON f.id = c.fase_id
    WHERE (p_excluir_card_id IS NULL OR l.card_id <> p_excluir_card_id)
      AND (
        (
          p_lat IS NOT NULL AND p_lng IS NOT NULL
          AND l.lat BETWEEN p_lat - 0.006 AND p_lat + 0.006
          AND l.lng BETWEEN p_lng - 0.006 AND p_lng + 0.006
        )
        OR (p_condominio_id IS NOT NULL AND l.condominio_id = p_condominio_id)
      )
  ),
  marcado AS (
    SELECT
      b.*,
      (b.dist IS NOT NULL AND b.dist <= p.raio) AS por_distancia,
      (
        p_condominio_id IS NOT NULL
        AND b.condominio_id = p_condominio_id
        AND p.ql <> ''
        AND public.permuteiro_norm_quadra_lote(b.quadra_lote) = p.ql
      ) AS por_quadra_lote
    FROM base b
    CROSS JOIN params p
  )
  SELECT
    m.id_terreno,
    m.id_grupo,
    m.card_id,
    m.titulo,
    m.fase_nome,
    CASE m.resultado WHEN 'perda' THEN 'perdido' WHEN 'ganho' THEN 'ganho' ELSE 'ativo' END,
    round(m.dist::numeric, 1),
    CASE
      WHEN m.por_distancia AND m.por_quadra_lote THEN 'distancia+quadra_lote'
      WHEN m.por_distancia THEN 'distancia'
      ELSE 'quadra_lote'
    END
  FROM marcado m
  WHERE m.por_distancia OR m.por_quadra_lote
  ORDER BY m.dist NULLS LAST, m.id_terreno
$$;

-- Cria card + lote numa transação só. Usada pela tela (usuário logado) e pela API (service role).
-- p_dados: uf, codigo_ibge | cidade ("Campinas, SP"), condominio_id | condominio (nome), quadra_lote, lat, lng,
--          area_m2, valor_pedido, observacoes, drive_url, canal, pipedrive_org_id/_nome, pipedrive_person_id/_nome,
--          franqueados_ids (array de uuid) | franqueados (array de códigos FKxxxx), id_origem.
-- Falta de obrigatório (menos lat/lng): o card nasce em "Falta de informação", com "Falta: ..." nas observações.
-- Erros de validação saem com o código 22023 (a API responde 422).
CREATE OR REPLACE FUNCTION public.permuteiro_criar_lote(
  p_dados jsonb,
  p_usuario_id uuid DEFAULT NULL,
  p_origem text DEFAULT 'tela'
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_kanban uuid := public.permuteiro_kanban_id();
  v_actor uuid := COALESCE(auth.uid(), p_usuario_id);
  v_origem text := CASE WHEN auth.uid() IS NULL AND p_origem = 'api' THEN 'api' ELSE 'tela' END;
  v_id_origem text := NULLIF(trim(p_dados ->> 'id_origem'), '');
  v_uf text := NULLIF(upper(trim(p_dados ->> 'uf')), '');
  v_ibge integer := NULLIF(trim(p_dados ->> 'codigo_ibge'), '')::integer;
  v_cond_id uuid := NULLIF(trim(p_dados ->> 'condominio_id'), '')::uuid;
  v_cond_nome text := NULLIF(trim(COALESCE(p_dados ->> 'condominio', p_dados ->> 'condominio_nome')), '');
  v_cond_criado boolean := false;
  v_cond_ibge integer;
  v_cidade text := NULLIF(trim(p_dados ->> 'cidade'), '');
  v_ql text := NULLIF(trim(p_dados ->> 'quadra_lote'), '');
  v_lat numeric := round(NULLIF(trim(p_dados ->> 'lat'), '')::numeric, 6);
  v_lng numeric := round(NULLIF(trim(p_dados ->> 'lng'), '')::numeric, 6);
  v_area numeric := round(NULLIF(trim(p_dados ->> 'area_m2'), '')::numeric, 2);
  v_valor numeric := round(NULLIF(trim(p_dados ->> 'valor_pedido'), '')::numeric, 2);
  v_canal text := NULLIF(trim(p_dados ->> 'canal'), '');
  v_obs text := NULLIF(trim(p_dados ->> 'observacoes'), '');
  v_uf_cidade text;
  v_franq uuid[];
  v_franq_cod uuid[];
  v_cod_invalidos text[];
  v_faltas text[] := ARRAY[]::text[];
  v_fase_slug text;
  v_fase_id uuid;
  v_fase_nome text;
  v_id integer;
  v_titulo text;
  v_card uuid;
  v_existente record;
  v_ctx text[] := public.permuteiro_ctx_ler();
BEGIN
  IF v_lat IS NULL OR v_lng IS NULL THEN
    RAISE EXCEPTION 'Informe as coordenadas do lote (lat e lng).' USING ERRCODE = '22023';
  END IF;
  -- Caixa que contém o Brasil (inclui as ilhas oceânicas).
  IF v_lat NOT BETWEEN -33.8 AND 5.3 OR v_lng NOT BETWEEN -74.0 AND -28.8 THEN
    RAISE EXCEPTION 'Coordenadas fora do Brasil (lat %, lng %).', v_lat, v_lng USING ERRCODE = '22023';
  END IF;
  IF v_canal IS NOT NULL
     AND v_canal NOT IN ('franqueado', 'corretor_imobiliaria', 'prospeccao_moni', 'direto_dono') THEN
    RAISE EXCEPTION 'Canal de aquisição inválido: %. Use franqueado, corretor_imobiliaria, prospeccao_moni ou direto_dono.',
      v_canal USING ERRCODE = '22023';
  END IF;
  IF v_area IS NOT NULL AND v_area <= 0 THEN
    RAISE EXCEPTION 'A área deve ser maior que zero.' USING ERRCODE = '22023';
  END IF;
  IF v_valor IS NOT NULL AND v_valor <= 0 THEN
    RAISE EXCEPTION 'O valor deve ser maior que zero.' USING ERRCODE = '22023';
  END IF;

  IF v_id_origem IS NOT NULL THEN
    SELECT l.card_id, l.id_terreno INTO v_existente
    FROM public.permuteiro_lotes l
    WHERE l.id_origem = v_id_origem;
    IF FOUND THEN
      RETURN jsonb_build_object(
        'ja_existia', true, 'card_id', v_existente.card_id, 'id_terreno', v_existente.id_terreno,
        'condominio_criado', false
      );
    END IF;
  END IF;

  -- Cidade por nome, no formato "Cidade, UF" (sem diferenciar acento e maiúscula).
  IF v_ibge IS NULL AND v_cidade IS NOT NULL THEN
    IF v_cidade !~ ',\s*[A-Za-z]{2}\s*$' THEN
      RAISE EXCEPTION 'Cidade fora do formato "Cidade, UF": %', v_cidade USING ERRCODE = '22023';
    END IF;
    SELECT m.codigo_ibge INTO v_ibge
    FROM public.municipios m
    WHERE m.uf = upper(substring(v_cidade FROM ',\s*([A-Za-z]{2})\s*$'))
      AND m.nome_busca = public.permuteiro_norm(regexp_replace(v_cidade, ',\s*[A-Za-z]{2}\s*$', ''));
    IF v_ibge IS NULL THEN
      RAISE EXCEPTION 'Cidade sem correspondência na lista do IBGE: %', v_cidade USING ERRCODE = '22023';
    END IF;
  END IF;

  IF v_ibge IS NOT NULL THEN
    SELECT m.uf INTO v_uf_cidade FROM public.municipios m WHERE m.codigo_ibge = v_ibge;
    IF v_uf_cidade IS NULL THEN
      RAISE EXCEPTION 'Cidade não encontrada (código IBGE %).', v_ibge USING ERRCODE = '22023';
    END IF;
    IF v_uf IS NOT NULL AND v_uf <> v_uf_cidade THEN
      RAISE EXCEPTION 'A cidade informada é de %, não de %.', v_uf_cidade, v_uf USING ERRCODE = '22023';
    END IF;
    v_uf := v_uf_cidade;
  END IF;

  IF v_cond_id IS NOT NULL THEN
    SELECT c.codigo_ibge INTO v_cond_ibge FROM public.permuteiro_condominios c WHERE c.id = v_cond_id;
    IF v_cond_ibge IS NULL THEN
      RAISE EXCEPTION 'Condomínio não encontrado.' USING ERRCODE = '22023';
    END IF;
    IF v_ibge IS NOT NULL AND v_cond_ibge <> v_ibge THEN
      RAISE EXCEPTION 'O condomínio escolhido é de outra cidade.' USING ERRCODE = '22023';
    END IF;
  ELSIF v_cond_nome IS NOT NULL AND v_ibge IS NOT NULL THEN
    IF public.permuteiro_norm(v_cond_nome) = '' THEN
      RAISE EXCEPTION 'Nome de condomínio inválido.' USING ERRCODE = '22023';
    END IF;
    SELECT c.id INTO v_cond_id
    FROM public.permuteiro_condominios c
    WHERE c.codigo_ibge = v_ibge AND c.nome_busca = public.permuteiro_norm(v_cond_nome);
    IF v_cond_id IS NULL THEN
      INSERT INTO public.permuteiro_condominios (nome, codigo_ibge, criado_por)
      VALUES (v_cond_nome, v_ibge, v_actor)
      ON CONFLICT (codigo_ibge, nome_busca) DO NOTHING
      RETURNING id INTO v_cond_id;
      IF v_cond_id IS NULL THEN
        SELECT c.id INTO v_cond_id
        FROM public.permuteiro_condominios c
        WHERE c.codigo_ibge = v_ibge AND c.nome_busca = public.permuteiro_norm(v_cond_nome);
      ELSE
        v_cond_criado := true;
      END IF;
    END IF;
  END IF;

  SELECT COALESCE(array_agg(DISTINCT x::uuid), ARRAY[]::uuid[])
    INTO v_franq
  FROM jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(p_dados -> 'franqueados_ids') = 'array' THEN p_dados -> 'franqueados_ids' ELSE '[]'::jsonb END
  ) AS t(x);

  -- Franqueados pelo código (FK0039). Código que não existe na rede: erro.
  SELECT
    COALESCE(array_agg(r.id) FILTER (WHERE r.id IS NOT NULL), ARRAY[]::uuid[]),
    array_agg(c.codigo) FILTER (WHERE r.id IS NULL)
    INTO v_franq_cod, v_cod_invalidos
  FROM (
    SELECT DISTINCT upper(trim(x)) AS codigo
    FROM jsonb_array_elements_text(
      CASE WHEN jsonb_typeof(p_dados -> 'franqueados') = 'array' THEN p_dados -> 'franqueados' ELSE '[]'::jsonb END
    ) AS t(x)
    WHERE trim(x) <> ''
  ) c
  LEFT JOIN LATERAL (
    SELECT rf.id
    FROM public.rede_franqueados rf
    WHERE upper(trim(rf.n_franquia)) = c.codigo
    ORDER BY rf.id
    LIMIT 1
  ) r ON true;

  IF v_cod_invalidos IS NOT NULL THEN
    RAISE EXCEPTION 'Franqueado não encontrado: %', array_to_string(v_cod_invalidos, ', ') USING ERRCODE = '22023';
  END IF;

  SELECT COALESCE(array_agg(DISTINCT f), ARRAY[]::uuid[]) INTO v_franq
  FROM unnest(v_franq || v_franq_cod) AS f;

  -- Sem cidade não dá para achar nem criar o condomínio: o nome recebido vai para as observações.
  IF v_cond_id IS NULL AND v_cond_nome IS NOT NULL THEN
    v_obs := concat_ws(E'\n', v_obs, 'Condomínio informado: ' || v_cond_nome);
  END IF;

  IF v_uf IS NULL THEN v_faltas := v_faltas || 'estado'::text; END IF;
  IF v_ibge IS NULL THEN v_faltas := v_faltas || 'cidade'::text; END IF;
  IF v_cond_id IS NULL THEN v_faltas := v_faltas || 'condomínio'::text; END IF;
  IF v_area IS NULL THEN v_faltas := v_faltas || 'área'::text; END IF;
  IF v_valor IS NULL THEN v_faltas := v_faltas || 'valor'::text; END IF;
  IF v_canal IS NULL THEN v_faltas := v_faltas || 'canal de aquisição'::text; END IF;
  IF v_canal = 'franqueado' AND cardinality(v_franq) = 0 THEN
    v_faltas := v_faltas || 'franqueado vinculado'::text;
  END IF;

  IF cardinality(v_faltas) > 0 THEN
    v_fase_slug := 'pmt_falta_informacao';
    v_obs := concat_ws(E'\n', v_obs, 'Falta: ' || array_to_string(v_faltas, ', '));
  ELSE
    v_fase_slug := 'pmt_novas_indicacoes';
  END IF;

  SELECT f.id, f.nome INTO v_fase_id, v_fase_nome
  FROM public.kanban_fases f
  WHERE f.kanban_id = v_kanban AND f.slug = v_fase_slug;
  IF v_fase_id IS NULL THEN
    RAISE EXCEPTION 'Fase % do Funil Permuteiro não encontrada.', v_fase_slug;
  END IF;

  -- A partir daqui o histórico sabe a origem (tela ou API) e, na API, em nome de quem.
  PERFORM public.permuteiro_ctx_definir(ARRAY[
    v_origem,
    CASE WHEN auth.uid() IS NULL AND p_usuario_id IS NOT NULL THEN p_usuario_id::text ELSE v_ctx[2] END,
    CASE WHEN auth.uid() IS NULL AND p_usuario_id IS NOT NULL THEN p_usuario_id::text ELSE v_ctx[3] END
  ]);

  BEGIN
    v_id := nextval('public.permuteiro_id_terreno_seq')::integer;
    v_titulo := public.permuteiro_montar_titulo(
      v_id,
      (SELECT c.nome FROM public.permuteiro_condominios c WHERE c.id = v_cond_id),
      v_ql, v_area, v_valor
    );

    INSERT INTO public.kanban_cards (kanban_id, fase_id, titulo, status, franqueado_id, entered_fase_at)
    VALUES (v_kanban, v_fase_id, v_titulo, 'ativo', v_actor, now())
    RETURNING id INTO v_card;

    INSERT INTO public.permuteiro_lotes (
      card_id, id_terreno, id_grupo, uf, codigo_ibge, condominio_id, quadra_lote, lat, lng, area_m2,
      valor_pedido, observacoes, drive_url, canal, pipedrive_org_id, pipedrive_org_nome,
      pipedrive_person_id, pipedrive_person_nome, id_origem, origem
    )
    VALUES (
      v_card, v_id, v_id, v_uf, v_ibge, v_cond_id, v_ql, v_lat, v_lng, v_area,
      v_valor, v_obs, NULLIF(trim(p_dados ->> 'drive_url'), ''), v_canal,
      NULLIF(trim(p_dados ->> 'pipedrive_org_id'), '')::integer,
      NULLIF(trim(p_dados ->> 'pipedrive_org_nome'), ''),
      NULLIF(trim(p_dados ->> 'pipedrive_person_id'), '')::integer,
      NULLIF(trim(p_dados ->> 'pipedrive_person_nome'), ''),
      v_id_origem, v_origem
    );

    PERFORM set_config('app.permuteiro_carga_inicial', v_card::text, true);
    INSERT INTO public.permuteiro_lote_franqueados (card_id, rede_franqueado_id)
    SELECT v_card, f FROM unnest(v_franq) AS f;
    PERFORM set_config('app.permuteiro_carga_inicial', '', true);
  EXCEPTION
    WHEN unique_violation THEN
      -- Duas chamadas ao mesmo tempo com o mesmo id_origem: devolve o card que venceu.
      PERFORM public.permuteiro_ctx_definir(v_ctx);
      IF v_id_origem IS NOT NULL THEN
        SELECT l.card_id, l.id_terreno INTO v_existente
        FROM public.permuteiro_lotes l
        WHERE l.id_origem = v_id_origem;
        IF FOUND THEN
          RETURN jsonb_build_object(
            'ja_existia', true, 'card_id', v_existente.card_id, 'id_terreno', v_existente.id_terreno,
            'condominio_criado', false
          );
        END IF;
      END IF;
      RAISE;
  END;

  PERFORM public.permuteiro_ctx_definir(v_ctx);

  RETURN jsonb_build_object(
    'ja_existia', false,
    'card_id', v_card,
    'id_terreno', v_id,
    'titulo', v_titulo,
    'fase_slug', v_fase_slug,
    'fase', v_fase_nome,
    'faltas', to_jsonb(v_faltas),
    'condominio_id', v_cond_id,
    'condominio_criado', v_cond_criado
  );
END;
$$;

-- Marca o card como duplicado de outro terreno: id_grupo = raiz do original (mesmo em cadeia),
-- perda com o motivo "Duplicado" e a descrição "Duplicado de #<ID>". Nada é apagado nem fundido.
CREATE OR REPLACE FUNCTION public.permuteiro_marcar_duplicado(
  p_card_id uuid,
  p_id_terreno_original integer,
  p_usuario_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_lote public.permuteiro_lotes;
  v_orig public.permuteiro_lotes;
  v_orig_resultado text;
  v_motivo uuid;
  v_actor uuid := COALESCE(auth.uid(), p_usuario_id);
  v_ctx text[] := public.permuteiro_ctx_ler();
BEGIN
  SELECT * INTO v_lote FROM public.permuteiro_lotes WHERE card_id = p_card_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Este card não tem dados de terreno.' USING ERRCODE = '22023';
  END IF;
  IF EXISTS (SELECT 1 FROM public.kanban_cards c WHERE c.id = p_card_id AND c.resultado = 'ganho') THEN
    RAISE EXCEPTION 'Este card está como ganho. Tire-o da fase de ganho antes de marcar como duplicado.'
      USING ERRCODE = '22023';
  END IF;

  SELECT * INTO v_orig FROM public.permuteiro_lotes WHERE id_terreno = p_id_terreno_original;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Terreno #% não encontrado.', p_id_terreno_original USING ERRCODE = '22023';
  END IF;
  IF v_orig.card_id = p_card_id THEN
    RAISE EXCEPTION 'Um terreno não pode ser duplicado dele mesmo.' USING ERRCODE = '22023';
  END IF;
  IF v_orig.id_grupo = v_lote.id_terreno THEN
    RAISE EXCEPTION 'O terreno #% já está marcado como duplicado deste. Informe o terreno original.',
      p_id_terreno_original USING ERRCODE = '22023';
  END IF;

  SELECT m.id INTO v_motivo
  FROM public.kanban_motivos_perda m
  WHERE m.kanban_id = public.permuteiro_kanban_id()
    AND m.descricao ILIKE 'Duplicado%'
  ORDER BY m.ordem
  LIMIT 1;

  IF auth.uid() IS NULL AND p_usuario_id IS NOT NULL THEN
    PERFORM public.permuteiro_ctx_definir(ARRAY[v_ctx[1], p_usuario_id::text, p_usuario_id::text]);
  END IF;

  -- Este terreno, e quem apontava para ele, passam a apontar para a raiz.
  UPDATE public.permuteiro_lotes
  SET id_grupo = v_orig.id_grupo
  WHERE (card_id = p_card_id OR id_grupo = v_lote.id_terreno)
    AND id_grupo IS DISTINCT FROM v_orig.id_grupo;

  UPDATE public.kanban_cards
  SET
    resultado = 'perda',
    motivo_perda_id = v_motivo,
    justificativa_perda = 'Duplicado de #' || p_id_terreno_original::text,
    arquivado = true,
    perdido_em = now(),
    perdido_por = v_actor,
    fase_perda_id = fase_id,
    updated_at = now()
  WHERE id = p_card_id;

  -- Quem não pode alterar o card (RLS) não marca duplicado pela metade: desfaz tudo.
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Sem permissão para marcar este card como duplicado.' USING ERRCODE = '42501';
  END IF;

  SELECT c.resultado INTO v_orig_resultado FROM public.kanban_cards c WHERE c.id = v_orig.card_id;

  PERFORM public.permuteiro_ctx_definir(v_ctx);

  RETURN jsonb_build_object(
    'id_terreno', v_lote.id_terreno,
    'id_grupo', v_orig.id_grupo,
    'original_id_terreno', v_orig.id_terreno,
    'original_card_id', v_orig.card_id,
    'original_perdido', COALESCE(v_orig_resultado = 'perda', false)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. Segurança: RLS e grants
-- ---------------------------------------------------------------------------
ALTER TABLE public.municipios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permuteiro_condominios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permuteiro_lotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permuteiro_lote_franqueados ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permuteiro_api_log ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS municipios_select_auth ON public.municipios;
CREATE POLICY municipios_select_auth ON public.municipios
  FOR SELECT TO authenticated USING (true);

DROP POLICY IF EXISTS permuteiro_condominios_select_staff ON public.permuteiro_condominios;
CREATE POLICY permuteiro_condominios_select_staff ON public.permuteiro_condominios
  FOR SELECT TO authenticated USING (public.permuteiro_is_staff());
DROP POLICY IF EXISTS permuteiro_condominios_insert_staff ON public.permuteiro_condominios;
CREATE POLICY permuteiro_condominios_insert_staff ON public.permuteiro_condominios
  FOR INSERT TO authenticated WITH CHECK (public.permuteiro_is_staff());
DROP POLICY IF EXISTS permuteiro_condominios_update_staff ON public.permuteiro_condominios;
CREATE POLICY permuteiro_condominios_update_staff ON public.permuteiro_condominios
  FOR UPDATE TO authenticated USING (public.permuteiro_is_staff()) WITH CHECK (public.permuteiro_is_staff());

DROP POLICY IF EXISTS permuteiro_lotes_select_staff ON public.permuteiro_lotes;
CREATE POLICY permuteiro_lotes_select_staff ON public.permuteiro_lotes
  FOR SELECT TO authenticated USING (public.permuteiro_is_staff());
DROP POLICY IF EXISTS permuteiro_lotes_insert_staff ON public.permuteiro_lotes;
CREATE POLICY permuteiro_lotes_insert_staff ON public.permuteiro_lotes
  FOR INSERT TO authenticated WITH CHECK (public.permuteiro_is_staff());
DROP POLICY IF EXISTS permuteiro_lotes_update_staff ON public.permuteiro_lotes;
CREATE POLICY permuteiro_lotes_update_staff ON public.permuteiro_lotes
  FOR UPDATE TO authenticated USING (public.permuteiro_is_staff()) WITH CHECK (public.permuteiro_is_staff());

DROP POLICY IF EXISTS permuteiro_lote_franqueados_select_staff ON public.permuteiro_lote_franqueados;
CREATE POLICY permuteiro_lote_franqueados_select_staff ON public.permuteiro_lote_franqueados
  FOR SELECT TO authenticated USING (public.permuteiro_is_staff());
DROP POLICY IF EXISTS permuteiro_lote_franqueados_insert_staff ON public.permuteiro_lote_franqueados;
CREATE POLICY permuteiro_lote_franqueados_insert_staff ON public.permuteiro_lote_franqueados
  FOR INSERT TO authenticated WITH CHECK (public.permuteiro_is_staff());
DROP POLICY IF EXISTS permuteiro_lote_franqueados_delete_staff ON public.permuteiro_lote_franqueados;
CREATE POLICY permuteiro_lote_franqueados_delete_staff ON public.permuteiro_lote_franqueados
  FOR DELETE TO authenticated USING (public.permuteiro_is_staff());

-- permuteiro_api_log: sem policy. Só o service role (API) lê e grava.

REVOKE ALL ON public.municipios, public.permuteiro_condominios, public.permuteiro_lotes,
  public.permuteiro_lote_franqueados, public.permuteiro_api_log FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.municipios TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.permuteiro_condominios TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.permuteiro_lotes TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.permuteiro_lote_franqueados TO authenticated;

GRANT ALL ON public.municipios, public.permuteiro_condominios, public.permuteiro_lotes,
  public.permuteiro_lote_franqueados, public.permuteiro_api_log TO service_role;

-- A API (service role) acha o franqueado pelo código FKxxxx ao criar o lote. Só leitura.
-- Em projeto Supabase o service role já lê todas as tabelas; no DEV esta estava sem a permissão.
GRANT SELECT ON public.rede_franqueados TO service_role;

REVOKE ALL ON SEQUENCE public.permuteiro_id_terreno_seq FROM PUBLIC, anon;
GRANT USAGE, SELECT ON SEQUENCE public.permuteiro_id_terreno_seq TO authenticated, service_role;
REVOKE ALL ON SEQUENCE public.permuteiro_api_log_id_seq FROM PUBLIC, anon, authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.permuteiro_api_log_id_seq TO service_role;

-- Funções: nada para anon. Gatilhos não precisam de EXECUTE para ninguém.
REVOKE ALL ON FUNCTION
  public.permuteiro_kanban_id(),
  public.permuteiro_norm(text),
  public.permuteiro_norm_quadra_lote(text),
  public.permuteiro_fmt_num(numeric),
  public.permuteiro_montar_titulo(integer, text, text, numeric, numeric),
  public.permuteiro_origem(),
  public.permuteiro_ctx_ler(),
  public.permuteiro_ctx_definir(text[]),
  public.permuteiro_is_staff(),
  public.permuteiro_hist_usuario_nome(uuid, text),
  public.permuteiro_campos_faltantes(uuid),
  public.permuteiro_buscar_duplicados(numeric, numeric, numeric, uuid, text, uuid),
  public.permuteiro_criar_lote(jsonb, uuid, text),
  public.permuteiro_marcar_duplicado(uuid, integer, uuid),
  public.fn_permuteiro_lotes_antes(),
  public.fn_permuteiro_lotes_titulo(),
  public.fn_permuteiro_lotes_criado_historico(),
  public.fn_permuteiro_lotes_historico(),
  public.fn_permuteiro_lote_franqueados_historico(),
  public.fn_permuteiro_cards_resultado_historico(),
  public.fn_permuteiro_cards_gate_fase()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE ON FUNCTION
  public.permuteiro_kanban_id(),
  public.permuteiro_norm(text),
  public.permuteiro_norm_quadra_lote(text),
  public.permuteiro_fmt_num(numeric),
  public.permuteiro_montar_titulo(integer, text, text, numeric, numeric),
  public.permuteiro_origem(),
  public.permuteiro_ctx_ler(),
  public.permuteiro_ctx_definir(text[]),
  public.permuteiro_is_staff(),
  public.permuteiro_hist_usuario_nome(uuid, text),
  public.permuteiro_campos_faltantes(uuid),
  public.permuteiro_buscar_duplicados(numeric, numeric, numeric, uuid, text, uuid),
  public.permuteiro_criar_lote(jsonb, uuid, text),
  public.permuteiro_marcar_duplicado(uuid, integer, uuid)
TO authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 8. Visões de leitura (rodam como dono: por isso ficam fechadas para anon e authenticated)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE VIEW public.vw_permuteiro_fases AS
SELECT f.id, f.slug, f.nome, f.ordem, f.is_ganho, COALESCE(f.ativo, true) AS ativo
FROM public.kanban_fases f
WHERE f.kanban_id = public.permuteiro_kanban_id();

CREATE OR REPLACE VIEW public.vw_permuteiro_motivos AS
SELECT m.id, m.descricao, m.ordem, COALESCE(m.ativo, true) AS ativo
FROM public.kanban_motivos_perda m
WHERE m.kanban_id = public.permuteiro_kanban_id();

CREATE OR REPLACE VIEW public.vw_permuteiro_lotes AS
SELECT
  l.id_terreno,
  l.id_grupo,
  l.card_id,
  c.titulo,
  CASE c.resultado WHEN 'perda' THEN 'perdido' WHEN 'ganho' THEN 'ganho' ELSE 'ativo' END AS status,
  f.slug AS fase_slug,
  f.nome AS fase,
  f.ordem AS fase_ordem,
  COALESCE(
    (
      SELECT max(h.criado_em)
      FROM public.kanban_historico h
      WHERE h.card_id = c.id AND h.acao IN ('card_criado', 'fase_avancada', 'fase_retrocedida')
    ),
    c.entered_fase_at,
    l.criado_em
  ) AS entrou_na_fase_em,
  l.uf,
  l.codigo_ibge,
  m.nome_uf AS cidade,
  l.condominio_id,
  co.nome AS condominio,
  l.quadra_lote,
  l.lat,
  l.lng,
  l.area_m2,
  l.valor_pedido,
  l.observacoes,
  l.drive_url,
  l.canal,
  l.pipedrive_org_id,
  l.pipedrive_org_nome,
  l.pipedrive_person_id,
  l.pipedrive_person_nome,
  l.feedback_corretor_em,
  COALESCE(
    (
      SELECT array_agg(r.n_franquia ORDER BY r.n_franquia)
      FROM public.permuteiro_lote_franqueados lf
      JOIN public.rede_franqueados r ON r.id = lf.rede_franqueado_id
      WHERE lf.card_id = l.card_id
    ),
    ARRAY[]::text[]
  ) AS franqueados,
  c.perdido_em,
  public.fn_resolve_usuario_nome(c.perdido_por) AS perdido_por,
  fp.nome AS fase_perda,
  mp.descricao AS motivo_perda,
  c.justificativa_perda,
  c.justificativa_ganho,
  l.id_origem,
  l.origem,
  c.franqueado_id AS criado_por_id,
  public.fn_resolve_usuario_nome(c.franqueado_id) AS criado_por,
  l.criado_em,
  l.atualizado_em
FROM public.permuteiro_lotes l
JOIN public.kanban_cards c ON c.id = l.card_id
LEFT JOIN public.kanban_fases f ON f.id = c.fase_id
LEFT JOIN public.municipios m ON m.codigo_ibge = l.codigo_ibge
LEFT JOIN public.permuteiro_condominios co ON co.id = l.condominio_id
LEFT JOIN public.kanban_fases fp ON fp.id = c.fase_perda_id
LEFT JOIN public.kanban_motivos_perda mp ON mp.id = c.motivo_perda_id;

CREATE OR REPLACE VIEW public.vw_permuteiro_historico AS
SELECT
  h.id,
  l.id_terreno,
  h.card_id,
  h.criado_em,
  h.usuario_id,
  h.usuario_nome,
  h.acao,
  h.tipo,
  COALESCE(h.detalhe ->> 'evento', h.acao) AS evento,
  h.detalhe ->> 'origem' AS origem,
  CASE
    WHEN h.acao IN ('fase_avancada', 'fase_retrocedida')
      THEN 'Etapa: ' || COALESCE(h.detalhe ->> 'fase_anterior_nome', '—')
        || ' → ' || COALESCE(h.detalhe ->> 'fase_nova_nome', '—')
    WHEN h.acao = 'card_criado'
      THEN 'Card criado em ' || COALESCE(h.detalhe ->> 'fase_nome', '—')
    WHEN h.acao = 'card_arquivado' THEN 'Card arquivado'
    WHEN h.acao = 'comentario_criado' THEN 'Comentário publicado'
    ELSE COALESCE(NULLIF(h.detalhe ->> 'descricao', ''), replace(h.acao, '_', ' '))
  END AS descricao,
  h.detalhe
FROM public.kanban_historico h
JOIN public.permuteiro_lotes l ON l.card_id = h.card_id;

-- Uma linha por terreno e fase visitada: primeira entrada, última entrada, última saída, passagens e
-- dias (soma de todas as passagens, dias corridos, fuso America/Sao_Paulo).
CREATE OR REPLACE VIEW public.vw_permuteiro_datas_fases AS
WITH eventos AS (
  SELECT
    h.card_id,
    h.criado_em AS entrou_em,
    COALESCE(
      NULLIF(h.detalhe ->> 'fase_nova_id', '')::uuid,
      NULLIF(h.detalhe ->> 'fase_id', '')::uuid
    ) AS fase_id,
    lead(h.criado_em) OVER (PARTITION BY h.card_id ORDER BY h.criado_em, h.id) AS saiu_em
  FROM public.kanban_historico h
  JOIN public.permuteiro_lotes l ON l.card_id = h.card_id
  WHERE h.acao IN ('card_criado', 'fase_avancada', 'fase_retrocedida')
),
visitas AS (
  SELECT
    e.card_id,
    e.fase_id,
    e.entrou_em,
    e.saiu_em,
    COALESCE(
      e.saiu_em,
      CASE WHEN c.resultado = 'perda' AND c.perdido_em >= e.entrou_em THEN c.perdido_em END,
      now()
    ) AS fim
  FROM eventos e
  JOIN public.kanban_cards c ON c.id = e.card_id
  WHERE e.fase_id IS NOT NULL
)
SELECT
  l.id_terreno,
  v.card_id,
  f.ordem AS fase_ordem,
  f.slug AS fase_slug,
  f.nome AS fase,
  min(v.entrou_em) AS primeira_entrada,
  max(v.entrou_em) AS ultima_entrada,
  max(v.saiu_em) AS ultima_saida,
  count(*)::integer AS passagens,
  sum(
    (v.fim AT TIME ZONE 'America/Sao_Paulo')::date - (v.entrou_em AT TIME ZONE 'America/Sao_Paulo')::date
  )::integer AS dias,
  bool_or(v.saiu_em IS NULL) AS fase_atual
FROM visitas v
JOIN public.permuteiro_lotes l ON l.card_id = v.card_id
JOIN public.kanban_fases f ON f.id = v.fase_id
GROUP BY l.id_terreno, v.card_id, f.ordem, f.slug, f.nome;

-- Uma linha por terreno; "fases" traz as datas de cada fase, indexadas pelo slug.
CREATE OR REPLACE VIEW public.vw_permuteiro_datas AS
SELECT
  l.id_terreno,
  l.card_id,
  l.criado_em,
  (
    SELECT d.primeira_entrada
    FROM public.vw_permuteiro_datas_fases d
    JOIN public.vw_permuteiro_fases vf ON vf.slug = d.fase_slug AND vf.is_ganho
    WHERE d.card_id = l.card_id
    LIMIT 1
  ) AS ganho_em,
  c.perdido_em,
  COALESCE(
    (
      SELECT jsonb_object_agg(
        d.fase_slug,
        jsonb_build_object(
          'fase', d.fase,
          'ordem', d.fase_ordem,
          'primeira_entrada', d.primeira_entrada,
          'ultima_entrada', d.ultima_entrada,
          'ultima_saida', d.ultima_saida,
          'passagens', d.passagens,
          'dias', d.dias,
          'fase_atual', d.fase_atual
        )
      )
      FROM public.vw_permuteiro_datas_fases d
      WHERE d.card_id = l.card_id
    ),
    '{}'::jsonb
  ) AS fases
FROM public.permuteiro_lotes l
JOIN public.kanban_cards c ON c.id = l.card_id;

REVOKE ALL ON
  public.vw_permuteiro_fases,
  public.vw_permuteiro_motivos,
  public.vw_permuteiro_lotes,
  public.vw_permuteiro_historico,
  public.vw_permuteiro_datas_fases,
  public.vw_permuteiro_datas
FROM PUBLIC, anon, authenticated;

GRANT SELECT ON
  public.vw_permuteiro_fases,
  public.vw_permuteiro_motivos,
  public.vw_permuteiro_lotes,
  public.vw_permuteiro_historico,
  public.vw_permuteiro_datas_fases,
  public.vw_permuteiro_datas
TO service_role;

NOTIFY pgrst, 'reload schema';

INSERT INTO supabase_migrations.schema_migrations (version, name)
VALUES ('705', 'funil_permuteiro_terrenos')
ON CONFLICT (version) DO NOTHING;
