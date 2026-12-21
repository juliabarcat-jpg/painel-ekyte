// Converte a tarefa bruta do eKyte para o formato que o painel usa.
// O painel NUNCA recebe o registro bruto: só os campos abaixo saem do servidor.

const colunasCfg = require('../config/colunas');

const PRIORIDADES = { 400: 'Urgente', 300: 'Alta', 200: 'Média', 100: 'Baixa', 10: 'Não priorizada' };
const SITUACOES = { 10: 'Ativa', 20: 'Pausada', 30: 'Concluída', 40: 'Cancelada' };

function pick(obj, ...keys) {
  for (const k of keys) {
    const v = obj[k];
    if (v !== undefined && v !== null && v !== '') return v;
  }
  return null;
}

function nome(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === 'object') return v.name || v.nome || v.email || null;
  const s = String(v).trim();
  return s || null;
}

// Datas do eKyte vêm sem fuso (horário de Brasília). Normaliza para ISO.
function data(v) {
  if (!v) return null;
  let s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) s += 'T00:00:00';
  s = s.replace(/(\.\d{3})\d+/, '$1');
  if (!/[zZ]$|[+-]\d{2}:?\d{2}$/.test(s)) s += '-03:00';
  const d = new Date(s);
  return isNaN(d) ? null : d.toISOString();
}

// Prazos do eKyte vêm como meia-noite do dia (ex.: 2026-09-21T00:00:00).
// O prazo vale até o fim desse dia, senão a tarefa aparece atrasada no próprio dia.
function dataPrazo(v) {
  if (!v) return null;
  const s = String(v).trim().replace(/^(\d{4}-\d{2}-\d{2})(T00:00:00(\.0+)?)?$/, '$1T23:59:59');
  return data(s);
}

function semAcento(s) {
  return String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
}

function colunaDe(situacao, etapa) {
  if (situacao === 30) return 'Concluído';
  if (situacao === 20) return 'Bloqueado';
  const e = semAcento(etapa);
  const exatos = {};
  for (const [k, v] of Object.entries(colunasCfg.etapas || {})) exatos[semAcento(k)] = v;
  if (e && exatos[e]) return exatos[e];
  for (const regra of colunasCfg.palavrasChave || []) {
    if (regra.contem.some((p) => e.includes(semAcento(p)))) return regra.coluna;
  }
  return colunasCfg.padrao;
}

function linkEkyte(id) {
  return `https://app.ekyte.com/#/tasks/list/${encodeURIComponent(id)}/edit`;
}

function mapearTarefa(t, cliente, opcoes = {}) {
  const id = pick(t, 'id', 'Id');
  let situacao = Number(pick(t, 'situation', 'status'));
  const concluidaEm = data(pick(t, 'resolvedDate', 'concludedIn'));
  if (!SITUACOES[situacao]) situacao = concluidaEm ? 30 : 10;

  const etapa = nome(pick(t, 'phase')) || '';
  const prazo = dataPrazo(pick(t, 'currentDueDate', 'originalDueDate'));
  const prazoEtapa = dataPrazo(pick(t, 'phaseDueDate'));
  const prioridadeNum = Number(pick(t, 'priority')) || 10;
  const workspaceId = pick(t, 'workspaceId');
  const frentes = cliente.frentes || {};
  const agora = Date.now();
  const ativa = situacao === 10; // só tarefas ATIVAS contam como atrasadas (pausadas não)
  const atrasada = ativa && !!prazo && new Date(prazo).getTime() < agora;
  const etapaAtrasada = ativa && !!prazoEtapa && new Date(prazoEtapa).getTime() < agora;

  const tarefa = {
    id: String(id),
    titulo: nome(pick(t, 'title', 'subject')) || '(sem título)',
    workspaceId: workspaceId !== null ? String(workspaceId) : null,
    frente: frentes[String(workspaceId)] || nome(pick(t, 'workspace')) || '',
    projeto: nome(pick(t, 'project')) || '',
    tipo: nome(pick(t, 'ctcTaskType', 'taskType')) || '',
    prioridade: PRIORIDADES[prioridadeNum] || 'Não priorizada',
    prioridadeNum,
    situacao: SITUACOES[situacao],
    situacaoNum: situacao,
    etapa,
    coluna: colunaDe(situacao, etapa),
    responsavel: nome(pick(t, 'executor')) || '',
    coResponsavel: nome(pick(t, 'coExecutor')) || '',
    solicitante: nome(pick(t, 'requestBy', 'createdBy')) || '',
    canal: nome(pick(t, 'channel')) || '',
    midia: nome(pick(t, 'media')) || '',
    criadaEm: data(pick(t, 'creationDate', 'createdIn')),
    prazo,
    prazoEtapa,
    inicioEtapa: data(pick(t, 'phaseStartDate')),
    concluidaEm,
    atrasada,
    etapaAtrasada: etapaAtrasada ? etapa : null,
  };

  if (opcoes.mostrarLink) tarefa.link = linkEkyte(id);
  if (opcoes.mostrarDescricao) {
    const desc = nome(pick(t, 'description'));
    tarefa.descricao = desc ? desc.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600) : '';
  }
  return tarefa;
}

module.exports = { mapearTarefa, colunaDe, semAcento, PRIORIDADES };
