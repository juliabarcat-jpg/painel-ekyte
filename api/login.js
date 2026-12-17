// POST /api/login  { senha }
const { sendJson, readBody, sleep } = require('../lib/http');
const { findClientByPassword, setSession } = require('../lib/auth');

module.exports = async (req, res) => {
  if (req.method !== 'POST') return sendJson(res, 405, { erro: 'Método não permitido.' });
  try {
    const { senha } = await readBody(req);
    if (!senha || typeof senha !== 'string' || senha.length > 200) {
      await sleep(400);
      return sendJson(res, 400, { erro: 'Digite a senha.' });
    }
    const cliente = findClientByPassword(senha);
    if (!cliente) {
      await sleep(800); // atrasa tentativas de adivinhar a senha
      return sendJson(res, 401, { erro: 'Senha incorreta.' });
    }
    setSession(req, res, cliente.slug);
    return sendJson(res, 200, { ok: true });
  } catch (e) {
    console.error('[api/login]', e.message);
    return sendJson(res, 500, { erro: 'Login indisponível: configuração do servidor incompleta.' });
  }
};
