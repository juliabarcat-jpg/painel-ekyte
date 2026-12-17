// Cliente da API pública do eKyte (eKyte BI).
// Documentação: https://developers.ekyte.com/docs/docs-bi/
//
// A chave (EKYTE_API_KEY) dá acesso à empresa inteira, por isso:
//  - ela só existe no servidor (variável de ambiente), nunca no navegador;
//  - toda consulta de tarefas é feita com o workspaceId do cliente logado;
//  - a URL com a chave nunca é registrada em log nem devolvida em erro.

const { sleep } = require('./http');

const BASE = 'https://api.ekyte.com';

class EkyteError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function isMock() {
  return !process.env.EKYTE_API_KEY && process.env.MOCK === '1';
}

async function ekyteGet(path, params = {}) {
  if (isMock()) return require('./mock').get(path, params);

  const key = process.env.EKYTE_API_KEY;
  if (!key) throw new EkyteError('EKYTE_API_KEY não configurada no servidor.', 500);

  const url = new URL(BASE + path);
  url.searchParams.set('apiKey', key);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v));
  }

  let lastStatus = 0;
  for (let attempt = 0; attempt < 4; attempt++) {
    let resp;
    try {
      resp = await fetch(url, { headers: { Accept: 'application/json' } });
    } catch {
      lastStatus = 0;
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    lastStatus = resp.status;
    if (resp.status === 429 || resp.status >= 500) {
      await sleep(1000 * 2 ** attempt);
      continue;
    }
    const text = await resp.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      throw new EkyteError(`Resposta inesperada do eKyte (HTTP ${resp.status}).`, 502);
    }
    if (!resp.ok || (json && json.error)) {
      const msg = (json && json.error && json.error.message) || `HTTP ${resp.status}`;
      throw new EkyteError(`eKyte recusou a consulta: ${msg}`, resp.status === 404 || resp.status === 403 ? 502 : 502);
    }
    return json;
  }
  throw new EkyteError(`eKyte indisponível no momento (último status: ${lastStatus || 'sem resposta'}).`, 503);
}

// Encontra a lista de registros dentro da resposta, qualquer que seja o envelope.
function resolveArray(json) {
  const candidates = [
    json,
    json && json.data,
    json && json.data && json.data.items,
    json && json.data && json.data.tasks,
    json && json.data && json.data.results,
    json && json.items,
    json && json.tasks,
    json && json.results,
  ];
  for (const c of candidates) if (Array.isArray(c)) return c;
  return [];
}

// Busca todas as páginas. Se a API não informar paginação, para quando uma
// página não trouxer nenhum registro novo (evita duplicar ou entrar em loop).
async function getAll(path, params = {}, { maxPages = 40 } = {}) {
  const byId = new Map();
  const noId = [];
  for (let page = 1; page <= maxPages; page++) {
    const json = await ekyteGet(path, { ...params, page });
    const rows = resolveArray(json);
    let added = 0;
    for (const row of rows) {
      const id = row && (row.id ?? row.Id);
      if (id === undefined || id === null) { noId.push(row); added++; continue; }
      if (!byId.has(id)) { byId.set(id, row); added++; }
    }
    const totalPages = json && json.paging && Number(json.paging.totalPages);
    if (totalPages) {
      if (page >= totalPages) break;
    } else if (!rows.length || !added || noId.length) {
      break;
    }
  }
  return [...byId.values(), ...noId];
}

// Cache curto em memória (por instância da função) para não bater no eKyte a cada clique.
const cache = new Map();
const TTL = Number(process.env.CACHE_SECONDS || 60) * 1000;

async function cached(key, fn) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.t < TTL) return hit.v;
  const v = await fn();
  cache.set(key, { t: Date.now(), v });
  if (cache.size > 200) cache.delete(cache.keys().next().value);
  return v;
}

module.exports = { ekyteGet, getAll, resolveArray, cached, isMock, EkyteError };
