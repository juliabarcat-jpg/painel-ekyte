// POST /api/logout
const { sendJson } = require('../lib/http');
const { clearSession } = require('../lib/auth');

module.exports = async (req, res) => {
  clearSession(req, res);
  return sendJson(res, 200, { ok: true });
};
