# Painel de Demandas · eKyte

Painel para clientes acompanharem suas demandas em tempo real, alimentado direto pela API pública do eKyte (sem planilha no meio). Mesmo modelo do painel do Grupo Dass: indicadores, saúde por frente, resumo semanal, atrasos e kanban por status.

## Como funciona

```
Navegador do cliente  →  /api/tasks (Vercel)  →  api.ekyte.com/v1.1/tasks
        (só vê o que o servidor manda)   (a chave fica aqui)
```

- A chave do eKyte fica **só** nas variáveis de ambiente da Vercel. Ela nunca chega ao navegador.
- Cada cliente tem **a sua senha**, e cada senha fica presa aos **workspaces daquele cliente**. O workspace vem da sessão, nunca de um parâmetro que o cliente consiga alterar.
- O servidor envia ao navegador apenas os campos necessários (título, etapa, prioridade, prazos, responsável, canal, projeto). Descrição e comentários ficam de fora por padrão.
- Atualiza sozinho a cada 60 segundos no mês atual; meses anteriores aparecem como "congelados".

## Estrutura

| Pasta / arquivo | O que é |
|---|---|
| `api/tasks.js` | Busca as tarefas do cliente logado no eKyte e devolve no formato do painel |
| `api/login.js`, `api/logout.js`, `api/me.js` | Login por senha de cliente e sessão (cookie assinado) |
| `api/setup.js` + `public/setup.html` | Ferramentas internas: listar workspaces, ver etapas, gerar senha de cliente |
| `config/colunas.js` | **Como cada etapa do eKyte vira coluna do kanban** (ajuste aqui) |
| `lib/mapear.js` | Tradução dos campos do eKyte para o painel |
| `public/` | O painel (HTML, CSS e JS, sem framework) |
| `scripts/dev-server.js` | Servidor local para testar sem a Vercel |

Não tem dependências para instalar. Precisa só de Node 18 ou mais novo.

## Passo a passo

### 1. Testar em modo demonstração (opcional, sem chave)

```bash
cp .env.example .env
# no .env: deixe EKYTE_API_KEY vazia, coloque MOCK=1
npm run hash -- "senha-demo-123"     # cole o resultado no campo "senha" do CLIENTS_JSON
npm run dev
```

Abra http://localhost:3000 e entre com `senha-demo-123`. Os dados são fictícios.

### 2. Pegar a chave do eKyte

No eKyte: **Minha Empresa → aba BI / Data Driven → Token de acesso**.
A API é dos planos Extremo e Enterprise. Se a aba não aparecer, falar com o suporte do eKyte.

Trate a chave como senha: ela dá acesso aos dados de **todos** os clientes da empresa. Não mande por chat ou e-mail e não coloque no código.

### 3. Publicar na Vercel

1. Suba esta pasta para um repositório **privado** no GitHub.
2. Na Vercel: **Add New → Project** → importe o repositório. Framework: **Other**. Não precisa de comando de build.
3. Em **Settings → Environment Variables**, cadastre:

| Variável | Valor |
|---|---|
| `EKYTE_API_KEY` | a chave do eKyte |
| `SESSION_SECRET` | texto aleatório com 32+ caracteres |
| `ADMIN_PASSWORD` | senha da página `/setup` (12+ caracteres), só para a equipe |
| `CLIENTS_JSON` | os clientes (ver passo 5) |
| `BRAND_NAME` / `BRAND_TAGLINE` | ex.: `V4 Colli&Co` / `Apenas resultado importa.` |
| `SHOW_EKYTE_LINK` | `1` mostra o link "eKyte" nos cards; `0` esconde (use 0 se o cliente não tem acesso ao eKyte) |
| `SHOW_DESCRIPTION` | `0` (padrão). Só ligue se as descrições das tarefas forem escritas para o cliente ler |
| `TAGS_OCULTAS` | tags de tarefas internas, que nunca aparecem no painel. Padrão: `INTERNA`. Várias separadas por vírgula |

4. Faça **Redeploy** (variáveis só valem no deploy seguinte).

Para gerar o `SESSION_SECRET`: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`

### 4. Descobrir os IDs e conferir as etapas

Abra `https://SEU-PAINEL.vercel.app/setup`, digite o `ADMIN_PASSWORD` e use:

- **Listar workspaces**: ID de cada cliente.
- **Etapas em uso e coluna no painel**: mostra cada etapa das tarefas ativas de um workspace e em qual coluna ela vai cair. Se alguma estiver errada, ajuste `config/colunas.js` e faça novo deploy.
- **Campos de uma tarefa**: confere quais campos a API devolve na conta de vocês.

### 5. Cadastrar um cliente

1. Na página `/setup`, em "Gerar senha de cliente", digite a senha que o cliente vai usar (10+ caracteres, diferente para cada cliente) e copie o hash gerado.
2. Acrescente o cliente no `CLIENTS_JSON` (tudo numa linha só):

```json
{
  "grupo-dass": {
    "nome": "Grupo Dass",
    "senha": "scrypt$....$....",
    "workspaceIds": [1234, 5678],
    "frentes": { "1234": "New Balance", "5678": "Umbro" }
  },
  "outro-cliente": {
    "nome": "Outro Cliente",
    "senha": "scrypt$....$....",
    "workspaceIds": [9012]
  }
}
```

- `workspaceIds`: um ou mais workspaces do cliente. Com mais de um, o painel mostra "Saúde por frente" e o filtro de frente; com um só, agrupa por projeto.
- `frentes` (opcional): nome amigável de cada workspace.

3. Redeploy. Mande ao cliente o link e a senha **em texto puro** (o hash fica só na Vercel).

Para tirar o acesso de um cliente, apague-o do `CLIENTS_JSON` e faça redeploy: a sessão dele deixa de valer na hora.

## Como o eKyte vira o painel

| Painel | Campo no eKyte |
|---|---|
| Coluna do kanban | situação (concluída → Concluído; pausada → Bloqueado) + etapa atual, via `config/colunas.js` |
| Prioridade | `priority` (400 Urgente, 300 Alta, 200 Média, 100 Baixa) |
| Atrasada | prazo atual vencido e tarefa **ativa** (pausadas não contam) |
| Frente | workspace (ou o nome definido em `frentes`) |
| Projeto / Tipo / Canal | `project`, `ctcTaskType`, `channel` |
| Responsável | `executor` |
| Semana | dia do mês da criação/conclusão (semana 1 = dias 1 a 7) |

**O painel só é tão bom quanto o cadastro no eKyte.** Para ele ficar completo, as tarefas precisam ter prazo, prioridade, projeto e canal preenchidos, e a etapa precisa ser avançada no eKyte conforme o trabalho anda.

## Pontos a confirmar no primeiro teste com a chave real

- **Códigos de situação**: o código usa `status=10/20/30` (ativas, pausadas, concluídas), como na documentação principal da API. Se a consulta vier vazia, confira em `/setup → Campos de uma tarefa`.
- **Paginação**: o código busca todas as páginas e para sozinho quando não vêm registros novos (até 40 páginas por consulta).
- **Volume**: cada carregamento faz 3 consultas por workspace. Há um cache de 60 segundos (`CACHE_SECONDS`) para não sobrecarregar o eKyte.

## Tarefas internas

Tarefas com a tag **INTERNA** no eKyte não aparecem no painel: o servidor descarta essas tarefas antes de enviar qualquer dado ao navegador, então elas também ficam fora dos indicadores, atrasos e kanban.

- A comparação ignora maiúsculas e acentos, mas é exata: `Interna` esconde, `internacional` não.
- Para usar outras tags, cadastre `TAGS_OCULTAS` na Vercel (ex.: `INTERNA, uso interno`) e faça Redeploy.
- Para conferir, use `/setup → Tags em uso`: mostra as tags das tarefas abertas de um workspace e quantas ficam ocultas.
- Uma tarefa interna **sem** a tag aparece para o cliente. Combine a regra com o time.

## Segurança

- Senhas de clientes são guardadas como hash (scrypt); o login espera ~1 s a cada erro para dificultar tentativas.
- Cookie de sessão `HttpOnly`, `Secure`, assinado, válido por 7 dias (`SESSION_DAYS`).
- Páginas marcadas como `noindex` e bloqueadas para abrir dentro de outros sites.
- Nunca suba o arquivo `.env` para o GitHub (já está no `.gitignore`).
- Se a chave do eKyte vazar, revogue em Minha Empresa e gere outra.
