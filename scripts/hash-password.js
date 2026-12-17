// Gera o hash da senha de um cliente:  npm run hash -- "senha-do-cliente"
const { hashPassword } = require('../lib/auth');

const senha = process.argv[2];
if (!senha || senha.length < 10) {
  console.error('Uso: npm run hash -- "senha-com-pelo-menos-10-caracteres"');
  process.exit(1);
}
console.log(hashPassword(senha));
