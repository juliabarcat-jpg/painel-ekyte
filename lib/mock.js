// Dados fictícios no formato da API do eKyte, para testar o painel sem chave.
// Ativado com MOCK=1 e sem EKYTE_API_KEY.

const WORKSPACES = [
  { Id: 101, Name: 'Cliente Demo - Marca A', Active: true },
  { Id: 102, Name: 'Cliente Demo - Marca B', Active: true },
];
const ETAPAS = ['Briefing', 'Produção', 'Revisão interna', 'Aprovação cliente', 'Publicação'];
const PESSOAS = ['Matheus', 'André', 'Carla', 'Bruno'];
const SOLICITANTES = ['Ana Carolina', 'Laura', 'Rebecca'];
const CANAIS = ['Meta', 'Google', 'TikTok', 'YouTube', 'Pinterest'];
const TIPOS = ['Subir campanha', 'Novos Ads', 'Atualizar plano de mídia', 'Relatório'];
const PROJETOS = ['Black Friday', 'Lançamento Verão', 'Always On', 'Natal'];
const TITULOS = [
  'Subir campanha de conversão', 'Novos criativos de vídeo', 'Ajustar orçamento das campanhas',
  'Subir catálogo atualizado', 'Teste A/B de públicos', 'Relatório semanal de performance',
  'Subir criativos estáticos', 'Configurar remarketing', 'Atualizar plano de mídia',
  'Impulsionar conteúdo orgânico', 'Revisar nomenclatura das campanhas', 'Subir campanha de leads',
];

let base = null;

function rnd(seed) {
  let s = seed;
  return () => ((s = (s * 9301 + 49297) % 233280) / 233280);
}

function iso(d) {
  return new Date(d.getTime() - 3 * 3600e3).toISOString().slice(0, 19); // sem fuso, como o eKyte
}

function gerar() {
  const r = rnd(42);
  const hoje = new Date();
  const out = [];
  for (let i = 0; i < 46; i++) {
    const ws = WORKSPACES[i % 2];
    const criada = new Date(hoje.getTime() - Math.floor(r() * 55) * 86400e3);
    const prazo = new Date(criada.getTime() + (2 + Math.floor(r() * 10)) * 86400e3);
    let situation = 10;
    const x = r();
    if (x < 0.5) situation = 30;
    else if (x < 0.56) situation = 20;
    else if (x < 0.6) situation = 40;
    const etapaIdx = Math.floor(r() * ETAPAS.length);
    const resolved = situation === 30 ? new Date(Math.min(prazo.getTime() + (r() - 0.6) * 4 * 86400e3, hoje.getTime())) : null;
    const prio = [400, 300, 300, 200, 200, 100][Math.floor(r() * 6)];
    out.push({
      id: 10600000 + i * 37,
      title: TITULOS[i % TITULOS.length] + (i > 11 ? ` #${i}` : ''),
      description: 'Descrição interna de exemplo.',
      workspaceId: ws.Id,
      workspace: ws.Name,
      situation,
      priority: prio,
      phaseId: etapaIdx + 1,
      phase: ETAPAS[etapaIdx],
      creationDate: iso(criada),
      originalDueDate: iso(prazo),
      currentDueDate: iso(prazo),
      phaseStartDate: iso(criada),
      phaseDueDate: iso(new Date(prazo.getTime() - 86400e3)),
      resolvedDate: resolved ? iso(resolved) : null,
      createdBy: SOLICITANTES[Math.floor(r() * SOLICITANTES.length)],
      executor: PESSOAS[Math.floor(r() * PESSOAS.length)],
      project: PROJETOS[Math.floor(r() * PROJETOS.length)],
      ctcTaskType: TIPOS[Math.floor(r() * TIPOS.length)],
      channel: CANAIS[Math.floor(r() * CANAIS.length)],
      tags: i % 9 === 0 ? 'INTERNA' : i % 9 === 4 ? 'on going, Interna' : i % 5 === 0 ? 'on going' : i % 7 === 0 ? 'internacional' : '',
    });
  }
  return out;
}

function noIntervalo(valor, de, ate) {
  if (!valor) return false;
  const d = valor.slice(0, 10);
  if (de && d < de) return false;
  if (ate && d > ate) return false;
  return true;
}

async function get(path, params) {
  if (!base) base = gerar();
  if (path.startsWith('/v1.0/workspaces')) return { error: null, data: WORKSPACES };
  if (path.startsWith('/v1.0/task-types')) {
    return { error: null, data: [{ Id: 1, Name: 'Campanha', Workflow: 'Fluxo padrão', FlowPhases: ETAPAS.map((n, i) => ({ Id: i + 1, Name: n })) }] };
  }
  if (path.startsWith('/v1.1/tasks')) {
    if (Number(params.page) > 1) return { error: null, data: [] };
    let rows = base;
    if (params.workspaceId) rows = rows.filter((t) => String(t.workspaceId) === String(params.workspaceId));
    if (params.status) rows = rows.filter((t) => String(t.situation) === String(params.status));
    if (params.resolvedDateFrom || params.resolvedDateTo) rows = rows.filter((t) => noIntervalo(t.resolvedDate, params.resolvedDateFrom, params.resolvedDateTo));
    if (params.createdFrom || params.createdTo) rows = rows.filter((t) => noIntervalo(t.creationDate, params.createdFrom, params.createdTo));
    return { error: null, data: rows };
  }
  return { error: null, data: [] };
}

module.exports = { get };
