// POST /api/setup  { senhaAdmin, recurso, workspaceId?, senhaCliente? }
// Ferramentas de configuração para a equipe (protegidas por ADMIN_PASSWORD):
//   recurso = "workspaces" -> lista os workspaces (para achar o ID de cada cliente)
//   recurso = "fluxos"     -> lista tipos de tarefa e etapas dos fluxos
//   recurso = "etapas"     -> etapas em uso nas tarefas ativas de um workspace, e a coluna atual de cada uma
//   recurso = "amostra"    -> nomes dos campos que a API devolve numa tarefa (para conferir o mapeamento)
//   recurso = "hash"       -> gera o hash da senha de um cliente para o CLIENTS_JSON

const { sendJson, readBody, sleep } = require('../lib/http');
const { checkAdmin, hashPassword } = require('../lib/auth');
const { ekyteGet, getAll, resolveArray } = require('../lib/ekyte');
const { colunaDe } = require('../lib/mapear');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return sendJson(res, 405, { erro: 'Método não permitido.' });
  try {
    const body = await readBody(req);
    if (!checkAdmin(body.senhaAdmin)) {
      await sleep(800);
      return sendJson(res, 401, { erro: 'Senha de administrador incorreta (ou ADMIN_PASSWORD não configurada, mínimo 12 caracteres).' });
    }
    const ws = body.workspaceId && /^\d+$/.test(String(body.workspaceId)) ? String(body.workspaceId) : null;

    switch (body.recurso) {
      case 'workspaces': {
        const rows = resolveArray(await ekyteGet('/v1.0/workspaces'));
        return sendJson(res, 200, {
          resultado: rows.map((w) => ({
            id: w.Id ?? w.id,
            nome: w.Name ?? w.name,
            ativo: w.Active ?? w.active,
            squadId: w.squadId ?? w.SquadId ?? null,
          })),
        });
      }
      case 'fluxos': {
        const rows = resolveArray(await ekyteGet('/v1.0/task-types'));
        return sendJson(res, 200, { resultado: rows });
      }
      case 'etapas': {
        if (!ws) return sendJson(res, 400, { erro: 'Informe o ID do workspace.' });
        const tarefas = await getAll('/v1.1/tasks', { workspaceId: ws, status: 10 });
        const contagem = {};
        for (const t of tarefas) {
          const etapa = t.phase || '(sem etapa)';
          contagem[etapa] = (contagem[etapa] || 0) + 1;
        }
        return sendJson(res, 200, {
          resultado: Object.entries(contagem)
            .sort((a, b) => b[1] - a[1])
            .map(([etapa, qtd]) => ({ etapa, tarefasAtivas: qtd, colunaNoPainel: colunaDe(10, etapa) })),
        });
      }
      case 'amostra': {
        if (!ws) return sendJson(res, 400, { erro: 'Informe o ID do workspace.' });
        const rows = resolveArray(await ekyteGet('/v1.1/tasks', { workspaceId: ws, status: 10, page: 1 }));
        const t = rows[0];
        if (!t) return sendJson(res, 200, { resultado: 'Nenhuma tarefa ativa nesse workspace.' });
        const campos = {};
        for (const [k, v] of Object.entries(t)) {
          campos[k] = v === null ? null : typeof v === 'object' ? '[objeto/lista]' : String(v).slice(0, 60);
        }
        return sendJson(res, 200, { resultado: campos });
      }
      case 'hash': {
        const s = body.senhaCliente;
        if (!s || String(s).length < 10) return sendJson(res, 400, { erro: 'Use uma senha de cliente com pelo menos 10 caracteres.' });
        return sendJson(res, 200, { resultado: hashPassword(s) });
      }
      default:
        return sendJson(res, 400, { erro: 'Recurso desconhecido.' });
    }
  } catch (e) {
    console.error('[api/setup]', e.message);
    return sendJson(res, 500, { erro: e.message || 'Erro na consulta.' });
  }
};
