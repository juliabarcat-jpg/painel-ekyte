// Como cada etapa do eKyte vira uma coluna do kanban.
//
// Ordem de decisão para cada tarefa:
//  1. Concluída no eKyte (situação 30)  -> "Concluído"
//  2. Pausada no eKyte (situação 20)    -> "Bloqueado"
//  3. Nome da etapa listado em `etapas` -> a coluna indicada
//  4. Nome da etapa contém uma palavra de `palavrasChave` -> a coluna indicada
//  5. Qualquer outro caso               -> `padrao`
//
// Dica: use a página /setup ("Etapas em uso") para ver os nomes exatos das
// etapas dos seus fluxos e preencher `etapas` abaixo.
// Os nomes são comparados sem acento e sem diferenciar maiúsculas.
//
// Regra combinada: "Em aprovação" é só o que está esperando o CLIENTE.
// Aprovações e validações internas contam como "Em andamento".

module.exports = {
  colunas: ['A iniciar', 'Em andamento', 'Em aprovação', 'Bloqueado', 'Concluído'],

  // Etapas reais dos fluxos (levantadas na /setup em 17/12/2026):
  etapas: {
    // A iniciar
    'Briefing': 'A iniciar',

    // Em andamento
    'Planejamento GT': 'Em andamento',
    '[Edição] desenvolvimento': 'Em andamento',
    '[Design] criação': 'Em andamento',
    '[Copy] criação': 'Em andamento',
    'Construção': 'Em andamento',
    'Refação': 'Em andamento',
    'Configuração - GT': 'Em andamento',
    'Configuração - TECH': 'Em andamento',
    'Execução [ACC]': 'Em andamento',
    '[Design] revisão': 'Em andamento',
    'Análise': 'Em andamento',
    'Acompanhamento': 'Em andamento',
    'Publicação': 'Em andamento',
    '[Campanha] veiculação': 'Em andamento',
    'Aprovação - interna': 'Em andamento',
    'Validação - head': 'Em andamento',
    'Validação - account': 'Em andamento',

    // Em aprovação (esperando o cliente)
    'Aprovação - cliente': 'Em aprovação',
    'Aprovação Cliente [ACC]': 'Em aprovação',
  },

  // Regras por palavra, para etapas novas que ainda não estão na lista acima:
  palavrasChave: [
    { contem: ['aprovacao - cliente', 'aprovacao cliente', 'aprovacao do cliente', 'validacao - cliente', 'validacao cliente'], coluna: 'Em aprovação' },
    { contem: ['bloque', 'impedi', 'aguardando cliente', 'pendente cliente'], coluna: 'Bloqueado' },
    { contem: ['backlog', 'a fazer', 'to do', 'briefing', 'triagem', 'nao iniciad'], coluna: 'A iniciar' },
  ],

  padrao: 'Em andamento',
};
