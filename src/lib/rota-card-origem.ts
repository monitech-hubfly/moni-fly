/**
 * Abre o card no funil correto a partir de um card_id nativo (kanban_cards).
 * Chamados Sirene / externos sem `card_id` usam rotas de fallback.
 * Nota: `origem=legado` foi removido — esta função é chamada somente com IDs de kanban_cards (nativos).
 */
export function rotaCardOrigem(kanbanNome: string, cardId: string | null | undefined): string {
  const nome = (kanbanNome ?? '').trim();
  const c = cardId != null && String(cardId).trim() !== '' ? String(cardId).trim() : '';
  if (!c) {
    if (nome === 'Sirene') return '/sirene/chamados';
    if (nome === 'Externo') return '/sirene/chamados';
    return '/funil-stepone';
  }
  const q = encodeURIComponent(c);
  switch (nome) {
    case 'Funil Step One':
      return `/funil-stepone?card=${q}`;
    case 'Funil Loteadores':
      return `/loteadores?card=${q}`;
    case 'Funil Portfólio':
      return `/portfolio?card=${q}&origem=legado`;
    case 'Funil Acoplamento':
      return `/funil-acoplamento?card=${q}`;
    case 'Funil Jurídico':
      return '/hub-funis';
    case 'Funil Divify':
    case 'Funil Moní Capital':
      return `/funil-moni-capital?card=${q}`;
    case 'Funding':
      return `/funil-funding?card=${q}`;
    case 'Funil Contratações':
      return `/funil-contratacoes?card=${q}`;
    case 'Funil Produto':
      return `/funil-produto?card=${q}`;
    case 'Funil Modelo Virtual':
      return `/funil-modelo-virtual?card=${q}`;
    case 'Funil Homologações':
      return `/funil-homologacoes?card=${q}`;
    case 'Funil Projeto Legal':
      return `/funil-projeto-legal?card=${q}`;
    case 'Funil Projetos Locais':
      return `/projetos-locais?card=${q}`;
    case 'Funil Showroom':
      return `/funil-showroom?card=${q}`;
    case 'Funil IMOB':
      return `/funil-imob?card=${q}`;
    case 'Funil Permuteiro – Terrenos':
      return `/funil-permuteiro?card=${q}`;
    case 'Funil Projetos Legais':
      return `/projetos-legais?card=${q}`;
    case 'Funil Pré Obra e Obra':
    case 'Funil Operações':
      return `/operacoes?card=${q}`;
    case 'Funil Contabilidade':
      return `/painel-contabilidade?card=${q}`;
    case 'Funil Crédito Obra':
    case 'Funil Cash Me':
    case 'Funil Crédito':
      return `/funil-credito-obra?card=${q}`;
    case 'Funil Gravação de Vídeos Externos':
      return `/marketing/gravacao-videos-externos?card=${q}`;
    case 'Funil Programação de Conteúdo Semanal':
      return `/marketing/programacao-conteudo-semanal?card=${q}`;
    case 'Funil Série Inc. to Fly':
      return `/marketing/serie-inc-to-fly?card=${q}`;
    case 'Funil Moní Care':
      return `/manutencoes/moni-care?card=${q}`;
    case 'Sirene':
      return '/sirene/chamados';
    case 'Externo':
      return '/sirene/chamados';
    default:
      return `/funil-stepone?card=${q}`;
  }
}
