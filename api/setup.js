// POST /api/setup  { senhaAdmin, recurso, workspaceId?, senhaCliente? }
// Ferramentas de configuração para a equipe (protegidas por ADMIN_PASSWORD):
//   recurso = "workspaces" -> lista os workspaces (para achar o ID de cada cliente)
//   recurso = "fluxos"     -> lista tipos de tarefa e etapas dos fluxos
//   recurso = "etapas"     -> etapas em uso nas tarefas ativas de um workspace, e a coluna atual de cada uma
//   recurso = "amostra"    -> nomes dos campos que a API devolve numa tarefa (para conferir o mapeamento)
//   recurso = "tags"       -> tags usadas nas tarefas abertas de um workspace e quais ficam ocultas no painel
//   recurso = "hash"       -> gera o hash da senha de um cliente para o CLIENTS_JSON

const { sendJson, readBody, sleep } = require('../lib/http');
const { tagsOcultas, tagsDaTarefa, ehInterna } = require('../lib/tags');
const { checkAdmin, hashPassword, verifyPassword, parseClients } = require('../lib/auth');

// Confere a configuração sem mostrar nenhum valor secreto.
function diagnostico(senhaTeste) {
  const r = {};
  const secret = process.env.SESSION_SECRET || '';
  r.SESSION_SECRET = !secret ? 'FALTANDO' : secret.length < 32 ? `CURTO DEMAIS (${secret.length} caracteres, mínimo 32)` : `ok (${secret.length} caracteres)`;
  r.EKYTE_API_KEY = process.env.EKYTE_API_KEY ? 'ok (preenchida)' : 'FALTANDO';
  r.ADMIN_PASSWORD = 'ok';

  const raw = process.env.CLIENTS_JSON;
  if (!raw) {
    r.CLIENTS_JSON = 'FALTANDO';
    return r;
  }
  let clientes;
  try {
    clientes = parseClients(raw);
  } catch (e) {
    const pos = Number((String(e.message).match(/position (\d+)/) || [])[1]);
    const trecho = Number.isFinite(pos)
      ? raw.slice(Math.max(0, pos - 40), pos + 40).replace(/[0-9a-f$]{12,}/gi, '…')
      : null;
    r.CLIENTS_JSON = 'JSON INVÁLIDO: o texto foi alterado ao colar. Cole de novo o modelo completo.';
    r.detalhe = e.message;
    if (trecho) r.trechoComProblema = trecho;
    r.tamanho = `${raw.length} caracteres`;
    return r;
  }
  r.CLIENTS_JSON = `ok (${Object.keys(clientes).length} cliente(s))`;
  r.clientes = {};
  for (const [slug, c] of Object.entries(clientes)) {
    const partes = String(c.senha || '').split('$');
    const senhaOk = partes.length === 3 && partes[0] === 'scrypt' && /^[0-9a-f]{32}$/.test(partes[1]) && /^[0-9a-f]{64}$/.test(partes[2]);
    r.clientes[slug] = {
      nome: c.nome || '(sem nome)',
      senha: senhaOk ? 'hash ok' : 'HASH INVÁLIDO: confira se colou o texto completo, sem aspas a mais',
      workspaceIds: Array.isArray(c.workspaceIds) && c.workspaceIds.length ? c.workspaceIds : 'FALTANDO',
      frentes: c.frentes || '(não definidas)',
    };
  }
  if (senhaTeste) {
    const dono = Object.entries(clientes).find(([, c]) => verifyPassword(senhaTeste, c.senha));
    r.testeDaSenha = dono
      ? `A senha digitada no bloco 3 entra como "${dono[1].nome || dono[0]}".`
      : 'A senha digitada no bloco 3 NÃO confere com nenhum cliente.';
  }
  return r;
}
const { ekyteGet, getAll, resolveArray } = require('../lib/ekyte');
const { colunaDe, semAcento } = require('../lib/mapear');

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
      case 'tags': {
        if (!ws) return sendJson(res, 400, { erro: 'Informe o ID do workspace.' });
        const ocultas = tagsOcultas();
        const tarefas = (await Promise.all([
          getAll('/v1.1/tasks', { workspaceId: ws, status: 10 }),
          getAll('/v1.1/tasks', { workspaceId: ws, status: 20 }),
        ])).flat();
        const contagem = {};
        const exemplosComVariasTags = [];
        let ocultadas = 0;
        for (const t of tarefas) {
          const tags = tagsDaTarefa(t);
          for (const tag of tags) contagem[tag] = (contagem[tag] || 0) + 1;
          if (ehInterna(t, ocultas)) ocultadas++;
          if (tags.length > 1 && exemplosComVariasTags.length < 3) {
            exemplosComVariasTags.push({ comoVemDoEkyte: t.tags, comoOPainelLe: tags });
          }
        }
        return sendJson(res, 200, {
          resultado: {
            tagsOcultasConfiguradas: [...ocultas],
            tarefasAbertas: tarefas.length,
            tarefasQueFicamOcultas: ocultadas,
            tags: Object.entries(contagem)
              .sort((a, b) => b[1] - a[1])
              .map(([tag, qtd]) => ({ tag, tarefas: qtd, ocultaNoPainel: ocultas.has(semAcento(tag)) })),
            exemplosComVariasTags: exemplosComVariasTags.length ? exemplosComVariasTags : 'Nenhuma tarefa aberta com mais de uma tag.',
          },
        });
      }
      case 'hash': {
        const s = body.senhaCliente;
        if (!s || String(s).length < 10) return sendJson(res, 400, { erro: 'Use uma senha de cliente com pelo menos 10 caracteres.' });
        return sendJson(res, 200, { resultado: hashPassword(s) });
      }
      case 'diagnostico':
        return sendJson(res, 200, { resultado: diagnostico(body.senhaCliente) });
      default:
        return sendJson(res, 400, { erro: 'Recurso desconhecido.' });
    }
  } catch (e) {
    console.error('[api/setup]', e.message);
    return sendJson(res, 500, { erro: e.message || 'Erro na consulta.' });
  }
};
