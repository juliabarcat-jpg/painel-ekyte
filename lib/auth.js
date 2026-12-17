// Login por cliente. Cada cliente fica preso aos seus próprios workspaces do eKyte.
//
// Variável de ambiente CLIENTS_JSON (exemplo):
// {
//   "grupo-dass": {
//     "nome": "Grupo Dass",
//     "senha": "scrypt$<salt>$<hash>",      <- gere na página /setup ou com `npm run hash`
//     "workspaceIds": [1234, 5678],
//     "frentes": { "1234": "New Balance", "5678": "Umbro" }   (opcional: nome amigável por workspace)
//   }
// }

const crypto = require('crypto');
const { parseCookies } = require('./http');

const COOKIE = 'painel_sessao';
const SESSION_DAYS = Number(process.env.SESSION_DAYS || 7);

// Tolera os erros mais comuns ao colar: espaços nas pontas, aspas envolvendo
// o texto todo e aspas "curvas" vindas de Word, WhatsApp ou e-mail.
function parseClients(raw) {
  let s = String(raw).trim().replace(/[\u201C\u201D\u201E\u201F\u2033]/g, '"');
  if ((s.startsWith("'") && s.endsWith("'")) || (s.startsWith('"{') && s.endsWith('}"'))) s = s.slice(1, -1).trim();
  const obj = JSON.parse(s);
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) throw new Error('CLIENTS_JSON precisa ser um objeto { ... }.');
  for (const c of Object.values(obj)) {
    if (c && typeof c.senha === 'string') c.senha = c.senha.trim().replace(/^"+|"+$/g, '');
  }
  return obj;
}

function getClients() {
  const raw = process.env.CLIENTS_JSON;
  if (!raw) return {};
  try {
    return parseClients(raw);
  } catch {
    throw new Error('CLIENTS_JSON não é um JSON válido.');
  }
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(String(password), salt, 32).toString('hex');
  return `scrypt$${salt}$${hash}`;
}

function verifyPassword(password, stored) {
  if (typeof stored !== 'string' || !stored.startsWith('scrypt$')) return false;
  const [, salt, hash] = stored.split('$');
  if (!salt || !hash) return false;
  const calc = crypto.scryptSync(String(password), salt, 32);
  const expected = Buffer.from(hash, 'hex');
  return expected.length === calc.length && crypto.timingSafeEqual(calc, expected);
}

function secret() {
  const s = process.env.SESSION_SECRET;
  if (!s || s.length < 32) {
    throw new Error('SESSION_SECRET ausente ou curto (mínimo de 32 caracteres).');
  }
  return s;
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyToken(token) {
  if (!token || typeof token !== 'string') return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const expected = crypto.createHmac('sha256', secret()).update(body).digest('base64url');
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!payload.exp || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function isLocal(req) {
  const host = String(req.headers.host || '');
  return host.startsWith('localhost') || host.startsWith('127.0.0.1');
}

function setSession(req, res, slug) {
  const maxAge = SESSION_DAYS * 86400;
  const token = sign({ c: slug, exp: Date.now() + maxAge * 1000 });
  const secure = isLocal(req) ? '' : ' Secure;';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=${maxAge}`);
}

function clearSession(req, res) {
  const secure = isLocal(req) ? '' : ' Secure;';
  res.setHeader('Set-Cookie', `${COOKIE}=; Path=/; HttpOnly;${secure} SameSite=Lax; Max-Age=0`);
}

// Devolve o cliente logado (com slug) ou null. Se o cliente for removido do
// CLIENTS_JSON, a sessão deixa de valer na hora.
function getSessionClient(req) {
  const payload = verifyToken(parseCookies(req)[COOKIE]);
  if (!payload) return null;
  const client = getClients()[payload.c];
  if (!client) return null;
  return { slug: payload.c, ...client };
}

// Procura o cliente dono da senha. As senhas precisam ser diferentes entre clientes.
function findClientByPassword(password) {
  const clients = getClients();
  for (const [slug, client] of Object.entries(clients)) {
    if (verifyPassword(password, client.senha)) return { slug, ...client };
  }
  return null;
}

function checkAdmin(password) {
  const admin = process.env.ADMIN_PASSWORD;
  if (!admin || admin.length < 12 || typeof password !== 'string') return false;
  const a = crypto.createHash('sha256').update(password).digest();
  const b = crypto.createHash('sha256').update(admin).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  getClients,
  parseClients,
  hashPassword,
  verifyPassword,
  setSession,
  clearSession,
  getSessionClient,
  findClientByPassword,
  checkAdmin,
};
