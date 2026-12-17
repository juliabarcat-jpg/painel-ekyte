// Servidor local para testar sem a Vercel:  npm run dev
// Lê variáveis de um arquivo .env (se existir) e serve /public + /api/*.

const http = require('http');
const fs = require('fs');
const path = require('path');

const raiz = path.join(__dirname, '..');
const envFile = path.join(raiz, '.env');
if (fs.existsSync(envFile)) {
  for (const linha of fs.readFileSync(envFile, 'utf8').split('\n')) {
    const m = linha.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (!m || process.env[m[1]] !== undefined) continue;
    let v = m[2];
    if ((v.startsWith("'") && v.endsWith("'")) || (v.startsWith('"') && v.endsWith('"'))) v = v.slice(1, -1);
    else v = v.replace(/\s+#.*$/, '').trim();
    process.env[m[1]] = v;
  }
}

const TIPOS = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };
const publico = path.join(raiz, 'public');

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const api = url.pathname.match(/^\/api\/([a-z-]+)$/);
  if (api) {
    const arquivo = path.join(raiz, 'api', `${api[1]}.js`);
    if (!fs.existsSync(arquivo)) { res.statusCode = 404; return res.end('Not found'); }
    try { return await require(arquivo)(req, res); }
    catch (e) { console.error(e); res.statusCode = 500; return res.end('Erro'); }
  }
  let p = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!path.extname(p)) p += '.html';
  const arquivo = path.normalize(path.join(publico, p));
  if (!arquivo.startsWith(publico) || !fs.existsSync(arquivo)) { res.statusCode = 404; return res.end('Not found'); }
  res.setHeader('Content-Type', TIPOS[path.extname(arquivo)] || 'application/octet-stream');
  fs.createReadStream(arquivo).pipe(res);
}).listen(process.env.PORT || 3000, () => {
  console.log(`Painel em http://localhost:${process.env.PORT || 3000}`);
  if (!process.env.EKYTE_API_KEY) console.log(process.env.MOCK === '1' ? 'Modo demonstração (dados fictícios).' : 'Atenção: EKYTE_API_KEY não definida.');
});
