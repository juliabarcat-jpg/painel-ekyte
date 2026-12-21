// Tarefas internas: qualquer tarefa com uma destas tags NÃO vai para o painel.
// Configure na Vercel com TAGS_OCULTAS (várias tags separadas por vírgula).
// Padrão: INTERNA. A comparação ignora maiúsculas e acentos, mas é exata:
// "Interna" esconde, "internacional" não.

const { semAcento } = require('./mapear');

const PADRAO = 'INTERNA';

function tagsOcultas() {
  const raw = process.env.TAGS_OCULTAS === undefined ? PADRAO : process.env.TAGS_OCULTAS;
  return new Set(String(raw).split(/[,;|]/).map(semAcento).filter(Boolean));
}

// O eKyte pode devolver as tags como texto ("a, b") ou como lista.
function tagsDaTarefa(t) {
  const v = t && (t.tags ?? t.Tags);
  if (v === null || v === undefined || v === '') return [];
  const lista = Array.isArray(v) ? v : String(v).split(/[,;|\n]/);
  return lista
    .map((x) => (x && typeof x === 'object' ? x.name || x.Name || x.description || '' : x))
    .map((x) => String(x).trim())
    .filter(Boolean);
}

function ehInterna(t, ocultas = tagsOcultas()) {
  return tagsDaTarefa(t).some((tag) => ocultas.has(semAcento(tag)));
}

module.exports = { tagsOcultas, tagsDaTarefa, ehInterna };
