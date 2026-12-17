# Portal do Franqueado — Resumo para retomada em fevereiro (handoff para Ingrid)

Projeto pausado em outubro/2026. Este documento existe pra quem for continuar (Ingrid) não precisar reconstruir o histórico de decisões lendo a conversa inteira. Baseado em portal-franqueado-especificacao-permissoes.md e portal-franqueado-prompts-cursor.md (documentos completos, vivos, no mesmo projeto Claude).

## O que é

Expansão do Hub Fly para dar login próprio aos franqueados: acompanhar os próprios empreendimentos nos funis Portfólio e Operações (Pré-Obra/Obra), e abrir chamados com o time interno (recorte da Sirene). Especificação de permissões campo a campo já está fechada para esse escopo original (ver seção 2-7 do doc de especificação).

## O que já foi implementado e validado em DEV

- Fluxo de cadastro/convite do franqueado (token, /portal-frank/cadastro) — já existia, só mapeado (Prompt 1).
- franqueado_id obrigatório no convite; campo Sócios liberado pra ver/editar no cadastro (Prompt 2).
- Migrations 567 a 571, todas já rodadas no Supabase DEV por Fernanda (SQL Editor, manual — Cursor não tem credencial de conexão direta com o banco):
  - 567 — tabela card_edicoes_pendentes (fila de aprovação), RLS ligada, sem policy ainda.
  - 568 — coluna visivel_franqueado em sirene_anexos e chamado_anexos.
  - 569 — frank só lê cards de Portfólio/Operações da própria rede.
  - 570 e 571 — fecharam várias policies USING (true)/FOR ALL que deixavam o frank escrever direto no banco (em processo_step_one, kanban_fase_checklist_respostas, franqueado_empresas, condominios, condominios_lotes e nas 3 tabelas legadas do Step One).

Nenhuma dessas migrations foi promovida pra produção. Só existem no DEV.

## O que ficou pela metade

- Migration 572 — redigida e revisada, NUNCA aplicada. Fecharia dois buracos reais que sobraram depois da 570/571 (condominios_authenticated e três policies em condominios_lotes, todas efetivamente abertas pra qualquer usuário autenticado) e removeria de vez o acesso do franqueado às 3 tabelas legadas do Step One. Importante: essa parte de bloquear o Step One pode estar errada agora — ver próximo item.
- Prompts 5 a 8 do playbook não foram enviados ao Cursor: fluxo de edição com aprovação (5), board/modal do card pro frank (6), filtro de @menção em observações/chamados (7), recorte da Sirene + toggle de anexo visível (8).
- Duas perguntas em aberto sem resposta: o que é subchamado_anexos e se o franqueado precisa ver algum anexo lá (bloqueia o Prompt 8); e se a tela de validação trimestral também deveria mostrar/editar Sócios (hoje só a tela de cadastro inicial mostra).

## O ponto mais importante pra resolver antes de continuar

Na última conversa antes da pausa, Fernanda trouxe uma mudança de escopo grande: o franqueado também deveria ver E EDITAR o funil de Step One — que até então era pra ficar 100% oculto pra ele (é o que as migrations 570/571 e o rascunho da 572 implementam).

Essa mudança nunca foi detalhada nem decidida de verdade — fiquei de levantar com a Fernanda, campo a campo, o que no Step One seria só leitura, o que seria edição direta e o que seria edição com aprovação (igual fizemos pros outros funis), e a conversa pausou antes dela responder.

Isso significa que, antes de tocar em qualquer coisa do Step One, quem retomar precisa:

1. Fechar com a Fernanda o levantamento campo a campo do Step One (mesmo modelo da seção 5 da especificação).
2. Rever a migration 570 (já aplicada no DEV), que hoje deixa o franqueado só ler processo_step_one — bate de frente com "editar" se essa decisão for mantida.
3. Rever a seção 5.2 da especificação (bloqueio total das tabelas legadas do Step One) e o rascunho da migration 572 — ambos presumem que o franqueado não acessa Step One, o que pode ter mudado.

Sem resolver isso, não aplicar a migration 572 como está rascunhada.

## Acesso que quem for continuar vai precisar

- Repositório GitHub Moni-Hubfly/hub-fly (branch de trabalho: funcionalidade-fernanda, ou uma sub-branch a partir dela).
- Cursor configurado apontando pro repositório.
- Acesso ao SQL Editor do Supabase DEV (bgaadvfucnrkpimaszjv.supabase.co) pra rodar migrations manualmente — o ambiente do Cursor não tem credencial de conexão direta com o banco.
- Eventualmente acesso ao Supabase PROD (aydryzoxqnwnbybvgiug.supabase.co), só quando o conjunto de migrations estiver validado em DEV.
