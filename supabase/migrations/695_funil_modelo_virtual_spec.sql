-- 695: Funil Modelo Virtual — nomes, SLA, instruções e checklist das fases 1–9.
-- Kanban: 92d0033b-fd8c-432d-a089-e78c41a7cf48
-- Não cria nem apaga fases. Não altera mv_concluido.
-- Se existir card neste kanban, registra um aviso e continua. Cards não são alterados; respostas do checklist antigo das fases 1–9 são apagadas.
-- Idempotente: sem cards, apaga o checklist das fases 1–9 e recria só a lista abaixo.
-- Anexos no formato já usado (label "Arquivo X", tipo anexo). Demais itens: checkbox.
-- obrigatorio = false em todos: o avanço de fase não trava pelo checklist.
-- Instruções em texto simples, sem HTML.

DO $mig$
DECLARE
  v_kanban uuid := '92d0033b-fd8c-432d-a089-e78c41a7cf48';
  v_cards int;
  v_fases int;
  v_upd int;
  v_conc_antes int;
  v_conc_depois int;
  v_conc_nome text;
  v_conc_nome_depois text;
  v_conc_sla int;
  v_conc_sla_depois int;
  v_instr_docs text := $txt$Os projetos são divididos em fases, de acordo com o cronograma dos Waysers, permitindo a realização dos orçamentos e compras conforme os prazos de cada item.$txt$;
  v_instr_doc4 text;
  v_slugs text[] := ARRAY[
    'mv_modelagem_casa',
    'mv_modelagem_infra',
    'mv_aguardar_boss',
    'mv_compat_estrutura',
    'mv_compat_infra',
    'mv_doc_fase1',
    'mv_doc_fase2',
    'mv_doc_fase3',
    'mv_doc_fase4'
  ];
BEGIN
  v_instr_doc4 := v_instr_docs || E'\n' ||
    'Prazo de 8 dias úteis quando a fase incluir marcenaria, box e espelhos.';

  SELECT COUNT(*)::int INTO v_cards
  FROM public.kanban_cards
  WHERE kanban_id = v_kanban;

  IF v_cards > 0 THEN
    RAISE NOTICE 'Funil Modelo Virtual possui % card(s). Seguindo: cards e fases não são alterados; respostas do checklist antigo das fases 1–9 serão apagadas.', v_cards;
  END IF;

  SELECT COUNT(*)::int INTO v_fases
  FROM public.kanban_fases
  WHERE kanban_id = v_kanban
    AND slug = ANY (v_slugs);

  IF v_fases <> 9 THEN
    RAISE EXCEPTION
      'Funil Modelo Virtual não tem as 9 fases esperadas (encontrei %). Migration 695 abortada sem alterações.',
      v_fases;
  END IF;

  SELECT f.nome, f.sla_dias, COUNT(i.id)::int
    INTO v_conc_nome, v_conc_sla, v_conc_antes
  FROM public.kanban_fases f
  LEFT JOIN public.kanban_fase_checklist_itens i ON i.fase_id = f.id
  WHERE f.kanban_id = v_kanban
    AND f.slug = 'mv_concluido'
  GROUP BY f.nome, f.sla_dias;

  IF v_conc_nome IS NULL THEN
    RAISE EXCEPTION
      'Fase mv_concluido não encontrada. Migration 695 abortada sem alterações.';
  END IF;

  UPDATE public.kanban_fases kf
  SET
    nome = v.nome,
    sla_dias = v.sla_dias,
    sla_tipo = 'uteis',
    instrucoes = v.instrucoes
  FROM (
    VALUES
      (
        'mv_modelagem_casa',
        'Modelagem Casa',
        7,
        $txt$Modelagem da casa para liberar para orçamento da Boss Panel, acoplamento e projeto local.$txt$
      ),
      (
        'mv_modelagem_infra',
        'Modelagem e documentação dos pontos de Infraestrutura Casa',
        5,
        $txt$Modelagem de todos os pontos de infraestrutura.$txt$
      ),
      (
        'mv_aguardar_boss',
        'Aguardar projeto Boss Panel',
        NULL::integer,
        NULL::text
      ),
      (
        'mv_compat_estrutura',
        'Compatibilização Moní x Boss Panel',
        2,
        $txt$Conferir estrutura, cobertura, esquadrias, paredes externas e internas. Nessa etapa, o Executivo Local já consegue iniciar os primeiros estudos de fundação.$txt$
      ),
      (
        'mv_compat_infra',
        'Compatibilização da Infra com a estrutura aprovada',
        2,
        $txt$Conferência da estrutura aprovada com a Boss e a infraestrutura da casa e liberação para projeto complementar. Nessa etapa, o Executivo Local consegue validar se está tudo compatível com a fundação projetada e fazer a compatibilização da casa com os demais ambientes do terreno (garagem/depósito/área técnica etc.).$txt$
      ),
      ('mv_doc_fase1', 'Documentação 1ª fase dos projetos', 2, v_instr_docs),
      ('mv_doc_fase2', 'Documentação 2ª fase dos projetos', 7, v_instr_docs),
      ('mv_doc_fase3', 'Documentação 3ª fase dos projetos', 4, v_instr_docs),
      ('mv_doc_fase4', 'Documentação 4ª fase dos projetos', 5, v_instr_doc4)
  ) AS v(slug, nome, sla_dias, instrucoes)
  WHERE kf.kanban_id = v_kanban
    AND kf.slug = v.slug;

  GET DIAGNOSTICS v_upd = ROW_COUNT;
  IF v_upd <> 9 THEN
    RAISE EXCEPTION
      'Esperava atualizar 9 fases e atualizei %. Migration 695 abortada.',
      v_upd;
  END IF;

  -- Preserva o item oculto responsavel_fase (migration 696) e as respostas já escolhidas.
  DELETE FROM public.kanban_fase_checklist_respostas
  WHERE item_id IN (
    SELECT i.id
    FROM public.kanban_fase_checklist_itens i
    JOIN public.kanban_fases f ON f.id = i.fase_id
    WHERE f.kanban_id = v_kanban
      AND f.slug = ANY (v_slugs)
      AND i.campo_slug IS DISTINCT FROM 'responsavel_fase'
  );

  DELETE FROM public.kanban_fase_checklist_itens i
  USING public.kanban_fases f
  WHERE i.fase_id = f.id
    AND f.kanban_id = v_kanban
    AND f.slug = ANY (v_slugs)
    AND i.campo_slug IS DISTINCT FROM 'responsavel_fase';

  INSERT INTO public.kanban_fase_checklist_itens (
    fase_id, ordem, label, tipo, obrigatorio, visivel_candidato
  )
  SELECT f.id, v.ordem, v.label, v.tipo, false, false
  FROM public.kanban_fases f
  JOIN (
    VALUES
      ('mv_modelagem_casa', 1, 'Arquivo PLN', 'anexo'),
      ('mv_modelagem_casa', 2, 'Arquivo DWG', 'anexo'),
      ('mv_modelagem_casa', 3, 'Arquivo IFC', 'anexo'),
      ('mv_modelagem_casa', 4, 'Arquivo SKP', 'anexo'),
      ('mv_modelagem_casa', 5, 'Estrutura', 'checkbox'),
      ('mv_modelagem_casa', 6, 'Paredes', 'checkbox'),
      ('mv_modelagem_casa', 7, 'Lajes', 'checkbox'),
      ('mv_modelagem_casa', 8, 'Cobertura', 'checkbox'),
      ('mv_modelagem_casa', 9, 'Esquadrias', 'checkbox'),
      ('mv_modelagem_casa', 10, 'Vedações', 'checkbox'),
      ('mv_modelagem_casa', 11, 'Mobiliários', 'checkbox'),
      ('mv_modelagem_casa', 12, 'Marcenaria', 'checkbox'),
      ('mv_modelagem_casa', 13, 'Louças e metais', 'checkbox'),
      ('mv_modelagem_casa', 14, 'Envio do arquivo IFC, DWG e SKP para Boss Panel fazer orçamento', 'checkbox'),

      ('mv_modelagem_infra', 1, 'Arquivo IFC', 'anexo'),
      ('mv_modelagem_infra', 2, 'Arquivo DWG', 'anexo'),
      ('mv_modelagem_infra', 3, 'Arquivo PDF', 'anexo'),
      ('mv_modelagem_infra', 4, 'Elétrica/Lógica', 'checkbox'),
      ('mv_modelagem_infra', 5, 'Hidráulica', 'checkbox'),
      ('mv_modelagem_infra', 6, 'Gás', 'checkbox'),
      ('mv_modelagem_infra', 7, 'Iluminação', 'checkbox'),
      ('mv_modelagem_infra', 8, 'Climatização', 'checkbox'),
      ('mv_modelagem_infra', 9, 'Aspiração central', 'checkbox'),
      ('mv_modelagem_infra', 10, 'Painel fotovoltaico', 'checkbox'),

      ('mv_compat_estrutura', 1, 'Arquivo PLN', 'anexo'),
      ('mv_compat_estrutura', 2, 'Arquivo DWG', 'anexo'),
      ('mv_compat_estrutura', 3, 'Arquivo IFC', 'anexo'),
      ('mv_compat_estrutura', 4, 'Arquivo SKP', 'anexo'),
      ('mv_compat_estrutura', 5, 'Estrutura', 'checkbox'),
      ('mv_compat_estrutura', 6, 'Cobertura', 'checkbox'),
      ('mv_compat_estrutura', 7, 'Esquadrias', 'checkbox'),
      ('mv_compat_estrutura', 8, 'Paredes externas e internas', 'checkbox'),

      ('mv_compat_infra', 1, 'Arquivo DWG', 'anexo'),
      ('mv_compat_infra', 2, 'Arquivo IFC', 'anexo'),
      ('mv_compat_infra', 3, 'Arquivo PDF', 'anexo'),

      ('mv_doc_fase1', 1, 'Arquivo DWG', 'anexo'),
      ('mv_doc_fase1', 2, 'Arquivo IFC', 'anexo'),
      ('mv_doc_fase1', 3, 'Arquivo PDF', 'anexo'),
      ('mv_doc_fase1', 4, '1410 - Esquadrias de alumínio', 'checkbox'),
      ('mv_doc_fase1', 5, '1110 - LightWall', 'checkbox'),
      ('mv_doc_fase1', 6, '1130 - Cimentícia', 'checkbox'),
      ('mv_doc_fase1', 7, '1220 - Revestimento externo', 'checkbox'),
      ('mv_doc_fase1', 8, '1320 - Brises', 'checkbox'),

      ('mv_doc_fase2', 1, 'Arquivo DWG', 'anexo'),
      ('mv_doc_fase2', 2, 'Arquivo IFC', 'anexo'),
      ('mv_doc_fase2', 3, 'Arquivo PDF', 'anexo'),
      ('mv_doc_fase2', 4, '1100 - Estrutura cobertura, telha e acabamentos', 'checkbox'),
      ('mv_doc_fase2', 5, '1330 - Forro', 'checkbox'),
      ('mv_doc_fase2', 6, '1510 - Piso, contrapiso e impermeabilização', 'checkbox'),
      ('mv_doc_fase2', 7, '110 - Layout e fachadas', 'checkbox'),
      ('mv_doc_fase2', 8, '1120 - Deck', 'checkbox'),

      ('mv_doc_fase3', 1, 'Arquivo DWG', 'anexo'),
      ('mv_doc_fase3', 2, 'Arquivo IFC', 'anexo'),
      ('mv_doc_fase3', 3, 'Arquivo PDF', 'anexo'),
      ('mv_doc_fase3', 4, '330 - Estrutura casa', 'checkbox'),
      ('mv_doc_fase3', 5, '340 - Escada', 'checkbox'),
      ('mv_doc_fase3', 6, '1200 - Reforço cobertura para lareira', 'checkbox'),
      ('mv_doc_fase3', 7, '1210 - Parede Boss Panel', 'checkbox'),
      ('mv_doc_fase3', 8, '1230 - Reforço para marmoraria e marcenaria', 'checkbox'),
      ('mv_doc_fase3', 9, '1310 - MDF paredes e portas + Drywall', 'checkbox'),
      ('mv_doc_fase3', 10, '1520 - Revestimentos internos', 'checkbox'),

      ('mv_doc_fase4', 1, 'Arquivo DWG', 'anexo'),
      ('mv_doc_fase4', 2, 'Arquivo IFC', 'anexo'),
      ('mv_doc_fase4', 3, 'Arquivo PDF', 'anexo'),
      ('mv_doc_fase4', 4, '1530 - Louças e metais', 'checkbox'),
      ('mv_doc_fase4', 5, '1610 - Projeto de marmoraria', 'checkbox'),
      ('mv_doc_fase4', 6, '1620 - Projeto de marcenaria', 'checkbox'),
      ('mv_doc_fase4', 7, '1630 - Projeto de box e espelhos', 'checkbox')
  ) AS v(slug, ordem, label, tipo)
    ON f.kanban_id = v_kanban
   AND f.slug = v.slug;

  IF EXISTS (
    SELECT 1
    FROM (
      VALUES
        ('mv_modelagem_casa', 14),
        ('mv_modelagem_infra', 10),
        ('mv_aguardar_boss', 0),
        ('mv_compat_estrutura', 8),
        ('mv_compat_infra', 3),
        ('mv_doc_fase1', 8),
        ('mv_doc_fase2', 8),
        ('mv_doc_fase3', 10),
        ('mv_doc_fase4', 7)
    ) AS esperado(slug, n)
    JOIN public.kanban_fases f
      ON f.kanban_id = v_kanban
     AND f.slug = esperado.slug
    LEFT JOIN public.kanban_fase_checklist_itens i
      ON i.fase_id = f.id
     AND i.campo_slug IS DISTINCT FROM 'responsavel_fase'
    GROUP BY esperado.slug, esperado.n
    HAVING COUNT(i.id)::int <> esperado.n
  ) THEN
    RAISE EXCEPTION
      'Contagem de checklist das fases 1–9 não bate com a especificação. Migration 695 abortada.';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM public.kanban_fase_checklist_itens i
    JOIN public.kanban_fases f ON f.id = i.fase_id
    WHERE f.kanban_id = v_kanban
      AND f.slug = ANY (v_slugs)
      AND i.obrigatorio IS DISTINCT FROM false
  ) THEN
    RAISE EXCEPTION
      'Algum item das fases 1–9 ficou obrigatório. Migration 695 abortada.';
  END IF;

  SELECT f.nome, f.sla_dias, COUNT(i.id)::int
    INTO v_conc_nome_depois, v_conc_sla_depois, v_conc_depois
  FROM public.kanban_fases f
  LEFT JOIN public.kanban_fase_checklist_itens i ON i.fase_id = f.id
  WHERE f.kanban_id = v_kanban
    AND f.slug = 'mv_concluido'
  GROUP BY f.nome, f.sla_dias;

  IF v_conc_nome_depois IS DISTINCT FROM v_conc_nome
     OR v_conc_sla_depois IS DISTINCT FROM v_conc_sla
     OR v_conc_depois IS DISTINCT FROM v_conc_antes THEN
    RAISE EXCEPTION
      'mv_concluido foi alterada. Migration 695 abortada.';
  END IF;
END
$mig$;

NOTIFY pgrst, 'reload schema';
