// GET /api/me  -> quem está logado e textos de marca do painel
const { sendJson } = require('../lib/http');
const { getSessionClient } = require('../lib/auth');

module.exports = async (req, res) => {
  try {
    const cliente = getSessionClient(req);
    if (!cliente) return sendJson(res, 401, { erro: 'Não autenticado.' });
    return sendJson(res, 200, {
      cliente: cliente.nome || cliente.slug,
      variasFrentes: (cliente.workspaceIds || []).length > 1,
      agencia: process.env.BRAND_NAME || '',
      assinatura: process.env.BRAND_TAGLINE || '',
    });
  } catch (e) {
    console.error('[api/me]', e.message);
    return sendJson(res, 500, { erro: 'Configuração do servidor incompleta.' });
  }
};
