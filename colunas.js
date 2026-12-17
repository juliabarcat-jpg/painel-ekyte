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

module.exports = {
  colunas: ['A iniciar', 'Em andamento', 'Em aprovação', 'Bloqueado', 'Concluído'],

  // Mapeamento exato (preencha com as etapas reais de vocês):
  etapas: {
    // 'briefing': 'A iniciar',
    // 'producao': 'Em andamento',
    // 'aprovacao cliente': 'Em aprovação',
    // 'aguardando cliente': 'Bloqueado',
  },

  // Regras por palavra, usadas quando a etapa não está em `etapas`:
  palavrasChave: [
    { contem: ['aprova', 'revisa', 'valida'], coluna: 'Em aprovação' },
    { contem: ['bloque', 'impedi', 'aguardando cliente', 'pendente cliente'], coluna: 'Bloqueado' },
    { contem: ['backlog', 'a fazer', 'to do', 'fila', 'planej', 'briefing', 'triagem', 'nao iniciad'], coluna: 'A iniciar' },
  ],

  padrao: 'Em andamento',
};
