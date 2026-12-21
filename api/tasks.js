// GET /api/tasks?mes=AAAA-MM
// Devolve as tarefas do cliente logado, já mapeadas para o painel.
// O workspace vem SEMPRE da sessão, nunca de parâmetro do navegador.

const { sendJson, getQuery } = require('../lib/http');
const { getSessionClient } = require('../lib/auth');
const { getAll, cached, isMock } = require('../lib/ekyte');
const { mapearTarefa } = require('../lib/mapear');
const { tagsOcultas, ehInterna } = require('../lib/tags');
const colunasCfg = require('../config/colunas');

const TZ = 'America/Sao_Paulo';

function mesAtual() {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit' }).format(new Date());
}

function intervaloDoMes(mes) {
  const [ano, m] = mes.split('-').map(Number);
  const ultimo = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  return { de: `${mes}-01`, ate: `${mes}-${String(ultimo).padStart(2, '0')}` };
}

async function buscarWorkspace(workspaceId, mes, aoVivo) {
  const { de, ate } = intervaloDoMes(mes);
  const consultas = [
    // Concluídas dentro do mês
    getAll('/v1.1/tasks', { workspaceId, status: 30, resolvedDateFrom: de, resolvedDateTo: ate }),
  ];
  if (aoVivo) {
    // Mês atual: tudo que está aberto agora, independentemente de quando foi criado
    consultas.push(getAll('/v1.1/tasks', { workspaceId, status: 10 }));
    consultas.push(getAll('/v1.1/tasks', { workspaceId, status: 20 }));
  } else {
    // Meses anteriores: o que foi criado no mês e ainda está aberto
    consultas.push(getAll('/v1.1/tasks', { workspaceId, status: 10, createdFrom: de, createdTo: ate }));
    consultas.push(getAll('/v1.1/tasks', { workspaceId, status: 20, createdFrom: de, createdTo: ate }));
  }
  const resultados = await Promise.all(consultas);
  return resultados.flat();
}

module.exports = async (req, res) => {
  try {
    const cliente = getSessionClient(req);
    if (!cliente) return sendJson(res, 401, { erro: 'Sessão expirada. Entre novamente.' });

    const workspaceIds = (cliente.workspaceIds || []).map(String).filter((w) => /^\d+$/.test(w));
    if (!workspaceIds.length) return sendJson(res, 500, { erro: 'Cliente sem workspaceIds configurados.' });

    const atual = mesAtual();
    let mes = getQuery(req).mes || atual;
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes) || mes > atual) mes = atual;
    const aoVivo = mes === atual;

    const opcoes = {
      mostrarLink: process.env.SHOW_EKYTE_LINK !== '0',
      mostrarDescricao: process.env.SHOW_DESCRIPTION === '1',
    };

    const tarefas = await cached(`${cliente.slug}|${mes}`, async () => {
      const brutas = (await Promise.all(workspaceIds.map((w) => buscarWorkspace(w, mes, aoVivo)))).flat();
      const vistos = new Set();
      const lista = [];
      const ocultas = tagsOcultas();
      for (const t of brutas) {
        // Garantia extra: descarta qualquer tarefa que não seja dos workspaces do cliente
        if (t.workspaceId !== undefined && t.workspaceId !== null && !workspaceIds.includes(String(t.workspaceId))) continue;
        // Tarefas internas (tag em TAGS_OCULTAS) nunca saem do servidor
        if (ehInterna(t, ocultas)) continue;
        const m = mapearTarefa(t, cliente, opcoes);
        if (m.situacaoNum === 40 || vistos.has(m.id)) continue;
        vistos.add(m.id);
        lista.push(m);
      }
      return lista;
    });

    return sendJson(res, 200, {
      mes,
      aoVivo,
      atualizadoEm: new Date().toISOString(),
      demo: isMock(),
      colunas: colunasCfg.colunas,
      tarefas,
    });
  } catch (e) {
    console.error('[api/tasks]', e.message);
    return sendJson(res, e.status && e.status >= 400 ? e.status : 500, { erro: e.message || 'Erro ao buscar tarefas.' });
  }
};
